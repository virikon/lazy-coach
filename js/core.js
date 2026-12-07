/* Ленивый тренер — ядро: состояние, расчёты, экспорт/импорт, календарь, отчёт для ИИ. */
'use strict';

const QS = new URLSearchParams(location.search);
const DEMO = QS.has('demo');
const SPEED = Math.max(1, Number(QS.get('speed')) || 1);
const STORE_KEY = DEMO ? 'lazycoach.demo.v1' : 'lazycoach.v1';
const DAY_SHIFT_H = 4;          // день начинается в 04:00 — тренировка в 00:30 засчитывается во вчера
const APP_VERSION = 1;
const PIDS = ['p1', 'p2'];

/* ============================ утилиты ============================ */
const pad2 = n => String(n).padStart(2, '0');
const dstr = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return dstr(d); };
const today = () => dstr(new Date(Date.now() - DAY_SHIFT_H * 3600e3));
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
const weekStart = s => { const d = parseD(s); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return dstr(d); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtNum = (x, d = 1) => (x == null || isNaN(x)) ? '—' : Number(x).toLocaleString('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const fmtSigned = (x, d = 1) => (x > 0 ? '+' : x < 0 ? '−' : '±') + fmtNum(Math.abs(x), d);
const fmtRub = x => Number(x || 0).toLocaleString('ru-RU') + ' ₽';
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const DOW_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const DOW_FULL = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const fmtD = s => { const d = parseD(s); return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`; };
const fmtDLong = s => { const d = parseD(s); return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`; };
function plural(n, one, few, many) {
  n = Math.abs(Math.round(n)); const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
const pts = n => `${n} ${plural(n, 'очко', 'очка', 'очков')}`;
const dayWord = n => `${n} ${plural(n, 'день', 'дня', 'дней')}`;
const fmtMin = sec => `${Math.max(1, Math.round(sec / 60))} мин`;
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

/* ============================ состояние ============================ */
let S = null;
let memo = null;

/* «О нас — для ИИ»: шаблон, который пара дописывает под себя (Ещё → Данные и ИИ). Чем точнее — тем точнее советы. */
const DEFAULT_CONTEXT =
`Кто мы: возраст, есть ли маленькие дети и питомцы, когда удобно заниматься (например: вечером после укладывания, в выходные днём).
Он: уровень (сколько отжиманий подряд), цель (например: убрать живот, крепкая спина).
Она: уровень (сколько держит планку, сколько приседаний), цель (например: ноги и ягодицы, живот).
Здоровье: что болит или беспокоит, чего избегать. Красные флаги (боль отдаёт в руку, онемение, головокружение) — к врачу.
Питание: простые правила без подсчёта калорий. Ловушки: сладкие напитки, вечерние перекусы, выходные.
Инвентарь: что есть дома (коврик, гантели — какой вес, резинки, степпер, ролл). Докупать или нет.
Быт: где лежит инвентарь, что мешает начать.
Мотивация: тон (юмор / поддержка / строгость), фанты партнёру, награды за очки, копилка.`;
/* Цель-дедлайн по умолчанию — ближайшее 1 июня, до которого не меньше трёх месяцев */
function defaultDeadline() { const d = parseD(today()); return { date: `${d.getFullYear() + (d.getMonth() >= 2 ? 1 : 0)}-06-01`, title: 'Отпуск' }; }

function makeProfile(id, sex) {
  return {
    id, sex, name: sex === 'm' ? 'Он' : 'Она', age: 30, height: sex === 'm' ? 178 : 165,
    startWeight: null, goalWeight: null, start: today(), tempo: 0, tempoChanged: today(), weeklyGoal: 12, restSec: null,
    levels: { ...DEFAULT_LEVELS[sex] }, program: JSON.parse(JSON.stringify(PROGRAMS[sex])),
    why: ['', ''], note: null, updated: 0
  };
}

function defaultState() {
  return {
    app: 'lazycoach', v: APP_VERSION, created: new Date().toISOString(), onboarded: false,
    household: {
      equipment: { band_long: false, band_loop: false, roller: true },
      deadline: defaultDeadline(),
      jar: { perWorkout: 100, goal: 'Отпуск на море', target: 40000 },
      reminders: { main: '21:15', backup: '22:15', weekend: '13:00', checkin: '09:30', recap: '09:00' },   // recap: 'off' — не напоминать
      jokersPerWeek: 2, stepsGoal: 7000,
      contract: { text: DEFAULT_CONTRACT, signed: {} },
      rewards: JSON.parse(JSON.stringify(DEFAULT_REWARDS)),
      env: {}, envItems: JSON.parse(JSON.stringify(ENV_CHECKLIST)), trackers: [], forfeits: FORFEIT_IDEAS.slice(0, 4), planPreset: 'std', ownEx: [], ownTpl: [], foodRules: null, shop: {}, shopX: [], links: null,
      voice: true, sound: true, coachNote: null, context: DEFAULT_CONTEXT, updated: 0
    },
    profiles: [makeProfile('p1', 'm'), makeProfile('p2', 'f')],
    sessions: [], days: { p1: {}, p2: {} }, measures: [], tests: [], events: [], spent: [], jarPaid: [], alarms: [],
    course: { start: today(), done: {}, read: {} }, weeks: {}, ach: {}, aiNotes: [],
    foodWeek: {},         // еда за неделю словами: { 'YYYY-MM-DD' (понедельник): { p1: 'текст', p2: 'текст' } }
    usage: {}             // «что нажимают»: { устройство: { since, n: { действие: счётчик } } } — только для вас
  };
}

function migrate(s) {
  const d = defaultState();
  /* был один фант строкой — стал список; свой старый фант встаёт первым */
  if (s.household && !Array.isArray(s.household.forfeits)) {
    const old = String(s.household.forfeit || '').trim(), list = FORFEIT_IDEAS.slice(0, 4);
    s.household.forfeits = old && !list.includes(old) ? [old, ...list.slice(0, 3)] : list;
  }
  for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
  for (const k of Object.keys(d.household)) if (s.household[k] === undefined) s.household[k] = d.household[k];
  for (const k of Object.keys(d.household.equipment)) if (s.household.equipment[k] === undefined) s.household.equipment[k] = d.household.equipment[k];
  for (const k of Object.keys(d.household.reminders)) if (s.household.reminders[k] === undefined) s.household.reminders[k] = d.household.reminders[k];
  for (const id of PIDS) if (!s.profiles.find(p => p.id === id)) s.profiles.push(makeProfile(id, id === 'p1' ? 'm' : 'f'));
  s.profiles.forEach(p => {
    const dp = makeProfile(p.id, p.sex || 'm');
    for (const k in dp) if (p[k] === undefined) p[k] = dp[k];
    for (const k in dp.levels) if (p.levels[k] === undefined) p.levels[k] = dp.levels[k];
    for (const L of ['A', 'B']) if (!Array.isArray(p.program[L]) || p.program[L].length !== 6 || !p.program[L].every(validSlot)) p.program[L] = dp.program[L];
    for (const k of Object.keys(p.levels)) if (!isEx(k) || !Number.isFinite(+p.levels[k])) delete p.levels[k];
  });
  for (const id of PIDS) if (!s.days[id]) s.days[id] = {};
  if (!s.course.done) s.course.done = {};
  if (!s.course.read) s.course.read = {};
  if (!s.course.start) s.course.start = today();
  if (!Array.isArray(s.household.envItems) || !s.household.envItems.length) s.household.envItems = JSON.parse(JSON.stringify(ENV_CHECKLIST));
  s.profiles.forEach(p => reconcileStartWeight(p, s));
  return s;
}

/* Стартовый вес — это вес в дневнике в день старта. Одна величина в двух местах: побеждает изменённая позже. */
function reconcileStartWeight(p, s = S) {
  const days = (s.days[p.id] = s.days[p.id] || {}), r = days[p.start];
  const dw = r && parseFloat(r.weight) > 20 ? parseFloat(r.weight) : null, pw = parseFloat(p.startWeight) > 20 ? parseFloat(p.startWeight) : null;
  if (dw != null && pw == null) p.startWeight = dw;
  else if (pw != null && dw == null) days[p.start] = Object.assign(r || {}, { weight: pw, u: Date.now() });
  else if (dw != null && pw != null && dw !== pw) { if ((p.updated || 0) > ((r && r.u) || 0)) r.weight = pw; else p.startWeight = dw; }
}
/* Записать вес за день (дневник, чек-ин, правка замера) и синхронизировать стартовый вес профиля */
function setWeight(pid, date, w) {
  const v = parseFloat(w) > 20 ? Math.round(parseFloat(w) * 10) / 10 : null;
  setDay(pid, date, { weight: v });
  const p = prof(pid);
  if (p && date === p.start) { p.startWeight = v; }
}

function load() {
  let raw = null;
  try { raw = localStorage.getItem(STORE_KEY); } catch (e) { /* хранилище недоступно */ }
  if (raw) {
    try { S = migrate(JSON.parse(raw)); }
    catch (e) {
      /* Данные не читаются. Не затирать молча: сырая копия — в отдельный ключ, а синхронизация начнётся заново,
         как на новом телефоне (сначала скачает всё с сервера, ничего не удаляя). */
      LOAD_BROKEN = String(e && e.message || e);
      try { localStorage.setItem(STORE_KEY + ':broken', raw); localStorage.removeItem(STORE_KEY + ':sync'); } catch (e2) { /* нет места */ }
      S = defaultState();
    }
  }
  else S = defaultState();
  memo = null;
  if (!LOAD_BROKEN && rebalancePoints()) save();          // новые правила очков — пересчитать записанные бонусы один раз
}
let LOAD_BROKEN = null;

let saveFailed = false;
function save() {
  if (globalThis.LC_WIPED) return;                      // вышли из аккаунта: данные стёрты, страница уходит на вход
  memo = null;
  S.saved = Date.now();
  try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); saveFailed = false; }
  catch (e) { saveFailed = true; }
  if (typeof syncSoon === 'function') syncSoon();     // облачная версия: изменения уходят на сервер (js/sync.js)
}

/* ============================ доступ ============================ */
const prof = id => S.profiles.find(p => p.id === id);
const otherPid = id => id === 'p1' ? 'p2' : 'p1';
const dayRec = (pid, date) => (S.days[pid] && S.days[pid][date]) || {};
function setDay(pid, date, patch) {
  if (!S.days[pid]) S.days[pid] = {};
  const r = S.days[pid][date] || {};
  Object.assign(r, patch, { u: Date.now() });
  S.days[pid][date] = r;
}
function logEvent(type, data = {}) { S.events.push({ id: uid(), ts: Date.now(), date: today(), type, ...data }); }

/* ============================ расчёты дня ============================ */
const RANK = { min: 1, neck: 1, test: 2, short: 2, full: 3 };

function M() {
  if (memo && memo.t === today()) return memo;
  const done = new Map();
  for (const s of S.sessions) {
    if (!RANK[s.kind]) continue;
    const k = s.pid + '|' + s.date;
    done.set(k, Math.max(done.get(k) || 0, RANK[s.kind]));
  }
  memo = { t: today(), done, status: {} };
  return memo;
}

/* 0 — ничего, 1 — Минимум/Шея/степпер 10+ мин, 2 — Короткая/тест, 3 — Полная */
function dayLevel(pid, date) {
  const r = M().done.get(pid + '|' + date) || 0;
  if (r) return r;
  return (dayRec(pid, date).stepper || 0) >= 10 ? 1 : 0;
}

/* Статусы дней: done | joker | miss | pause | today | before. Джокеры тратятся по порядку внутри недели. */
function statusOf(pid) {
  const m = M();
  if (m.status[pid]) return m.status[pid];
  const p = prof(pid), t = today(), J = S.household.jokersPerWeek;
  const start = p.start <= t ? p.start : t;
  const map = {};
  let wk = null, used = 0;
  for (let d = weekStart(start); d <= t; d = addDays(d, 1)) {
    const ws = weekStart(d);
    if (ws !== wk) { wk = ws; used = 0; }
    let st;
    if (d < start) st = 'before';
    else if (dayLevel(pid, d)) st = 'done';
    else if (dayRec(pid, d).pause) st = 'pause';
    else if (d === t) st = 'today';
    else if (used < J) { st = 'joker'; used++; }
    else st = 'miss';
    map[d] = st;
  }
  m.status[pid] = map;
  return map;
}
function dayStatus(pid, d) { if (d > today()) return 'future'; return statusOf(pid)[d] || 'before'; }

function jokersLeft(pid) {
  const map = statusOf(pid), ws = weekStart(today());
  let used = 0;
  for (const d in map) if (d >= ws && map[d] === 'joker') used++;
  return Math.max(0, S.household.jokersPerWeek - used);
}

function streak(pid) {
  const map = statusOf(pid), t = today();
  let n = map[t] === 'done' ? 1 : 0;
  for (let d = addDays(t, -1); map[d] && map[d] !== 'before'; d = addDays(d, -1)) {
    const st = map[d];
    if (st === 'done') n++;
    else if (st === 'joker' || st === 'pause') continue;
    else break;
  }
  return n;
}
/* Сколько пропусков внутри текущей цепочки закрыли джокеры (и больничные) — чтобы «3 дня» с пропуском во вторник не удивляли */
function streakGaps(pid) {
  const map = statusOf(pid), t = today(); let gaps = 0, pend = 0;
  for (let d = addDays(t, -1); map[d] && map[d] !== 'before'; d = addDays(d, -1)) {
    const st = map[d];
    if (st === 'done') { gaps += pend; pend = 0; }
    else if (st === 'joker' || st === 'pause') pend++;
    else break;
  }
  return gaps;
}
function bestStreak(pid) {
  const map = statusOf(pid); let best = 0, cur = 0;
  for (const d of Object.keys(map).sort()) {
    const st = map[d];
    if (st === 'done') { cur++; best = Math.max(best, cur); }
    else if (st === 'miss') cur = 0;
  }
  return best;
}
/* Сколько дней подряд без тренировки до вчерашнего дня включительно (джокер тоже считается пропуском) */
function skipRun(pid) {
  const map = statusOf(pid); let len = 0, start = null;
  for (let d = addDays(today(), -1); map[d] === 'miss' || map[d] === 'joker'; d = addDays(d, -1)) { len++; start = d; }
  return { len, start };
}

/* Правила еды: свои (household.foodRules) или 4 стандартных. Бонус дня — за ¾ правил (3 из 4, 4 из 5…) */
const foodRules = () => (Array.isArray(S.household.foodRules) && S.household.foodRules.length ? S.household.foodRules : FOOD_RULES);
const foodGoal = () => { const n = foodRules().length; return n <= 2 ? n : Math.round(n * 0.75); };
function foodCount(pid, date) { const f = dayRec(pid, date).food || {}; return foodRules().filter(r => f[r.id]).length; }
/* Бонус за еду в этот день. При смене правил прошлые дни «замораживаются» (fz), чтобы новые правила не переписали старые очки. */
function foodOk(pid, date) { const r = dayRec(pid, date); return r.fz != null ? !!r.fz : foodCount(pid, date) >= foodGoal(); }
function freezeFood() {
  const t = today();
  for (const pid of PIDS) for (const [d, r] of Object.entries(S.days[pid] || {})) if (d < t && r && r.fz == null && Object.keys(r.food || {}).length) r.fz = foodCount(pid, d) >= foodGoal() ? 1 : 0;
  memo = null;
}
/* Минуты степпера для бонуса дня: без тех, что уже засчитаны тренировкой (своя тренировка со степпером) — дважды не платим */
function stepperBonusMin(pid, date) {
  let credited = 0;
  for (const s of S.sessions) if (s.pid === pid && s.date === date && RANK[s.kind]) credited += s.stepperMin || 0;
  return Math.max(0, (dayRec(pid, date).stepper || 0) - credited);
}
/* Бонус дня: еда +1, шаги +1, степпер 15/30 мин +1/+2 — но всего не больше DAY_BONUS_MAX, чтобы день без тренировки не «закрывал» неделю */
const DAY_BONUS_MAX = 2, COMEBACK = 1;
function dayBonus(pid, date) {
  const r = dayRec(pid, date); let b = 0;
  if (foodOk(pid, date)) b++;
  if (S.household.stepsGoal > 0 && (r.steps || 0) >= S.household.stepsGoal) b++;
  const st = stepperBonusMin(pid, date);
  if (st >= 30) b += 2; else if (st >= 15) b++;
  return Math.min(DAY_BONUS_MAX, b);
}
/* Правила очков v2 (дек 2026): пересчитать уже записанные бонусы «возвращение» по новым правилам — один раз */
function rebalancePoints() {
  if ((S.household.pointsV || 1) >= 2) return false;
  const pairs = new Set(S.sessions.filter(s => RANK[s.kind]).map(s => s.pid + '|' + s.date));
  for (const k of pairs) { const [pid, d] = k.split('|'); recheckComeback(pid, addDays(d, -1)); }
  S.household.pointsV = 2; memo = null;
  return true;
}
function weekPoints(pid, ws = weekStart(today())) {
  const we = addDays(ws, 6); let p = 0;
  for (const s of S.sessions) if (s.pid === pid && s.date >= ws && s.date <= we) p += s.points || 0;
  for (let d = ws; d <= we; d = addDays(d, 1)) p += dayBonus(pid, d);
  return p + (typeof challengeBonus === 'function' ? challengeBonus(ws) : 0);
}
function totalPoints(pid) {
  let p = 0;
  for (const s of S.sessions) if (s.pid === pid) p += s.points || 0;
  for (const d in (S.days[pid] || {})) p += dayBonus(pid, d);
  if (typeof challengeBonus === 'function') {
    const first = weekStart(PIDS.map(id => prof(id).start).sort()[0] || today());
    for (let ws = first; ws <= weekStart(today()); ws = addDays(ws, 7)) p += challengeBonus(ws);
  }
  return p;
}
const bank = pid => totalPoints(pid) - S.spent.filter(x => x.pid === pid).reduce((a, x) => a + (x.cost || 0), 0);
/* Копилку можно выключить («Ещё → Награды»): очки и награды работают как раньше, денег не считаем и не показываем */
const jarOn = () => !(S.household.jar && S.household.jar.on === false);
function jarEarned() { return M().done.size * (S.household.jar.perWorkout || 0); }
const jarPaidSum = () => S.jarPaid.reduce((a, x) => a + (x.amount || 0), 0);

function nextLetter(pid) {
  let last = null;
  for (const s of S.sessions) if (s.pid === pid && s.workout && (!last || s.ts > last.ts)) last = s;
  return last && last.workout === 'A' ? 'B' : 'A';
}

/* ============================ план тренировки ============================ */
function slotId(slot) {
  const s = typeof slot === 'string' ? { ex: slot } : slot;
  if (!s || !isEx(s.ex)) return (s && isEx(s.alt)) ? s.alt : 'march';
  const ex = EX[s.ex];
  if (ex.needs && !S.household.equipment[ex.needs]) return isEx(s.alt) ? s.alt : s.ex;
  return s.ex;
}
function variant(pid, exId) {
  const ex = EX[exId], p = prof(pid);
  const lvl = clamp(p.levels[exId] || 1, 1, ex.v.length);
  return { id: exId, ex, lvl, v: ex.v[lvl - 1] };
}
const mainSlots = (pid, L) => prof(pid).program[L].map(slotId);

function buildItems(kind, pids, letters) {
  const T0 = TEMPOS[Math.min(...pids.map(id => prof(id).tempo || 0))];
  /* свой отдых в основной части (Тренировки → С тренером → Темп); вдвоём берётся больший — как и более мягкий темп */
  const T = { ...T0, rest: Math.max(...pids.map(id => +prof(id).restSec || T0.rest)) };
  const per = f => Object.fromEntries(pids.map(id => [id, f(id)]));
  const same = ex => per(() => ex);
  const main = id => mainSlots(id, letters[id]);
  const items = [];
  const it = (ex, dur, rest, block, extra = {}) => items.push({ ex, dur, rest, block, ...extra });

  if (kind === 'micro') it(per(id => main(id)[0]), 60, 0, 'Только 1 минута');
  else if (kind === 'min') {
    it(per(id => main(id)[0]), 40, 10, 'Минимум');
    it(per(id => main(id)[1]), 40, 10, 'Минимум');
    it(same('latraise'), 60, 10, 'Минимум · для шеи');
    it(same('chintuck'), 40, 0, 'Минимум · для шеи');
  } else if (kind === 'neck') {
    BLOCKS.neck.forEach((sl, i) => it(same(slotId(sl)), (i === 1 || i === 5) ? 60 : 45, 10, 'Шея-спасатель'));
  } else if (kind === 'stepper') {
    it(same('stepper'), 600, 0, 'Степпер 10 минут');
  } else {
    const full = kind === 'full';
    /* разминка и заминка: 10 с на переход, чтобы успеть понять следующее упражнение (общая длительность прежняя) */
    (full ? BLOCKS.warmFull : BLOCKS.warmShort).forEach(id => it(same(id), full ? 40 : 35, 10, 'Разминка'));
    const n = full ? 6 : 5, rounds = full ? 3 : 2;
    for (let r = 1; r <= rounds; r++)
      for (let i = 0; i < n; i++) it(per(id => main(id)[i]), T.work, T.rest, 'Основная часть', { round: r, rounds });
    if (full) {
      if (pids.length > 1) {
        it({ [pids[0]]: 'stepper', [pids[1]]: 'plank' }, 60, 10, 'Финиш: степпер-эстафета');
        it({ [pids[0]]: 'plank', [pids[1]]: 'stepper' }, 60, 10, 'Финиш: степпер-эстафета');
      } else it(same('stepper'), 120, 10, 'Финиш: степпер');
    }
    (full ? BLOCKS.coolFull : BLOCKS.coolShort).forEach((sl, i) => it(same(slotId(sl)), (full && i > 0) ? 55 : 40, 10, 'Заминка'));
  }
  items[items.length - 1].rest = 0;
  return { items, tempo: T };
}
function buildSteps(items) {
  const steps = [{ type: 'prep', dur: 10, next: 0 }];
  items.forEach((it, i) => {
    steps.push({ type: 'work', dur: it.dur, item: i });
    if (it.rest > 0 && i < items.length - 1) steps.push({ type: 'rest', dur: it.rest, next: i + 1 });
  });
  return steps;
}
function lettersFor(pids) { return Object.fromEntries(pids.map(id => [id, nextLetter(id)])); }
function planDuration(kind, pids) {
  const { items } = buildItems(kind, pids, lettersFor(pids));
  return buildSteps(items).reduce((a, s) => a + s.dur, 0);
}

/* ============================ запись тренировок ============================ */
function recordSessions(o) {
  const date = o.date && o.date <= today() ? o.date : today(), group = uid(), out = [];
  for (const pid of o.pids) {
    const bonus = {};
    if (RANK[o.kind]) {
      const hadToday = dayLevel(pid, date) > 0;
      const y = dayStatus(pid, addDays(date, -1));
      if (!hadToday && y === 'miss') bonus.comeback = COMEBACK;      // только после настоящего пропуска: джокер — плановый отдых, за него не награждаем
      if (o.joint) bonus.joint = 1;
    }
    const rec = {
      id: uid(), group, date, ts: Date.now(), pid, kind: o.kind, planned: o.planned || o.kind,
      workout: (o.kind === 'short' || o.kind === 'full') ? (o.letters || {})[pid] || null : null,
      dur: Math.round(o.dur || 0),
      points: (KINDS[o.kind] ? KINDS[o.kind].points : 0) + (bonus.comeback || 0) + (bonus.joint || 0),
      bonus, joint: !!o.joint, tempo: o.tempo || null, manual: o.manual ? true : undefined, custom: o.custom ? String(o.custom).slice(0, 40) : undefined,
      items: o.items && o.items.length ? o.items.map(x => ({ ...x })) : undefined, note: o.note ? String(o.note).trim().slice(0, 600) || undefined : undefined,
      stepperMin: o.stepperMin || (o.kind === 'stepper' ? Math.round((o.dur || 0) / 60) || undefined : undefined),   // чтобы удаление записи вычло минуты из дневника
      moodBefore: (o.moodBefore || {})[pid] ?? null, moodAfter: null, fb: {}
    };
    S.sessions.push(rec); out.push(rec);
    memo = null;
  }
  if (o.kind === 'stepper') for (const pid of o.pids) setDay(pid, date, { stepper: (dayRec(pid, date).stepper || 0) + Math.round((o.dur || 0) / 60) });
  if (date < today()) for (const pid of o.pids) recheckComeback(pid, date);      // дописали прошлый день — у следующего бонус «возвращение» мог стать лишним
  save();
  return out;
}
/* Бонус «возвращение» (+1) — у первой засчитанной тренировки дня после настоящего пропуска (джокеры кончились).
   После джокера бонуса нет: иначе пропустить день и вернуться выгоднее, чем заниматься каждый день.
   Если прошлый день потом дописали, исправили или удалили запись — пересчитать у следующего дня (честно в обе стороны). */
function recheckComeback(pid, date) {
  const next = addDays(date, 1);
  const ss = S.sessions.filter(s => s.pid === pid && s.date === next && RANK[s.kind]).sort((a, b) => (a.ts || 0) - (b.ts || 0));
  if (!ss.length) return false;
  memo = null;
  const y = dayStatus(pid, date), want = y === 'miss' ? COMEBACK : 0;
  let ch = false;
  ss.forEach((s, i) => {
    const b = s.bonus || {}, has = b.comeback || 0, w = i ? 0 : want;
    if (has === w) return;
    const nb = { ...b }; if (w) nb.comeback = w; else delete nb.comeback;
    s.bonus = nb; s.points = (s.points || 0) - has + w; ch = true;      // edited не ставим: это пересчёт, а не ручная правка
  });
  if (ch) memo = null;
  return ch;
}

/* ============================ свои тренировки (блокнот) ============================ */
/* Своя тренировка или активность: упражнения с количеством (или просто описание словами), минуты, заметка.
   Засчитывается как тренировки из приложения: от 4 минут — Минимум; от 12 минут и 3 упражнений — Короткая;
   от 25 минут и 5 упражнений — Полная; меньше 4 минут — запись в блокнот без очков (kind micro).
   Упражнения считаются по списку, а если списка нет — по пунктам описания (через запятую, «;» или с новой строки).
   Минуты «Степпер …» добавляются в дневник. */
const numOr = v => { const x = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
const OWN_UNIT_ALIAS = { 'раза': 'раз', 'повт': 'раз', 'повторений': 'раз', 'reps': 'раз', 'x': 'раз', 'минут': 'мин', 'минуты': 'мин', 'min': 'мин', 'с': 'сек', 's': 'сек', 'sec': 'сек', 'секунд': 'сек', 'подхода': 'подх', 'подходов': 'подх', 'sets': 'подх', 'km': 'км' };
function cleanOwnItems(items) {
  return (Array.isArray(items) ? items : []).map(x => {
    x = x || {};
    const u0 = String(x.u ?? x.unit ?? 'раз').trim().toLowerCase().replace(/\.$/, ''), u = OWN_UNITS.includes(u0) ? u0 : (OWN_UNIT_ALIAS[u0] || 'раз');
    const v = numOr(x.v ?? x.value ?? x.count);
    return { n: String(x.n ?? x.name ?? '').trim().slice(0, 50), v: v != null && v >= 0 ? Math.round(v * 10) / 10 : null, u };
  }).filter(x => x.n).slice(0, 20);
}
const ownTextCount = text => String(text || '').split(/[\n,;]+/).map(x => x.trim()).filter(x => x.length >= 3 && /[а-яёa-z]/i.test(x)).length;
/* Комплекс — много разных движений подряд (активная игра под видео: бег на месте, прыжки, приседания, позы;
   видео-тренировка). Одна такая строка считается за 5 упражнений: 12+ мин — Короткая, 25+ — Полная. */
const OWN_COMPLEX = ['Активная игра', 'Видео-тренировка'];
const isComplexEx = n => OWN_COMPLEX.some(c => c.toLowerCase() === String(n || '').trim().toLowerCase());
const ownExN = (items, text) => (items || []).length ? items.reduce((a, x) => a + (isComplexEx(x && x.n) ? 5 : 1), 0) : Math.min(ownTextCount(text), 8);
function ownCredit(mins, items, text) {
  const n = ownExN(items, text);
  if (mins >= 25 && n >= 5) return 'full';
  if (mins >= 12 && n >= 3) return 'short';
  if (mins >= 4) return 'min';
  return 'micro';
}
const isOwn = s => !!s && (s.planned === 'custom' || !!s.custom);
const ownItemText = x => `${x.n}${x.v != null ? ` ${fmtNum(x.v, x.v % 1 ? 1 : 0)} ${x.u}` : ''}`;
const ownStepperMin = items => Math.round(items.filter(x => /степпер/i.test(x.n) && x.u === 'мин' && x.v > 0).reduce((a, x) => a + x.v, 0));
function logOwnWorkout(o) {
  const items = cleanOwnItems(o.items), mins = clamp(Math.round(numOr(o.min) || 0), 0, 600);
  for (const x of items) { const e = ownExFind(x.n); if (e) x.n = e.name; }      // синоним из словаря → правильное название
  const stp = ownStepperMin(items);                                               // после переименования: «шаговый тренажёр» → «Степпер»
  const name = String(o.name || '').trim() || (items.length ? 'Своя тренировка' : 'Активность');
  const recs = recordSessions({ kind: ownCredit(mins, items, o.note), planned: 'custom', pids: o.pids, date: o.date, dur: mins * 60, joint: o.joint ?? o.pids.length > 1, manual: true, custom: name, items, note: o.note, stepperMin: stp });
  if (stp) for (const r of recs) setDay(r.pid, r.date, { stepper: (dayRec(r.pid, r.date).stepper || 0) + stp });
  save();
  return recs;
}
function deleteSession(id, silent) {
  const s = S.sessions.find(x => x.id === id); if (!s) return null;
  S.sessions = S.sessions.filter(x => x.id !== id);
  if (s.stepperMin) setDay(s.pid, s.date, { stepper: Math.max(0, (dayRec(s.pid, s.date).stepper || 0) - s.stepperMin) || null });
  if (!silent) logEvent('sessionDeleted', { pid: s.pid, kind: s.kind, date: s.date });
  memo = null;
  recheckComeback(s.pid, addDays(s.date, -1)); recheckComeback(s.pid, s.date);
  save();
  return s;
}
/* Кого касается запись: p1/p2, имя из профиля, «вдвоём» */
function pidsFromWho(who) {
  const w = String(who ?? '').trim().toLowerCase().replace(/ё/g, 'е');
  if (!w) return [];
  if (['both', 'оба', 'вдвоем', 'вместе', 'p1+p2'].includes(w)) return [...PIDS];
  if (PIDS.includes(w)) return [w];
  const byName = PIDS.filter(id => String(prof(id).name || '').trim().toLowerCase().replace(/ё/g, 'е') === w);
  return byName.length === 1 ? byName : [];
}
/* Рост своих упражнений: по названию и единице, лучший результат за день */
function ownStats(pid) {
  const map = new Map();
  const ss = S.sessions.filter(s => s.pid === pid && Array.isArray(s.items)).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.ts || 0) - (b.ts || 0));
  for (const s of ss) for (const x of s.items) {
    if (x.v == null) continue;
    const k = x.n.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim() + '|' + x.u;
    if (!map.has(k)) map.set(k, { n: x.n, u: x.u, pts: [] });
    const e = map.get(k), lp = e.pts[e.pts.length - 1];
    if (lp && lp.d === s.date) lp.v = Math.max(lp.v, x.v); else e.pts.push({ d: s.date, v: x.v });
  }
  return [...map.values()].map(e => ({ ...e, first: e.pts[0], last: e.pts[e.pts.length - 1], best: Math.max(...e.pts.map(p => p.v)) }))
    .sort((a, b) => a.last.d < b.last.d ? 1 : a.last.d > b.last.d ? -1 : b.pts.length - a.pts.length);
}
/* Словарь своих упражнений (household.ownEx): правильное название, синонимы, оценка пользы от ИИ.
   ИИ присылает его в патче (ownExercises) — записи блокнота с синонимами переименовываются в правильное название. */
