/* Ленивый тренер — синхронизация с сервером (Cloud Function + YDB в облаке или tools/serve.js на своём сервере).
   Работает, только когда страницу отдал сервер (он добавляет <meta name="lc-server">) и это не демо.
   С диска, с GitHub Pages и без интернета всё работает как раньше: данные лежат в телефоне,
   а на сервер изменения уходят, когда появится связь.
   Данные на сервере — в пространстве аккаунта (пара или один человек). Телефон помнит, чьи данные у него
   (SYNC.st.space): вошли другим аккаунтом — сервер ответит 409, телефон очистит чужие данные и скачает свои.

   Как устроено: состояние S раскладывается на «единицы» — ключ → значение (поле профиля, поле дня, одна тренировка…).
   Телефон помнит хеши единиц на момент последней синхронизации (base) и отправляет только изменившиеся,
   а удалённые — как «надгробия». Сервер оставляет более позднее изменение и отдаёт всё, что новее курсора телефона.
   Подключается после core.js: использует S, save(), migrate(). */
'use strict';

const SYNC_KEY = STORE_KEY + ':sync';
const SYNC_ARR = { sessions: 'ses', measures: 'mea', tests: 'tst', events: 'evt', spent: 'spt', jarPaid: 'jar', aiNotes: 'ain' };
const SYNC_ARR_BY = Object.fromEntries(Object.entries(SYNC_ARR).map(([a, p]) => [p, a]));
const SYNC_TOP = ['onboarded', 'onboardedAt', 'created'];
const SYNC = {
  on: false, st: { cursor: 0, base: {}, synced: 0 }, busy: false, again: false, timer: null, applying: false,
  status: 'off', err: null, last: 0, needRender: false,
  transport: null      // для тестов: async (body) => ответ сервера
};

/* Сервер есть, если он отметил страницу; ?synctest — включить вручную для проверок на http */
const syncServer = () => typeof document !== 'undefined' && !!document.querySelector('meta[name="lc-server"]');
const syncAvailable = () => typeof location !== 'undefined' && !DEMO && typeof QS !== 'undefined' && !QS.has('nosync') && (syncServer() || (QS.has('synctest') && location.protocol === 'http:'));

/* Стереть данные аккаунта в этом телефоне (выход, удаление аккаунта, вход другим аккаунтом). Тема и настройки экрана остаются. */
function localWipe() {
  globalThis.LC_WIPED = true; SYNC.on = false; clearTimeout(SYNC.timer);
  for (const k of [STORE_KEY, SYNC_KEY, STORE_KEY + ':broken', STORE_KEY + ':player', STORE_KEY + ':push', STORE_KEY + ':mwdraft']) {
    try { localStorage.removeItem(k); } catch (e) { /* нет хранилища */ }
  }
}
const syncEnc = s => encodeURIComponent(String(s));

/* 64-битный хеш строки (cyrb53-подобный) — чтобы base был маленьким */
function syncHashStr(s) {
  let h1 = 0xdeadbeef ^ s.length, h2 = 0x41c6ce57 ^ s.length;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(36) + '.' + (h1 >>> 0).toString(36);
}

