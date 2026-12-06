/* Ленивый тренер — хранилище в одном JSON-файле: для своего сервера (tools/serve.js) и тестов.
   Те же методы, что у YDB (store.js), та же логика синхронизации (common.js). Один процесс — без гонок:
   каждая операция целиком синхронная, файл переписывается атомарно (временный файл → переименование). */
'use strict';
const fs = require('fs');
const path = require('path');
const C = require('./common');

function open(file) {
  let st = { spaces: {}, kv: {} };
  try { st = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  st.spaces = st.spaces || {}; st.kv = st.kv || {};
  const save = () => {
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(st));
    fs.renameSync(tmp, file);
  };
  const sp = (space, make) => st.spaces[space] || (make ? (st.spaces[space] = { seq: 0, bytes: 0, units: {}, log: {} }) : null);
  const live = x => x && !(x.exp && x.exp < Date.now());
  const clone = v => v == null ? null : JSON.parse(JSON.stringify(v));

  return {
    kind: 'file',
    async sync(space, { cursor, units }) {
      const dropped = [], inc = C.cleanIn(units, Date.now(), dropped);
      cursor = Math.max(0, Math.floor(Number(cursor) || 0));
      let P = null;
      if (inc.length) {
        const S = sp(space, true), have = new Map();
        for (const u of inc) if (S.units[u.k]) have.set(u.k, S.units[u.k]);
        P = C.plan(inc, have, S.seq, S.bytes, C.spaceLimit());
        if (P.log.length) {
          for (const seq of P.old) delete S.log[seq];
          for (const x of P.log) S.log[x.seq] = { k: x.k, v: x.v, d: x.d, t: x.t };
          for (const x of P.units) S.units[x.k] = { t: x.t, seq: x.seq, sz: x.sz };
          S.seq = P.seq; S.bytes = P.bytes;
          save();
        }
      }
      const S = sp(space, false) || { log: {}, units: {} };
      const seqs = Object.keys(S.log).map(Number).filter(s => s > cursor).sort((a, b) => a - b).slice(0, C.PAGE);
      const page = seqs.map(s => C.outUnit({ seq: s, ...S.log[s] })), more = page.length >= C.PAGE;
      const seen = new Set(page.map(u => u.k));
      const rej = (P ? P.rejected : []).filter(k => !seen.has(k) && S.units[k]).map(k => { const s = S.units[k].seq; return C.outUnit({ seq: s, ...S.log[s] }); });
      return {
        cursor: page.length ? page[page.length - 1].s : cursor, more, units: page.concat(rej),
        accepted: P ? P.accepted.length : 0, rejected: P ? P.rejected.length : 0, dropped: dropped.concat(P ? P.dropped : []), full: !!(P && P.full)
      };
    },
    async values(space, keys) {
      const S = sp(space, false), out = {};
      if (S) for (const k of keys) { const u = S.units[k], l = u && S.log[u.seq]; if (l && !l.d) { try { out[k] = JSON.parse(l.v); } catch (e) { /* */ } } }
      return out;
    },
    async recent(space, since) {
      const S = sp(space, false); if (!S) return [];
      return Object.keys(S.log).map(Number).sort((a, b) => a - b).map(s => S.log[s])
        .filter(l => l.t > since && !l.d && (l.k.startsWith('ses/') || l.k.startsWith('dy/'))).map(l => ({ k: l.k, v: l.v }));
    },
    async dropSpace(space) { if (st.spaces[space]) { delete st.spaces[space]; save(); } },
    async kvGet(k) { const x = st.kv[k]; return live(x) ? clone(x.v) : null; },
    async kvUpdate(k, fn) {
      const x = st.kv[k], cur = live(x) ? clone(x.v) : null, next = fn(cur);
      if (next === undefined) return { v: cur, wrote: false };
      if (next === null) delete st.kv[k]; else st.kv[k] = { v: clone(next), exp: Math.max(0, Number(next.exp) || 0) };
      save();
      return { v: clone(next), wrote: true };
    },
    async kvDel(k) { if (st.kv[k]) { delete st.kv[k]; save(); } },
    async kvList(prefix, limit = 5000) {
      return Object.keys(st.kv).filter(k => k.startsWith(prefix) && live(st.kv[k])).sort().slice(0, limit).map(k => ({ k, v: clone(st.kv[k].v) }));
    },
    async kvPurge(prefix) {
      let n = 0;
      for (const k of Object.keys(st.kv)) if (k.startsWith(prefix) && st.kv[k].exp && st.kv[k].exp < Date.now()) { delete st.kv[k]; n++; }
      if (n) save();
    }
  };
}

module.exports = { open };