const OWN_VERDICTS = { 'полезно': '✅', 'можно': '🆗', 'не стоит': '⚠️' };
const normName = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
function ownExFind(name, lib = S.household.ownEx || []) { const n = normName(name); return n ? lib.find(e => normName(e.name) === n || (e.aliases || []).some(a => normName(a) === n)) : null; }
function ownExRenameAll(lib = S.household.ownEx || []) {
  let n = 0;
  for (const s of S.sessions) for (const x of (s.items || [])) { const e = ownExFind(x.n, lib); if (e && x.n !== e.name) { x.n = e.name; n++; } }
  let tc = false;
  for (const t of (S.household.ownTpl || [])) for (const x of (t.items || [])) { const e = ownExFind(x.n, lib); if (e && x.n !== e.name) { x.n = e.name; tc = true; } }
  if (tc) S.household.ownTpl = S.household.ownTpl.slice();
  return n;
}
/* Мои тренировки — шаблоны (household.ownTpl [{id, name, items, min, ts}]): свой набор упражнений под названием,
   на главной — кнопкой: открывает окно записи уже заполненным, остаётся поправить цифры и нажать «Записать». */
const TPL_MAX = 8;
const ownTplList = () => (Array.isArray(S.household.ownTpl) ? S.household.ownTpl : []).filter(t => t && t.id && Array.isArray(t.items) && t.items.length).slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
const ownTplAutoName = items => { const n = items.map(x => x.n); return (n.slice(0, 2).join(' + ') + (n.length > 2 ? ` и ещё ${n.length - 2}` : '')).slice(0, 40); };
function ownTplSave(o) {
  const items = cleanOwnItems(o.items); if (!items.length) return null;
  for (const x of items) { const e = ownExFind(x.n); if (e) x.n = e.name; }
  const name = (String(o.name || '').trim() || ownTplAutoName(items)).slice(0, 40);
  const l = (Array.isArray(S.household.ownTpl) ? S.household.ownTpl : []).filter(t => t && t.id);
  let t = (o.id && l.find(x => x.id === o.id)) || l.find(x => normName(x.name) === normName(name));
  if (!t) {
    if (l.length >= TPL_MAX) { l.sort((a, b) => (b.ts || 0) - (a.ts || 0)); l.length = TPL_MAX - 1; }   // места нет — уходит давно не нужный
    t = { id: 't' + uid() }; l.push(t);
  }
  Object.assign(t, { name, items, min: clamp(Math.round(numOr(o.min) || 0), 0, 600) || null, ts: Date.now() });
  S.household.ownTpl = l; S.household.updated = Date.now();
  return t;
}
function ownTplTouch(id) {
  const l = Array.isArray(S.household.ownTpl) ? S.household.ownTpl : [], t = l.find(x => x && x.id === id); if (!t) return;
  t.ts = Date.now(); S.household.ownTpl = l.slice(); S.household.updated = Date.now();
}
function ownTplDelete(id) {
  const l = Array.isArray(S.household.ownTpl) ? S.household.ownTpl : [], t = l.find(x => x && x.id === id); if (!t) return null;
  S.household.ownTpl = l.filter(x => x !== t); S.household.updated = Date.now();
  return t;
}
/* Названия из блокнота, которых нет в словаре: ИИ их разберёт в следующем отчёте */
function ownExUnknown() {
  const m = new Map();
  for (const s of S.sessions) for (const x of (s.items || [])) if (!ownExFind(x.n)) { const k = normName(x.n); m.set(k, { n: x.n, c: ((m.get(k) || {}).c || 0) + 1 }); }
  return [...m.values()].sort((a, b) => b.c - a.c);
}