/* ---------- состояние → единицы ---------- */
function syncFlat(out, key, v, depth, t) {
  if (v === undefined) return;
  if (depth > 0 && v && typeof v === 'object' && !Array.isArray(v)) {
    for (const [k, x] of Object.entries(v)) syncFlat(out, key + '/' + syncEnc(k), x, depth - 1, t);
    return;                                   // пустой объект — не единица
  }
  out.set(key, { s: JSON.stringify(v), t });
}
/* t здесь — «известное время изменения»: нужно только при первой синхронизации телефона, дальше берётся текущее время */
function syncUnits(s) {
  const out = new Map(), h = s.household || {};
  for (const [k, v] of Object.entries(h)) if (k !== 'updated') syncFlat(out, 'hh/' + syncEnc(k), v, 2, h.updated || 1);
  for (const p of s.profiles || []) if (p && p.id) for (const [k, v] of Object.entries(p)) if (k !== 'id' && k !== 'updated') syncFlat(out, `pf/${syncEnc(p.id)}/${syncEnc(k)}`, v, 1, p.updated || 1);
  for (const [pid, days] of Object.entries(s.days || {})) for (const [d, r] of Object.entries(days || {})) for (const [k, v] of Object.entries(r || {})) if (k !== 'u') syncFlat(out, `dy/${syncEnc(pid)}/${syncEnc(d)}/${syncEnc(k)}`, v, 1, (r && r.u) || 1);
  for (const [arr, pre] of Object.entries(SYNC_ARR)) for (const x of s[arr] || []) if (x && x.id) out.set(`${pre}/${syncEnc(x.id)}`, { s: JSON.stringify(x), t: x.ts || 1 });
  for (const [ws, w] of Object.entries(s.weeks || {})) if (w !== undefined) out.set('wk/' + syncEnc(ws), { s: JSON.stringify(w), t: 1 });
  const c = s.course || {};
  if (c.start) out.set('cr/start', { s: JSON.stringify(c.start), t: 1 });
  for (const k of ['done', 'read']) for (const [id, d] of Object.entries(c[k] || {})) if (d !== undefined) out.set(`cr/${k}/${syncEnc(id)}`, { s: JSON.stringify(d), t: 1 });
  for (const [k, d] of Object.entries(s.ach || {})) if (d !== undefined) out.set('ac/' + syncEnc(k), { s: JSON.stringify(d), t: 1 });
  for (const k of SYNC_TOP) if (s[k] !== undefined) out.set('tp/' + k, { s: JSON.stringify(s[k]), t: 1 });
  for (const [ws, w] of Object.entries(s.foodWeek || {})) for (const [pid, txt] of Object.entries(w || {})) if (txt !== undefined) out.set(`fw/${syncEnc(ws)}/${syncEnc(pid)}`, { s: JSON.stringify(txt), t: 1 });
  /* счётчики кнопок: у каждого телефона свои ключи — одновременные нажатия на двух телефонах не затирают друг друга */
  for (const [dev, u] of Object.entries(s.usage || {})) {
    if (!u || typeof u !== 'object') continue;
    if (u.since) out.set(`us/${syncEnc(dev)}/~since`, { s: JSON.stringify(u.since), t: 1 });
    for (const [k, n] of Object.entries(u.n || {})) out.set(`us/${syncEnc(dev)}/${syncEnc(k)}`, { s: JSON.stringify(n), t: 1 });
  }
  return out;
}

/* ---------- единица → состояние ---------- */
function syncSet(s, key, val, del, t) {
  const parts = key.split('/').map(decodeURIComponent), root = parts.shift();
  const setIn = (o, path) => {
    if (!o || !path.length) return;
    for (let i = 0; i < path.length - 1; i++) {
      const p = path[i];
      if (!o[p] || typeof o[p] !== 'object' || Array.isArray(o[p])) { if (del) return; o[p] = {}; }
      o = o[p];
    }
    const k = path[path.length - 1];
    if (del) delete o[k]; else o[k] = val;
  };
  if (root === 'hh') return setIn(s.household = s.household || {}, parts);
  if (root === 'pf') {
    if (!PIDS.includes(parts[0])) return;
    let p = (s.profiles = s.profiles || []).find(x => x.id === parts[0]);
    if (!p) { if (del) return; p = makeProfile(parts[0], parts[0] === 'p1' ? 'm' : 'f'); s.profiles.push(p); }
    return setIn(p, parts.slice(1));
  }
  if (root === 'dy') {
    const [pid, d, ...rest] = parts;
    if (!PIDS.includes(pid)) return;
    const days = (s.days = s.days || {})[pid] = s.days[pid] || {};
    if (!days[d]) { if (del) return; days[d] = {}; }
    setIn(days[d], rest); days[d].u = Math.max(days[d].u || 0, t || 0);
    return;
  }
  if (SYNC_ARR_BY[root]) {
    const name = SYNC_ARR_BY[root], arr = s[name] = Array.isArray(s[name]) ? s[name] : [], i = arr.findIndex(x => x && x.id === parts[0]);
    if (del) { if (i >= 0) arr.splice(i, 1); } else if (val && typeof val === 'object') { if (i >= 0) arr[i] = val; else arr.push(val); }
    return;
  }
  if (root === 'wk') { s.weeks = s.weeks || {}; if (del) delete s.weeks[parts[0]]; else s.weeks[parts[0]] = val; return; }
  if (root === 'cr') return setIn(s.course = s.course || {}, parts);
  if (root === 'ac') return setIn(s.ach = s.ach || {}, parts);
  if (root === 'tp' && SYNC_TOP.includes(parts[0])) { if (del) delete s[parts[0]]; else s[parts[0]] = val; }
  if (root === 'fw') return setIn(s.foodWeek = s.foodWeek || {}, parts);
  if (root === 'us' && parts.length === 2) {
    const [dev, k] = parts, us = s.usage = s.usage || {}, u = us[dev] = us[dev] || { n: {} }; u.n = u.n || {};
    if (k === '~since') { if (del) delete u.since; else u.since = val; } else if (del) delete u.n[k]; else u.n[k] = val;
  }
}

