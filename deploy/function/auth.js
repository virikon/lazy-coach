/* Ленивый тренер — аккаунты: вход, регистрация, приглашения, смена пароля, удаление.
   Аккаунт — логин и пароль (хеш scrypt, сам пароль не хранится). Каждый аккаунт живёт в пространстве (space):
   своё у одиночки, общее у пары (до двух аккаунтов; пара может пользоваться и одним аккаунтом на двоих).
   Записи в kv (см. store.js / store-file.js):
     user/<логин>  { login, space, pw: {alg, salt, hash}, ver, created, by?, legacy? }
     space/<id>    { created, members: [логины] }
     inv/<код>     { kind: 'partner' | 'friend', space?, by, exp } — одноразовое приглашение на 7 дней
     rl/<ключ>     { n, exp } — счётчики попыток: вход, регистрация, приглашения
   Сессия — подписанная cookie lc_auth = v2.<логин>.<версия>.<подпись>. Версия растёт при смене пароля:
   старые cookie на других телефонах перестают подходить.
   Регистрация (LC_SIGNUP): open — кто угодно; invite (по умолчанию) — только по ссылке-приглашению; off — только партнёр
   в уже существующую пару. Самый первый аккаунт на пустом сервере можно создать всегда.
   Старый вход (одна пара до регистрации): LC_LOGIN + LC_SALT + LC_PASS_SHA256 и cookie v1 → пространство main. */
'use strict';
const crypto = require('crypto');
const { LEGACY_SPACE } = require('./common');

const COOKIE = 'lc_auth';
const YEAR = 365 * 24 * 3600;
const MIN = 60e3, HOUR = 3600e3, DAY = 24 * HOUR;
const LOGIN_RE = /^[a-z0-9][a-z0-9_-]{2,31}$/;
const CODE_RE = /^[A-Za-z0-9_-]{8,40}$/;
const RESERVED = new Set(['admin', 'root', 'main', 'system', 'support', 'lazycoach', 'api', 'login', 'logout', 'signup', 'join', 'privacy', 'test']);
const env = k => process.env[k] || '';
const signupMode = () => { const m = env('LC_SIGNUP'); return ['off', 'invite', 'open'].includes(m) ? m : 'invite'; };
const norm = s => String(s == null ? '' : s).trim().toLowerCase();
const legacyLogin = () => norm(env('LC_LOGIN'));
const newId = n => crypto.randomBytes(n).toString('base64url');
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const sign = v => crypto.createHmac('sha256', env('LC_SECRET')).update(v).digest('hex');

const MSG = {
  bad: 'Неверный логин или пароль',
  locked: 'Слишком много попыток. Подожди 15 минут и попробуй снова',
  login: 'Логин: 3–32 знака — латинские буквы, цифры, «_» и «-», начинается с буквы или цифры',
  short: 'Пароль — не короче 8 знаков',
  repeat: 'Пароли не совпадают',
  consent: 'Нужно согласие на хранение данных',
  taken: 'Такой логин уже занят — придумай другой',
  closed: 'Регистрация — только по приглашению. Попроси ссылку у тех, кто уже пользуется',
  invite: 'Приглашение не действует: ссылка устарела или уже использована. Попроси новую',
  full: 'В этом общем дневнике уже двое',
  limit: 'Слишком много попыток. Попробуй через час',
  gone: 'Аккаунт не найден'
};

/* ---------- пароли ---------- */
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const scrypt = (pw, salt) => new Promise((res, rej) => crypto.scrypt(String(pw), salt, 32, SCRYPT, (e, k) => (e ? rej(e) : res(k.toString('hex')))));
async function makePw(pw) { const salt = crypto.randomBytes(16).toString('hex'); return { alg: 'scrypt', salt, hash: await scrypt(pw, salt) }; }
async function checkPw(rec, pw) {
  if (!rec || typeof pw !== 'string') return false;
  if (rec.alg === 'scrypt') return safeEq(await scrypt(pw, rec.salt), rec.hash);
  if (rec.alg === 'sha256') return safeEq(crypto.createHash('sha256').update(String(rec.salt) + pw, 'utf8').digest('hex'), rec.hash);   // старый вход
  return false;
}
const DUMMY = { alg: 'scrypt', salt: '00', hash: '00' };   // для несуществующего логина — та же задержка, что для настоящего

/* ---------- сессия ---------- */
function cookieValue(user) { const v = `v2.${user.login}.${user.ver || 0}`; return `${v}.${sign(v)}`; }
function setCookie(value, secure) { return `${COOKIE}=${encodeURIComponent(value)}; Max-Age=${value ? YEAR : 0}; Path=/; HttpOnly;${secure ? ' Secure;' : ''} SameSite=Lax`; }
/* Сессия из значений cookie lc_auth — только проверка подписи, без базы (так раздаются файлы приложения).
   Подходит любая из присланных: чужая подброшенная cookie (другой Path, идёт первой) не ломает вход. */