/* Минуты тренировок за неделю (по записям тренировок) */
function weekMinutes(pid, ws) {
  const we = addDays(ws, 6);
  return Math.round(S.sessions.filter(s => s.pid === pid && s.date >= ws && s.date <= we).reduce((a, s) => a + (s.dur || 0), 0) / 60);
}

/* ============================ результаты недели от ИИ ============================ */
/* Текст ответа ИИ без JSON-патча — это и есть советы недели */
function adviceText(text) {
  let s = String(text || '').replace(/```[a-zA-Z]*[^\n]*\n?[\s\S]*?```/g, m => /lazycoach_patch/.test(m) ? '' : m);
  for (let k = 0; k < 10; k++) {
    const i = s.indexOf('"lazycoach_patch"'); if (i < 0) break;
    const a = s.lastIndexOf('{', i), e = a >= 0 ? matchBrace(s, a) : -1;
    if (a < 0 || e < 0) break;
    s = s.slice(0, a) + s.slice(e + 1);
  }
  return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
function saveAiNote(text) {
  const t = String(text || '').trim().slice(0, 8000);
  if (t.length < 20 || t.startsWith('{')) return null;
  if (!Array.isArray(S.aiNotes)) S.aiNotes = [];
  const dup = S.aiNotes.find(n => n.text === t); if (dup) return dup;
  const n = { id: uid(), date: today(), ts: Date.now(), text: t };
  S.aiNotes.push(n); save();
  return n;
}

function applyFeedback(rec, fb) {
  const p = prof(rec.pid), changes = [];
  for (const [ex, f] of Object.entries(fb || {})) {
    if (!f || !EX[ex]) continue;
    const max = EX[ex].v.length, cur = clamp(p.levels[ex] || 1, 1, max), nv = clamp(cur + f, 1, max);
    if (nv !== cur) { p.levels[ex] = nv; changes.push({ pid: rec.pid, ex, from: cur, to: nv }); }
  }
  rec.fb = fb || {}; p.updated = Date.now();
  save();
  return changes;
}

/* ============================ вес, замеры, тесты ============================ */
function weights(pid) {
  const days = S.days[pid] || {}, out = [];
  for (const d of Object.keys(days).sort()) { const w = parseFloat(days[d].weight); if (w > 20) out.push({ d, w }); }
  return out;
}
function avg7(date, ws) {
  const from = addDays(date, -6);
  const v = ws.filter(x => x.d >= from && x.d <= date).map(x => x.w);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
function weightTrend(pid) {
  const ws = weights(pid);
  if (ws.length < 2) return null;
  const first = ws[0].d, last = ws[ws.length - 1].d, span = daysBetween(first, last);
  const nowAvg = avg7(last, ws), firstAvg = avg7(addDays(first, 6), ws);
  const weekAgoAvg = span >= 7 ? avg7(addDays(last, -7), ws) : null;
  return { first, last, span, n: ws.length, nowAvg, firstAvg, weekAgoAvg,
    deltaWeek: weekAgoAvg != null ? nowAvg - weekAgoAvg : null, deltaTotal: nowAvg - firstAvg };
}
const measuresOf = pid => S.measures.filter(m => m.pid === pid).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.ts - b.ts);
const testsOf = pid => S.tests.filter(m => m.pid === pid).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.ts - b.ts);
function firstLast(arr, key) {
  const v = arr.filter(x => x[key] != null && x[key] !== '');
  if (!v.length) return null;
  return { first: +v[0][key], last: +v[v.length - 1][key], firstD: v[0].date, lastD: v[v.length - 1].date, n: v.length };
}
function moodStats(pid) {
  const ss = S.sessions.filter(s => (!pid || s.pid === pid) && s.moodBefore && s.moodAfter);
  if (!ss.length) return { n: 0 };
  const b = ss.reduce((a, s) => a + s.moodBefore, 0) / ss.length, a = ss.reduce((x, s) => x + s.moodAfter, 0) / ss.length;
  const better = ss.filter(s => s.moodAfter >= s.moodBefore).length / ss.length;
  return { n: ss.length, before: b, after: a, better };
}
function checkinDue(pid) { const m = measuresOf(pid); return !m.length || daysBetween(m[m.length - 1].date, today()) >= 7; }
function testDue(pid) { const t = testsOf(pid); return !t.length || daysBetween(t[t.length - 1].date, today()) >= 14; }
function weeksSinceStart(pid) { return Math.max(0, Math.floor(daysBetween(prof(pid).start, today()) / 7)); }

