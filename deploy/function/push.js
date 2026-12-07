/* Ленивый тренер — напоминания на телефон (Web Push).
   Телефон подписывается кнопкой в «Ещё → Напоминания»; подписка лежит в kv (push/<sha256(endpoint)>) вместе
   с пространством, к которому относится. Таймер в облаке раз в 10 минут вызывает функцию (remind): кому подошло
   время — уведомление, но только если сегодня ещё не занимались (кроме замеров в воскресенье); утром — «Итог вчера»,
   если вчерашний день не подведён (тренировка, еда, шаги). Время напоминаний —
   из настроек приложения (household.reminders) этого пространства, часовой пояс — с телефона. Каждое — не чаще раза в день. */
'use strict';
const crypto = require('crypto');

const DAY_SHIFT_H = 4;            // как в приложении: день начинается в 04:00
const WINDOW_MIN = 25;            // таймер раз в 10 минут — окно с запасом, повтор отсекает sent
const DEF = { main: '21:15', backup: '22:15', weekend: '13:00', checkin: '09:30', recap: '09:00' };
const RANK = { min: 1, neck: 1, test: 1, short: 1, full: 1 };
const ALL = [0, 1, 2, 3, 4, 5, 6];
/* need — только тем, кто сегодня ещё не занимался; recap — утром тем, у кого вчерашний день не подведён */
const TYPES = [
  { id: 'recap', days: ALL, recap: true, title: '☀️ Итог вчера — 30 секунд', body: n => `${n}: отметьте еду, шаги и тренировку за вчера, пока помните.`, url: './?go=recap' },
  { id: 'weekend', days: [0, 6], need: true, title: '☀️ Выходной — есть окно?', body: n => `${n}, лучшее время для Полной — 27 минут. Или хотя бы Минимум.`, url: './?go=full' },
  { id: 'main', days: ALL, need: true, title: '🏋️ Пора на тренировку', body: n => `${n}: хотя бы Минимум — 4 минуты. Начнём?`, url: './?go=min' },
  { id: 'backup', days: ALL, need: true, title: '🛟 Страховка', body: n => `${n}, сегодня ещё ничего. 4 минуты — и день засчитан, цепочка цела.`, url: './?go=min' },
  { id: 'checkin', days: [0], need: false, title: '📏 Замеры недели', body: () => 'Вес и талия — 3 минуты. А потом — разбор недели с ИИ.', url: './?go=checkin' }
];

let wp = null;
function webpush() {
  if (!wp) {
    if (!process.env.VAPID_PUBLIC || !process.env.VAPID_PRIVATE) throw new Error('VAPID-ключи не заданы');
    wp = require('web-push');
    wp.setVapidDetails(process.env.VAPID_SUBJECT || 'https://functions.yandexcloud.net/', process.env.VAPID_PUBLIC, process.env.VAPID_PRIVATE);
  }
  return wp;
}

const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const toMin = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
const idOf = endpoint => crypto.createHash('sha256').update(String(endpoint)).digest('hex');
/* tz — как getTimezoneOffset() на телефоне: Москва = −180 */
function local(nowMs, tz) {
  const d = new Date(nowMs - (tz || 0) * 60000), day = new Date(nowMs - (tz || 0) * 60000 - DAY_SHIFT_H * 3600000);
  return { hm: d.getUTCHours() * 60 + d.getUTCMinutes(), dow: d.getUTCDay(), date: ymd(d), day: ymd(day) };
}

/* Какие напоминания подошли для подписки (без проверки «занимались ли») — чистая функция, её проверяют тесты.
   Окно считается через полночь: напоминание на 23:55 ловит тик в 00:00 (diff = 5). День недели, дата отметки sent
   и «день» приложения берутся по моменту, на который напоминание стояло, а не по текущему тику.
   Каждый элемент types — копия типа + date (календарная дата срабатывания) и day (день приложения со сдвигом 04:00). */
function dueTypes(meta, rem, nowMs) {
  const L = local(nowMs, meta.tz), sent = meta.sent || {}, off = meta.off || {}, out = [];
  for (const T of TYPES) {
    if (off[T.id]) continue;
    const v = (rem || {})[T.id];
    if (T.recap && (v === 'off' || v === '')) continue;           // «Итог вчера» выключили в приложении
    const at = toMin(v || DEF[T.id]); if (at == null) continue;
    const diff = (L.hm - at + 1440) % 1440;
    if (diff >= WINDOW_MIN) continue;
    const F = diff ? local(nowMs - diff * 60000, meta.tz) : L;
    if (!T.days.includes(F.dow) || sent[T.id] === F.date) continue;
    out.push(Object.assign({}, T, { date: F.date, day: F.day }));
  }
  return { L, types: out };
}