function sessionOf(values) {
  if (!env('LC_SECRET')) return null;
  for (const raw of values) {
    const p = String(raw).split('.');
    if (p[0] === 'v2' && p.length === 4 && LOGIN_RE.test(p[1]) && /^\d{1,9}$/.test(p[2]) && safeEq(p[3], sign(`v2.${p[1]}.${p[2]}`))) return { login: p[1], ver: +p[2] };
    if (p[0] === 'v1' && env('LC_LOGIN') && safeEq(raw, `v1.${env('LC_LOGIN')}.${sign('v1.' + env('LC_LOGIN'))}`)) return { login: legacyLogin(), ver: 0, v1: true };
  }
  return null;
}
/* Аккаунт по сессии — с проверкой в базе: не удалён ли, не сменился ли пароль */
async function userOf(db, sess) {
  if (!sess) return null;
  let u = await db.kvGet('user/' + sess.login);
  if (!u && sess.v1) u = await ensureLegacy(db);
  return u && (u.ver || 0) === sess.ver ? u : null;
}
/* Старый вход пары становится обычным аккаунтом в пространстве main (один раз; удалённый не воскресает) */
async function ensureLegacy(db) {
  const L = legacyLogin();
  if (!L || !env('LC_PASS_SHA256') || await db.kvGet('sys/legacy-gone')) return null;
  const now = Date.now();
  const r = await db.kvUpdate('user/' + L, cur => (cur ? undefined : { login: L, space: LEGACY_SPACE, pw: { alg: 'sha256', salt: env('LC_SALT'), hash: env('LC_PASS_SHA256') }, ver: 0, created: now, legacy: true }));
  await db.kvUpdate('space/' + LEGACY_SPACE, cur => (!cur ? { created: now, members: [L] } : (cur.members || []).includes(L) ? undefined : { ...cur, members: (cur.members || []).concat(L) }));
  return r.v;
}

/* ---------- счётчики попыток ---------- */
async function over(db, key, max) { const x = await db.kvGet('rl/' + key); return !!x && x.n >= max; }
async function bump(db, key, win) { const now = Date.now(); await db.kvUpdate('rl/' + key, cur => ({ n: (cur ? cur.n : 0) + 1, exp: cur ? cur.exp : now + win })); }

/* ---------- вход ---------- */
async function login(db, ip, loginRaw, pw) {
  const L = norm(loginRaw).slice(0, 64);
  pw = String(pw == null ? '' : pw).slice(0, 200);
  if (await over(db, 'login/' + L, 8) || await over(db, 'ip/' + ip, 60)) return { error: 'locked' };
  let u = L ? await db.kvGet('user/' + L) : null;
  if (!u && L && L === legacyLogin()) u = await ensureLegacy(db);
  const ok = await checkPw(u ? u.pw : DUMMY, pw);
  if (!u || !ok) { await bump(db, 'login/' + L, 15 * MIN); await bump(db, 'ip/' + ip, HOUR); return { error: 'bad' }; }
  await db.kvDel('rl/login/' + L);
  if (u.pw.alg !== 'scrypt') {          // старый хеш — переводим на scrypt (версия та же: cookie на телефонах остаются)
    const pw2 = await makePw(pw);
    const r = await db.kvUpdate('user/' + L, cur => (cur ? { ...cur, pw: pw2 } : undefined));
    if (r.v) u = r.v;
  }
  return { user: u };
}

/* ---------- регистрация ---------- */
async function noAccounts(db) { return !legacyLogin() && !(await db.kvList('user/', 1)).length; }
/* Можно ли зарегистрироваться без приглашения (для ссылки «Создать аккаунт» на странице входа) */
async function canSignup(db) { return signupMode() === 'open' || await noAccounts(db); }
const dayCap = () => Math.max(1, Number(env('LC_SIGNUP_DAY')) || 50);

async function signup(db, ip, f) {
  const L = norm(f.login), pw = String(f.password == null ? '' : f.password), code = String(f.code || '').trim();
  if (!LOGIN_RE.test(L)) return { error: 'login' };
  if (pw.length < 8 || pw.length > 200) return { error: 'short' };
  if (pw !== String(f.password2 == null ? '' : f.password2)) return { error: 'repeat' };
  if (!f.consent) return { error: 'consent' };
  if (RESERVED.has(L) || L === legacyLogin()) return { error: 'taken' };
  if (await over(db, 'signup/' + ip, 10)) return { error: 'limit' };
  await bump(db, 'signup/' + ip, HOUR);
  let inv = null;
  if (code) { inv = CODE_RE.test(code) ? await db.kvGet('inv/' + code) : null; if (!inv) return { error: 'invite' }; }
  else if (signupMode() !== 'open' && !(await noAccounts(db))) return { error: 'closed' };
  if (inv && inv.kind === 'friend' && signupMode() === 'off') return { error: 'closed' };
  if (await over(db, 'signups-day', dayCap())) return { error: 'limit' };
  const now = Date.now(), partner = !!(inv && inv.kind === 'partner' && inv.space);
  const user = { login: L, space: partner ? inv.space : newId(9), pw: await makePw(pw), ver: 0, created: now, by: inv ? inv.by : null };
  const made = await db.kvUpdate('user/' + L, cur => (cur ? undefined : user));
  if (!made.wrote) return { error: 'taken' };
  const undo = () => db.kvDel('user/' + L);
  if (inv) {
    const used = await db.kvUpdate('inv/' + code, cur => (cur ? null : undefined));   // одноразовое: кто первый — того и приглашение
    if (!used.wrote) { await undo(); return { error: 'invite' }; }
  }
  if (partner) {
    const r = await db.kvUpdate('space/' + user.space, cur => {
      const m = (cur && cur.members) || [];
      return m.length >= 2 ? undefined : { ...(cur || { created: now }), members: m.concat(L) };
    });
    if (!r.wrote) { await undo(); return { error: 'full' }; }
  } else await db.kvUpdate('space/' + user.space, () => ({ created: now, members: [L] }));
  await bump(db, 'signups-day', DAY);
  return { user };
}