/* ============================ подсказки тренера ============================ */
function coachLine(seed) {
  const all = [...COACH_LINES.humor, ...COACH_LINES.support, ...COACH_LINES.strict];
  if (seed == null) return pick(all);
  return all[Math.abs(seed) % all.length];
}
function suggestFor(left) {
  if (left <= 1) return 'один Минимум';
  if (left <= 2) return 'два Минимума';
  if (left <= 3) return 'одна Короткая';
  if (left <= 5) return 'одна Полная';
  if (left <= 8) return 'Полная + Короткая';
  return 'две Полные и пара Коротких';
}

function insights() {
  const out = [], t = today(), dow = parseD(t).getDay();
  for (const a of S.alarms) if (!a.done && a.at <= Date.now())
    out.push({ tone: 'warn', icon: '⏰', html: `<b>Вы просили напомнить:</b> ${esc(a.text)}`, actions: [{ act: 'alarmDone', id: a.id, label: 'Иду!' }] });

  const cn = S.household.coachNote;
  if (cn && cn.text && daysBetween(cn.date, t) <= 14)
    out.push({ tone: 'ai', icon: '🤖', html: `<b>Заметка тренера-ИИ (${fmtD(cn.date)}):</b> ${esc(cn.text)}`, actions: [{ act: 'dismissNote', label: 'Скрыть' }] });
  for (const pid of PIDS) {
    const n = prof(pid).note;
    if (n && n.text && daysBetween(n.date, t) <= 14)
      out.push({ tone: 'ai', icon: '🤖', html: `<b>${esc(prof(pid).name)}:</b> ${esc(n.text)}`, actions: [{ act: 'dismissNote', pid, label: 'Скрыть' }] });
  }

  for (const pid of PIDS) {
    const p = prof(pid), nm = esc(p.name), run = skipRun(pid), doneToday = dayStatus(pid, t) === 'done';
    const acked = run.start && S.events.some(e => e.type === 'forfeit' && e.pid === pid && e.start === run.start);
    if (run.len >= 2 && !acked) {
      const partner = prof(PIDS.find(x => x !== pid));
      out.push({ key: 'forfeit', tone: 'bad', icon: '🎲', html: `<b>${nm}: ${dayWord(run.len)} без тренировки подряд.</b> По договору — фант: ${esc(partner.name)} выбирает из вашего списка или тянет наугад. А сегодня — просто Минимум, без «начну с понедельника».`, actions: [{ act: 'forfeitPick', pid, start: run.start, label: '🎲 Выбрать фант' }, { act: 'help', topic: 'forfeit', label: 'Что такое фант?' }] });
    }
    else if (run.len === 1 && !doneToday) {
      if (dayStatus(pid, addDays(t, -1)) === 'joker')
        out.push({ key: 'joker', tone: 'info', icon: '🃏', html: `<b>${nm}: вчера без тренировки — сработал джокер, 🔥 цепочка цела.</b> Осталось ${jokersLeft(pid)}. Сегодня хотя бы Минимум: второй день подряд — уже фант.` });
      else
        out.push({ key: 'miss', tone: 'warn', icon: '🔁', html: `<b>${nm}: вчера пропуск</b> — джокеров на неделю уже не было. Правило «не пропускай дважды»: сегодня хватит Минимума, а за возвращение +1 очко.` });
    }
  }

  const noTest = PIDS.filter(id => !testsOf(id).length), noMeas = PIDS.filter(id => !measuresOf(id).length);
  if (noTest.length || noMeas.length) {
    const acts = [];
    if (noMeas.length) acts.push({ act: 'openCheckin', label: '📏 Замеры' });
    if (noTest.length) acts.push({ act: 'openTest', label: '💪 Тест силы' });
    out.push({ key: 'baseline', tone: 'warn', icon: '📍', html: `<b>Нужна стартовая точка.</b> Без стартовых замеров и теста через месяц вы не увидите, сколько прошли, — и снова покажется, что «результата нет». 10 минут, один раз.`, actions: acts });
  } else {
    const due = PIDS.filter(checkinDue);
    if (due.length && (dow === 0 || dow === 1 || due.some(id => daysBetween(measuresOf(id).slice(-1)[0].date, t) >= 9)))
      out.push({ key: 'checkin', tone: 'info', icon: '📏', html: `<b>Пора на замеры недели:</b> талия, боль в шее, раз в 2 недели — фото. 3 минуты.`, actions: [{ act: 'openCheckin', label: '📏 Замеры' }] });
    const tdue = PIDS.filter(testDue);
    if (tdue.length)
      out.push({ tone: 'info', icon: '💪', html: `<b>Прошло 2 недели — пора на тест силы.</b> Скорее всего, цифры вас приятно удивят.`, actions: [{ act: 'openTest', label: 'Пройти тест' }] });
  }

  for (const pid of PIDS) {
    const p = prof(pid);
    const recent = S.sessions.filter(s => s.pid === pid && (s.kind === 'short' || s.kind === 'full') && daysBetween(s.date, t) <= 14).length;
    if (recent >= 5 && p.tempo < TEMPOS.length - 1 && daysBetween(p.tempoChanged || p.start, t) >= 14) {
      const nx = TEMPOS[p.tempo + 1];
      out.push({ tone: 'good', icon: '📈', html: `<b>${esc(p.name)}: пора поднять темп.</b> ${recent} тренировок за 2 недели — тело готово к режиму «${nx.name}» (${nx.work} с работа / ${nx.rest} с отдых).`, actions: [{ act: 'tempoUp', pid, label: 'Поднять темп' }] });
    }
  }

  for (const pid of PIDS) {
    const p = prof(pid), tr = weightTrend(pid);
    if (!tr || tr.n < 5 || tr.deltaWeek == null || daysBetween(tr.last, t) > 1) continue;
    const dw = tr.deltaWeek, early = daysBetween(p.start, t) <= 21;
    if (dw <= -0.1) out.push({ tone: 'good', icon: '📉', html: `<b>${esc(p.name)}: ${fmtSigned(dw)} кг за неделю</b> по средней линии. Отличный темп — так и держим.` });
    else if (dw >= 0.2 && early) out.push({ tone: 'info', icon: '💧', html: `<b>${esc(p.name)}: средний вес подрос на ${fmtNum(dw)} кг.</b> Первые недели тренировок это нормально: мышцы держат воду для восстановления. Смотрите на талию и силу.` });
    else if (dw >= 0.2) out.push({ tone: 'warn', icon: '🔎', html: `<b>${esc(p.name)}: средний вес растёт (${fmtSigned(dw)} кг).</b> Проверьте 3 главные дыры: вкусовая вода с сахаром, печенье и чипсы вечером, пиво. Галочки еды в дневнике помогут найти виновника.` });
  }

  const justStarted = S.onboardedAt && daysBetween(S.onboardedAt, t) < 3;
  const synced = typeof SYNC !== 'undefined' && (SYNC.on || syncAvailable());      // облачная версия синхронизирует сама
  if (!synced && S.household.devices === 'two' && dow === 0 && !S.events.some(e => e.type === 'export' && daysBetween(e.date, t) < 6))
    out.push({ key: 'sync', tone: 'info', icon: '📲', html: `<b>Обменяйтесь данными:</b> «Ещё → Данные и ИИ → Сохранить копию» — отправьте файл в мессенджер и загрузите на втором телефоне. Записи объединятся.` });
  /* в конце недели — описать еду словами (вс; в пн — за прошлую неделю) */
  const fwWs = dow === 1 ? addDays(weekStart(t), -7) : weekStart(t), fwMiss = PIDS.filter(id => !((S.foodWeek || {})[fwWs] || {})[id] && prof(id).start <= addDays(fwWs, 6));
  if ((dow === 0 || dow === 1) && S.onboarded && fwMiss.length)
    out.push({ key: 'foodweek', tone: 'info', icon: '🍽', html: `<b>Как ели на ${dow === 1 ? 'прошлой' : 'этой'} неделе?</b> Пару фраз своими словами — ${fwMiss.map(id => esc(prof(id).name)).join(' и ')}. Без калорий, на глаз: ИИ разберёт это в отчёте.`, actions: [{ act: 'foodWeekGo', ws: fwWs, label: '✍️ Написать' }] });
  const lastAi = (S.aiNotes || []).slice(-1)[0], since = S.onboardedAt || PIDS.map(id => prof(id).start).sort()[0];
  if ((dow === 0 || dow === 1) && S.onboarded && daysBetween(since, t) >= 6 && (!lastAi || daysBetween(lastAi.date, t) >= 6))
    out.push({ key: 'ai', tone: 'info', icon: '🤖', html: `<b>Неделя прошла — время разбора с ИИ.</b> Скопируйте отчёт, отдайте ИИ, а его ответ сохраните: советы лягут в «Результаты недели от ИИ», а изменения программы применятся после проверки.`, actions: [{ act: 'goto', tab: 'more', sub: 'data', label: '🤖 Разбор с ИИ' }] });
  if (typeof weekPlan === 'function' && S.onboarded && !justStarted) {
    const target = (dow === 0 || dow === 6) ? addDays(weekStart(t), 7) : weekStart(t);
    if (!weekPlan(target) && (dow === 0 || dow === 6 || dow === 1))
      out.push({ key: 'plan', tone: 'info', icon: '🗓', html: `<b>Пора на планёрку — 3 минуты.</b> Кнопка под полоской недели ниже: итоги, план «что и когда» и челлендж.` });
  }

  if ([4, 5, 6, 0].includes(dow)) for (const pid of PIDS) {
    const p = prof(pid), left = p.weeklyGoal - weekPoints(pid);
    if (weekStart(p.start) === weekStart(t)) continue;           // в неделю старта нормой не пугаем
    if (left > 0) out.push({ tone: 'info', icon: '🎯', html: `<b>${esc(p.name)}: до нормы недели ${pts(left)}</b> — это ${suggestFor(left)}. ${dow === 0 ? 'Неделя заканчивается сегодня.' : ''}` });
  }

  for (const pid of PIDS) {
    const s = streak(pid);
    if ([3, 7, 14, 21, 30, 50, 66, 100].includes(s) && dayStatus(pid, t) === 'done')
      out.push({ tone: 'good', icon: '🔥', html: `<b>${esc(prof(pid).name)}: ${dayWord(s)} подряд!</b> ${s === 66 ? 'Примерно столько в среднем нужно, чтобы привычка стала автоматической.' : s >= 21 ? 'Это уже не мотивация, это характер.' : 'Цепочку жалко рвать — и не надо.'}` });
  }
  return out;
}

