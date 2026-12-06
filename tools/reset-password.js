#!/usr/bin/env node
/* Ленивый тренер — сбросить забытый пароль. Почты у сервера нет, поэтому пароль восстанавливает владелец сервера.
     Свой сервер:  node tools/reset-password.js <логин> [--data data/server.json]
                   (сначала остановите tools/serve.js — он держит файл данных в памяти и перезапишет сброс)
     Облако (YDB): node tools/reset-password.js <логин> --ydb
                   (YDB_CONNECTION_STRING, YDB_ACCESS_TOKEN_CREDENTIALS = yc iam create-token, пакет ydb-sdk через NODE_PATH)
   Печатает временный пароль: передайте его человеку лично, пусть сменит в «Ещё → Аккаунт».
   Другие телефоны этого аккаунта выйдут из него. */
'use strict';
const path = require('path');

const argv = process.argv.slice(2), args = { _: [] };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (!a.startsWith('--')) { args._.push(a); continue; }
  const v = argv[i + 1];
  if (v && !v.startsWith('--')) { args[a.slice(2)] = v; i++; } else args[a.slice(2)] = true;
}
const login = args._[0];
if (!login) { console.log('Использование: node tools/reset-password.js <логин> [--data data/server.json | --ydb]'); process.exit(1); }

const ROOT = path.resolve(__dirname, '..');
if (args.ydb) delete process.env.LC_STORE;
else process.env.LC_STORE = 'file:' + path.resolve(ROOT, args.data || 'data/server.json');

(async () => {
  const db = await require('../deploy/function/db').getDb();
  const r = await require('../deploy/function/auth').resetPassword(db, login);
  if (r.error) { console.log(`Аккаунт «${login}» не найден`); process.exit(2); }
  console.log(`Логин: ${r.login}\nВременный пароль: ${r.password}\nПередайте его лично; войти можно сразу, потом сменить в «Ещё → Аккаунт».`);
  process.exit(0);
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