/* Кто уже занимался (или на больничном): тренировки, степпер ≥10 мин и «пауза» за последние 1,5 суток записей */
async function doneSet(db, space, nowMs) {
  const done = new Set();
  for (const x of await db.recent(space, Math.max(0, nowMs - 36 * 3600000))) {
    try {
      if (x.k.startsWith('ses/')) { const s = JSON.parse(x.v); if (s && RANK[s.kind]) done.add(`${s.pid}|${s.date}`); continue; }
      const [, pid, date, field] = x.k.split('/').map(decodeURIComponent);
      if ((field === 'stepper' && +JSON.parse(x.v) >= 10) || (field === 'pause' && JSON.parse(x.v) === true)) done.add(`${pid}|${date}`);
    } catch (e) { /* пропускаем */ }
  }
  return done;
}

/* Кому нужен «Итог вчера» за date — то же правило, что в приложении (recapPending в diary.js): день не закрыт «Готово» (rc)
   и не заполнено хоть что-то из трёх: тренировка (или степпер от 10 мин, больничный, причина пропуска), отметки еды, шаги.
   Записи за вчера сделаны не раньше вчерашних 04:00 — хватает журнала за 2 суток. starts — дни старта профилей. */
async function recapWho(db, space, nowMs, date, starts = {}) {
  const st = { p1: {}, p2: {} };
  for (const x of await db.recent(space, Math.max(0, nowMs - 48 * 3600000))) {
    let v; try { v = x.v == null ? null : JSON.parse(x.v); } catch (e) { continue; }
    if (x.k.startsWith('ses/')) { if (v && v.date === date && st[v.pid] && RANK[v.kind]) st[v.pid].train = true; continue; }
    const p = x.k.split('/').map(s => { try { return decodeURIComponent(s); } catch (e) { return s; } });
    if (p[0] !== 'dy' || p[2] !== date || !st[p[1]]) continue;
    const o = st[p[1]], f = p[3];
    if ((f === 'stepper' && +v >= 10) || (f === 'pause' && v === true) || (f === 'skip' && v)) o.train = true;
    else if (f === 'food' && v === true) o.food = true;
    else if (f === 'steps' && +v > 0) o.steps = true;
    else if (f === 'rc' && v) o.rc = true;
  }
  return new Set(['p1', 'p2'].filter(p => !(starts[p] && starts[p] > date) && !st[p].rc && !(st[p].train && st[p].food && st[p].steps)));
}
const dayBefore = d => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - 1); return ymd(x); };

/* 'ok' | 'gone' (подписки больше нет) | 'retry: …' (временно: 429, 5xx, сеть — попробуем на следующем тике) | 'error: …' (насовсем) */
async function send(sub, payload) {
  try { await webpush().sendNotification(sub, JSON.stringify(payload), { TTL: 3 * 3600, urgency: 'high' }); return 'ok'; }
  catch (e) {
    const code = e && e.statusCode;
    if (code === 404 || code === 410) return 'gone';
    if (!code || code === 429 || code >= 500) return 'retry: ' + (code || (e && e.message));
    return 'error: ' + code;
  }
}

/* Отметить отправленные напоминания. Пока шла рассылка, телефон мог выключить напоминания (записи нет — не воскрешаем)
   или сменить «кому» и часовой пояс (меняем только meta.sent, остальное берём свежим из базы). */
function markSent(db, id, marks) {
  return db.kvUpdate('push/' + id, cur => (cur && cur.meta && typeof cur.meta === 'object' ? { ...cur, meta: { ...cur.meta, sent: { ...cur.meta.sent, ...marks } } } : undefined));
}