/* ---------- что отправить ---------- */
function syncDiff() {
  const cur = syncUnits(S), base = SYNC.st.base, first = !SYNC.st.synced, now = Date.now(), out = [];
  /* ненастроенный (новый) телефон в первый раз только скачивает: его значения по умолчанию не должны оседать на сервере */
  if (first && !S.onboarded) return out;
  /* первая синхронизация телефона: время — по данным; если мастер прошли без связи с сервером — уступаем настоящим данным */
  const firstT = t => S.onboarded && !SYNC.st.offlineSetup ? Math.max(2, t) : 1;
  for (const [k, u] of cur) { const h = syncHashStr(u.s); if (base[k] !== h) out.push({ k, v: u.s, t: first ? firstT(u.t) : now, h }); }
  if (!first) for (const k of Object.keys(base)) if (!cur.has(k)) out.push({ k, d: true, t: now, h: null });
  return out;
}

/* ---------- применить пришедшее ---------- */
function syncApply(units) {
  const cur = syncUnits(S), base = SYNC.st.base;
  let changed = 0;
  /* сначала удаления, потом значения: «null → объект» приходит как поля объекта + надгробие старого ключа,
     и надгробие, применённое последним, стёрло бы только что пришедший объект целиком */
  const list = (units || []).filter(u => u && u.d).concat((units || []).filter(u => u && !u.d));
  for (const u of list) {
    if (!u || typeof u.k !== 'string') continue;
    const local = cur.get(u.k), lh = local ? syncHashStr(local.s) : null, vh = u.d ? null : syncHashStr(u.v);
    if (lh === vh) { if (vh) base[u.k] = vh; else delete base[u.k]; continue; }      // уже так
    if (!SYNC.fresh && lh !== (base[u.k] || null)) continue;                        // здесь изменили позже — уйдёт следующей синхронизацией
                                                                                     // (новый телефон: его значения по умолчанию — не изменения, сервер главнее)
    let val;
    if (!u.d) { try { val = JSON.parse(u.v); } catch (e) { continue; } }
    syncSet(S, u.k, val, !!u.d, u.t);
    if (vh) base[u.k] = vh; else delete base[u.k];
    changed++;
  }
  if (changed) {
    SYNC.gen = (SYNC.gen || 0) + 1;                  // «Отменить» сверяется с этим счётчиком: снимок до чужих изменений не возвращаем
    S.sessions.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    S.events.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    if (Array.isArray(S.aiNotes)) S.aiNotes.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    S = migrate(S); memo = null;
  }
  return changed;
}

