/* Ленивый тренер — хранилище в YDB (serverless): данные пространств и служебные записи.
   Пространство (space) — общие данные одной пары или одного человека: единицы «ключ → JSON» (см. common.js).
   Таблицы:
     sp_units (space, k) → t, seq, sz      — последняя версия каждого ключа (sz — сколько места занимает);
     sp_log   (space, seq) → k, v, d, t    — те же версии по порядку: телефон забирает всё новее своего курсора;
     sp_meta  (space, name) → v            — счётчик seq и объём данных bytes;
     kv       (k) → v (JSON), exp          — аккаунты user/…, пространства space/…, приглашения inv/…,
                                             подписки на напоминания push/…, счётчики попыток rl/…, служебное sys/….
   Старые таблицы (units, log, meta, push — версия «на одну пару») при первом запуске переносятся в пространство main
   и больше не меняются: при сбое можно вернуть прошлую версию функции.
   Подключение: YDB_CONNECTION_STRING; токен — из context.token функции (служебный аккаунт), локально — YDB_ACCESS_TOKEN_CREDENTIALS. */
'use strict';
const C = require('./common');

const LEGACY_SPACE = C.LEGACY_SPACE;
const MIG_PAGE = 200;

let ydb = null, driver = null, ready = null, auth = null, tablesOk = false, migrated = false;
const sdk = () => ydb || (ydb = require('ydb-sdk'));

/* Uint64 из SDK: маленькие — 32-битное число со знаком, большие — Long */
const toNum = x => x == null ? 0 : typeof x === 'number' ? (x < 0 ? x + 4294967296 : x) : typeof x.toNumber === 'function' ? x.toNumber() : Number(x);

/* Консоль даёт строку вида grpcs://host:2135/?database=/ru-central1/…, а ydb-sdk 5 берёт базу из пути адреса —
   переносим ?database= в путь, иначе SDK ищет базу «/» и отвечает «Database not found» */
function connString(cs) {
  try { const u = new URL(cs), db = u.searchParams.get('database'); if (db) return `${u.protocol}//${u.host}${db.startsWith('/') ? '' : '/'}${db}`; } catch (e) { /* как есть */ }
  return cs;
}

async function getDriver(token) {
  const { Driver, TokenAuthService } = sdk();
  if (!auth) auth = new TokenAuthService(token || process.env.YDB_ACCESS_TOKEN_CREDENTIALS || '');
  if (token) auth.token = token;   // токен служебного аккаунта обновляется при каждом вызове
  if (!driver) {
    if (!process.env.YDB_CONNECTION_STRING) throw new Error('YDB_CONNECTION_STRING не задан');
    driver = new Driver({ connectionString: connString(process.env.YDB_CONNECTION_STRING), authService: auth });
    ready = driver.ready(10000);
  }
  const d = driver;
  let ok;
  try { ok = await ready; } catch (e) { ok = false; }   // ready() может и отклониться (сбой discovery), а не только вернуть false
  if (!ok) {
    if (driver === d) { driver = null; ready = null; try { await d.destroy(); } catch (e) { /* */ } }   // следующий вызов создаст новый драйвер
    throw new Error('YDB недоступна');
  }
  return d;
}

/* Повтор при временных ошибках YDB. withSessionRetry в ydb-sdk 5 повторяет только BadSession/SessionBusy,
   а конфликт двух serializable-транзакций (Aborted) отдаёт наружу — поэтому повторяем сами, целиком. */