const REM_KEYS = ['main', 'backup', 'weekend', 'checkin', 'recap'];
/* Таймер: разослать подошедшие напоминания — по пространствам */
async function remind(db, nowMs = Date.now()) {
  if (new Date(nowMs).getUTCMinutes() < 10) { try { await db.kvPurge('rl/'); await db.kvPurge('inv/'); } catch (e) { console.warn('purge:', e && e.message); } }
  const subs = (await db.kvList('push/')).map(x => ({ id: x.k.slice(5), sub: x.v.sub, meta: x.v.meta || {}, space: x.v.space })).filter(s => s.sub && s.space);
  if (!subs.length) return { subs: 0, sent: 0 };
  const bySpace = new Map();
  for (const s of subs) { if (!bySpace.has(s.space)) bySpace.set(s.space, []); bySpace.get(s.space).push(s); }
  let sentN = 0, later = 0, failed = 0;
  for (const [space, list] of bySpace) {
    let vals = null, done = null;
    const pend = {};
    for (const s of list) {
      try {
        vals = vals || await db.values(space, REM_KEYS.map(k => 'hh/reminders/' + k).concat(['pf/p1/name', 'pf/p2/name', 'pf/p1/start', 'pf/p2/start']));
        const rem = Object.fromEntries(REM_KEYS.map(k => [k, vals['hh/reminders/' + k]]));
        const name = pid => vals[`pf/${pid}/name`] || (pid === 'p1' ? 'Он' : 'Она');
        const { types } = dueTypes(s.meta, rem, nowMs);
        if (!types.length) continue;
        const pids = (Array.isArray(s.meta.pids) && s.meta.pids.length ? s.meta.pids : ['p1', 'p2']).filter(p => p === 'p1' || p === 'p2');
        /* что отправить: «Итог вчера» — отдельно; из остальных — одно (о тренировке — только тем, кто ещё не занимался) */
        const jobs = [], rc = types.find(x => x.recap), rest = types.filter(x => !x.recap);
        if (rc) {
          const y = dayBefore(rc.day);
          pend[y] = pend[y] || await recapWho(db, space, nowMs, y, { p1: vals['pf/p1/start'], p2: vals['pf/p2/start'] });
          const who = pids.filter(p => pend[y].has(p));
          jobs.push({ T: who.length ? rc : null, who, types: [rc] });
        }
        if (rest.length) {
          let T = rest[0], who = pids;
          const need = rest.find(x => x.need);
          if (need) {
            done = done || await doneSet(db, space, nowMs);
            who = pids.filter(p => !done.has(`${p}|${need.day}`));
            T = who.length ? need : (rest.find(x => !x.need) || null);   // все позанимались (или болеют) — о тренировке не напоминаем
          }
          jobs.push({ T, who, types: rest });
        }
        const marks = {};
        let gone = false;
        for (const j of jobs) {
          let res = 'skip';
          if (j.T) { res = await send(s.sub, { title: j.T.title, body: j.T.body(j.who.map(name).join(' и ') || 'Привет'), url: j.T.url, tag: 'lc-' + j.T.id }); if (res === 'ok') sentN++; }
          if (res === 'gone') { gone = true; break; }
          if (res.startsWith('retry')) { later++; console.warn('push later:', s.id.slice(0, 8), res); continue; }   // временный сбой — не отмечаем, повторим на следующем тике
          for (const x of j.types) marks[x.id] = x.date;     // отправлено или осознанно пропущено — каждое не больше раза в день
        }
        if (gone) { await db.kvDel('push/' + s.id); continue; }
        if (Object.keys(marks).length) await markSent(db, s.id, marks);
      } catch (e) { failed++; console.error('remind sub failed:', String(s.id).slice(0, 8), e && e.stack || e); }
    }
  }
  return { subs: subs.length, sent: sentN, later, failed };
}

/* Запросы от приложения: ключ, подписка, отписка, проверка. space — пространство вошедшего аккаунта. */
async function api(db, space, body) {
  const op = body && body.op;
  if (op === 'key') return { key: process.env.VAPID_PUBLIC || null };
  const sub = body && body.sub, endpoint = (sub && sub.endpoint) || (body && body.endpoint);
  if (!endpoint || typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || endpoint.length > 1000) return { error: 'endpoint' };
  const id = idOf(endpoint), cur = await db.kvGet('push/' + id), mine = cur && cur.space === space ? cur : null;
  if (op === 'sub') {
    if (!sub || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) return { error: 'sub' };
    const pids = (Array.isArray(body.pids) ? body.pids : []).filter(p => p === 'p1' || p === 'p2');
    const tz = Math.max(-840, Math.min(840, Math.round(Number(body.tz) || 0)));
    const meta = { ...(mine ? mine.meta : {}), pids: pids.length ? pids : ['p1', 'p2'], tz, created: (mine && mine.meta.created) || Date.now() };
    await db.kvUpdate('push/' + id, () => ({ sub: { endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) } }, meta, space }));
    return { ok: true, pids: meta.pids };
  }
  /* отписаться может тот, у кого эта подписка (адрес знает только браузер) — даже если она осталась от прошлого аккаунта */
  if (op === 'unsub') { if (cur) await db.kvDel('push/' + id); return { ok: true }; }
  if (op === 'status') return { on: !!mine, pids: mine ? mine.meta.pids : [] };
  if (op === 'test') {
    if (!mine) return { error: 'not subscribed' };
    const res = await send(mine.sub, { title: '🔔 Проверка', body: 'Так будут приходить напоминания Ленивого тренера.', url: './', tag: 'lc-test' });
    if (res === 'gone') await db.kvDel('push/' + id);
    return { ok: res === 'ok', res };
  }
  return { error: 'op' };
}

const isTimer = event => !!(event && Array.isArray(event.messages) && event.messages.some(m => m && m.event_metadata && /Timer/i.test(String(m.event_metadata.event_type || ''))));

module.exports = { remind, api, isTimer, dueTypes, local, TYPES, _q: { doneSet, recapWho, dayBefore } };
