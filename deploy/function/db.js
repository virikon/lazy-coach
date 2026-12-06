/* Ленивый тренер — какое хранилище использовать.
   LC_STORE=file:<путь> — JSON-файл (свой сервер tools/serve.js, тесты); иначе — YDB (облако, YDB_CONNECTION_STRING). */
'use strict';

const files = new Map();
async function getDb(token) {
  const s = process.env.LC_STORE || '';
  if (s.startsWith('file:')) {
    const f = s.slice(5);
    if (!files.has(f)) files.set(f, require('./store-file').open(f));
    return files.get(f);
  }
  return require('./store').open(token);
}

module.exports = { getDb };