/* ============================ экспорт / импорт ============================ */
const SCHEMA_NOTES = {
  about: 'Экспорт приложения «Ленивый тренер». Даты — локальные YYYY-MM-DD; день начинается в 04:00 (поздние тренировки относятся к предыдущему дню). Профили: p1 — он, p2 — она.',
  sessions: 'Тренировки: kind = min (Минимум ~4 мин, 1 очко) | neck (Шея-спасатель ~6 мин, 2) | short (Короткая ~12 мин, 3) | full (Полная ~27 мин, 5) | test (тест силы, 3) | micro (Минутка, 0, не засчитывается) | stepper (степпер, 0). planned — что планировали; если сделали меньше, kind ниже. workout — программа A/B. bonus.comeback +1 за возвращение после настоящего пропуска (после джокера — нет), bonus.joint +1 за тренировку вдвоём. moodBefore/moodAfter 1–5. fb: {exerciseId: -1 тяжело | 1 легко}. dur — секунды. note — заметка к тренировке. planned = custom — своя тренировка из блокнота: custom — название, items [{n — упражнение, v — количество, u — раз|мин|сек|подх|км}], stepperMin — минуты степпера из неё (они же в дневнике); kind = full, если ≥25 мин и ≥5 упражнений; short — ≥12 мин и ≥3 упражнений; min — ≥4 мин; иначе micro (без очков). Упражнения — по items, а без списка — по пунктам note. Если kind поправлен вручную (таймер отстал) — есть поле edited.',
  ownEx: 'household.ownEx — словарь своих упражнений: name, aliases, verdict (полезно | можно | не стоит), why.',
  ownTpl: 'household.ownTpl — «Мои тренировки», шаблоны своих тренировок: name, items [{n, v, u}], min — минут обычно; на главной кнопкой, запись — через окно записи.',
  days: 'Дневник по дням: weight кг (утром), steps шаги, stepper минуты степпера под сериал, food {id правила: true} — галочки правил еды (список — household.foodRules или стандартные drinks, evening, protein, veg), foodNote — что ел(а), словами, pause — больничный, skip {r: sick|tired|time|kid|away|lazy|other, t} — почему не занимались (sick ставит pause), tr {trackerId: true|число} — свои отметки (список в household.trackers), mood 1–5, note — заметка, u — время изменения.',
  measures: 'Замеры: waist (талия по пупку), hips, chest, thigh в см; photo — сделаны ли фото. (neck 0–10 и energy 1–5 — только в старых записях, больше не замеряются.)',
  tests: 'Тест силы: pushups (повторы, pushupLvl — вариант отжиманий 1–8, см. EX.pushup), plank (секунды), squats (повторов за 60 сек).',
  events: 'События: scenario (нажатие кнопки ситуации: lazy, ate, kid, guests, neckpain, sick), start (начали тренировку), joker (осознанный джокер), forfeit (фант принят: text — какой, pid — кто пропустил), patch (применён патч ИИ).',
  aiNotes: 'Сохранённые ответы ИИ — «результаты недели»: date, text (без JSON-патча). Последние — в разделе «Прошлые разборы ИИ».',
  forfeits: 'household.forfeits — список фантов, из которого партнёр выбирает (или наугад).',
  links: 'household.links — закладки (видео-тренировки, сайты): title, url, note, min — минут, если это тренировка; null — стандартный набор (ещё не меняли).',
  foodWeek: 'foodWeek — еда за неделю своими словами: { понедельник недели: { p1: текст, p2: текст } }.',
  profiles: 'levels — текущий уровень (номер варианта с 1) по каждому упражнению. program.A/B — 6 слотов: id упражнения или {ex, alt} (alt — замена, если нет инвентаря). tempo — индекс TEMPOS (0 Мягкий 30/30, 1 Обычный 40/20, 2 Бодрый 45/15, 3 Жаркий 50/10).',
  rules: 'Джокеры: jokersPerWeek в неделю (пн–вс) тратятся автоматически на пропущенные дни и сохраняют цепочку. Два дня подряд без тренировки = фант по договору. Бонус дня: +1 за 3 из 4 пищевых правил, +1 за шаги ≥ stepsGoal, +1 за степпер ≥15 мин (+2 за ≥30; минуты степпера из засчитанной своей тренировки не считаются), всего не больше +2 в день. Челлендж недели выполнен → +3 каждому; челленджи рассчитаны на несколько дней.',
  course: 'Курс-уроки: start — дата старта курса, done {lessonId: дата}, read {lessonId: дата}. Уроки d1–d28 ежедневно, w5–w12 еженедельно, сезонные ny/may/sea.',
  weeks: 'План недели по понедельнику: plan[0..6] (пн..вс) {kind: min|short|full|null, time}, beer — индекс «пивного» дня (0 = пн, −1 = нет), challenge — id челленджа.',
  ach: 'Открытые достижения: {"id|p1": дата} или {"id|team": дата}.'
};

function exportObj() { return { app: 'lazycoach', v: APP_VERSION, exportedAt: new Date().toISOString(), schema: SCHEMA_NOTES, state: S }; }

