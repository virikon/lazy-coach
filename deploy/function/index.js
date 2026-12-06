/* Ленивый тренер — сервер: Yandex Cloud Function (или tools/serve.js на своём компьютере).
   Отдаёт файлы приложения только после входа; вход, регистрация и приглашения — auth.js, страницы — pages.js;
   данные — пространства в хранилище (db.js → store.js в облаке или store-file.js на своём сервере).
   Маршруты:
     GET  /, файлы приложения     — после входа; без входа — страница входа (кроме манифеста и иконок: их берёт Android при установке)
     POST /login, GET /logout     — вход и выход
     GET|POST /signup, GET /join/<код> — регистрация (свободная или по приглашению)
     GET  /privacy                — как хранятся данные
     POST /api/sync               — синхронизация данных пространства
     POST /api/push               — напоминания: ключ, подписка, проверка
     POST /api/account            — аккаунт: me, invite, password, delete
   Переменные: LC_SECRET (ключ подписи cookie), LC_SIGNUP (open | invite | off), LC_SPACE_MB, LC_SIGNUP_DAY, LC_CONTACT,
   YDB_CONNECTION_STRING или LC_STORE=file:<путь>, VAPID_PUBLIC/VAPID_PRIVATE/VAPID_SUBJECT; старый вход — LC_LOGIN, LC_SALT, LC_PASS_SHA256. */
'use strict';
const fs = require('fs');
const path = require('path');
const A = require('./auth');
const pages = require('./pages');
const push = require('./push');
const { getDb } = require('./db');

const ROOT = process.env.LC_SITE || path.join(__dirname, 'site');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.txt': 'text/plain; charset=utf-8'
};
const BINARY = new Set(['.png', '.ico']);
/* Только файлы приложения — на своём сервере ROOT указывает на папку проекта, где лежат и data/, и .git */
const SITE_FILE = /^(index\.html|manifest\.webmanifest|sw\.js|(css|js|icons)\/[A-Za-z0-9_-]+\.[a-z0-9]+)$/;
/* Без входа отдаём только манифест и иконки: Chrome грузит манифест без cookie, иначе PWA не ставится на Android */
const PUBLIC = /^(manifest\.webmanifest|icons\/[A-Za-z0-9_-]+\.(png|svg|ico))$/;
/* Отметка для приложения: «здесь есть сервер — синхронизируйся» (на GitHub Pages и с диска её нет — приложение работает само по себе) */
const SERVER_META = '<meta name="lc-server" content="1">';

const decode = s => { try { return decodeURIComponent(s); } catch (e) { return null; } };   // битый «%» — null, а не исключение
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* Заголовки от шлюза могут прийти в любом регистре (Cookie / cookie); все значения заголовка — из headers и multiValueHeaders */
function headerAll(event, name) {
  const want = name.toLowerCase(), out = [];
  for (const src of [event.headers, event.multiValueHeaders]) {
    if (!src || typeof src !== 'object') continue;
    for (const k of Object.keys(src)) if (k.toLowerCase() === want) for (const v of [].concat(src[k])) if (v != null && v !== '') out.push(String(v));
  }
  return out;
}
const header = (event, name) => headerAll(event, name)[0] || '';
function authCookies(event) {
  const out = [];
  for (const raw of headerAll(event, 'cookie')) for (const c of raw.split(';')) {
    const part = c.trim();
    if (!part.startsWith(A.COOKIE + '=')) continue;
    const v = decode(part.slice(A.COOKIE.length + 1));
    if (v) out.push(v);
  }
  return out;
}
const proto = event => (header(event, 'x-forwarded-proto').split(',')[0].trim().toLowerCase() === 'http' ? 'http' : 'https');
function clientIp(event) {
  const rc = event.requestContext || {}, id = rc.identity || {};
  return String(id.sourceIp || header(event, 'x-forwarded-for').split(',')[0] || 'unknown').trim().slice(0, 64);
}
/* Защита от CSRF для POST: браузер сам ставит Sec-Fetch-Site (подделать из страницы нельзя) — если он есть, решает он;
   у старых браузеров без него — Origin против своего адреса. Нет обоих (скрипты, очень старые браузеры) — пропускаем. */
function sameOrigin(event) {
  const site = header(event, 'sec-fetch-site').trim().toLowerCase();
  if (site) return site === 'same-origin' || site === 'none';
  const origin = header(event, 'origin').trim().toLowerCase();
  if (!origin) return true;
  const host = header(event, 'host').trim().toLowerCase();
  return !!host && origin === proto(event) + '://' + host;
}

