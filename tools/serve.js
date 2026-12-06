#!/usr/bin/env node
/* Ленивый тренер — свой сервер: тот же вход, регистрация, синхронизация и напоминания, что в облаке, но данные — в одном файле.
     node tools/serve.js [--port 8787] [--host 127.0.0.1] [--data data/server.json] [--signup open|invite|off] [--proxy]
   Без зависимостей. Напоминания на телефон — только с HTTPS, ключами VAPID (VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT — см. README)
   и пакетом web-push (npm install --prefix deploy/function).
   Телефонам нужен HTTPS (установка на экран «Домой», офлайн-режим, уведомления): поставьте перед сервером Caddy или nginx
   с сертификатом и запускайте с --proxy — тогда адрес клиента и протокол берутся из X-Forwarded-For / X-Forwarded-Proto. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const k = a.slice(2), v = process.argv[i + 1];
  if (v && !v.startsWith('--')) { args[k] = v; i++; } else args[k] = true;
}
const ROOT = path.resolve(__dirname, '..');
const dataFile = path.resolve(ROOT, args.data || 'data/server.json');
const port = +args.port || 8787, host = args.host || '127.0.0.1';

/* Ключ подписи cookie — постоянный, рядом с данными: сменится — все выйдут из аккаунтов */
const secretFile = dataFile.replace(/\.json$/i, '') + '.secret';
fs.mkdirSync(path.dirname(dataFile), { recursive: true });
if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(32).toString('hex'));
process.env.LC_SECRET = fs.readFileSync(secretFile, 'utf8').trim();
process.env.LC_STORE = 'file:' + dataFile;
process.env.LC_SITE = ROOT;
if (args.signup) process.env.LC_SIGNUP = String(args.signup);
const { handler } = require('../deploy/function/index.js');

const server = http.createServer(async (req, res) => {
  try {
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 4 * 1024 * 1024) { res.writeHead(413); res.end(); return; } chunks.push(c); }
    const u = new URL(req.url, 'http://localhost');
    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) headers[k] = Array.isArray(v) ? v.join(', ') : v;
    if (!args.proxy) { headers['x-forwarded-proto'] = 'http'; delete headers['x-forwarded-for']; }
    const ip = args.proxy && headers['x-forwarded-for'] ? String(headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress;
    const event = {
      httpMethod: req.method, url: u.pathname + u.search, path: u.pathname, headers, multiValueHeaders: {},
      queryStringParameters: Object.fromEntries(u.searchParams), body: Buffer.concat(chunks).toString('base64'), isBase64Encoded: true,
      requestContext: { identity: { sourceIp: ip } }
    };
    const r = await handler(event, {});
    res.writeHead(r.statusCode, r.headers || {});
    res.end(r.isBase64Encoded ? Buffer.from(r.body || '', 'base64') : (r.body || ''));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500);
    res.end('error');
  }
});
server.listen(port, host, () => {
  console.log(`Ленивый тренер: http://${host === '0.0.0.0' ? 'localhost' : host}:${port}/`);
  console.log(`Данные: ${dataFile} · регистрация: ${process.env.LC_SIGNUP || 'invite'} (первый аккаунт — без приглашения)`);
});

/* Напоминания — как таймер в облаке, раз в 10 минут */
if (process.env.VAPID_PUBLIC && process.env.VAPID_PRIVATE) {
  const tick = () => handler({ messages: [{ event_metadata: { event_type: 'yandex.cloud.events.serverless.triggers.TimerMessage' } }] }, {})
    .then(r => { if (r && r.body !== '{"subs":0,"sent":0}') console.log('напоминания:', r.body); }, e => console.error(e));
  setInterval(tick, 10 * 60e3);
}