function downloadFile(name, text, type = 'application/json') {
  const blob = new Blob([text], { type: type + ';charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}

/* Индекс закрывающей скобки для '{' в позиции s (с учётом строк JSON) или -1 */
function matchBrace(t, s) {
  let depth = 0, inStr = false, bs = false;
  for (let i = s; i < t.length; i++) {
    const c = t[i];
    if (inStr) { if (bs) bs = false; else if (c === '\\') bs = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return -1;
}
/* Достаёт JSON из файла или из ответа ИИ. Предпочитает ПОСЛЕДНИЙ объект с "lazycoach_patch"
   (ИИ иногда сначала цитирует пример формата), не путается в фигурных скобках в пояснениях. */
function extractJSON(text) {
  const t = String(text || '').trim();
  try { return JSON.parse(t); } catch (e) { /* не чистый JSON — ищем внутри */ }
  const key = '"lazycoach_patch"';
  for (let pos = t.lastIndexOf(key); pos >= 0; pos = t.lastIndexOf(key, pos - 1)) {
    for (let s = t.lastIndexOf('{', pos); s >= 0; s = s > 0 ? t.lastIndexOf('{', s - 1) : -1) {
      const e = matchBrace(t, s);
      if (e < pos) continue;
      try { const o = JSON.parse(t.slice(s, e + 1)); if (o && o.lazycoach_patch) return o; } catch (err) { /* следующий кандидат */ }
    }
  }
  const a = t.indexOf('{'), e = a >= 0 ? matchBrace(t, a) : -1;
  if (a < 0 || e < 0) throw new Error('в тексте не найден JSON');
  return JSON.parse(t.slice(a, e + 1));
}

const isEx = id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(EX, id);
function validSlot(s) {
  if (typeof s === 'string') return isEx(s);
  return !!s && typeof s === 'object' && isEx(s.ex) && (!s.alt || isEx(s.alt));
}

function preparePatch(o) {
  const ch = [], ops = [];
  if (o.note) { ch.push(`Заметка тренера: «${String(o.note).slice(0, 200)}»`); ops.push(() => { S.household.coachNote = { text: String(o.note).slice(0, 800), date: today() }; }); }
  const h = o.household || {};
  if (h.jokersPerWeek != null) { const v = clamp(parseInt(h.jokersPerWeek), 0, 3); if (!isNaN(v)) { ch.push(`Джокеров в неделю: ${v}`); ops.push(() => { S.household.jokersPerWeek = v; }); } }
  if (h.stepsGoal != null) { const v = clamp(parseInt(h.stepsGoal), 2000, 20000); if (!isNaN(v)) { ch.push(`Цель по шагам: ${v}`); ops.push(() => { S.household.stepsGoal = v; }); } }
  for (const [pid, pp] of Object.entries(o.profiles || {})) {
    const p = prof(pid);
    if (!p || !pp) { ch.push(`⚠️ Неизвестный профиль «${pid}» — пропущен`); continue; }
    for (const [ex, lv] of Object.entries(pp.levels || {})) {
      if (!isEx(ex)) { ch.push(`⚠️ ${p.name}: неизвестное упражнение «${ex}» — пропущено`); continue; }
      const v = clamp(parseInt(lv), 1, EX[ex].v.length);
      if (isNaN(v)) continue;
      ch.push(`${p.name}: ${EX[ex].name} → ур. ${v} «${EX[ex].v[v - 1].n}»`);
      ops.push(() => { p.levels[ex] = v; });
    }
    if (pp.tempo != null) { const v = clamp(parseInt(pp.tempo), 0, TEMPOS.length - 1); if (!isNaN(v)) { ch.push(`${p.name}: темп → ${TEMPOS[v].name} (${TEMPOS[v].work}/${TEMPOS[v].rest})`); ops.push(() => { p.tempo = v; p.tempoChanged = today(); }); } }
    if (pp.weeklyGoal != null) { const v = clamp(parseInt(pp.weeklyGoal), 4, 40); if (!isNaN(v)) { ch.push(`${p.name}: норма недели → ${pts(v)}`); ops.push(() => { p.weeklyGoal = v; }); } }
    for (const L of ['A', 'B']) {
      const arr = pp.program && pp.program[L];
      if (!arr) continue;
      if (!Array.isArray(arr) || arr.length !== 6 || !arr.every(validSlot)) { ch.push(`⚠️ ${p.name}: программа ${L} некорректна (нужно ровно 6 известных упражнений) — пропущена`); continue; }
      ch.push(`${p.name}: программа ${L} → ${arr.map(s => EX[typeof s === 'string' ? s : s.ex].name).join(', ')}`);
      ops.push(() => { p.program[L] = JSON.parse(JSON.stringify(arr)); });
    }
    if (pp.note) { ch.push(`${p.name}: личная заметка «${String(pp.note).slice(0, 120)}»`); ops.push(() => { p.note = { text: String(pp.note).slice(0, 800), date: today() }; }); }
    ops.push(() => { p.updated = Date.now(); });
  }
  /* словарь своих упражнений: правильные названия, синонимы и оценка пользы */
  const lib = Array.isArray(o.ownExercises) ? o.ownExercises.slice(0, 40) : [], newLib = JSON.parse(JSON.stringify(S.household.ownEx || []));
  for (const e of lib) {
    if (!e || typeof e !== 'object' || !String(e.name || '').trim()) continue;
    const name = String(e.name).trim().slice(0, 50), aliases = (Array.isArray(e.aliases) ? e.aliases : []).map(a => String(a).trim().slice(0, 50)).filter(Boolean).slice(0, 12);
    const verdict = OWN_VERDICTS[e.verdict] ? e.verdict : null, why = String(e.why || '').trim().slice(0, 240);
    const cur = newLib.find(x => normName(x.name) === normName(name)) || ownExFind(name, newLib) || aliases.map(a => ownExFind(a, newLib)).find(Boolean);
    if (cur) {        // переименование: старое название остаётся синонимом, чтобы старые записи и рост не разъехались
      cur.aliases = [...new Set([...(cur.aliases || []), ...aliases, cur.name].filter(a => normName(a) !== normName(name)))]; cur.name = name;
      if (verdict) cur.verdict = verdict; if (why) cur.why = why;
    }
    else newLib.push({ name, aliases: aliases.filter(a => normName(a) !== normName(name)), verdict, why });
    ch.push(`📚 ${name}${aliases.length ? ` ← ${aliases.map(a => `«${a}»`).join(', ')}` : ''}${verdict ? ` — ${OWN_VERDICTS[verdict]} ${verdict}` : ''}${why ? `: ${why}` : ''}`);
  }
  if (lib.length) {
    let ren = 0; for (const s of S.sessions) for (const x of (s.items || [])) { const f = ownExFind(x.n, newLib); if (f && f.name !== x.n) ren++; }
    if (ren) ch.push(`📚 Переименую в блокноте записей: ${ren}`);
    ops.push(() => { S.household.ownEx = newLib; ownExRenameAll(newLib); });
  }
  /* свои тренировки, описанные словами: ИИ переводит их в записи блокнота */
  const seen = new Set();          // дубли внутри одного ответа
  for (const w of (Array.isArray(o.workouts) ? o.workouts.slice(0, 10) : [])) {
    if (!w || typeof w !== 'object') continue;
    const pids = pidsFromWho(w.who), name = String(w.name || '').trim().slice(0, 40) || 'Своя тренировка';
    if (!pids.length) { ch.push(`⚠️ Тренировка «${name}»: не понял, чья («${String(w.who ?? '')}»). Нужно p1, p2, имя из профиля или «вдвоём» — пропущена`); continue; }
    const date = /^\d{4}-\d{2}-\d{2}$/.test(w.date || '') && w.date <= today() ? w.date : today();
    const items = cleanOwnItems(w.items), mins = clamp(Math.round(numOr(w.min ?? w.minutes) || 0), 0, 600);
    if (!items.length && !mins) { ch.push(`⚠️ Тренировка «${name}»: нет ни упражнений, ни минут — пропущена`); continue; }
    const key = [pids.join('+'), date, name, mins].join('|');
    if (seen.has(key) || S.sessions.some(s => pids.includes(s.pid) && s.date === date && s.custom === name && s.dur === mins * 60)) { ch.push(`Тренировка «${name}» за ${fmtD(date)} уже записана — пропускаю`); continue; }
    seen.add(key);
    const kind = ownCredit(mins, items, w.note);
    ch.push(`📓 ${pids.map(id => prof(id).name).join(' и ')} · ${fmtD(date)}: ${name}, ${mins} мин${items.length ? ' — ' + items.map(ownItemText).join(', ') : ''}${w.note ? ` («${String(w.note).slice(0, 80)}»)` : ''} → ${kind === 'micro' ? 'в блокнот без очков' : `засчитается как ${KINDS[kind].name}, +${KINDS[kind].points}`}`);
    ops.push(() => logOwnWorkout({ pids, date, min: mins, items, name, note: w.note }));
  }
  return { ch, apply: () => { ops.forEach(f => f()); logEvent('patch', { n: ch.length }); S.household.updated = Date.now(); save(); } };
}

/* Слияние экспорта с другого устройства. Записи-события объединяются по id, дни дневника — по полям,
   профили и настройки — по времени изменения (у значений по умолчанию updated = 0, они не затирают настоящие). */
function mergeIn(remote, opts = {}) {
  const rs = remote.state || remote; let added = 0;
  for (const k of ['sessions', 'measures', 'tests', 'events', 'spent', 'jarPaid', 'aiNotes']) {
    if (!Array.isArray(S[k])) S[k] = [];
    const have = new Set(S[k].map(x => x.id));
    for (const x of (rs[k] || [])) if (x && x.id && !have.has(x.id)) { S[k].push(x); added++; }
  }
  for (const pid of Object.keys(rs.days || {})) {
    if (!PIDS.includes(pid)) continue;
    if (!S.days[pid]) S.days[pid] = {};
    for (const [d, r] of Object.entries(rs.days[pid] || {})) {
      if (!r || typeof r !== 'object') continue;
      const l = S.days[pid][d];
      if (!l) { S.days[pid][d] = r; added++; continue; }
      const newer = (r.u || 0) > (l.u || 0), merged = newer ? { ...l, ...r } : { ...r, ...l };
      /* еда и свои отметки — по полям; пустые объекты не заводим (иначе «еда 0/4» у дней без отметок) */
      for (const k of ['food', 'tr']) if (l[k] || r[k]) merged[k] = newer ? { ...(l[k] || {}), ...(r[k] || {}) } : { ...(r[k] || {}), ...(l[k] || {}) };
      if (JSON.stringify(merged) !== JSON.stringify(l)) added++;
      S.days[pid][d] = merged;
    }
  }
  /* «Неделя словами» — тоже записи дневника */
  for (const [ws, w] of Object.entries(rs.foodWeek || {})) for (const [pid, txt] of Object.entries(w || {})) { S.foodWeek = S.foodWeek || {}; S.foodWeek[ws] = S.foodWeek[ws] || {}; if (txt && !S.foodWeek[ws][pid]) { S.foodWeek[ws][pid] = txt; added++; } }
  /* «только записи»: тренировки, тесты, замеры, дневник — настройки, профили, план и курс не трогаем */
  if (opts.recordsOnly) { S = migrate(S); save(); return added; }
  for (const rp of (rs.profiles || [])) {
    if (!rp || !PIDS.includes(rp.id)) continue;
    const i = S.profiles.findIndex(p => p.id === rp.id);
    if (i < 0) S.profiles.push(rp);
    else if ((rp.updated || 0) > (S.profiles[i].updated || 0)) S.profiles[i] = { ...S.profiles[i], ...rp };
  }
  const localH = S.household, rh = rs.household || {};
  if ((rh.updated || 0) > (localH.updated || 0)) S.household = { ...localH, ...rh };
  const union = (a, b) => { const o = { ...(a || {}) }; for (const [k, v] of Object.entries(b || {})) if (v && !o[k]) o[k] = v; return o; };
  S.household.contract = { ...(S.household.contract || {}), signed: union((localH.contract || {}).signed, (rh.contract || {}).signed) };
  S.household.env = union(localH.env, rh.env);
  if (rs.onboarded) S.onboarded = true;
  if (rs.course) {
    S.course = S.course || { start: today(), done: {}, read: {} };
    for (const k of ['done', 'read']) for (const [id, d] of Object.entries(rs.course[k] || {})) if (!S.course[k] || !S.course[k][id]) { S.course[k] = S.course[k] || {}; S.course[k][id] = d; added++; }
    if (rs.course.start && rs.course.start < (S.course.start || '9999')) S.course.start = rs.course.start;
  }
  for (const [ws, w] of Object.entries(rs.weeks || {})) { S.weeks = S.weeks || {}; const l = S.weeks[ws]; if (!l || (w.saved || '') > (l.saved || '')) { S.weeks[ws] = w; added++; } }
  for (const [k, d] of Object.entries(rs.ach || {})) { S.ach = S.ach || {}; if (!S.ach[k]) S.ach[k] = d; }
  for (const [dev, u] of Object.entries(rs.usage || {})) { if (!u || !u.n) continue; S.usage = S.usage || {}; const l = S.usage[dev] = S.usage[dev] || { since: u.since, n: {} }; for (const [k, n] of Object.entries(u.n)) l.n[k] = Math.max(l.n[k] || 0, +n || 0); }
  S = migrate(S); save();
  return added;
}
function replaceWith(remote) { S = migrate(remote.state || remote); save(); }

/* ============================ календарь (.ics) ============================ */
function icsEsc(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
function icsFold(line) {
  const enc = new TextEncoder(); let out = '', cur = '', bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > 74) { out += cur + '\r\n '; cur = ''; bytes = 1; }
    cur += ch; bytes += b;
  }
  return out + cur;
}
const icsLocal = d => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}T${pad2(d.getHours())}${pad2(d.getMinutes())}00`;
const icsUTC = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function atTime(dateStr, hhmm) { const d = parseD(dateStr); const [h, m] = String(hhmm || '21:00').split(':').map(Number); d.setHours(h || 0, m || 0, 0, 0); return d; }
function nextDow(dow) { const t = dstr(new Date()); const d = parseD(t); const diff = (dow - d.getDay() + 7) % 7; return addDays(t, diff); }

function buildICS(events, calName = 'Ленивый тренер') {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LazyCoach//RU', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + icsEsc(calName)];
  const stamp = icsUTC(new Date());
  for (const e of events) {
    L.push('BEGIN:VEVENT', 'UID:' + e.uid + '@lazycoach', 'DTSTAMP:' + stamp, 'DTSTART:' + icsLocal(e.start), 'DURATION:PT' + (e.min || 15) + 'M');
    if (e.rrule) L.push('RRULE:' + e.rrule);
    L.push('SUMMARY:' + icsEsc(e.title), 'DESCRIPTION:' + icsEsc(e.desc || ''));
    L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(e.title), 'TRIGGER:-PT0M', 'END:VALARM', 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(icsFold).join('\r\n') + '\r\n';
}

function reminderEvents() {
  const r = S.household.reminders, ev = [];
  const codes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  for (let dow = 0; dow < 7; dow++) {
    const [title, desc0] = REMINDER_TEXTS[dow], desc = jarOn() ? desc0 : desc0.replace(/ + переведите копилку на море/, '');
    ev.push({ uid: 'main-' + dow, start: atTime(nextDow(dow), r.main), rrule: 'FREQ=WEEKLY;BYDAY=' + codes[dow], title: '🏋️ ' + title, desc: desc + '\n\nУровни: Минимум 4 мин · Короткая 12 мин · Полная 27 мин.' });
  }
  ev.push({ uid: 'backup', start: atTime(nextDow(new Date().getDay()), r.backup), rrule: 'FREQ=DAILY', title: '🛟 Страховка: Минимум 4 минуты', desc: 'Если сегодня ещё не занимались — 4 минуты прямо сейчас. Не пропускаем два дня подряд. Уже занимались — смахните.' });
  ev.push({ uid: 'weekend', start: atTime(nextDow(6), r.weekend), rrule: 'FREQ=WEEKLY;BYDAY=SA,SU', title: '☀️ Ребёнок спит? Полная вдвоём', desc: 'Дневной сон — лучшее окно для Полной тренировки (27 мин) вдвоём: +1 бонус каждому.' });
  ev.push({ uid: 'checkin', start: atTime(nextDow(0), r.checkin), rrule: 'FREQ=WEEKLY;BYDAY=SU', title: '📏 Чек-ин: вес и талия', desc: 'Утром натощак: вес, талия по пупку. Раз в 2 недели — фото и тест силы. Переведите копилку на море.' });
  const t = parseD(today()); const first = new Date(t.getFullYear(), t.getMonth() + 1, 1);
  ev.push({ uid: 'fresh', start: atTime(dstr(first), '09:00'), rrule: 'FREQ=MONTHLY;BYMONTHDAY=1', title: '🌱 Новый месяц — свежий старт', desc: 'Что бы ни было в прошлом месяце — начинаем с чистого листа. Загляните в Прогресс: сравните с прошлым месяцем.' });
  return ev;
}

function onceEvent(minutes, text) {
  const start = new Date(Date.now() + minutes * 60e3);
  return buildICS([{ uid: 'once-' + uid(), start, min: 10, title: '🏋️ ' + text, desc: 'Ленивый тренер напоминает: ' + text }], 'Ленивый тренер — разовое');
}

/* ============================ отчёт для ИИ ============================ */
const AI_INSTRUCTIONS =
`Ты — личный тренер и практик по питанию для семейной пары. Тон смешанный: дружелюбно, с юмором, но честно и конкретно. Не стыди. Ниже — данные из их приложения.
Проанализируй:
1) Регулярность: дни с тренировкой, срывы (дни недели, ситуации из раздела «Ситуации», причины пропусков «не занимался(ась): …» в дневнике — найди закономерность и предложи если-то план под неё), работают ли джокеры и правило «не пропускай дважды».
2) Результат: вес — ТОЛЬКО по 7-дневному среднему, не по отдельным дням. Талия, тесты силы, боль в шее, настроение до/после. Нормальный темп — 0,25–1% массы тела в неделю (≈0,5–1 кг; ближе к цели — медленнее). Первые 2–3 недели вес может стоять из-за воды.
3) Нагрузку: отзывы «легко/тяжело», уровни, темп, норма недели. Предложи прогрессию, если стабильно «легко» или тренировок много; облегчи, если срывы и «тяжело».
4) Питание: выполнение правил еды (галочки по дням) и раздел «Питание словами» — как они сами описали неделю на глаз. Калории не считай и не проси считать: оцени по описанию, что повторяется и где главная дыра, и предложи 1–2 конкретные замены под их привычки. Если регулярность хорошая, а средний вес не снижается 3+ недели — найди вероятную причину.
5) Свои тренировки (раздел «Блокнот») — это тоже тренировки: смотри упражнения, количество, минуты и заметки (часто там просто описание словами); отметь рост повторений и подскажи, как встроить их в программу. В разделе «Свои упражнения: словарь» есть новые названия — приведи их к правильным (как упражнение называется на самом деле) и оцени пользу каждого для их целей и шеи: полезно / можно / не стоит, коротко почему. Верни это в патче в "ownExercises".
6) Сверься с разделом «Прошлые разборы ИИ»: что из прошлых советов сделали, что нет. Не повторяй одно и то же — если совет не прижился, предложи вариант проще.
Ответ:
(а) 3–5 строк вывода по каждому;
(б) по 3 конкретных действия на следующую неделю каждому;
(в) одна короткая мотивирующая фраза в их стиле;
(г) если нужно что-то поменять в приложении — JSON-патч в блоке \`\`\`json (формат ниже). Меняй не больше 5 параметров за раз и объясни каждое изменение. Если человек в сообщении описал тренировку, сделанную по-своему, — добавь её в патч в "workouts", чтобы она записалась в блокнот.
Весь текст ответа (без JSON) приложение сохранит как «Результат недели от ИИ», поэтому пиши его так, чтобы через неделю было понятно без контекста.
Безопасность: если боль в шее отдаёт в руку, немеют пальцы, есть слабость, головокружение или сильная головная боль — рекомендуй врача и не повышай нагрузку на шею.`;