/* Referrer-Policy: same-origin, а не no-referrer — при no-referrer браузер шлёт в POST формы «Origin: null»,
   и старый браузер без Sec-Fetch-Site не смог бы войти. Наружу адрес по-прежнему не уходит. */
const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' };
const reply = (statusCode, body, headers = {}, isBase64Encoded = false) => ({ statusCode, headers: Object.assign({}, SEC, headers), body, isBase64Encoded });
const json = (statusCode, obj, headers = {}) => reply(statusCode, JSON.stringify(obj), Object.assign({ 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' }, headers));
const html = (statusCode, body, headers = {}) => reply(statusCode, body, Object.assign({ 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' }, headers));
const redirect = (to, cookie) => reply(302, '', Object.assign({ Location: to, 'Cache-Control': 'no-store' }, cookie ? { 'Set-Cookie': cookie } : {}));

/* Путь запроса без ведущего «/»; null — битая %-последовательность (ответим 400) */
function requestPath(event) {
  let p = (event.params && event.params.path) || (event.pathParams && event.pathParams.path) || '';
  if (!p) p = String(event.url || event.path || '/').split('?')[0];
  if (p.includes('{')) p = '';
  const d = decode(p);
  return d == null ? null : d.replace(/^\/+/, '');
}
function bodyText(event) {
  const b = event.body || '';
  return event.isBase64Encoded ? Buffer.from(b, 'base64').toString('utf8') : b;
}
async function canSignupSafe(db) { try { return await A.canSignup(db); } catch (e) { return A.signupMode() === 'open'; } }

module.exports.handler = async function handler(event, context) {
  const iam = context && context.token && context.token.access_token;     // IAM-токен служебного аккаунта функции (для YDB)

  /* Таймер в облаке (раз в 10 минут): разослать напоминания */
  if (push.isTimer(event)) {
    try { const r = await push.remind(await getDb(iam)); console.log('remind:', JSON.stringify(r)); return { statusCode: 200, body: JSON.stringify(r) }; }
    catch (e) { console.error('remind failed:', e && e.stack || e); return { statusCode: 500, body: 'remind failed' }; }
  }

  const method = String(event.httpMethod || 'GET').toUpperCase();
  const p = requestPath(event);
  if (p == null) return reply(400, 'Bad request', { 'Content-Type': TYPES['.txt'] });
  const secure = proto(event) === 'https';

  /* CSRF: любой запрос, меняющий данные (вход, регистрация, api), — только со своей страницы */
  if (method !== 'GET' && method !== 'HEAD' && !sameOrigin(event)) {
    return p.startsWith('api/') ? json(403, { error: 'origin' }) : reply(403, 'Forbidden', { 'Content-Type': TYPES['.txt'], 'Cache-Control': 'no-store' });
  }

  try {
    if (p.startsWith('api/')) return await api(event, p, method, iam, secure);

    if (p === 'login' && method === 'POST') {
      const f = new URLSearchParams(bodyText(event)), db = await getDb(iam);
      const r = await A.login(db, clientIp(event), f.get('login'), f.get('password'));
      if (r.user) return redirect('./', A.setCookie(A.cookieValue(r.user), secure));
      await sleep(300);
      return html(401, pages.login({ error: A.MSG[r.error], login: f.get('login'), signup: await canSignupSafe(db) }));
    }
    if (p === 'login') return redirect('./');
    if (p === 'logout') return redirect('./', A.setCookie('', secure));
    if (p === 'privacy') return html(200, pages.privacy());

    if (p === 'signup' || p.startsWith('join/')) {
      const f = method === 'POST' ? new URLSearchParams(bodyText(event)) : null;
      const code = p.startsWith('join/') ? p.slice(5) : f ? String(f.get('code') || '') : '';
      if (code && !A.CODE_RE.test(code)) return html(404, pages.msg('Приглашение не действует', A.MSG.invite));
      const db = await getDb(iam), inv = code ? await db.kvGet('inv/' + code) : null;
      if (code && !inv) return html(404, pages.msg('Приглашение не действует', 'Ссылка устарела или уже использована. Попроси новую — она действует 7 дней и только один раз.'));
      const first = !inv && await A.noAccounts(db);
      if (!inv && !first && A.signupMode() !== 'open') return html(403, pages.login({ error: A.MSG.closed, signup: false }));
      const sess = A.sessionOf(authCookies(event)), already = sess ? sess.login : '';
      if (method !== 'POST') return html(200, pages.signup({ invite: inv, code, first, already }));
      const r = await A.signup(db, clientIp(event), { login: f.get('login'), password: f.get('password'), password2: f.get('password2'), consent: !!f.get('consent'), code });
      if (r.user) return redirect('./', A.setCookie(A.cookieValue(r.user), secure));
      return html(400, pages.signup({ error: A.MSG[r.error], values: { login: f.get('login') }, invite: inv, code, first, already }));
    }

    const open = PUBLIC.test(p) && (method === 'GET' || method === 'HEAD');
    if (!open && !A.sessionOf(authCookies(event))) {
      const db = await getDb(iam).catch(() => null);
      return html(401, pages.login({ signup: db ? await canSignupSafe(db) : false }));
    }
    if (method !== 'GET' && method !== 'HEAD') return reply(405, 'Method not allowed', { 'Content-Type': TYPES['.txt'] });

    const rel = p === '' || p.endsWith('/') ? p + 'index.html' : p;
    if (!SITE_FILE.test(rel)) return reply(404, 'Не найдено', { 'Content-Type': TYPES['.txt'] });
    const file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(path.normalize(ROOT) + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return reply(404, 'Не найдено', { 'Content-Type': TYPES['.txt'] });
    const ext = path.extname(file).toLowerCase(), data = fs.readFileSync(file);
    const h = { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' };
    if (rel === 'sw.js') h['Service-Worker-Allowed'] = '/';
    if (BINARY.has(ext)) return reply(200, data.toString('base64'), h, true);
    let text = data.toString('utf8');
    if (rel === 'index.html') text = text.replace('<head>', '<head>\n' + SERVER_META);
    return reply(200, text, h);
  } catch (e) {
    const migrating = e && e.code === 'migrating';
    if (!migrating) console.error('request failed:', p, e && e.stack || e);
    if (p.startsWith('api/')) return json(503, { error: migrating ? 'migrating' : 'store' });
    return html(503, pages.msg(migrating ? 'Сервер обновляется' : 'Сервер не отвечает', migrating ? 'Переносим данные на новую версию — это займёт минуту. Обнови страницу чуть позже.' : 'Попробуй обновить страницу через минуту.', ['/', 'Обновить']));
  }
};

/* ---------- API приложения (только после входа) ---------- */
async function api(event, p, method, iam, secure) {
  if (method !== 'POST') return json(405, { error: 'method' });
  const sess = A.sessionOf(authCookies(event));
  if (!sess) return json(401, { error: 'auth' });
  let body;
  try { body = JSON.parse(bodyText(event) || '{}'); } catch (e) { return json(400, { error: 'json' }); }
  if (!body || typeof body !== 'object') return json(400, { error: 'json' });
  const db = await getDb(iam), user = await A.userOf(db, sess);
  if (!user) return json(401, { error: 'auth' });

  if (p === 'api/sync') {
    /* Телефон помнит, чьи данные у него лежат: вошли другим аккаунтом — не смешиваем, телефон начнёт с чистого листа */
    if (body.space && body.space !== user.space) return json(409, { error: 'space' });
    return json(200, Object.assign(await db.sync(user.space, { cursor: body.cursor, units: body.units }), { space: user.space }));
  }
  if (p === 'api/push') return json(200, await push.api(db, user.space, body));
  if (p === 'api/account') {
    const op = body.op, fail = r => json(400, { error: r.error, message: A.MSG[r.error] || 'Не получилось' });
    if (op === 'me') return json(200, await A.me(db, user));
    if (op === 'invite') { const r = await A.invite(db, user, body.kind); return r.error ? fail(r) : json(200, { ...r, url: 'join/' + r.code }); }
    if (op === 'password') {
      const r = await A.changePassword(db, user, body.old, body.new);
      return r.error ? fail(r) : json(200, { ok: true }, { 'Set-Cookie': A.setCookie(A.cookieValue(r.user), secure) });
    }
    if (op === 'delete') {
      const r = await A.deleteAccount(db, user, body.password);
      return r.error ? fail(r) : json(200, { ok: true, dropped: r.dropped }, { 'Set-Cookie': A.setCookie('', secure) });
    }
    return json(400, { error: 'op' });
  }
  return json(404, { error: 'not found' });
}
