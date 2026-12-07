#!/usr/bin/env node
/* Ленивый тренер — проверка сервера: вход, регистрация, приглашения, изоляция пространств, синхронизация, старый вход, CSRF.
     node tools/test-server.js            — на файловом хранилище во временной папке (без интернета и облака)
     node tools/test-server.js --ydb      — на YDB: YDB_CONNECTION_STRING + YDB_ACCESS_TOKEN_CREDENTIALS (ТОЛЬКО тестовая база!)
   Ничего не печатает, кроме итогов; при ошибке — код выхода 1. */
'use strict';
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const YDB = process.argv.includes('--ydb');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-test-'));
if (!YDB) process.env.LC_STORE = 'file:' + path.join(tmp, 'db.json');
else delete process.env.LC_STORE;
process.env.LC_SECRET = 'test-secret';
process.env.LC_SIGNUP = 'invite';
process.env.LC_SITE = path.resolve(__dirname, '..');
for (const k of ['LC_LOGIN', 'LC_SALT', 'LC_PASS_SHA256', 'LC_SPACE_MB', 'VAPID_PUBLIC', 'VAPID_PRIVATE']) delete process.env[k];
const { handler } = require('../deploy/function/index.js');
const { getDb } = require('../deploy/function/db.js');

const RUN = crypto.randomBytes(3).toString('hex');   // на YDB логины уникальны для каждого прогона
const L = name => (YDB ? `${name}-${RUN}` : name);
let ip = 0;
async function call(method, p, o = {}) {
  const headers = Object.assign({ host: 'test.local', 'sec-fetch-site': 'same-origin' }, o.headers || {});
  if (o.cookie) headers.cookie = 'lc_auth=' + encodeURIComponent(o.cookie);
  let body = '';
  if (o.form) { body = new URLSearchParams(o.form).toString(); headers['content-type'] = 'application/x-www-form-urlencoded'; }
  if (o.json) { body = JSON.stringify(o.json); headers['content-type'] = 'application/json'; }
  const r = await handler({ httpMethod: method, url: p, path: p, headers, body, isBase64Encoded: false, requestContext: { identity: { sourceIp: o.ip || '10.0.0.' + (++ip % 250) } } }, {});
  const sc = (r.headers || {})['Set-Cookie'] || '';
  const m = /lc_auth=([^;]*)/.exec(sc);
  let data = null; try { data = JSON.parse(r.body); } catch (e) { /* html */ }
  return { status: r.statusCode, body: r.body || '', json: data, cookie: m ? decodeURIComponent(m[1]) : null, headers: r.headers || {} };
}
const api = (p, cookie, json) => call('POST', '/api/' + p, { cookie, json });
let n = 0;
function ok(cond, what) { n++; if (!cond) throw new Error('НЕ ПРОШЛО: ' + what); }