function patchSpec() {
  const ids = Object.entries(EX).map(([id, e]) => `${id} (${e.name}, уровней: ${e.v.length}${e.needs ? ', нужен ' + e.needs : ''})`).join('; ');
  return `Формат патча (вставляется в приложение: Ещё → Данные и ИИ → поле «Ответ ИИ» → «Применить ответ ИИ»):
\`\`\`json
{
  "lazycoach_patch": 1,
  "note": "Короткая общая заметка тренера — покажется на главном экране",
  "household": { "jokersPerWeek": 2, "stepsGoal": 7000 },
  "profiles": {
    "p1": { "levels": { "pushup": 5 }, "tempo": 1, "weeklyGoal": 14, "note": "личная заметка",
            "program": { "A": ["pushup","row","squat",{"ex":"pullapart","alt":"reversefly"},"deadbug","superman"] } },
    "p2": { "levels": { "bridge": 2 } }
  },
  "workouts": [
    { "who": "p1", "date": "${today()}", "name": "Своя тренировка", "min": 25,
      "items": [ { "n": "Степпер", "v": 20, "u": "мин" }, { "n": "Прыжки с хлопком", "v": 15, "u": "раз" } ],
      "note": "как прошло" }
  ],
  "ownExercises": [
    { "name": "Джампинг-джек", "aliases": ["прыжки с хлопком"], "verdict": "полезно", "why": "кардио без нагрузки на шею; колени мягкие" }
  ]
}
\`\`\`
Все поля необязательные. levels — номер варианта (с 1). tempo: 0 Мягкий 30/30, 1 Обычный 40/20, 2 Бодрый 45/15, 3 Жаркий 50/10. weeklyGoal: 4–40 очков. program.A/B — ровно 6 слотов: первые 2 идут в Минимум, первые 5 — в Короткую.
workouts — только тренировки, которые человек сам описал (не выдумывай): who — p1, p2, имя из профиля (${PIDS.map(id => `${id} = «${prof(id).name}»`).join(', ')}) или "вдвоём"; date YYYY-MM-DD (не позже сегодня); min — минут всего; items[].u — раз | мин | сек | подх | км. Засчитывается: от 4 минут — Минимум, от 12 минут и 3 упражнений — Короткая, от 25 минут и 5 упражнений — Полная, меньше 4 минут — запись без очков. Комплекс движений одной строкой — ${OWN_COMPLEX.map(x => `«${x}»`).join(' или ')} (бег на месте, прыжки, приседания под видео) — считается за 5 упражнений. Одинаковая запись повторно не добавится.
ownExercises — словарь своих упражнений: name — правильное название по-русски, aliases — как они это записали (точно как в блокноте), verdict — "полезно" | "можно" | "не стоит", why — коротко почему (с учётом целей и шеи). Записи блокнота с этими названиями приложение переименует само.
Допустимые id упражнений: ${ids}.`;
}