const RETRY_CODES = new Set([400040, 400050, 400060, 400100, 400190, 401010]);   // Aborted, Unavailable, Overloaded, BadSession, SessionBusy, TransportUnavailable
const RETRY_NAMES = /^(Aborted|Unavailable|Overloaded|BadSession|SessionBusy|TransportUnavailable)$/;
const errName = e => (e && e.constructor && e.constructor.name) || '';
function retryable(e) {
  if (!e) return false;
  const st = e.constructor && e.constructor.status;
  return RETRY_CODES.has(st) || RETRY_NAMES.test(errName(e)) || RETRY_NAMES.test(String(e.message || '').split(/[\s:(]/)[0]);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function retry(fn, tries = 5) {
  for (let i = 1; ; i++) {
    try { return await fn(i); }
    catch (e) {
      if (i >= tries || !retryable(e)) throw e;
      const base = 100 * 2 ** (i - 1);                                // 100, 200, 400, 800 мс + случайность
      await sleep(Math.min(800, base + Math.random() * base));
    }
  }
}
/* Serializable-транзакция целиком (с повтором): fn(q) выполняет запросы q(text, params) внутри неё.
   При повторе fn вызывается заново и всё перечитывает — поэтому fn должна не зависеть от прошлой попытки. */
function inTx(d, fn) {
  return retry(() => d.tableClient.withSessionRetry(async s => {
    const tx = await s.beginTransaction({ serializableReadWrite: {} });
    const q = (text, params) => s.executeQuery(text, params || {}, { txId: tx.id });
    try {
      const out = await fn(q);
      await s.commitTransaction({ txId: tx.id });
      return out;
    } catch (e) {
      if (!/^(Aborted|BadSession|SessionBusy)$/.test(errName(e))) { try { await s.rollbackTransaction({ txId: tx.id }); } catch (e2) { /* */ } }
      throw e;
    }
  }));
}
/* Один запрос в своей транзакции; rw — с записью. Все такие запросы безопасно повторять (чтения, UPSERT/DELETE по ключу). */
function exec(d, text, params, rw) {
  return retry(() => d.tableClient.withSessionRetry(s => s.executeQuery(text, params || {},
    rw ? { beginTx: { serializableReadWrite: {} }, commitTx: true } : { beginTx: { onlineReadOnly: {} }, commitTx: true })));
}
const rowsOf = (res, i) => { const { TypedData } = sdk(); const rs = res.resultSets[i]; return rs ? TypedData.createNativeObjects(rs).map(r => ({ ...r })) : []; };

async function ensureTables(d) {
  if (tablesOk) return;
  const { TableDescription, Column, Types } = sdk(), col = (n, t) => new Column(n, Types.optional(t));
  await d.tableClient.withSession(async s => {
    const mk = async (name, desc) => { try { await s.describeTable(name); } catch (e) { await s.createTable(name, desc); } };
    await mk('sp_units', new TableDescription().withColumns(col('space', Types.UTF8), col('k', Types.UTF8), col('t', Types.UINT64), col('seq', Types.UINT64), col('sz', Types.UINT64)).withPrimaryKeys('space', 'k'));
    await mk('sp_log', new TableDescription().withColumns(col('space', Types.UTF8), col('seq', Types.UINT64), col('k', Types.UTF8), col('v', Types.UTF8), col('d', Types.BOOL), col('t', Types.UINT64)).withPrimaryKeys('space', 'seq'));
    await mk('sp_meta', new TableDescription().withColumns(col('space', Types.UTF8), col('name', Types.UTF8), col('v', Types.UINT64)).withPrimaryKeys('space', 'name'));
    await mk('kv', new TableDescription().withColumns(col('k', Types.UTF8), col('v', Types.UTF8), col('exp', Types.UINT64)).withPrimaryKey('k'));
  });
  tablesOk = true;
}

/* ---------- служебные записи (kv) ---------- */
const kvParse = r => {
  if (!r) return null;
  const exp = toNum(r.exp); if (exp && exp < Date.now()) return null;     // истёк — как будто нет
  try { return JSON.parse(r.v); } catch (e) { return null; }
};
async function kvGet(d, k) {
  const { TypedValues: V } = sdk();
  return kvParse(rowsOf(await exec(d, 'DECLARE $k AS Utf8; SELECT v, exp FROM kv WHERE k = $k;', { $k: V.utf8(k) }), 0)[0]);
}
/* Прочитать-изменить-записать в одной транзакции. fn(текущее | null) → undefined (не менять), null (удалить) или новое значение
   (поле exp — когда запись истекает, мс). fn может вызываться повторно — она не должна зависеть от прошлых вызовов. */
async function kvUpdate(d, k, fn) {
  const { TypedValues: V } = sdk();
  return inTx(d, async q => {
    const cur = kvParse(rowsOf(await q('DECLARE $k AS Utf8; SELECT v, exp FROM kv WHERE k = $k;', { $k: V.utf8(k) }), 0)[0]);
    const next = fn(cur);
    if (next === undefined) return { v: cur, wrote: false };
    if (next === null) { await q('DECLARE $k AS Utf8; DELETE FROM kv WHERE k = $k;', { $k: V.utf8(k) }); return { v: null, wrote: true }; }
    await q('DECLARE $k AS Utf8; DECLARE $v AS Utf8; DECLARE $e AS Uint64; UPSERT INTO kv (k, v, exp) VALUES ($k, $v, $e);',
      { $k: V.utf8(k), $v: V.utf8(JSON.stringify(next)), $e: V.uint64(Math.max(0, Math.floor(Number(next.exp) || 0))) });
    return { v: next, wrote: true };
  });
}
async function kvDel(d, k) { const { TypedValues: V } = sdk(); await exec(d, 'DECLARE $k AS Utf8; DELETE FROM kv WHERE k = $k;', { $k: V.utf8(k) }, true); }
async function kvList(d, prefix, limit = 5000) {
  const { TypedValues: V } = sdk(), out = [];
  let after = '';
  while (out.length < limit) {
    const lim = Math.min(500, limit - out.length);
    const rows = rowsOf(await exec(d, `DECLARE $p AS Utf8; DECLARE $e AS Utf8; DECLARE $a AS Utf8; DECLARE $lim AS Uint64;
      SELECT k, v, exp FROM kv WHERE k >= $p AND k < $e AND k > $a ORDER BY k LIMIT $lim;`,
    { $p: V.utf8(prefix), $e: V.utf8(C.prefixEnd(prefix)), $a: V.utf8(after), $lim: V.uint64(lim) }), 0);
    for (const x of rows) { const v = kvParse(x); if (v != null) out.push({ k: x.k, v }); }
    if (rows.length < lim) break;
    after = rows[rows.length - 1].k;
  }
  return out;
}
/* Удалить истёкшие записи с префиксом (счётчики попыток, приглашения) */
async function kvPurge(d, prefix) {
  const { TypedValues: V } = sdk();
  await exec(d, 'DECLARE $p AS Utf8; DECLARE $e AS Utf8; DECLARE $now AS Uint64; DELETE FROM kv WHERE k >= $p AND k < $e AND exp > 0 AND exp < $now;',
    { $p: V.utf8(prefix), $e: V.utf8(C.prefixEnd(prefix)), $now: V.uint64(Date.now()) }, true);
}

/* ---------- данные пространства ---------- */
const UNIT_T = T => T.struct({ space: T.UTF8, k: T.UTF8, t: T.UINT64, seq: T.UINT64, sz: T.UINT64 });
const LOG_T = T => T.struct({ space: T.UTF8, seq: T.UINT64, k: T.UTF8, v: T.UTF8, d: T.BOOL, t: T.UINT64 });
const DECL_UNITS = 'DECLARE $units AS List<Struct<space: Utf8, k: Utf8, t: Uint64, seq: Uint64, sz: Uint64>>;';
const DECL_LOG = 'DECLARE $log AS List<Struct<space: Utf8, seq: Uint64, k: Utf8, v: Utf8, d: Bool, t: Uint64>>;';

/* Одна синхронизация: записать то, что прислал телефон (если новее), и вернуть всё новее его курсора. */
async function sync(d, space, { cursor, units }) {
  const { TypedValues: V, Types: T } = sdk();
  const dropped = [], now = Date.now(), inc = C.cleanIn(units, now, dropped);
  let P = null;
  cursor = Math.max(0, Math.floor(Number(cursor) || 0));
  if (inc.length) {
    /* Две синхронизации одновременно (оба телефона) читают и пишут счётчик seq — вторая получит Aborted;
       inTx повторит всю транзакцию: версии ключей и счётчики перечитываются заново */
    await inTx(d, async q => {
      const r = await q(`DECLARE $s AS Utf8; DECLARE $keys AS List<Utf8>;
        SELECT k, t, seq, sz FROM sp_units WHERE space = $s AND k IN $keys;
        SELECT name, v FROM sp_meta WHERE space = $s;`,
      { $s: V.utf8(space), $keys: V.list(T.UTF8, inc.map(u => u.k)) });
      const have = new Map(rowsOf(r, 0).map(x => [x.k, { t: toNum(x.t), seq: toNum(x.seq), sz: toNum(x.sz) }]));
      const meta = Object.fromEntries(rowsOf(r, 1).map(x => [x.name, toNum(x.v)]));
      P = C.plan(inc, have, meta.seq || 0, meta.bytes || 0, C.spaceLimit());
      if (!P.log.length) return;
      await q(`DECLARE $s AS Utf8; DECLARE $seq AS Uint64; DECLARE $bytes AS Uint64;
        DECLARE $old AS List<Struct<space: Utf8, seq: Uint64>>; ${DECL_LOG} ${DECL_UNITS}
        DELETE FROM sp_log ON SELECT * FROM AS_TABLE($old);
        UPSERT INTO sp_log SELECT * FROM AS_TABLE($log);
        UPSERT INTO sp_units SELECT * FROM AS_TABLE($units);
        UPSERT INTO sp_meta (space, name, v) VALUES ($s, "seq", $seq), ($s, "bytes", $bytes);`,
      {
        $s: V.utf8(space), $seq: V.uint64(P.seq), $bytes: V.uint64(P.bytes),
        $old: V.list(T.struct({ space: T.UTF8, seq: T.UINT64 }), P.old.map(seq => ({ space, seq }))),
        $log: V.list(LOG_T(T), P.log.map(x => ({ space, ...x }))),
        $units: V.list(UNIT_T(T), P.units.map(x => ({ space, ...x })))
      });
    });
  }
  const rejected = P ? P.rejected : [];
  /* Всё новее курсора + текущие версии отклонённых ключей */
  const out = await retry(() => d.tableClient.withSessionRetry(async s => {
    const r = await s.executeQuery(
      `DECLARE $s AS Utf8; DECLARE $c AS Uint64; DECLARE $lim AS Uint64; DECLARE $rk AS List<Utf8>;
       SELECT seq, k, v, d, t FROM sp_log WHERE space = $s AND seq > $c ORDER BY seq LIMIT $lim;
       SELECT l.seq AS seq, l.k AS k, l.v AS v, l.d AS d, l.t AS t FROM sp_units AS u INNER JOIN sp_log AS l ON u.space = l.space AND u.seq = l.seq WHERE u.space = $s AND u.k IN $rk;`,
      { $s: V.utf8(space), $c: V.uint64(cursor), $lim: V.uint64(C.PAGE), $rk: V.list(T.UTF8, rejected) },
      { beginTx: { onlineReadOnly: {} }, commitTx: true });
    return { page: rowsOf(r, 0), rej: rowsOf(r, 1) };
  }));
  const fix = x => ({ ...x, seq: toNum(x.seq), t: toNum(x.t) });
  const page = out.page.map(fix).map(C.outUnit), more = page.length >= C.PAGE;
  const next = page.length ? page[page.length - 1].s : cursor;
  const seen = new Set(page.map(u => u.k));
  return {
    cursor: next, more, units: page.concat(out.rej.map(fix).map(C.outUnit).filter(u => !seen.has(u.k))),
    accepted: P ? P.accepted.length : 0, rejected: rejected.length, dropped: dropped.concat(P ? P.dropped : []), full: !!(P && P.full)
  };
}

/* Значения единиц по ключам (настройки напоминаний, имена): { k: значение } без удалённых */
async function values(d, space, keys) {
  const { TypedValues: V, Types: T } = sdk();
  const r = await exec(d, `DECLARE $s AS Utf8; DECLARE $keys AS List<Utf8>;
    SELECT l.k AS k, l.v AS v, l.d AS d FROM sp_units AS u INNER JOIN sp_log AS l ON u.space = l.space AND u.seq = l.seq WHERE u.space = $s AND u.k IN $keys;`,
  { $s: V.utf8(space), $keys: V.list(T.UTF8, keys) });
  const out = {};
  for (const x of rowsOf(r, 0)) if (!x.d) { try { out[x.k] = JSON.parse(x.v); } catch (e) { /* */ } }
  return out;
}

/* Тренировки и поля дня, изменённые после since (для напоминаний: кто сегодня уже занимался). Постранично:
   один ответ YDB обрезается на 1000 строк. */
async function recent(d, space, since) {
  const { TypedValues: V } = sdk(), out = [], PG = 500;
  let after = 0;
  for (let page = 0; page < 1000; page++) {
    const r = await exec(d, `DECLARE $s AS Utf8; DECLARE $since AS Uint64; DECLARE $after AS Uint64; DECLARE $lim AS Uint64;
      SELECT seq, k, v FROM sp_log WHERE space = $s AND seq > $after AND t > $since AND d = false AND (StartsWith(k, "ses/") OR StartsWith(k, "dy/")) ORDER BY seq LIMIT $lim;`,
    { $s: V.utf8(space), $since: V.uint64(Math.max(0, Math.floor(since))), $after: V.uint64(after), $lim: V.uint64(PG) });
    const rows = rowsOf(r, 0), rs = r && r.resultSets && r.resultSets[0];
    for (const x of rows) out.push({ k: x.k, v: x.v });
    const last = rows.length ? toNum(rows[rows.length - 1].seq) : 0;
    if ((rows.length < PG && !(rs && rs.truncated)) || !(last > after)) break;
    after = last;
  }
  return out;
}

/* Удалить все данные пространства (удаление аккаунта) */
async function dropSpace(d, space) {
  const { TypedValues: V } = sdk();
  for (const tbl of ['sp_log', 'sp_units', 'sp_meta']) await exec(d, `DECLARE $s AS Utf8; DELETE FROM ${tbl} WHERE space = $s;`, { $s: V.utf8(space) }, true);
}

/* ---------- перенос со старой версии (одна пара, без пространств) ----------
   Данные старых таблиц копируются в пространство main с теми же seq — курсоры телефонов остаются верными.
   Пока перенос не закончен, база не отвечает (ошибка migrating → телефон повторит позже): иначе телефон мог бы
   получить часть данных и сдвинуть курсор мимо ещё не перенесённых. Перенос можно прервать — следующий вызов продолжит. */
const migratingError = () => { const e = new Error('migrating'); e.code = 'migrating'; return e; };
async function ensureMigrated(d) {
  if (migrated) return;
  if (await kvGet(d, 'sys/migrated')) { migrated = true; return; }
  let old = true;
  await d.tableClient.withSession(async s => { try { await s.describeTable('log'); } catch (e) { old = false; } });
  if (old) await migrateOld(d);
  await kvUpdate(d, 'sys/migrated', () => ({ at: Date.now(), old }));
  migrated = true;
}
async function migrateOld(d) {
  const { TypedValues: V, Types: T } = sdk(), until = Date.now() + 9000;
  let st = await kvGet(d, 'sys/mig');
  if (!st) {
    const seq = toNum((rowsOf(await exec(d, 'SELECT v FROM meta WHERE name = "seq";'), 0)[0] || {}).v);
    st = { after: 0, bytes: 0, seq };
    await kvUpdate(d, 'sys/mig', () => st);
  }
  for (;;) {
    if (Date.now() > until) throw migratingError();
    const rows = rowsOf(await exec(d, 'DECLARE $a AS Uint64; DECLARE $lim AS Uint64; SELECT seq, k, v, d, t FROM log WHERE seq > $a ORDER BY seq LIMIT $lim;',
      { $a: V.uint64(st.after), $lim: V.uint64(MIG_PAGE) }), 0);
    if (!rows.length) break;
    const log = rows.map(x => ({ space: LEGACY_SPACE, seq: toNum(x.seq), k: x.k, v: x.d ? '' : x.v || '', d: !!x.d, t: Math.max(1, toNum(x.t)) }));
    const units = log.map(x => ({ space: LEGACY_SPACE, k: x.k, t: x.t, seq: x.seq, sz: x.d ? 0 : x.v.length + x.k.length }));
    const next = { ...st, after: log[log.length - 1].seq, bytes: st.bytes + units.reduce((a, x) => a + x.sz, 0) };
    await inTx(d, q => q(`${DECL_LOG} ${DECL_UNITS} DECLARE $st AS Utf8;
      UPSERT INTO sp_log SELECT * FROM AS_TABLE($log);
      UPSERT INTO sp_units SELECT * FROM AS_TABLE($units);
      UPSERT INTO kv (k, v, exp) VALUES ("sys/mig", $st, 0);`,
    { $log: V.list(LOG_T(T), log), $units: V.list(UNIT_T(T), units), $st: V.utf8(JSON.stringify(next)) }));
    st = next;
  }
  await exec(d, 'DECLARE $s AS Utf8; DECLARE $seq AS Uint64; DECLARE $bytes AS Uint64; UPSERT INTO sp_meta (space, name, v) VALUES ($s, "seq", $seq), ($s, "bytes", $bytes);',
    { $s: V.utf8(LEGACY_SPACE), $seq: V.uint64(Math.max(st.seq, st.after)), $bytes: V.uint64(st.bytes) }, true);
  /* подписки на напоминания */
  let subs = [];
  try { subs = rowsOf(await exec(d, 'SELECT id, sub, meta FROM push;'), 0); } catch (e) { subs = []; }   // таблицы могло и не быть
  for (const x of subs) {
    try { const v = { sub: JSON.parse(x.sub), meta: JSON.parse(x.meta || '{}'), space: LEGACY_SPACE }; await kvUpdate(d, 'push/' + x.id, cur => cur ? undefined : v); } catch (e) { /* битая — пропускаем */ }
  }
}

/* Готовая база: драйвер, таблицы, перенос старых данных — и методы для index.js, auth.js, push.js */
async function open(token) {
  const d = await getDriver(token);
  await ensureTables(d);
  await ensureMigrated(d);
  return {
    kind: 'ydb',
    sync: (space, req) => sync(d, space, req),
    values: (space, keys) => values(d, space, keys),
    recent: (space, since) => recent(d, space, since),
    dropSpace: space => dropSpace(d, space),
    kvGet: k => kvGet(d, k),
    kvUpdate: (k, fn) => kvUpdate(d, k, fn),
    kvDel: k => kvDel(d, k),
    kvList: (prefix, limit) => kvList(d, prefix, limit),
    kvPurge: prefix => kvPurge(d, prefix)
  };
}

module.exports = { open, connString, toNum, retryable, LEGACY_SPACE, _test: { ensureTables, getDriver, exec, rowsOf, sdk, reset: () => { tablesOk = false; migrated = false; } } };