/* ---------- в приложении: аккаунт ---------- */
async function me(db, user) {
  const sp = await db.kvGet('space/' + user.space), members = sp && sp.members && sp.members.length ? sp.members : [user.login], m = signupMode();
  return { login: user.login, members, mode: m, canPartner: members.length < 2, canFriends: m !== 'off', legacy: !!user.legacy };
}
async function invite(db, user, kind) {
  kind = kind === 'friend' ? 'friend' : 'partner';
  if (kind === 'friend' && signupMode() === 'off') return { error: 'closed' };
  if (kind === 'partner') { const sp = await db.kvGet('space/' + user.space); if (sp && (sp.members || []).length >= 2) return { error: 'full' }; }
  if (await over(db, 'invite/' + user.login, 20)) return { error: 'limit' };
  await bump(db, 'invite/' + user.login, DAY);
  const code = newId(9), exp = Date.now() + 7 * DAY;
  await db.kvUpdate('inv/' + code, () => ({ kind, space: kind === 'partner' ? user.space : null, by: user.login, exp }));
  return { code, kind, exp };
}
async function checkOwn(db, user, pw) {
  if (await over(db, 'login/' + user.login, 8)) return 'locked';
  if (await checkPw(user.pw, String(pw == null ? '' : pw))) return null;
  await bump(db, 'login/' + user.login, 15 * MIN);
  return 'bad';
}
async function changePassword(db, user, oldPw, newPw) {
  const e = await checkOwn(db, user, oldPw); if (e) return { error: e === 'bad' ? 'oldpw' : e };
  newPw = String(newPw == null ? '' : newPw);
  if (newPw.length < 8 || newPw.length > 200) return { error: 'short' };
  const pw = await makePw(newPw);
  const r = await db.kvUpdate('user/' + user.login, cur => (cur ? { ...cur, pw, ver: (cur.ver || 0) + 1 } : undefined));
  return r.wrote ? { user: r.v } : { error: 'gone' };
}
/* Удалить аккаунт. Последний в пространстве — удаляются и все данные пространства, подписки и приглашения в него. */
async function deleteAccount(db, user, pw) {
  const e = await checkOwn(db, user, pw); if (e) return { error: e === 'bad' ? 'oldpw' : e };
  await db.kvDel('user/' + user.login);
  if (user.legacy) await db.kvUpdate('sys/legacy-gone', () => ({ at: Date.now() }));
  const r = await db.kvUpdate('space/' + user.space, cur => { const m = ((cur && cur.members) || []).filter(x => x !== user.login); return m.length ? { ...cur, members: m } : null; });
  if (!r.v) {
    await db.dropSpace(user.space);
    for (const x of await db.kvList('push/')) if (x.v && x.v.space === user.space) await db.kvDel(x.k);
    for (const x of await db.kvList('inv/')) if (x.v && x.v.space === user.space) await db.kvDel(x.k);
  }
  return { ok: true, dropped: !r.v };
}
MSG.oldpw = 'Неверный пароль';

/* Забытый пароль: почты у сервера нет, сбрасывает владелец (tools/reset-password.js). Временный пароль, другие телефоны выходят. */
async function resetPassword(db, loginRaw) {
  const L = norm(loginRaw);
  if (L && L === legacyLogin()) await ensureLegacy(db);
  const temp = newId(9), pw = await makePw(temp);
  const r = await db.kvUpdate('user/' + L, cur => (cur ? { ...cur, pw, ver: (cur.ver || 0) + 1 } : undefined));
  if (!r.wrote) return { error: 'gone' };
  await db.kvDel('rl/login/' + L);
  return { login: L, password: temp };
}

module.exports = { COOKIE, CODE_RE, MSG, signupMode, sessionOf, userOf, cookieValue, setCookie, login, signup, canSignup, noAccounts, me, invite, changePassword, deleteAccount, resetPassword };