function aiReport(daysBack = 60) {
  const t = today(), L = [], h = S.household;
  const from = addDays(t, -daysBack + 1);
  L.push('# Ленивый тренер — отчёт для ИИ-тренера', `Сформирован: ${t}. Версия приложения: ${APP_VERSION}.`, '');
  L.push('## Инструкция для ИИ', AI_INSTRUCTIONS, '');
  L.push('## О нас', h.context || '', '');
  const dl = h.deadline;
  L.push('## Цель и правила',
    `- Дедлайн: «${dl.title}» — ${dl.date} (осталось ${daysBetween(t, dl.date)} дн.).`,
    `- Инвентарь: ${EQUIPMENT.map(e => `${e.name}: ${h.equipment[e.id] ? 'есть' : 'нет'}`).join('; ')}; плюс степпер, упоры, коврик, гантели 2×2 и 2×4 кг.`,
    `- Джокеров в неделю: ${h.jokersPerWeek}. Цель по шагам: ${h.stepsGoal}. ${jarOn() ? `Копилка: ${h.jar.perWorkout} ₽ за тренировку → «${h.jar.goal}» (накоплено ${fmtRub(jarEarned())}, переведено ${fmtRub(jarPaidSum())}).` : 'Копилка выключена — деньги не обсуждать.'}`,
    `- Очки: Минимум 1, Шея-спасатель 2, Короткая 3, Полная 5, тест 3; +1 за возвращение после настоящего пропуска (после джокера — нет), +1 за тренировку вдвоём; бонус дня (не больше +2): еда ${foodGoal()} из ${foodRules().length} +1, шаги +1, степпер 15/30 мин +1/+2 (без минут, уже засчитанных своей тренировкой).`,
    `- Правила еды (галочки за день): ${foodRules().map(r => `${r.id} — «${r.name}»`).join('; ')}.`, '');

  for (const pid of PIDS) {
    const p = prof(pid), tr = weightTrend(pid);
    L.push(`## Профиль ${pid} — ${p.name} (${p.sex === 'm' ? 'м' : 'ж'}, ${p.age} лет, ${p.height} см)`);
    L.push(`- Старт в приложении: ${p.start} (недель: ${weeksSinceStart(pid)}). Вес на старте: ${p.startWeight ?? '—'} кг, цель: ${p.goalWeight ?? '—'} кг.`);
    if (tr) L.push(`- Вес (7-дн. среднее): первая неделя ${fmtNum(tr.firstAvg)} → сейчас ${fmtNum(tr.nowAvg)} кг (${fmtSigned(tr.deltaTotal)} за ${tr.span} дн.; за последнюю неделю ${tr.deltaWeek == null ? '—' : fmtSigned(tr.deltaWeek)}). Взвешиваний: ${tr.n}.`);
    L.push(`- Зачем (своими словами): ${p.why.filter(Boolean).map(w => `«${w}»`).join('; ') || '—'}`);
    L.push(`- Темп: ${TEMPOS[p.tempo].name} ${TEMPOS[p.tempo].work}/${TEMPOS[p.tempo].rest} (с ${p.tempoChanged}). Норма недели: ${p.weeklyGoal} очков. Цепочка: ${streak(pid)} дн., лучшая: ${bestStreak(pid)}. Очков в банке наград: ${bank(pid)}.`);
    for (const Lt of ['A', 'B']) L.push(`- Программа ${Lt} «${PROGRAM_TITLES[p.sex][Lt]}»: ` + p.program[Lt].map(s => { const id = slotId(s); const v = variant(pid, id); return `${id} ур.${v.lvl} «${v.v.n}»`; }).join(', '));
    const extra = ['latraise', 'chintuck', 'wallangel', 'thoracic', 'pullapart', 'reversefly', 'ytw', 'plank', 'stepper'].map(id => { const v = variant(pid, id); return `${id} ур.${v.lvl}`; }).join(', ');
    L.push(`- Блоки для шеи/разминки/финиша: ${extra}`);
    const ms = moodStats(pid);
    if (ms.n) L.push(`- Настроение до → после тренировки: ${fmtNum(ms.before)} → ${fmtNum(ms.after)} из 5 (n=${ms.n}; лучше или так же — ${Math.round(ms.better * 100)}%).`);
    L.push('');
  }

  L.push('## По неделям (последние 8)', '| Неделя (пн) | Кто | Мин/Шея/Кор/Полн/Тест | Своих | Минут трен. | Очки / норма | Джокеры / пропуски | Вес ср. | Талия | Еда ср. (правил) | Шаги ср. | Степпер мин |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (let w = 7; w >= 0; w--) {
    const ws = addDays(weekStart(t), -7 * w), we = addDays(ws, 6);
    for (const pid of PIDS) {
      const p = prof(pid);
      if (we < p.start) continue;
      const ss = S.sessions.filter(s => s.pid === pid && s.date >= ws && s.date <= we);
      const cnt = k => ss.filter(s => s.kind === k).length;
      let jk = 0, ms = 0, food = [], steps = [], stp = 0;
      for (let d = ws; d <= we && d <= t; d = addDays(d, 1)) {
        const st = dayStatus(pid, d); if (st === 'joker') jk++; if (st === 'miss') ms++;
        const r = dayRec(pid, d); if (Object.keys(r.food || {}).length) food.push(foodCount(pid, d)); if (r.steps) steps.push(r.steps); stp += r.stepper || 0;
      }
      const wsArr = weights(pid).filter(x => x.d >= ws && x.d <= we).map(x => x.w);
      const mm = measuresOf(pid).filter(m => m.date >= ws && m.date <= we).slice(-1)[0] || {};
      const avg = a => a.length ? fmtNum(a.reduce((x, y) => x + y, 0) / a.length) : '—';
      L.push(`| ${ws} | ${p.name} | ${cnt('min')}/${cnt('neck')}/${cnt('short')}/${cnt('full')}/${cnt('test')} | ${ss.filter(isOwn).length} | ${weekMinutes(pid, ws)} | ${weekPoints(pid, ws)} / ${p.weeklyGoal} | ${jk} / ${ms} | ${avg(wsArr)} | ${mm.waist ?? '—'} | ${avg(food)} | ${steps.length ? Math.round(steps.reduce((a, b) => a + b, 0) / steps.length) : '—'} | ${stp || '—'} |`);
    }
  }
  L.push('');

  L.push('## Дневник последних 21 дня', `| Дата | ${prof('p1').name} | ${prof('p2').name} |`, '|---|---|---|');
  for (let i = 20; i >= 0; i--) {
    const d = addDays(t, -i);
    const cell = pid => {
      const st = dayStatus(pid, d);
      if (st === 'before' || st === 'future') return '—';
      const ss = S.sessions.filter(s => s.pid === pid && s.date === d).map(s => (isOwn(s)
        ? `своя «${s.custom || 'тренировка'}» ${Math.round((s.dur || 0) / 60)} мин${s.items ? ` [${s.items.map(ownItemText).join(', ')}]` : ''} = ${KINDS[s.kind]?.name || s.kind} +${s.points}`
        : `${KINDS[s.kind]?.name || s.kind}${s.workout ? ' ' + s.workout : ''} +${s.points}`)
        + `${s.joint ? ' вдвоём' : ''}${s.moodBefore && s.moodAfter ? ` настр. ${s.moodBefore}→${s.moodAfter}` : ''}${s.note ? ` (заметка: «${String(s.note).slice(0, 100)}»)` : ''}`);
      const r = dayRec(pid, d), parts = [];
      if (ss.length) parts.push(ss.join(', ')); else parts.push({ joker: 'джокер', miss: 'ПРОПУСК', pause: 'больничный', today: 'сегодня ещё нет', done: 'степпер' }[st] || st);
      if (r.weight) parts.push(`вес ${fmtNum(+r.weight)}`);
      if (r.skip) parts.push(`не занимался(ась): ${(SKIP_REASONS.find(x => x.id === r.skip.r) || { name: r.skip.r }).name}${r.skip.t ? ' — ' + String(r.skip.t).split('|').join('/') : ''}`);
      if (Object.keys(r.food || {}).length) parts.push(`еда ${foodCount(pid, d)}/${foodRules().length}`);
      if (r.foodNote) parts.push(`ел(а): «${String(r.foodNote).slice(0, 120)}»`);
      if (r.steps) parts.push(`шаги ${r.steps}`);
      if (r.stepper) parts.push(`степпер ${r.stepper} мин`);
      for (const x of (S.household.trackers || [])) { const v = (r.tr || {})[x.id]; if (v != null && v !== false) parts.push(`${x.name}${x.type === 'num' ? ' ' + v + (x.unit ? ' ' + x.unit : '') : ' ✓'}`); }
      if (r.mood) parts.push(`настроение ${r.mood}/5`);
      if (r.note) parts.push(`заметка: «${String(r.note).slice(0, 120)}»`);
      return parts.join('; ');
    };
    L.push(`| ${d} ${DOW_SHORT[parseD(d).getDay()]} | ${cell('p1')} | ${cell('p2')} |`);
  }
  L.push('');

  L.push('## Тесты силы', '| Дата | Кто | Отжимания (вариант) | Планка, с | Приседания за 60 с |', '|---|---|---|---|---|');
  for (const x of [...S.tests].sort((a, b) => a.date < b.date ? -1 : 1)) L.push(`| ${x.date} | ${prof(x.pid)?.name} | ${x.pushups ?? '—'} (ур.${x.pushupLvl ?? '?'}) | ${x.plank ?? '—'} | ${x.squats ?? '—'} |`);
  L.push('', '## Замеры', '| Дата | Кто | Вес | Талия | Бёдра | Грудь | Бедро | Фото |', '|---|---|---|---|---|---|---|---|');
  for (const x of [...S.measures].sort((a, b) => a.date < b.date ? -1 : 1)) L.push(`| ${x.date} | ${prof(x.pid)?.name} | ${x.weight ?? '—'} | ${x.waist ?? '—'} | ${x.hips ?? '—'} | ${x.chest ?? '—'} | ${x.thigh ?? '—'} | ${x.photo ? 'да' : ''} |`);
  L.push('');

  const fbFrom = addDays(t, -14), fbAgg = {};
  for (const s of S.sessions) if (s.date >= fbFrom) for (const [ex, f] of Object.entries(s.fb || {})) {
    const k = `${prof(s.pid)?.name}: ${ex}`; fbAgg[k] = fbAgg[k] || { easy: 0, hard: 0 };
    if (f > 0) fbAgg[k].easy++; if (f < 0) fbAgg[k].hard++;
  }
  L.push('## Отзывы об упражнениях за 14 дней (легко ⬆ / тяжело ⬇)');
  const fbk = Object.keys(fbAgg);
  L.push(fbk.length ? fbk.map(k => `- ${k}: легко ×${fbAgg[k].easy}, тяжело ×${fbAgg[k].hard}`).join('\n') : '- нет отзывов (все «в самый раз»)');
  L.push('');

  const evFrom = addDays(t, -30), sc = {};
  for (const e of S.events) if (e.date >= evFrom && e.type === 'scenario') sc[e.key] = (sc[e.key] || 0) + 1;
  const started = S.events.filter(e => e.date >= evFrom && e.type === 'start').length;
  L.push('## Ситуации за 30 дней (нажатия кнопок)');
  L.push(Object.keys(sc).length ? Object.entries(sc).map(([k, v]) => `- ${(SCENARIOS.find(s => s.id === k) || {}).title || k}: ${v}`).join('\n') : '- не нажимали');
  L.push(`- Начатых тренировок: ${started}, записанных: ${S.sessions.filter(s => s.date >= evFrom).length}.`, '');

  if (typeof LESSONS !== 'undefined') {
    const main = LESSONS.filter(x => !x.season), done = Object.keys(S.course.done || {});
    const cur = weekStart(t), plan = weekPlan(cur), cs = challengeState(cur);
    const DN = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
    L.push('## Курс, звания, челлендж, план недели',
      `- Курс: день ${courseDay()}, пройдено уроков ${main.filter(x => done.includes(x.id)).length} из ${main.length}${done.length ? ` (последние: ${done.slice(-5).join(', ')})` : ''}.`,
      `- Звания: ${PIDS.map(id => { const r = rankOf(id); return `${prof(id).name} — ${r.r.name} (${r.pts} очков)`; }).join('; ')}.`,
      `- Достижений открыто: ${Object.keys(S.ach || {}).length} из ${ACHIEVEMENTS.reduce((a, x) => a + (x.team ? 1 : 2), 0)}.`,
      `- Челлендж этой недели: «${cs.c.title}» — ${cs.c.scope === 'team' ? `${cs.team}/${cs.c.target}` : PIDS.map(id => `${prof(id).name} ${cs.per[id]}/${cs.c.target}`).join(', ')}${cs.done ? ' (выполнен)' : ''}.`,
      `- План этой недели: ${plan ? plan.map((r, i) => `${DN[i]} ${r.kind ? KINDS[r.kind].name + (r.time ? ' ' + r.time : '') : '—'}`).join(', ') : 'не составлен'}.`, '');
  }
  const own = S.sessions.filter(s => isOwn(s) && s.date >= from).sort((a, b) => a.date < b.date ? -1 : 1);
  L.push(`## Блокнот: свои тренировки за ${daysBack} дней`);
  if (own.length) {
    L.push('| Дата | Кто | Что | Минут | Упражнения | Засчитано | Заметка |', '|---|---|---|---|---|---|---|');
    for (const s of own) L.push(`| ${s.date} | ${prof(s.pid)?.name} | ${s.custom || '—'} | ${Math.round((s.dur || 0) / 60)} | ${(s.items || []).map(ownItemText).join(', ') || '—'} | ${KINDS[s.kind]?.name || s.kind} +${s.points} | ${s.note ? String(s.note).replace(/\|/g, '/').replace(/\n/g, ' ') : ''} |`);
    for (const pid of PIDS) {
      const st = ownStats(pid).filter(e => e.pts.length >= 2);
      if (st.length) L.push(`- Рост своих упражнений, ${prof(pid).name}: ` + st.slice(0, 8).map(e => `${e.n} ${e.first.v}→${e.last.v} ${e.u} (лучшее ${e.best}, записей ${e.pts.length})`).join('; '));
    }
  } else L.push('- своих тренировок не записывали');
  L.push('');
  L.push('## Питание словами (по неделям, на глаз — без калорий)');
  const fwk = Object.keys(S.foodWeek || {}).filter(ws => ws >= addDays(weekStart(t), -7 * 7)).sort();
  const fwl = []; for (const ws of fwk) for (const pid of PIDS) { const x = (S.foodWeek[ws] || {})[pid]; if (x) fwl.push(`- Неделя с ${ws}, ${prof(pid).name}: «${String(x).replace(/\n/g, ' ').slice(0, 600)}»`); }
  L.push(fwl.length ? fwl.join('\n') : '- пока не описывали', '');
  const libx = S.household.ownEx || [], unk = ownExUnknown();
  L.push('## Свои упражнения: словарь');
  L.push(libx.length ? libx.map(e => `- ${e.name}${e.verdict ? ` — ${e.verdict}` : ''}${e.why ? ` (${e.why})` : ''}${(e.aliases || []).length ? `; синонимы: ${e.aliases.join(', ')}` : ''}`).join('\n') : '- словарь пока пуст');
  L.push(unk.length ? `- Новые названия — разбери их (ownExercises): ${unk.slice(0, 30).map(x => `«${x.n}» ×${x.c}`).join(', ')}` : '- новых названий нет');
  const texts = own.filter(s => !(s.items || []).length && s.note).slice(-8);
  if (texts.length) L.push('- Описания словами (без списка) — что из этого стоит записывать как упражнения:', ...texts.map(s => `  - ${s.date} ${prof(s.pid)?.name}: «${String(s.note).replace(/\n/g, ' ').slice(0, 200)}»`));
  const tpls = ownTplList();
  if (tpls.length) L.push('- Их «Мои тренировки» (шаблоны, которые они записывают чаще всего):', ...tpls.map(t => `  - «${t.name}»: ${t.items.map(ownItemText).join(', ')}${t.min ? ` · ${t.min} мин` : ''}`));
  L.push('');
  const notes = (S.aiNotes || []).slice(-3);
  L.push('## Прошлые разборы ИИ (последние 3, сначала старые)');
  L.push(notes.length ? notes.map(n => `### ${n.date}\n${n.text.length > 1500 ? n.text.slice(0, 1500) + ' …' : n.text}`).join('\n\n') : '- пока не было', '');
  L.push('## Формат ответа для приложения', patchSpec(), '');

  const slim = JSON.parse(JSON.stringify(S));
  slim.sessions = slim.sessions.filter(s => s.date >= from);
  slim.events = slim.events.filter(e => e.date >= from);
  for (const pid of Object.keys(slim.days)) for (const d of Object.keys(slim.days[pid])) if (d < from) delete slim.days[pid][d];
  delete slim.household.contract; delete slim.household.rewards; delete slim.alarms; delete slim.aiNotes;
  L.push(`## Сырые данные за ${daysBack} дней (JSON)`, '```json', JSON.stringify({ schema: SCHEMA_NOTES, state: slim }), '```');
  return L.join('\n');
}