(async () => {
  const pw = 'secret-pass-1';
  const signup = (login, code, extra = {}) => call('POST', '/signup', { form: Object.assign({ login, password: pw, password2: pw, consent: '1', code: code || '' }, extra) });

  /* --- первый аккаунт и закрытая регистрация --- */
  let r = await call('GET', '/');
  if (!YDB) { ok(r.status === 401 && /Создать/.test(r.body), 'пустой сервер: на входе ссылка «Создать»'); r = await call('GET', '/signup'); ok(r.status === 200 && /Первый аккаунт/.test(r.body), 'первый аккаунт'); }
  const anna = L('anna');
  r = await signup(anna, '', YDB ? {} : {});
  let A;
  if (YDB && r.status !== 302) {      // в тестовой базе уже есть аккаунты — первого создадим через открытую регистрацию
    process.env.LC_SIGNUP = 'open'; r = await signup(anna); process.env.LC_SIGNUP = 'invite';
  }
  ok(r.status === 302 && r.cookie, 'регистрация первого аккаунта'); A = r.cookie;
  r = await call('GET', '/', { cookie: A });
  ok(r.status === 200 && r.body.includes('name="lc-server"'), 'приложение после входа, с отметкой сервера');
  r = await call('GET', '/signup'); ok(r.status === 403, 'дальше — только по приглашению');
  r = await signup(L('bob')); ok(r.status === 403 || r.status === 400, 'без приглашения не зарегистрироваться');
  r = await signup('Bad Login!', '', {}); ok(r.status !== 302, 'кривой логин не принят');

  /* --- вход и перебор --- */
  r = await call('POST', '/login', { form: { login: anna.toUpperCase(), password: pw } }); ok(r.status === 302 && r.cookie, 'вход (логин без учёта регистра)');
  r = await call('POST', '/login', { form: { login: anna, password: 'wrong' } }); ok(r.status === 401 && /Неверный/.test(r.body), 'неверный пароль');
  const nobody = L('nobody');
  for (let i = 0; i < 8; i++) await call('POST', '/login', { form: { login: nobody, password: 'x' + i } });
  r = await call('POST', '/login', { form: { login: nobody, password: 'x' } }); ok(/Слишком много попыток/.test(r.body), 'после 8 попыток — пауза');
  r = await call('POST', '/login', { form: { login: anna, password: pw }, headers: { 'sec-fetch-site': 'cross-site' } }); ok(r.status === 403, 'CSRF: вход с чужого сайта запрещён');
  r = await call('POST', '/api/sync', { json: { cursor: 0 } }); ok(r.status === 401, 'api без входа — 401');

  /* --- аккаунт и приглашение партнёра --- */
  r = await api('account', A, { op: 'me' }); ok(r.status === 200 && r.json.login === anna && r.json.members.length === 1 && r.json.canPartner, 'me: одна, можно позвать партнёра');
  r = await api('account', A, { op: 'invite', kind: 'partner' }); ok(r.status === 200 && /^join\//.test(r.json.url), 'приглашение партнёра');
  const code = r.json.code;
  r = await call('GET', '/join/' + code); ok(r.status === 200 && r.body.includes('Общий дневник с ' + anna), 'страница приглашения');
  const boris = L('boris');
  r = await signup(boris, code); ok(r.status === 302 && r.cookie, 'партнёр зарегистрировался по приглашению'); let B = r.cookie;
  r = await signup(L('boris2'), code); ok(r.status === 404, 'приглашение одноразовое');
  r = await api('account', B, { op: 'me' }); ok(r.json.members.length === 2 && r.json.members.includes(anna) && !r.json.canPartner, 'у пары два участника');
  r = await api('account', A, { op: 'invite', kind: 'partner' }); ok(r.status === 400 && r.json.error === 'full', 'третьего в пару не позвать');

  /* --- синхронизация внутри пары и изоляция --- */
  const now = Date.now();
  r = await api('sync', A, { cursor: 0, units: [{ k: 'hh/test', v: '"от Анны"', t: now }, { k: 'pf/p1/name', v: '"Анна"', t: now }] });
  ok(r.status === 200 && r.json.accepted === 2 && r.json.space, 'синхронизация: принято'); const spaceA = r.json.space;
  r = await api('sync', B, { cursor: 0, units: [] }); ok(r.json.units.some(u => u.k === 'hh/test' && u.v === '"от Анны"'), 'партнёр видит данные');
  r = await api('account', A, { op: 'invite', kind: 'friend' }); ok(r.status === 200, 'приглашение друга'); const fcode = r.json.code;
  r = await signup(L('vera'), fcode); ok(r.status === 302, 'друг зарегистрировался'); const V = r.cookie;
  r = await api('sync', V, { cursor: 0, units: [] }); ok(r.status === 200 && r.json.units.length === 0 && r.json.space !== spaceA, 'у друга своё пустое пространство');
  r = await api('sync', V, { cursor: 0, space: spaceA, units: [{ k: 'hh/test', v: '"взлом"', t: now + 5 }] }); ok(r.status === 409, 'чужие данные с телефона не смешиваются (409)');
  r = await api('sync', A, { cursor: 0, units: [] }); ok(r.json.units.find(u => u.k === 'hh/test').v === '"от Анны"', 'данные пары не тронуты');
  r = await api('sync', A, { cursor: 0, units: [{ k: 'hh/test', v: '"старое"', t: now - 1000 }] }); ok(r.json.rejected === 1 && r.json.units.find(u => u.k === 'hh/test').v === '"от Анны"', 'старая версия отклонена, сервер вернул свою');

  /* --- смена пароля, удаление --- */
  r = await api('account', B, { op: 'password', old: 'wrong', new: 'new-pass-22' }); ok(r.status === 400 && r.json.error === 'oldpw', 'смена пароля: старый неверен');
  r = await api('account', B, { op: 'password', old: pw, new: 'new-pass-22' }); ok(r.status === 200 && r.cookie, 'пароль сменён'); let B2 = r.cookie;
  r = await api('account', B, { op: 'me' }); ok(r.status === 401, 'старая cookie после смены пароля не действует');
  r = await api('account', B2, { op: 'me' }); ok(r.status === 200, 'новая cookie действует');
  r = await call('POST', '/login', { form: { login: boris, password: 'new-pass-22' } }); ok(r.status === 302, 'вход с новым паролем');
  /* забытый пароль — сбрасывает владелец сервера (tools/reset-password.js) */
  const rs = await require('../deploy/function/auth.js').resetPassword(await getDb(process.env.YDB_ACCESS_TOKEN_CREDENTIALS), boris.toUpperCase());
  ok(rs.password && rs.login === boris, 'сброс пароля: временный пароль');
  r = await api('account', B2, { op: 'me' }); ok(r.status === 401, 'после сброса другие телефоны вышли');
  r = await call('POST', '/login', { form: { login: boris, password: rs.password } }); ok(r.status === 302 && r.cookie, 'вход с временным паролем');
  r = await api('account', r.cookie, { op: 'password', old: rs.password, new: 'new-pass-22' }); ok(r.status === 200 && r.cookie, 'временный пароль сменён на свой'); B2 = r.cookie;
  ok((await require('../deploy/function/auth.js').resetPassword(await getDb(process.env.YDB_ACCESS_TOKEN_CREDENTIALS), 'no-such-user')).error === 'gone', 'сброс: нет такого аккаунта');
  r = await api('account', B2, { op: 'delete', password: 'wrong' }); ok(r.status === 400, 'удаление: нужен пароль');
  r = await api('account', B2, { op: 'delete', password: 'new-pass-22' }); ok(r.status === 200 && r.json.dropped === false, 'партнёр удалил аккаунт — данные пары остались');
  r = await api('account', A, { op: 'me' }); ok(r.json.members.length === 1, 'в паре снова один');
  r = await api('sync', A, { cursor: 0, units: [] }); ok(r.json.units.length >= 2, 'данные на месте');
  r = await api('account', A, { op: 'delete', password: pw }); ok(r.status === 200 && r.json.dropped === true, 'последний удалил аккаунт — данные удалены');
  const db = await getDb(process.env.YDB_ACCESS_TOKEN_CREDENTIALS);
  ok(!(await db.kvGet('space/' + spaceA)) && !Object.keys(await db.values(spaceA, ['hh/test', 'pf/p1/name'])).length, 'пространство и данные стёрты');
  r = await api('sync', A, { cursor: 0 }); ok(r.status === 401, 'удалённый аккаунт не входит');

  /* --- файлы: только приложение --- */
  r = await call('GET', '/js/core.js', { cookie: V }); ok(r.status === 200, 'файл приложения');
  for (const bad of ['/data/server.json', '/.git/config', '/deploy/function/auth.js', '/tools/serve.js', '/CLAUDE.md']) { r = await call('GET', bad, { cookie: V }); ok(r.status === 404, 'не отдаётся: ' + bad); }
  r = await call('GET', '/manifest.webmanifest'); ok(r.status === 200, 'манифест без входа');
  r = await call('GET', '/privacy'); ok(r.status === 200 && /Как хранятся данные/.test(r.body), 'страница о данных');

  /* --- лимит места --- */
  process.env.LC_SPACE_MB = '1';
  const big = 'x'.repeat(60000), units = Array.from({ length: 20 }, (_, i) => ({ k: 'ses/big' + i, v: JSON.stringify(big), t: now }));
  r = await api('sync', V, { cursor: 0, units }); ok(r.json.full && r.json.dropped.length > 0 && r.json.accepted > 0, 'сверх лимита — не принято, телефон узнаёт');
  r = await api('sync', V, { cursor: 0, units: [{ k: 'ses/big0', d: true, t: now + 10 }] }); ok(r.json.accepted === 1, 'удалять можно и при полном лимите');
  delete process.env.LC_SPACE_MB;

  /* --- напоминания: подписка в своём пространстве --- */
  const ep = 'https://push.example/' + RUN;
  r = await api('push', V, { op: 'sub', sub: { endpoint: ep, keys: { p256dh: 'k', auth: 'a' } }, pids: ['p1'], tz: -180 }); ok(r.json.ok, 'подписка на напоминания');
  r = await api('push', V, { op: 'status', endpoint: ep }); ok(r.json.on, 'подписка видна');

  /* --- «Итог вчера»: кому утром напомнить (то же правило, что recapPending в приложении) --- */
  {
    const { _q, dueTypes } = require('../deploy/function/push.js');
    const y = '2026-12-06', U = (k, v) => ({ k, v: JSON.stringify(v), t: Date.now() });
    r = await api('sync', V, { cursor: 0, units: [U(`ses/rc-${RUN}`, { id: 'rc-' + RUN, pid: 'p1', date: y, kind: 'short' }), U(`dy/p1/${y}/food/f1`, true), U(`dy/p1/${y}/steps`, 5000), U(`dy/p2/${y}/steps`, 3000), U(`dy/p2/${y}/food/f1`, true)] });
    const sp = r.json.space;
    let w = await _q.recapWho(db, sp, Date.now(), y); ok(!w.has('p1') && w.has('p2'), 'итог вчера: у первого всё отмечено, у второго нет тренировки');
    await api('sync', V, { cursor: 0, units: [U(`dy/p2/${y}/skip/r`, 'tired')] });
    w = await _q.recapWho(db, sp, Date.now(), y); ok(!w.has('p2'), 'итог вчера: причина пропуска закрывает тренировку');
    w = await _q.recapWho(db, sp, Date.now(), '2026-12-05', { p1: '2026-12-06' }); ok(!w.has('p1') && w.has('p2'), 'итог вчера: до старта профиля не напоминаем');
    ok(_q.dayBefore('2026-03-01') === '2026-02-28', 'вчера для 1 марта');
    const at9 = Date.UTC(2026, 11, 7, 6, 5);     // 09:05 по Москве (tz −180)
    ok(dueTypes({ tz: -180 }, {}, at9).types.some(x => x.id === 'recap'), 'итог вчера по умолчанию в 09:00');
    ok(!dueTypes({ tz: -180 }, { recap: 'off' }, at9).types.some(x => x.id === 'recap'), 'итог вчера выключается');
  }

  /* --- старый вход пары (до регистрации) --- */
  if (!YDB) {
    process.env.LC_LOGIN = 'Legacy'; process.env.LC_SALT = 'salt1';
    process.env.LC_PASS_SHA256 = crypto.createHash('sha256').update('salt1' + 'old-password').digest('hex');
    const v1 = 'v1.Legacy.' + crypto.createHmac('sha256', 'test-secret').update('v1.Legacy').digest('hex');
    r = await call('GET', '/', { cookie: v1 }); ok(r.status === 200, 'старая cookie открывает приложение');
    r = await api('account', v1, { op: 'me' }); ok(r.status === 200 && r.json.login === 'legacy' && r.json.legacy, 'старая cookie → аккаунт legacy');
    r = await api('sync', v1, { cursor: 0, units: [{ k: 'hh/a', v: '1', t: now }] }); ok(r.json.space === 'main', 'старые данные — в пространстве main');
    r = await call('POST', '/login', { form: { login: 'Legacy', password: 'old-password' } }); ok(r.status === 302, 'старый пароль подходит');
    ok((await db.kvGet('user/legacy')).pw.alg === 'scrypt', 'старый хеш переведён на scrypt');
    r = await api('account', v1, { op: 'me' }); ok(r.status === 200, 'старая cookie после этого действует');
    r = await signup('legacy', fcode); ok(r.status !== 302, 'логин старого входа не занять');
  }

  console.log(`Сервер (${YDB ? 'YDB' : 'файл'}): все ${n} проверок прошли`);
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(0);
})().catch(e => { console.error(e && e.message || e); console.error(e && e.stack); process.exit(1); });