function syncSaveState() { try { localStorage.setItem(SYNC_KEY, JSON.stringify(SYNC.st)); } catch (e) { /* нет места */ } }
function syncLoadState() {
  try { const o = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null'); if (o && typeof o === 'object' && o.base) SYNC.st = { cursor: +o.cursor || 0, base: o.base, synced: +o.synced || 0, offlineSetup: !!o.offlineSetup, space: typeof o.space === 'string' ? o.space : null }; } catch (e) { /* заново */ }
}

async function syncPost(body) {
  if (SYNC.transport) return SYNC.transport(body);
  const r = await fetch('api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin', cache: 'no-store' });
  if (r.status === 401) { const e = new Error('auth'); e.auth = true; throw e; }
  if (r.status === 409) { const e = new Error('space'); e.space = true; throw e; }
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

/* Одна синхронизация: отправить изменения пачками, забрать всё новое. Возвращает число применённых чужих изменений. */
let SYNC_RUN = null;
function syncNow() {
  if (!SYNC.on) return Promise.resolve(0);
  if (SYNC.busy) { SYNC.again = true; return SYNC_RUN ? SYNC_RUN.then(n => n) : Promise.resolve(0); }   // уже идёт — дождаться её
  SYNC_RUN = syncOnce();
  return SYNC_RUN;
}
async function syncOnce() {
  SYNC.busy = true; SYNC.status = 'busy';
  if (typeof syncStatusChanged === 'function') syncStatusChanged();
  let applied = 0;
  SYNC.fresh = !SYNC.st.synced && !S.onboarded;      // новый ненастроенный телефон: только скачивает, всё пришедшее принимает
  try {
    const changes = syncDiff();
    let more = true, guard = 0;
    while ((changes.length || more) && guard++ < 200) {
      const batch = changes.splice(0, 250);
      const res = await syncPost({ cursor: SYNC.st.cursor, space: SYNC.st.space || undefined, units: batch.map(({ k, v, d, t }) => (d ? { k, d: true, t } : { k, v, t })) });
      if (typeof res.space === 'string' && res.space) SYNC.st.space = res.space;
      if (res.full) SYNC.full = true;
      const dropped = new Set(Array.isArray(res.dropped) ? res.dropped : []);     // сервер не принял (слишком большие, нет места) — не считать отправленными
      for (const u of batch) { if (dropped.has(u.k)) continue; if (u.d) delete SYNC.st.base[u.k]; else SYNC.st.base[u.k] = u.h; }
      applied += syncApply(res.units);
      SYNC.st.cursor = Math.max(SYNC.st.cursor, +res.cursor || 0);
      more = !!res.more;
    }
    SYNC.st.synced = Date.now(); SYNC.last = Date.now(); SYNC.err = null; SYNC.status = 'ok';
    syncSaveState();
    if (applied) { SYNC.applying = true; try { save(); } finally { SYNC.applying = false; } syncRefresh(); }
  } catch (e) {
    if (e && e.space) {          // в телефоне данные другого аккаунта: стираем их и начинаем как новый телефон
      localWipe();
      if (typeof location !== 'undefined' && location.reload) location.reload();
      return 0;
    }
    SYNC.err = e; SYNC.status = e && e.auth ? 'auth' : 'offline';
    syncSaveState();
  } finally {
    SYNC.busy = false;
    if (SYNC.again) { SYNC.again = false; syncSoon(300); }
    if (typeof syncStatusChanged === 'function') syncStatusChanged();
  }
  return applied;
}
function syncSoon(ms = 1500) {
  if (!SYNC.on || SYNC.applying) return;
  clearTimeout(SYNC.timer); SYNC.timer = setTimeout(syncNow, ms);
}
/* Перерисовать экран после чужих изменений, но не посреди ввода */
function syncRefresh() {
  if (typeof render !== 'function' || typeof document === 'undefined') return;
  const a = document.activeElement;
  if (a && a.closest && a.closest('#view') && a.matches('input, textarea, select')) { SYNC.needRender = true; return; }
  render();
}

/* Запуск: при первом входе с телефона ждём данные с сервера (до 8 с), иначе работаем сразу и синхронизируемся фоном */
function syncStart(done) {
  if (!syncAvailable()) { SYNC.on = false; SYNC.status = 'off'; setTimeout(done, 300); return; }
  SYNC.on = true; syncLoadState();
  const first = !SYNC.st.synced;
  let called = false; const fin = () => { if (!called) { called = true; done(); } };
  if (first) { toast('☁️ Загружаю ваши данные с сервера…', 2500); setTimeout(fin, 8000); syncNow().then(fin, fin); }
  else { setTimeout(fin, 300); syncNow(); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  window.addEventListener('online', () => syncNow());
  document.addEventListener('focusout', () => setTimeout(() => { if (SYNC.needRender && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('#view') && document.activeElement.matches('input, textarea, select'))) { SYNC.needRender = false; render(); } }, 50));
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 90000);
}
