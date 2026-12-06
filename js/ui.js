/* Ленивый тренер — интерфейс: экраны, плеер, графики, модальные окна. */
'use strict';

const UI = { tab: 'today', who: 'both', level: 'short', logPid: 'p1', progPid: 'p1', progrPid: 'p1', theme: 'auto', open: {}, startHidden: false, allNotes: false };
const UI_KEY = DEMO ? 'lazycoach.demo.ui' : 'lazycoach.ui';
function loadUI() { try { Object.assign(UI, JSON.parse(localStorage.getItem(UI_KEY) || '{}')); } catch (e) { /* нет хранилища */ } UI.open = UI.open || {}; }
function saveUI() { try { localStorage.setItem(UI_KEY, JSON.stringify(UI)); } catch (e) { /* нет хранилища */ } }
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const whoPids = () => UI.who === 'both' ? [...PIDS] : [UI.who];
/* Настроение 1–5: шкала со словами вместо смайликов (значения в данных прежние: 1…5) */
const MOODS = ['плохо', 'так себе', 'норм', 'хорошо', 'отлично'];
const moodBtns = (act, cur, attrs = '') => MOODS.map((w, i) => `<button aria-pressed="${cur === i + 1}" data-act="${act}" ${attrs} data-v="${i + 1}" aria-label="Настроение ${i + 1} из 5 — ${w}"><b>${i + 1}</b><small>${w}</small></button>`).join('');

const TABS = [['today', 'Сегодня'], ['diary', 'Дневник'], ['food', 'Еда'], ['progress', 'Прогресс'], ['program', 'Программа'], ['links', 'Закладки'], ['more', 'Ещё']];

/* ============================ общие куски ============================ */
/* Эмодзи в начале сообщения становится иконкой, остальные эмодзи убираются */
function toast(msg, ms = 2800, action) {
  const w = $('#toasts'); const el = document.createElement('div');
  const { e, rest } = leadEmo(msg), n = emoName(e);
  el.className = 'toast' + (n ? '' : ' plain') + (action ? ' has-act' : '');
  el.innerHTML = `${n ? ico(n) : ''}<span>${esc(stripEmo(rest))}</span>${action ? `<button class="toast-act" data-act="${action.act}">${esc(action.label)}</button>` : ''}`;
  w.appendChild(el);
  setTimeout(() => el.remove(), ms);
  return el;
}

/* «Отменить» на несколько секунд после быстрых действий (удаление записи, +10 мин, «Засчитано как», фант…).
   Перед действием — снимок данных; отмена возвращает его целиком. Если за это время пришли изменения
   со второго телефона, снимок устарел — тогда не отменяем, чтобы не стереть чужое. */
let UNDO = null;
const undoPoint = () => ({ s: JSON.stringify(S), gen: SYNC.gen || 0 });
function toastUndo(msg, snap, ms = 6000) {
  if (UNDO && UNDO.el) UNDO.el.remove();
  UNDO = { ...snap, until: Date.now() + ms };
  UNDO.el = toast(msg, ms, { act: 'undo', label: 'Отменить' });
}
const THEME_BG = { light: '#eef0f7', dark: '#0a0c12' };
function applyTheme() {
  const r = document.documentElement;
  if (UI.theme === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', UI.theme);
  $$('meta[name="theme-color"]').forEach(m => { const own = /dark/.test(m.media) ? 'dark' : 'light'; m.content = THEME_BG[UI.theme === 'auto' ? own : UI.theme]; });
}
function topbar(title, sub, extra) {
  return `<div class="topbar"><div class="grow"><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${DEMO ? '<span class="demo-badge">ДЕМО</span>' : ''}${extra || ''}</div>`;
}
const dataAttrs = a => Object.entries(a).filter(([k]) => k !== 'act' && k !== 'label').map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
function noteHtml(n) {
  const acts = (n.actions || []).map(a => `<button class="btn small ${n.tone === 'bad' || n.tone === 'warn' ? '' : 'ghost'}" data-act="${a.act}" ${dataAttrs(a)}>${iconLabel(esc(a.label))}</button>`).join('');
  return `<div class="note ${n.tone}"><span class="ic">${emoIco(n.icon, '', 'info')}</span><div>${n.html}${acts ? `<div class="act btn-row">${acts}</div>` : ''}</div></div>`;
}
const personSeg = (cur, act) => `<div class="seg">${PIDS.map(id => `<button aria-pressed="${cur === id}" data-act="${act}" data-v="${id}"><i class="dot ${id}"></i> ${esc(prof(id).name)}</button>`).join('')}</div>`;
const toggleRow = (attrs, checked, title, hint) => `<label class="toggle"><input type="checkbox" ${attrs} ${checked ? 'checked' : ''}><span class="t">${title}${hint ? `<small>${hint}</small>` : ''}</span></label>`;
const cell = x => (x == null || x === '') ? '—' : esc(x);
const minWord = m => m >= 60 && m % 60 === 0 ? `${m / 60} ${plural(m / 60, 'час', 'часа', 'часов')}` : `${m} минут`;

/* ============================ рендер ============================ */
/* Поле теряет фокус (change) ровно в момент нажатия на кнопку рядом: если пересобрать экран сразу, нажатие пропадёт.
   Поэтому render() из обработчиков change откладывается до отпускания пальца. */
let RENDER_DEFER = false, RENDER_WAIT = false, PTR_DOWN = false;
function flushRender(force) { if (RENDER_WAIT && (force || !PTR_DOWN)) { RENDER_WAIT = false; render(); } }
function render() {
  if (RENDER_DEFER) {
    if (!RENDER_WAIT) { RENDER_WAIT = true; setTimeout(() => flushRender(true), 900); }
    if (!PTR_DOWN) setTimeout(flushRender, 0);
    return;
  }
  RENDER_WAIT = false;
  if (UI.tab === 'guide') { UI.tab = 'more'; UI.moreSub = 'course'; }
  const fn = { today: renderToday, diary: renderDiary, food: renderFood, progress: renderProgress, program: renderProgram, links: renderLinks, more: renderMore }[UI.tab] || renderToday;
  $('#view').innerHTML = fn();
  $$('.tab').forEach(b => b.setAttribute('aria-current', b.dataset.tab === UI.tab ? 'page' : 'false'));
  bindCharts();
  if (!PL.on) notifyAchievements();
}
function renderTabbar() {
  $('#tabbar').innerHTML = `<div class="tabbar-inner">${TABS.map(([id, n]) => `<button class="tab" data-act="tab" data-tab="${id}">${ico(TAB_ICO[id])}<span>${n}</span></button>`).join('')}</div>`;
}

/* ---------------------------- Сегодня ---------------------------- */
/* Дневник можно листать назад, чтобы дописать пропущенный день */
let DIARY = null;
const diaryDate = () => (DIARY && DIARY < today()) ? DIARY : today();
/* ---------------------------- Прогресс ---------------------------- */
function tile(label, val, delta, cls) {
  return `<div class="tile"><div class="lbl">${label}</div><div class="val">${val}</div>${delta ? `<div class="delta ${cls || 'neutral'}">${delta}</div>` : ''}</div>`;
}
function tilesCard(pid) {
  const ss = S.sessions.filter(s => s.pid === pid && RANK[s.kind]);
  const mins = Math.round(S.sessions.filter(s => s.pid === pid).reduce((a, s) => a + (s.dur || 0), 0) / 60);
  const tr = weightTrend(pid), ms = measuresOf(pid), ts = testsOf(pid), mo = moodStats(pid);
  const w = firstLast(ms, 'waist'), nk = firstLast(ms, 'neck'), pu = firstLast(ts, 'pushups'), pl = firstLast(ts, 'plank'), sq = firstLast(ts, 'squats');
  const dcls = (d, upGood) => Math.abs(d) < 1e-9 ? 'neutral' : (d > 0) === upGood ? 'up-good' : 'bad';
  let h = '<div class="tiles">';
  h += tile('Тренировок', ss.length, `${mins} мин всего`);
  h += tile('Цепочка', `${ico('flame')}${streak(pid)}`, `лучшая: ${bestStreak(pid)}`);
  h += tr && tr.n >= 3 ? tile('Вес, среднее 7 дн.', `${fmtNum(tr.nowAvg)} кг`, `${fmtSigned(tr.deltaTotal)} кг со старта`, dcls(tr.deltaTotal, false)) : tile('Вес, среднее 7 дн.', '—', 'взвешивайтесь по утрам');
  h += w && w.n >= 2 ? tile('Талия', `${fmtNum(w.last)} см`, `${fmtSigned(w.last - w.first)} см со старта`, dcls(w.last - w.first, false)) : tile('Талия', w ? `${fmtNum(w.last)} см` : '—', 'замер раз в неделю');
  h += pu && pu.n >= 2 ? tile('Отжимания, макс.', pu.last, `${fmtSigned(pu.last - pu.first, 0)} со старта`, dcls(pu.last - pu.first, true)) : tile('Отжимания, макс.', pu ? pu.last : '—', 'тест раз в 2 недели');
  h += pl && pl.n >= 2 ? tile('Планка', `${pl.last} с`, `${fmtSigned(pl.last - pl.first, 0)} с со старта`, dcls(pl.last - pl.first, true)) : tile('Планка', pl ? `${pl.last} с` : '—', 'тест раз в 2 недели');
  h += sq && sq.n >= 2 ? tile('Приседания за 60 с', sq.last, `${fmtSigned(sq.last - sq.first, 0)} со старта`, dcls(sq.last - sq.first, true)) : tile('Приседания за 60 с', sq ? sq.last : '—', 'тест раз в 2 недели');
  h += nk && nk.n >= 2 ? tile('Шея, боль 0–10', nk.last, `${fmtSigned(nk.last - nk.first, 0)} со старта`, dcls(nk.last - nk.first, false)) : tile('Шея, боль 0–10', nk ? nk.last : '—', 'оценка раз в неделю');
  h += '</div>';
  if (mo.n) h += `<div class="note good" style="margin-top:10px;margin-bottom:0"><span class="ic">${ico('smile')}</span><div>Настроение до → после тренировки: <b>${fmtNum(mo.before)} → ${fmtNum(mo.after)}</b> из 5. Лучше или так же — в ${Math.round(mo.better * 100)}% случаев.</div></div>`;
  return `<div class="card"><h2>${hic('trendup')}Что уже изменилось</h2>${h}</div>`;
}

function weightCard(pid) {
  const ws = weights(pid).filter(x => daysBetween(x.d, today()) <= 120);
  const p = prof(pid);
  if (ws.length < 2) return `<div class="card"><h2>${hic('scale')}Вес</h2><p class="muted small">Взвешивайтесь каждое утро и записывайте во вкладке «Дневник». После 2–3 записей здесь появится график со средней линией и коридором нормального темпа.</p></div>`;
  const all = weights(pid);
  const line = ws.map(x => ({ d: x.d, y: avg7(x.d, all) }));
  const tr = weightTrend(pid);
  const base = tr.firstAvg, d0 = all[0].d, dEnd = ws[ws.length - 1].d;
  const band = [];
  for (let d = ws[0].d; d <= dEnd; d = addDays(d, Math.max(1, Math.floor(daysBetween(ws[0].d, dEnd) / 20) || 1))) {
    const wk = daysBetween(d0, d) / 7; band.push({ d, lo: base * (1 - 0.01 * wk), hi: base * (1 - 0.0025 * wk) });
  }
  const wkE = daysBetween(d0, dEnd) / 7; band.push({ d: dEnd, lo: base * (1 - 0.01 * wkE), hi: base * (1 - 0.0025 * wkE) });
  const tip = ws.map((x, i) => ({ d: x.d, html: `${fmtD(x.d)}: <b>${fmtNum(x.w)}</b> кг · среднее ${fmtNum(line[i].y)}` }));
  const chart = lineChart('w-' + pid, { dots: ws.map(x => ({ d: x.d, y: x.w })), line, band, color: `var(--${pid})`, tip, label: 'Вес по дням и 7-дневное среднее' });
  const lastLo = band[band.length - 1].lo, lastHi = band[band.length - 1].hi, now = tr.nowAvg;
  const verdict = tr.span < 10 ? 'Пока мало данных — первые 2 недели вес гуляет из-за воды. Это нормально.'
    : now < lastLo ? 'Средний вес ниже коридора — быстро. Следите, чтобы хватало белка и сил.'
    : now <= lastHi ? `<span style="color:var(--good-ink)">${ico('checkc', 'in')}</span> Средний вес в коридоре нормального темпа. Всё идёт как надо.`
    : 'Средний вес выше коридора. Проверьте 4 правила еды: чаще всего виноваты напитки и вечерние перекусы.';
  return `<div class="card"><div class="card-head"><h2>${hic('scale')}Вес</h2><span class="tiny">${p.goalWeight ? `цель ${fmtNum(+p.goalWeight)} кг` : ''}</span></div>${chart}
    <div class="legend"><span><i style="background:var(--${pid});opacity:.4;border-radius:50%"></i>взвешивание</span><span><i class="line" style="background:var(--${pid})"></i>среднее за 7 дней</span><span><i style="background:var(--good);opacity:.25"></i>нормальный темп (−0,25…−1% в неделю)</span></div>
    <p class="small" style="margin-bottom:0">${verdict}</p></div>`;
}

/* Показатели для графика «Результаты»: src m — замеры (чек-ин), t — тесты силы. good: 'down' — лучше, когда меньше */
const METRICS = [
  { id: 'waist', name: 'Талия', unit: 'см', src: 'm', good: 'down' },
  { id: 'hips', name: 'Бёдра', unit: 'см', src: 'm', good: 'down' },
  { id: 'chest', name: 'Грудь', unit: 'см', src: 'm', sex: 'm', good: '' },
  { id: 'thigh', name: 'Бедро', unit: 'см', src: 'm', sex: 'f', good: 'down' },
  { id: 'neck', name: 'Шея, боль', unit: 'из 10', src: 'm', good: 'down', dec: 0 },
  { id: 'energy', name: 'Энергия', unit: 'из 5', src: 'm', good: 'up', dec: 0 },
  { id: 'pushups', name: 'Отжимания', unit: 'раз', src: 't', good: 'up', dec: 0 },
  { id: 'plank', name: 'Планка', unit: 'сек', src: 't', good: 'up', dec: 0 },
  { id: 'squats', name: 'Приседания за 60 с', unit: 'раз', src: 't', good: 'up', dec: 0 }
];
function metricsCard(pid) {
  const p = prof(pid), list = METRICS.filter(m => !m.sex || m.sex === p.sex);
  const cur = list.find(m => m.id === UI.metric) || list[0];
  const chips = list.map(m => `<button class="chip ${m.id === cur.id ? 'on' : ''}" data-act="metric" data-v="${m.id}">${esc(m.name)}</button>`).join('');
  const recs = (cur.src === 't' ? testsOf(pid) : measuresOf(pid)).filter(x => x[cur.id] != null && x[cur.id] !== '');
  const dec = cur.dec ?? 1, val = x => fmtNum(+x[cur.id], dec);
  let body;
  if (!recs.length) body = `<p class="muted small">Пока нет данных. ${cur.src === 't' ? 'Пройдите тест силы — раз в 2 недели.' : 'Сделайте замеры — раз в неделю.'}</p><button class="btn small ghost" data-act="${cur.src === 't' ? 'openTest' : 'openCheckin'}">${cur.src === 't' ? `${ico('gauge')} Тест силы` : `${ico('ruler')} Замеры`}</button>`;
  else {
    const first = recs[0], last = recs[recs.length - 1], d = +last[cur.id] - +first[cur.id];
    const cls = !cur.good || Math.abs(d) < 1e-9 ? 'neutral' : (d < 0) === (cur.good === 'down') ? 'up-good' : 'bad';
    const pts_ = recs.map(x => ({ d: x.date, y: +x[cur.id] }));
    const tip = recs.map(x => ({ d: x.date, html: `${fmtD(x.date)}: <b>${val(x)}</b> ${cur.unit}` }));
    body = (recs.length >= 2 ? lineChart(`mx-${pid}-${cur.id}`, { dots: pts_, line: pts_, color: `var(--${pid})`, tip, minPad: dec ? 1 : 2, label: cur.name }) : '')
      + `<div class="mxsum"><div><span class="tiny">старт · ${fmtD(first.date)}</span><b>${val(first)} ${cur.unit}</b></div><div class="arrow">→</div><div><span class="tiny">сейчас · ${fmtD(last.date)}</span><b>${val(last)} ${cur.unit}</b></div><div class="delta ${cls}">${recs.length > 1 ? fmtSigned(d, dec) : '—'}</div></div>`
      + `<div class="tbl-wrap"><table class="tbl"><tr><th>Дата</th><th>${esc(cur.name)}</th><th>к прошлому</th><th></th></tr>${recs.slice().reverse().map((x, i, arr) => {
        const prev = arr[i + 1], dd = prev ? +x[cur.id] - +prev[cur.id] : null;
        return `<tr><td>${fmtD(x.date)}</td><td><b>${val(x)}</b></td><td class="tiny">${dd == null ? 'старт' : fmtSigned(dd, dec)}</td><td><button class="iconbtn sm" data-act="${cur.src === 't' ? 'editTest' : 'editMeasure'}" data-id="${esc(x.id)}" aria-label="Изменить">${ico('edit')}</button></td></tr>`;
      }).join('')}</table></div>`;
  }
  return `<div class="card"><div class="card-head"><h2>${hic('chart')}Результаты</h2><span class="tiny">история и график</span></div><div class="chips">${chips}</div>${body}</div>`;
}

function heatCard(pid) {
  const t = today();
  const weeks = clamp(Math.floor(daysBetween(weekStart(prof(pid).start), weekStart(t)) / 7) + 1, 4, 10);
  const ws0 = addDays(weekStart(t), -7 * (weeks - 1));
  let g = `<div class="heat" style="--pc:var(--${pid})"><div></div>` + ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(d => `<div class="h">${d}</div>`).join('');
  let doneDays = 0, total = 0;
  for (let w = 0; w < weeks; w++) {
    const ws = addDays(ws0, 7 * w);
    g += `<div class="wk">${fmtD(ws)}</div>`;
    for (let i = 0; i < 7; i++) {
      const d = addDays(ws, i), st = dayStatus(pid, d);
      let cls = st, txt = '', ttl = '';
      if (st === 'done') { const lv = dayLevel(pid, d); cls = 'l' + Math.min(3, lv); ttl = ['', 'Минимум / Шея / степпер', 'Короткая / тест', 'Полная'][lv]; }
      else if (st === 'joker') { txt = ico('card'); ttl = 'джокер'; }
      else if (st === 'pause') { txt = ico('thermo'); ttl = 'больничный'; }
      else if (st === 'miss') { txt = ico('x'); ttl = 'пропуск'; }
      else if (st === 'today') ttl = 'сегодня';
      if (d === t) cls += ' today';
      if (daysBetween(d, t) < 30 && daysBetween(d, t) >= 0 && st !== 'before') { total++; if (st === 'done') doneDays++; }
      g += `<div class="c ${cls}" title="${fmtD(d)}${ttl ? ': ' + ttl : ''}">${txt}</div>`;
    }
  }
  g += '</div>';
  return `<div class="card"><div class="card-head"><h2>${hic('calendar')}Календарь</h2><span class="tiny">за 30 дней: ${doneDays} из ${total}</span></div>${g}
   <div class="legend"><span><i style="background:var(--${pid});opacity:.32"></i>Минимум</span><span><i style="background:var(--${pid});opacity:.64"></i>Короткая</span><span><i style="background:var(--${pid})"></i>Полная</span><span>${ico('card')}джокер</span><span>${ico('thermo')}больничный</span><span style="color:var(--bad)">${ico('x')}<span>пропуск</span></span></div></div>`;
}

/* Сколько минут в неделю уходит на тренировки (по записям, включая свои из блокнота) */
function minutesCard(pid) {
  const t = today(), n = 8, cw = weekStart(t), W = 340, H = 128, T = 18, B = 22;
  const weeks = Array.from({ length: n }, (_, i) => addDays(cw, -7 * (n - 1 - i))).filter(ws => addDays(ws, 6) >= weekStart(prof(pid).start)), bw = W / Math.max(weeks.length, 4);
  const vals = weeks.map(ws => weekMinutes(pid, ws)), mx = Math.max(30, ...vals);
  const from = weeks[0] || cw, ss = S.sessions.filter(s => s.pid === pid && s.date >= from && (s.dur || 0) >= 60);
  const avg = ss.length ? Math.round(ss.reduce((a, s) => a + s.dur, 0) / ss.length / 60) : 0, longest = ss.reduce((a, s) => Math.max(a, Math.round(s.dur / 60)), 0);
  const prevFull = vals.length >= 2 ? vals[vals.length - 2] : null;
  const bars = weeks.map((ws, i) => {
    const v = vals[i], h = Math.round(v / mx * (H - T - B)), x = i * bw + bw * 0.18, w = bw * 0.64, y = H - B - h;
    return `<rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${Math.max(h, v ? 2 : 0)}" rx="5" fill="var(--${pid})" opacity="${ws === cw ? 0.45 : 0.92}"/>`
      + `<text x="${(x + w / 2).toFixed(1)}" y="${y - 4}" text-anchor="middle" class="bl">${v || ''}</text>`
      + `<text x="${(x + w / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="bx">${parseD(ws).getDate()}.${pad2(parseD(ws).getMonth() + 1)}</text>`;
  }).join('');
  return `<div class="card"><div class="card-head"><h2>${hic('timer')}Сколько тренируемся</h2><span class="tiny">минут в неделю</span></div>
    ${weeks.length ? `<svg class="bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Минуты тренировок по неделям">${bars}</svg>` : ''}
    <div class="mxsum mx3"><div><span class="tiny">за тренировку в среднем</span><b>${avg ? avg + ' мин' : '—'}</b></div><div><span class="tiny">самая длинная</span><b>${longest ? longest + ' мин' : '—'}</b></div><div><span class="tiny">эта неделя</span><b>${vals[vals.length - 1] || 0} мин</b>${prevFull != null ? `<span class="tiny">прошлая — ${prevFull}</span>` : ''}</div></div>
    <p class="tiny" style="margin-bottom:0">Подпись — понедельник недели, бледный столбик — текущая неделя. Считаются все записанные тренировки, в том числе свои из блокнота.</p></div>`;
}
function miniSpark(vals, col) {
  if (vals.length < 2) return '';
  const W = 84, H = 26, mn = Math.min(...vals), sp = (Math.max(...vals) - mn) || 1;
  return `<svg class="minispark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${vals.map((v, i) => `${(i / (vals.length - 1) * (W - 6) + 3).toFixed(1)},${(H - 4 - (v - mn) / sp * (H - 8)).toFixed(1)}`).join(' ')}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
/* Свои упражнения из блокнота: последнее, лучшее, рост */
function ownCard(pid) {
  const st = ownStats(pid);
  if (!st.length) return `<div class="card"><h2>${hic('notebook')}Свои упражнения</h2><p class="small muted" style="margin:0">Занимались по-своему? Запишите в Дневнике: «Тренировка или активность» → «Своя». Здесь появится, как растут ваши повторения и минуты.</p></div>`;
  const rows = st.slice(0, UI.ownAll ? 40 : 6).map(e => {
    const d = e.pts.length >= 2 ? e.last.v - e.first.v : null, dec = e.u === 'км' ? 1 : 0;
    return `<div class="ownrow"><div class="on"><b>${esc(e.n)}</b><span class="tiny">${fmtD(e.last.d)} · ${fmtNum(e.last.v, dec)} ${esc(e.u)} · лучшее ${fmtNum(e.best, dec)} · записей ${e.pts.length}</span></div>
      ${miniSpark(e.pts.map(p => p.v), `var(--${pid})`)}<span class="delta ${d == null || Math.abs(d) < 1e-9 ? 'neutral' : d > 0 ? 'up-good' : 'bad'}">${d == null ? 'новое' : fmtSigned(d, dec)}</span></div>`;
  }).join('');
  return `<div class="card"><div class="card-head"><h2>${hic('notebook')}Свои упражнения</h2><span class="tiny">с первой записи</span></div>${rows}
    ${st.length > 6 ? `<button class="btn ghost small block" data-act="ownAll">${UI.ownAll ? 'Свернуть' : `Показать все (${st.length})`}</button>` : ''}</div>`;
}

/* ---------------------------- Прогресс: экран и таблицы ---------------------------- */
function renderProgress() {
  const pid = UI.progPid;
  let h = topbar('Прогресс', 'смотрим на тренды, а не на шум') + countdownLine() + compareCard() + aiNotesCard(1);
  h += `<div class="section-title">Подробно по каждому</div>` + personSeg(pid, 'progPid');
  const wk = weeksSinceStart(pid), ph = TIMELINE.find(x => wk >= x.from && wk < x.to) || TIMELINE[TIMELINE.length - 1];
  h += `<div class="card"><div class="phase"><b>${esc(ph.title)}</b><span class="small muted">${esc(ph.text)}</span></div></div>`;
  const empty = !measuresOf(pid).length && !testsOf(pid).length && weights(pid).length < 2 && !S.sessions.some(s => s.pid === pid && RANK[s.kind]);
  if (empty) h += `<div class="card center"><div class="finbadge calm">${ico('sprout')}</div><h2>Через неделю здесь появятся изменения</h2><p class="small muted">Чтобы было с чем сравнивать, сделайте стартовые замеры и тест силы, а вес записывайте по утрам в Дневник.</p><div class="btn-row"><button class="btn ghost" data-act="openCheckin">${ico('ruler')} Замеры</button><button class="btn ghost" data-act="openTest">${ico('gauge')} Тест силы</button></div></div>`;
  else h += tilesCard(pid) + metricsCard(pid) + weightCard(pid) + minutesCard(pid) + ownCard(pid) + heatCard(pid) + measuresCard(pid) + testsCard(pid);
  h += `<div class="section-title">Звания и достижения</div>` + achView();
  return h;
}
function testsCard(pid) {
  const ts = testsOf(pid).slice().reverse();
  if (!ts.length) return '';
  const rows = ts.map(x => `<tr><td>${fmtD(x.date)}</td><td>${cell(x.pushups)} <span class="tiny">ур.${cell(x.pushupLvl)}</span></td><td>${cell(x.plank)}</td><td>${cell(x.squats)}</td><td><button class="iconbtn sm" data-act="editTest" data-id="${esc(x.id)}" aria-label="Изменить">${ico('edit')}</button></td></tr>`).join('');
  return `<div class="card"><div class="card-head"><h2>${hic('gauge')}Тесты силы</h2><button class="btn small ghost" data-act="openTest">${ico('plus')} Тест</button></div>
    <details class="tbldet"><summary>Все записи таблицей (${ts.length})</summary><div class="tbl-wrap"><table class="tbl"><tr><th>Дата</th><th>Отжим.</th><th>Планка, с</th><th>Присед за 60 с</th><th></th></tr>${rows}</table></div><p class="tiny" style="margin-bottom:0">${ico('edit', 'in')} — исправить или удалить запись.</p></details></div>`;
}
function measuresCard(pid) {
  const ms = measuresOf(pid).slice().reverse(), p = prof(pid);
  if (!ms.length) return '';
  const cols = [['weight', 'Вес'], ['waist', 'Талия'], ['hips', 'Бёдра'], ['chest', 'Грудь'], ['thigh', 'Бедро'], ['neck', 'Шея']].filter(([k]) => ms.some(x => x[k] != null && x[k] !== ''));
  const rows = ms.map(x => `<tr><td>${fmtD(x.date)}</td>${cols.map(([k]) => `<td>${cell(x[k])}</td>`).join('')}<td>${x.photo ? ico('camera', 'in') : ''}<button class="iconbtn sm" data-act="editMeasure" data-id="${esc(x.id)}" aria-label="Изменить">${ico('edit')}</button></td></tr>`).join('');
  return `<div class="card"><div class="card-head"><h2>${hic('ruler')}Замеры</h2><button class="btn small ghost" data-act="openCheckin">${ico('plus')} Замеры</button></div>
    <details class="tbldet"><summary>Все записи таблицей (${ms.length})</summary><div class="tbl-wrap"><table class="tbl"><tr><th>Дата</th>${cols.map(([, n]) => `<th>${n}</th>`).join('')}<th></th></tr>${rows}</table></div><p class="tiny" style="margin-bottom:0">Нижняя строка — стартовые замеры. ${ico('edit', 'in')} — исправить или удалить.</p></details></div>`;
}

/* ---------------------------- правка замеров и тестов ---------------------------- */
function openMeasureEdit(id) {
  const m = S.measures.find(x => x.id === id); if (!m) return;
  const p = prof(m.pid);
  const f = (k, label) => `<div class="field"><label for="me-${k}">${label}</label><input id="me-${k}" type="text" inputmode="decimal" value="${esc(m[k] ?? '')}" placeholder="—"></div>`;
  openModal(`${mHead(`${hic('edit')}Замер · ${esc(p.name)}`)}<div class="card">
    <div class="field"><label for="me-date">Дата</label><input id="me-date" type="date" value="${esc(m.date)}" max="${today()}"></div>
    ${f('weight', `${ico('scale')}Вес, кг`)}${f('waist', `${ico('ruler')}Талия, см`)}${f('hips', 'Бёдра, см')}${p.sex === 'm' ? f('chest', 'Грудь, см') : f('thigh', 'Бедро, см')}
    ${f('neck', `${ico('neck')}Шея, боль 0–10`)}${f('energy', `${ico('bolt')}Энергия 1–5`)}
    ${toggleRow('id="me-photo"', m.photo, `${ico('camera')}Фото сделаны`)}</div>
    <div class="btn-row"><button class="btn accent" data-act="saveMeasure" data-id="${esc(id)}">Сохранить</button><button class="btn danger" data-act="delMeasure" data-id="${esc(id)}">Удалить</button></div>
    <p class="tiny">Вес из замера записывается и в дневник за эту дату. Пустое поле — значение удалится.</p>`);
}
function saveMeasureEdit(id) {
  const m = S.measures.find(x => x.id === id); if (!m) return;
  const date = $('#me-date').value || m.date;
  if (date > today()) { toast('Дата не может быть в будущем'); return; }
  if ($('#me-weight') && badWeight(NUMF($('#me-weight').value))) { toast('Похоже на опечатку: вес в килограммах, например 90,4'); return; }
  m.date = date; m.ts = m.ts || Date.now();
  for (const k of ['weight', 'waist', 'hips', 'chest', 'thigh', 'neck', 'energy']) {
    const el = $('#me-' + k); if (!el) continue;
    let v = NUMF(el.value);
    if (k === 'neck' && v != null) v = clamp(Math.round(v), 0, 10);
    if (k === 'energy' && v != null) v = clamp(Math.round(v), 1, 5);
    if (v == null) delete m[k]; else m[k] = v;
  }
  if ($('#me-photo').checked) m.photo = true; else delete m.photo;
  if (m.weight) setWeight(m.pid, m.date, m.weight);
  save(); closeModal(); render(); toast('Замер обновлён');
}
function openTestEdit(id) {
  const x = S.tests.find(t => t.id === id); if (!x) return;
  const p = prof(x.pid);
  const f = (k, label) => `<div class="field"><label for="te-${k}">${label}</label><input id="te-${k}" type="number" inputmode="numeric" value="${esc(x[k] ?? '')}" placeholder="—"></div>`;
  openModal(`${mHead(`${hic('edit')}Тест силы · ${esc(p.name)}`)}<div class="card">
    <div class="field"><label for="te-date">Дата</label><input id="te-date" type="date" value="${esc(x.date)}" max="${today()}"></div>
    ${f('pushups', 'Отжимания, раз')}
    <div class="field col"><select id="te-pushupLvl" aria-label="Вариант отжиманий">${EX.pushup.v.map((v, i) => `<option value="${i + 1}" ${i + 1 === +x.pushupLvl ? 'selected' : ''}>${i + 1}. ${esc(v.n)}</option>`).join('')}</select></div>
    ${f('plank', 'Планка, сек')}${f('squats', 'Приседания за 60 с')}</div>
    <div class="btn-row"><button class="btn accent" data-act="saveTestEdit" data-id="${esc(id)}">Сохранить</button><button class="btn danger" data-act="delTest" data-id="${esc(id)}">Удалить</button></div>`);
}
function saveTestEdit(id) {
  const x = S.tests.find(t => t.id === id); if (!x) return;
  const date = $('#te-date').value || x.date;
  if (date > today()) { toast('Дата не может быть в будущем'); return; }
  x.date = date;
  for (const k of ['pushups', 'plank', 'squats']) { const v = parseInt($('#te-' + k).value, 10); if (isNaN(v)) delete x[k]; else x[k] = Math.max(0, v); }
  x.pushupLvl = +$('#te-pushupLvl').value || x.pushupLvl;
  save(); closeModal(); render(); toast('Тест обновлён');
}

/* ---------------------------- место для тренировок ---------------------------- */
const envDoneCount = () => (S.household.envItems || []).filter(e => (S.household.env || {})[e.id]).length;
let ENV_EDIT = false;
function envBody() {
  const items = S.household.envItems || [], env = S.household.env || {};
  if (ENV_EDIT) return `${items.map(e => `<div class="envrow"><textarea rows="2" data-change="envText" data-id="${esc(e.id)}" aria-label="Пункт">${esc(e.text)}</textarea><button class="iconbtn" data-act="envDel" data-id="${esc(e.id)}" aria-label="Удалить пункт">${ico('trash')}</button></div>`).join('')}
    <div class="btn-row" style="margin-top:8px"><button class="btn ghost small" data-act="envAdd">${ico('plus')} Пункт</button><button class="btn ghost small" data-act="envReset">Вернуть стандартный список</button><button class="btn accent small" data-act="envEdit">Готово</button></div>`;
  return items.map(e => toggleRow(`data-change="env" data-id="${esc(e.id)}"`, env[e.id], esc(e.text))).join('')
    + `<button class="btn ghost small" data-act="envEdit" style="margin-top:8px">${ico('edit')} Изменить список под себя</button>`;
}
function openEnv() {
  openModal(`${mHead(`${hic('mat')}Место для тренировок`)}
    <p class="small" style="margin-top:0"><b>Что это.</b> Не уборка и не покупки, а несколько договорённостей, которые сокращают путь от «надо бы» до «начали». Каждое лишнее действие перед тренировкой — повод передумать.</p>
    <p class="small muted">Отметьте, что уже сделали. Пункт не подходит (ребёнок, собака, телефон в спальне) — поменяйте или удалите его, список ваш.</p>
    <div class="card" id="envBox">${envBody()}</div><p class="tiny">Готово ${envDoneCount()} из ${(S.household.envItems || []).length}.</p>`, () => render());
}

/* ---------------------------- графики ---------------------------- */
const CHARTS = {};
function niceTicks(a, b, n) {
  const raw = (b - a) / Math.max(1, n - 1), mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const st = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || raw;
  const out = [];
  for (let v = Math.ceil(a / st) * st; v <= b + 1e-9; v += st) out.push(+v.toFixed(6));
  return out;
}
function lineChart(id, o) {
  const W = 340, H = 190, L = 34, R = 40, T = 12, B = 24;
  const all = [...(o.dots || []), ...(o.line || [])].filter(p => p.y != null);
  const dates = [...all.map(p => p.d), ...(o.band || []).map(b => b.d)].sort();
  let d0 = dates[0], d1 = dates[dates.length - 1];
  if (d0 === d1) { d0 = addDays(d0, -3); d1 = addDays(d1, 3); }
  const span = Math.max(1, daysBetween(d0, d1));
  const ys = [...all.map(p => p.y), ...(o.band || []).flatMap(b => [b.lo, b.hi])];
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = Math.max((y1 - y0) * 0.12, o.minPad || 0.4); y0 -= pad; y1 += pad;
  const ticks = niceTicks(y0, y1, 4);
  const x = d => L + (daysBetween(d0, d) / span) * (W - L - R);
  const y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const gid = 'lg-' + String(id).replace(/[^\w-]/g, '_');
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || '')}"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:${o.color};stop-opacity:.26"/><stop offset="1" style="stop-color:${o.color};stop-opacity:0"/></linearGradient></defs>`;
  ticks.forEach(tv => { if (tv < y0 || tv > y1) return; s += `<line x1="${L}" x2="${W - R}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="var(--grid)" stroke-width="1"/><text x="${L - 6}" y="${(y(tv) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="var(--ink-2)">${fmtNum(tv, 1)}</text>`; });
  const xl = span > 4 ? [d0, addDays(d0, Math.round(span / 2)), d1] : [d0, d1];
  xl.forEach((d, i) => { s += `<text x="${x(d).toFixed(1)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : i === xl.length - 1 ? 'end' : 'middle'}" font-size="11" fill="var(--ink-2)">${fmtD(d)}</text>`; });
  if (o.band && o.band.length > 1) {
    const top = o.band.map(b => `${x(b.d).toFixed(1)},${y(b.hi).toFixed(1)}`).join(' ');
    const bot = o.band.slice().reverse().map(b => `${x(b.d).toFixed(1)},${y(b.lo).toFixed(1)}`).join(' ');
    s += `<polygon points="${top} ${bot}" fill="var(--good)" opacity=".13"/>`;
  }
  const ln = (o.line || []).filter(p => p.y != null);
  if (ln.length > 1) { const yb = (H - B).toFixed(1); s += `<path d="M${x(ln[0].d).toFixed(1)},${yb}${ln.map(p => `L${x(p.d).toFixed(1)},${y(p.y).toFixed(1)}`).join('')}L${x(ln[ln.length - 1].d).toFixed(1)},${yb}Z" fill="url(#${gid})" stroke="none" opacity="${o.band ? 0.55 : 1}"/>`; }
  (o.dots || []).forEach(p => { s += `<circle cx="${x(p.d).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="3.6" fill="${o.color}" fill-opacity=".32"/>`; });
  if (ln.length > 1) s += `<path d="${ln.map((p, i) => `${i ? 'L' : 'M'}${x(p.d).toFixed(1)},${y(p.y).toFixed(1)}`).join('')}" fill="none" stroke="${o.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
  const lastP = (ln.length ? ln : o.dots || []).slice(-1)[0];
  if (lastP) s += `<circle cx="${x(lastP.d).toFixed(1)}" cy="${y(lastP.y).toFixed(1)}" r="5" fill="${o.color}" stroke="var(--ring)" stroke-width="2.5"/><text x="${(x(lastP.d) + 9).toFixed(1)}" y="${(y(lastP.y) + 4).toFixed(1)}" font-size="12" font-weight="700" fill="var(--ink)">${fmtNum(lastP.y, 1)}</text>`;
  s += `<line class="xh" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="var(--axis)" stroke-width="1" stroke-dasharray="3 3" opacity="0"/>`;
  s += `<circle class="xdot" r="5" cx="0" cy="0" fill="${o.color}" stroke="var(--ring)" stroke-width="2.5" opacity="0"/>`;
  s += `<rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent"/></svg>`;
  CHARTS[id] = { W, xs: (o.tip || []).map((t, i) => ({ x: x(t.d), y: y((o.line && o.line[i] && o.line[i].y) ?? (o.dots[i] || {}).y), html: t.html })) };
  return `<div class="chart" data-chart="${id}">${s}<div class="tt" role="status"></div></div>`;
}
function bindCharts() {
  $$('.chart[data-chart]').forEach(el => {
    const c = CHARTS[el.dataset.chart]; if (!c || !c.xs.length) return;
    const svg = el.querySelector('svg'), tt = el.querySelector('.tt'), xh = el.querySelector('.xh'), xd = el.querySelector('.xdot');
    const move = e => {
      const r = svg.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * c.W;
      let best = c.xs[0];
      for (const p of c.xs) if (Math.abs(p.x - vx) < Math.abs(best.x - vx)) best = p;
      xh.setAttribute('x1', best.x); xh.setAttribute('x2', best.x); xh.setAttribute('opacity', 1);
      xd.setAttribute('cx', best.x); xd.setAttribute('cy', best.y); xd.setAttribute('opacity', 1);
      tt.innerHTML = best.html; tt.classList.add('on');
      const px = best.x / c.W * r.width, py = best.y / c.W * r.width;
      tt.style.left = Math.min(Math.max(px, 70), r.width - 70) + 'px'; tt.style.top = Math.max(py - 8, 28) + 'px';
    };
    const leave = () => { tt.classList.remove('on'); xh.setAttribute('opacity', 0); xd.setAttribute('opacity', 0); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerdown', move); el.addEventListener('pointerleave', leave);
  });
}

/* ---------------------------- Программа ---------------------------- */
function exRow(pid, exId, slot) {
  const { ex, lvl, v } = variant(pid, exId), key = `${pid}-${exId}-${slot ? slot.L + slot.i : 'x'}`, open = !!UI.open[key];
  const orig = slot && (typeof slot.slot === 'string' ? slot.slot : slot.slot.ex);
  const subst = slot && orig !== exId ? `<span class="subst">${ico('swap')} вместо «${esc(isEx(orig) ? EX[orig].name : orig)}» — нет ${isEx(orig) && EX[orig].needs === 'roller' ? 'ролла' : 'резинки'}</span>` : '';
  const pv = clamp(UI.preview && UI.preview[key] ? UI.preview[key] : lvl, 1, ex.v.length), pvv = ex.v[pv - 1], diff = pv - lvl;
  let h = `<div class="exrow"><button class="top" data-act="exOpen" data-key="${key}" aria-expanded="${open}"><span class="thumb">${figHtml(exId, lvl, `var(--${pid})`, 'fig-thumb')}</span>
    <span class="nm"><b>${slot ? slot.i + 1 + '. ' : ''}${esc(ex.name)}</b><span>${esc(v.n)}</span>${subst}</span>
    ${ex.v.length > 1 ? `<span class="lvchip">ур. ${lvl} из ${ex.v.length}</span>` : ''}<span class="chev">${ico('chevd')}</span></button>`;
  if (open) {
    const pvLabel = diff === 0 ? 'Твой уровень' : `Уровень ${pv} — на ${Math.abs(diff)} ${plural(Math.abs(diff), 'ступень', 'ступени', 'ступеней')} ${diff < 0 ? 'легче' : 'тяжелее'} твоего`;
    h += `<div class="exdetail">${ex.v.length > 1 ? `<div class="pvhead"><b>${pvLabel}: ${esc(pvv.n)}</b>${pvv.d ? `<span class="small">${esc(pvv.d)}</span>` : ''}</div>` : ''}
      ${figHtml(exId, pv, `var(--${pid})`)}
      ${ex.v.length > 1 ? `<div class="lvlpick">${ex.v.map((x, i) => `<button class="${i + 1 === pv ? 'on' : ''} ${i + 1 === lvl ? 'cur' : ''}" data-act="lvlPreview" data-key="${key}" data-v="${i + 1}" title="${esc(x.n)}">${i + 1}${i + 1 === lvl ? '<small>твой</small>' : ''}</button>`).join('')}</div>
        ${diff !== 0 ? `<button class="btn small accent" data-act="lvlSet" data-pid="${pid}" data-ex="${exId}" data-v="${pv}" data-key="${key}">Сделать уровень ${pv} текущим</button>` : '<div class="tiny">Нажимай на цифры, чтобы посмотреть каждый уровень. Уровень меняется и сам — по кнопкам «легко / тяжело» после тренировки.</div>'}` : ''}
      ${ex.why ? `<p><b>Зачем:</b> ${esc(ex.why)}</p>` : ''}<b>Техника:</b><ul>${ex.cues.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
      <button class="btn ghost small" data-act="tech" data-ex="${exId}" data-pid="${pid}">${ico('help')} Ошибки, дыхание, видео</button>
      ${ex.loopTip ? `<p>${ico('band', 'in')} ${esc(ex.loopTip)}${S.household.equipment.band_loop ? '' : ' <span class="tiny">(если есть кольцо)</span>'}</p>` : ''}
      ${ex.v.length > 1 ? `<details class="lvlall"><summary>Все уровни текстом</summary><ol>${ex.v.map((x, i) => `<li class="${i + 1 === lvl ? 'cur' : ''}">${esc(x.n)}${x.d ? ` — <span class="muted">${esc(x.d)}</span>` : ''}${x.s ? ` ${ico('arrowsh', 'in')}` : ''}</li>`).join('')}</ol></details>` : ''}
      ${slot ? `<label class="tiny">Заменить упражнение на другое:</label><br><select data-change="slotSwap" data-pid="${pid}" data-l="${slot.L}" data-i="${slot.i}">${Object.entries(EX).filter(([id, e]) => !['Разминка', 'Заминка'].includes(e.area)).map(([id, e]) => `<option value="${id}" ${id === orig ? 'selected' : ''}>${esc(e.name)} — ${esc(e.area)}</option>`).join('')}</select>` : ''}</div>`;
  }
  return h + '</div>';
}
/* Синхронизация с сервером: состояние и кнопка «обновить» */
function syncBoxInner() {
  const tm = SYNC.last ? new Date(SYNC.last).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '';
  if (!SYNC.on) return `<b>${ico('database')}Данные — только в этом браузере.</b><span class="small muted">${DEMO ? 'Это демо: данные ненастоящие и никуда не уходят.' : 'Общие данные для двух телефонов — в облачной версии приложения.'}</span>`;
  const st = { busy: [ico('cloud') + 'Синхронизирую…', ''], ok: [ico('cloud') + 'Данные на сервере — общие для ваших телефонов', tm ? `Обновлено в ${tm}. Изменения уходят сами, без интернета копятся в телефоне.` : ''],
    offline: [ico('alert') + 'Нет связи с сервером', 'Записи сохраняются в телефоне и уйдут на сервер, когда появится интернет.'], auth: [ico('lock') + 'Вход истёк', 'Откройте приложение заново и войдите — данные в телефоне не пропадут.'], off: ['', ''] }[SYNC.status] || [ico('cloud') + 'Сервер', ''];
  return `<b>${st[0]}</b>${st[1] ? `<span class="small muted">${st[1]}</span>` : ''}
    ${SYNC.full ? `<span class="small" style="color:var(--bad)">${ico('alert', 'in')} Место для ваших данных на сервере закончилось: новые записи остаются только в этом телефоне. Удалите лишнее (старые разборы ИИ, длинные заметки) или напишите тому, кто держит сервер.</span>` : ''}
    <div class="btn-row">${SYNC.status === 'auth' ? '<a class="btn ghost small" href="./">Войти заново</a>' : `<button class="btn ghost small" data-act="syncRun" ${SYNC.status === 'busy' ? 'disabled' : ''}>${ico('refresh')} Обновить сейчас</button>`}</div>`;
}
const syncCard = () => `<div class="card syncbox" id="syncBox">${syncBoxInner()}</div>`;
function syncStatusChanged() { const b = $('#syncBox'); if (b) b.innerHTML = syncBoxInner(); if (GATE) firstRunGate(); }
/* облачная версия, даже пока синхронизация ещё не запущена (тексты на первом экране) */
const cloudApp = () => SYNC.on || syncAvailable();

/* Новый телефон в облачной версии: мастер настройки — только когда ясно, что на сервере ещё нет ваших данных.
   Без сети или на медленной сети он затёр бы настоящие данные пары значениями по умолчанию. */
let GATE = false;
function firstRunGate() {
  GATE = true;
  const m = $('#modal'), waiting = !!(m && m.querySelector('.syncwait'));
  if (S.onboarded || DEMO) { GATE = false; if (waiting) { closeModal(true); render(); } return; }
  if (SYNC.on && !SYNC.st.synced) {
    const title = SYNC.status === 'busy' ? 'Загружаю ваши данные…' : 'Нет связи с сервером';
    if (waiting) { const h = $('#modal .syncwait h2'); if (h) h.textContent = title; return; }
    if (m) return;
    openModal(`<div class="syncwait"><div class="brand">${ico('cloud')}</div><h2>${title}</h2>
      <p class="small muted">Данные пары хранятся на сервере. Если приложением уже пользуются на другом телефоне — дождитесь загрузки: настройка с нуля затёрла бы ваши записи.</p>
      <div class="btn-row" style="flex-direction:column"><button class="btn accent block" data-act="gateRetry">${ico('repeat')} Повторить</button>
      <button class="btn ghost block" data-act="gateNew">Мы здесь впервые — настроить</button></div></div>`, null, { sticky: true });
    return;
  }
  GATE = false;
  if (!m || waiting) openOnboarding(0);
}
function dataCard() {
  return syncCard() + `<div class="card" id="data"><h2>${hic('sparkle')}Разбор с ИИ — раз в неделю</h2>
    <ol class="small steps"><li>Скопируйте отчёт: в нём все цифры, блокнот, прошлые советы и инструкция для ИИ.</li><li>Вставьте его в чат с ИИ (ChatGPT, Claude, Алиса, GigaChat). Можно дописать словами, что делали по-своему, — ИИ добавит это в блокнот.</li><li>Ответ ИИ целиком вставьте ниже и нажмите «Сохранить».</li></ol>
    <div class="btn-row"><button class="btn accent" data-act="copyReport">${ico('copy')} Скопировать отчёт для ИИ</button><button class="btn ghost" data-act="downloadReport">${ico('download')} Скачать файлом</button></div>
    <h3>Ответ ИИ</h3><textarea id="pasteBox" rows="5" placeholder="Вставьте сюда ответ ИИ целиком: советы сохранятся в «Результаты недели», а изменения программы покажу перед применением"></textarea>
    <button class="btn block accent" data-act="applyPaste" style="margin-top:8px">Сохранить ответ ИИ</button></div>
    ${aiNotesCard()}
    <div class="card"><h2>${hic('database')}Копия данных</h2>
    <p class="small muted" style="margin-top:0">${cloudApp() ? 'Данные хранятся на сервере и общие для ваших телефонов. Копию раз в месяц всё равно сохраните — на всякий случай. «Загрузить копию» добавит записи из файла ко всем.' : 'Данные хранятся только в этом телефоне. Раз в неделю сохраняйте копию. Если ведёте записи на двух телефонах — отправьте копию в мессенджер и загрузите на втором: записи объединятся, ничего не пропадёт.'}</p>
    <div class="btn-row"><button class="btn ghost" data-act="exportJson">${ico('download')} Сохранить копию</button><button class="btn ghost" data-act="importFile">${ico('upload')} Загрузить копию</button></div></div>
    <div class="card"><h2>${hic('note')}О нас — для ИИ</h2><p class="small muted" style="margin-top:0">Этот текст ИИ читает в каждом отчёте. Допишите, если что-то поменялось.</p><textarea data-change="hh" data-path="context" rows="6">${esc(S.household.context)}</textarea></div>` + usageCard();
}
/* ---------- «Что нажимают»: счётчики кнопок, чтобы видеть, чем пользуются, а что лишнее ----------
   Только в ваших данных (S.usage), наружу не уходят. У каждого телефона свои счётчики — синхронизация
   не теряет нажатия, когда оба телефона считают одновременно. */
const DEV_KEY = STORE_KEY + ':dev';
let DEV = null, USAGE_T = null;
function devId() {
  if (DEV) return DEV;
  try { DEV = localStorage.getItem(DEV_KEY); if (!DEV) { DEV = 'd' + uid().slice(-8); localStorage.setItem(DEV_KEY, DEV); } } catch (e) { DEV = 'dx'; }
  return DEV;
}
/* Ключ: действие + уточнение (какая вкладка, какое упражнение…), без дат и id */
function actKey(act, d) {
  if (act === 'segPick') return 'pick:' + (d.group || '');
  const v = String(d.v ?? d.kind ?? d.tab ?? d.sub ?? d.n ?? d.topic ?? d.k ?? d.key ?? '');
  const ok = v && v.length <= 20 && !/^\d{4}-\d\d-\d\d$/.test(v) && !/^[a-z0-9]{10,}$/i.test(v) && !/^-?\d+$/.test(v);
  return (act + (ok ? ':' + v : '')).slice(0, 48);
}
function track(key) {
  try {
    if (!S || !key) return;
    const u = S.usage = S.usage || {}, me = u[devId()] = u[devId()] || { since: today(), n: {} };
    me.n = me.n || {}; me.n[key] = (me.n[key] || 0) + 1;
    clearTimeout(USAGE_T); USAGE_T = setTimeout(() => save(), 8000);     // своё сохранение — не на каждое нажатие
  } catch (e) { /* счётчик не важнее приложения */ }
}
const ACT_LABELS = {
  open: 'Открыли приложение', tab: 'Вкладка', ownToday: 'Записать тренировку — главная', quickLog: 'Быстрое упражнение — главная',
  manualSave: 'Записать — в окне записи', mwQuick: 'Упражнение — в окне записи', mwAddRow: 'Своё упражнение', mwRepeat: 'Повторить прошлую',
  mwApp: 'Из приложения без таймера', mwDate: 'Когда — в окне записи', 'pick:mw-who': 'Кто — в окне записи', start: 'Старт с тренером',
  level: 'Уровень тренировки', who: 'Кто тренируется — главная', sessOpen: 'Открыли запись', editSession: 'Правка записи (карандаш)',
  sessNoteSave: 'Сохранили правку записи', sessDel: 'Удалили запись', delSession: 'Удалили запись (Дневник)', undo: 'Отменить',
  wkNav: 'Листали недели', wkDay: 'День в полоске недели', logDay: 'Добавить за день', skipWhy: 'Почему не занимались', skipSave: 'Причина пропуска',
  skDate: 'День — в окне «почему»', '~skDate': 'Другой день — в окне «почему»', skipClear: 'Убрали причину пропуска',
  acctInvite: 'Приглашение (аккаунт)', acctCopy: 'Скопировали приглашение', acctShare: 'Отправили приглашение', acctPass: 'Смена пароля', acctLogout: 'Выход из аккаунта', acctDelete: 'Удаление аккаунта',
  chStep: '+10 мин степпера', '~todayNum': 'Шаги / степпер — главная', '~dayNum': 'Дневник: вес / шаги', openPlan: 'План недели', help: 'Подсказка «?»',
  scenario: 'Сегодня не до тренировки', plStop: '✕ в тренировке', plPause: 'Пауза', plNext: 'Пропустить упражнение', plPrev: 'Назад в тренировке',
  plHonor: 'Я всё сделал(а)', finishSave: 'Итоги тренировки', copyReport: 'Отчёт для ИИ', applyPaste: 'Ответ ИИ', moreSub: 'Ещё → раздел',
  diaryDay: 'Дневник: листали дни', diaryPick: 'Дневник: день', mood: 'Настроение', tech: 'Техника упражнения', manualWorkout: '＋ Тренировка (Дневник)',
  closeModal: 'Закрыли окно', ownAll: 'Свои упражнения — все', foodWeekGo: 'Неделя словами', '~food': 'Дневник: еда', '~todayNum:steps': 'Шаги — главная',
  '~todayNum:stepper': 'Степпер — главная', tplLog: 'Моя тренировка — главная', mwTpl: 'Моя тренировка — в окне записи', mwKeep: 'Запомнили как мою тренировку',
  tplDel: 'Удалили шаблон', mwDraftDrop: 'Черновик: начать заново',
  foodSub: 'Еда → раздел', foodBack: 'Еда: назад', foodShopOpen: 'Еда: открыли покупки', foodWk: 'Меню: неделя', foodPid: 'Еда: кто',
  recipe: 'Рецепт', rcpTwo: 'Рецепт на двоих', rcpCat: 'Рецепты: раздел', shopH: 'Покупки: на сколько', shopNext: 'Покупки: эта / следующая неделя',
  shopCopy: 'Скопировали список покупок', shopReset: 'Новый список покупок', shopXAdd: 'Свой пункт в покупки', shopXDel: 'Убрали свой пункт',
  '~shopTick': 'Отметили покупку', '~ffood': 'Еда: правила сегодня',
  linkOpen: 'Закладки: открыли ссылку', linkAdd: 'Закладки: добавить', linkEdit: 'Закладки: изменить', linkSave: 'Закладки: сохранили',
  linkDel: 'Закладки: удалили', linkLog: 'Закладки: записать тренировку'
};
const TAB_NAMES = Object.fromEntries(TABS);
function usageLabel(k) {
  if (ACT_LABELS[k]) return ACT_LABELS[k];
  const i = k.indexOf(':'), a = i < 0 ? k : k.slice(0, i), v = i < 0 ? '' : k.slice(i + 1);
  const vv = v === 'p1' || v === 'p2' ? prof(v).name : v === 'both' ? 'вдвоём' : KINDS[v] ? KINDS[v].name : TAB_NAMES[v] || (MORE_MENU.find(m => m[0] === v) || [])[2]
    || (FOOD_MENU.find(m => m[0] === v) || [])[2] || (RCP_BY[v] || {}).n || (SHOP_H.find(m => m[0] === v) || [])[1] || (RCP_CAT.find(m => m[0] === v) || [])[1] || v;
  return (ACT_LABELS[a] || a) + (v ? ': ' + vv : '');
}
function usageTotals() {
  const tot = {}; let since = null, devs = 0;
  for (const u of Object.values(S.usage || {})) {
    if (!u || !u.n) continue; devs++;
    if (u.since && (!since || u.since < since)) since = u.since;
    for (const [k, n] of Object.entries(u.n)) tot[k] = (tot[k] || 0) + (+n || 0);
  }
  return { tot, since, devs };
}
function usageCard() {
  const { tot, since, devs } = usageTotals(), list = Object.entries(tot).filter(([k]) => k !== 'usageAll').sort((a, b) => b[1] - a[1]);
  if (!list.length) return '';
  const top = UI.usageAll ? list : list.slice(0, 15), mx = list[0][1];
  return `<div class="card" id="usage"><div class="card-head"><h2>${hic('chart')}Что нажимают</h2><span class="tiny">с ${since ? fmtD(since) : '—'} · ${devs} ${plural(devs, 'телефон', 'телефона', 'телефонов')}</span></div>
    <p class="tiny" style="margin-top:0">Счётчики кнопок — только в ваших данных, наружу не уходят. По ним видно, чем вы пользуетесь, а что можно упростить или убрать.</p>
    <div class="usage">${top.map(([k, n]) => `<div class="urow"><span class="ul">${esc(usageLabel(k))}</span><span class="ub"><i style="width:${Math.max(3, Math.round(n / mx * 100))}%"></i></span><b>${n}</b></div>`).join('')}</div>
    ${list.length > 15 ? `<button class="linkbtn" data-act="usageAll">${UI.usageAll ? 'Свернуть' : `Показать все (${list.length})`}</button>` : ''}</div>`;
}
/* Ответ ИИ — простая разметка: заголовки, **жирный**, списки — без HTML из текста */
function aiTextHtml(t) {
  return esc(t).split('\n').map(line => {
    let l = line.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    if (/^\s*#{1,6}\s+/.test(l)) return `<b class="ai-h">${l.replace(/^\s*#{1,6}\s+/, '')}</b>`;
    if (/^\s*[-*•]\s+/.test(l)) return `<span class="ai-li">• ${l.replace(/^\s*[-*•]\s+/, '')}</span>`;
    return l;
  }).join('\n');
}
const weekLabel = d => { const ws = weekStart(d), we = addDays(ws, 6); return `неделя ${parseD(ws).getDate()}${parseD(ws).getMonth() === parseD(we).getMonth() ? '' : ' ' + MONTHS_SHORT[parseD(ws).getMonth()]}–${fmtD(we)}`; };
function aiNotesCard(limit) {
  const ns = (S.aiNotes || []).slice().reverse(), list = limit ? ns.slice(0, limit) : ns;
  if (!ns.length) return `<div class="card"><h2>${hic('sparkle')}Результаты недели от ИИ</h2><p class="small muted" style="margin:0">Здесь будут советы ИИ по неделям. Сохраните первый ответ — и через месяц будет видно, что из советов прижилось. Прошлые советы ИИ увидит в следующем отчёте.</p>${limit ? `<button class="btn ghost small" data-act="goto" data-tab="more" data-sub="data" style="margin-top:8px">${ico('sparkle')} Как сделать разбор</button>` : ''}</div>`;
  return `<div class="card"><div class="card-head"><h2>${hic('sparkle')}Результаты недели от ИИ</h2><span class="tiny">${ns.length} ${plural(ns.length, 'разбор', 'разбора', 'разборов')}</span></div>
    ${list.map((n, i) => `<details class="ainote" ${i === 0 ? 'open' : ''}><summary><b>${fmtDLong(n.date)}</b> <span class="tiny">${weekLabel(addDays(n.date, -1))}</span></summary><div class="aitext">${aiTextHtml(n.text)}</div>
      <div class="btn-row"><button class="btn ghost small" data-act="aiNoteCopy" data-id="${esc(n.id)}">${ico('copy')} Копировать</button><button class="btn ghost small" data-act="aiNoteDel" data-id="${esc(n.id)}">${ico('trash')} Удалить</button></div></details>`).join('')}
    ${limit && ns.length > limit ? `<button class="btn ghost small block" data-act="goto" data-tab="more" data-sub="data">Все разборы (${ns.length}) ${ico('chevr')}</button>` : ''}</div>`;
}
function settingsCard() {
  const h0 = S.household;
  return `<div class="card"><h2>${hic('sliders')}Правила</h2>
    <div class="field"><div><div class="lab">${ico('card')}Пропусков без штрафа в неделю</div><div class="hint">0–3 · пересчитает и прошлые недели</div></div><div class="stepper-ctl"><button data-act="jokerAdd" data-v="-1" aria-label="Меньше">−</button><span class="v">${h0.jokersPerWeek}</span><button data-act="jokerAdd" data-v="1" aria-label="Больше">+</button></div></div>
    <div class="field"><label>${ico('steps')}Цель по шагам</label><input type="number" step="500" value="${esc(h0.stepsGoal)}" data-change="hh" data-path="stepsGoal" data-type="num" data-min="2000" data-max="20000"></div>
    <button class="btn line block" data-act="onboarding0" style="margin-top:8px">Пройти настройку заново</button>
    <button class="btn danger block" data-act="resetAll" style="margin-top:8px">Удалить все данные и начать с нуля</button></div>`;
}
function renderProgram() {
  const pid = UI.progrPid, p = prof(pid);
  let h = topbar('Программа', 'упражнения, уровни и темп') + personSeg(pid, 'progrPid');
  h += `<div class="note info"><span class="ic">${ico('bulb')}</span><div><b>Уровень = вариант упражнения:</b> 1 — самый лёгкий, чем больше номер, тем тяжелее. Нажми на упражнение — увидишь анимацию каждого уровня. После тренировки кнопки «легко / тяжело» сами двигают уровень.</div></div>`;
  h += `<div class="card"><h2>${hic('timer')}Темп и норма</h2>
    <div class="seg">${TEMPOS.map((tp, i) => `<button aria-pressed="${p.tempo === i}" data-act="tempo" data-v="${i}">${tp.name}<br><span class="tiny">${tp.work}/${tp.rest} с</span></button>`).join('')}</div>
    <p class="tiny" style="margin:6px 2px 0">Работа / отдых в основной части. Первые 2 недели — «Мягкий». Вдвоём берётся более мягкий из двух.</p>
    <div class="field col" style="margin-top:8px"><div class="lab">Отдых между упражнениями</div><div class="seg">${[[null, `как в темпе · ${TEMPOS[p.tempo].rest} с`], [15, '15 с'], [20, '20 с'], [30, '30 с']].map(([v, n]) => `<button aria-pressed="${(p.restSec || null) === v}" data-act="restSet" data-v="${v || ''}">${n}</button>`).join('')}</div>
      <div class="hint">Основная часть. Не успеваешь понять следующее упражнение — больше; заскучал(а) — меньше. Вдвоём берётся больший отдых. В разминке и заминке переход 10 с.</div></div>
    <div class="field" style="margin-top:8px"><div><div class="lab">Норма недели</div><div class="hint">очков для «${esc(p.name)}»</div></div><div class="stepper-ctl"><button data-act="goalAdd" data-v="-1" aria-label="Меньше">−</button><span class="v">${p.weeklyGoal}</span><button data-act="goalAdd" data-v="1" aria-label="Больше">+</button></div></div></div>`;
  h += `<div class="card"><h2>${hic('band')}Инвентарь (общий)</h2><p class="small muted" style="margin-top:0">Степпер, упоры, коврик и гантели 2 и 4 кг уже учтены. Отметьте остальное — программа подставит упражнения. Не знаете, какие у вас резинки? «Ещё → Как это работает → Какие у вас резинки и ролл».</p>
    ${EQUIPMENT.map(e => toggleRow(`data-change="equip" data-id="${e.id}"`, S.household.equipment[e.id], esc(e.name), esc(e.hint))).join('')}</div>`;
  for (const L of ['A', 'B']) {
    h += `<div class="card"><div class="card-head"><h2><span class="hic t-${pid}"><b>${L}</b></span>Программа ${L}</h2><span class="tiny">${esc(PROGRAM_TITLES[p.sex][L])}</span></div>
      <p class="tiny" style="margin-top:0">Первые 2 упражнения — в Минимуме, первые 5 — в Короткой, все 6 — в Полной.</p>
      ${p.program[L].map((sl, i) => exRow(pid, slotId(sl), { L, i, slot: sl })).join('')}</div>`;
  }
  h += `<div class="card"><h2>${hic('repeat')}Есть в каждой тренировке</h2><p class="small muted" style="margin-top:0">Минимум = первые 2 упражнения программы + подъёмы рук + подбородок назад.</p>
    ${['latraise', 'chintuck', slotId({ ex: 'pullapart', alt: 'reversefly' }), 'wallangel', slotId({ ex: 'thoracic', alt: 'ytw' }), 'plank', 'stepper'].filter((v, i, a) => a.indexOf(v) === i).map(id => exRow(pid, id, null)).join('')}</div>`;
  return h;
}
/* ---------------------------- Методика ---------------------------- */
function guideBody() {
  let h = `<div class="card"><h2>${hic('flag')}Три правила</h2><ol style="margin:0">
    <li><b>Каждый день — хотя бы Минимум</b>: 4 минуты, засчитывается. 2 джокера в неделю на дни, когда совсем никак.</li>
    <li><b>Никогда не пропускай два дня подряд.</b> Один пропуск — жизнь, два подряд — фант партнёру, даже если это джокеры. Джокеры — для одиночных дней, для болезни есть «Больничный». За возвращение после настоящего пропуска +1 очко.</li>
    <li><b>Не верь весам в одиночку.</b> Только 7-дневное среднее, талия, сила, шея и фото.</li></ol></div>`;
  h += `<div class="card"><h2>${hic('swap')}Если-то планы</h2><p class="small muted" style="margin-top:0">Произнесите вслух вдвоём. Эти же сценарии — кнопки на главном экране.</p>${SCENARIOS.map(s => `<div class="ifthen"><b>${emoIco(s.icon)}${esc(s.title)}</b>${esc(s.plan)}</div>`).join('')}</div>`;
  h += `<div class="card" id="env"><div class="card-head"><h2>${hic('mat')}Место для тренировок</h2><span class="tiny">${envDoneCount()} из ${(S.household.envItems || []).length}</span></div><p class="small muted" style="margin-top:0">Договорённости, которые сокращают путь от «надо бы» до «начали». Список можно менять под себя.</p>
    <button class="btn ghost small" data-act="gotoEnv">Открыть список</button></div>`;
  h += GUIDE.map(g => `<details class="acc"><summary><span class="hic">${emoIco(g.icon, '', 'bookopen')}</span>${esc(g.title)}</summary><div class="body">${g.html}</div></details>`).join('');
  return h;
}

/* ---------------------------- Ещё ---------------------------- */
function rewardsCard() {
  const rw = S.household.rewards;
  const banks = PIDS.map(id => `<span class="who"><i class="dot ${id}"></i>${esc(prof(id).name)}: <b>${bank(id)}</b></span>`).join(' &nbsp; ');
  const rows = rw.map(r => `<div class="exrow"><div class="top"><div class="nm"><input type="text" value="${esc(r.title)}" data-change="rw" data-id="${esc(r.id)}" data-k="title" style="width:100%;padding:8px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2)"></div>
      <input type="number" value="${esc(r.cost)}" min="1" data-change="rw" data-id="${esc(r.id)}" data-k="cost" style="width:64px;padding:8px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2);text-align:right" aria-label="Цена в очках">
      <button class="iconbtn" data-act="delReward" data-id="${esc(r.id)}" aria-label="Удалить">${ico('trash')}</button></div>
      <div class="btn-row" style="margin-top:6px">${PIDS.map(id => `<button class="btn small ${bank(id) >= r.cost ? 'soft' : 'ghost'}" data-act="takeReward" data-pid="${id}" data-id="${esc(r.id)}" ${bank(id) >= r.cost ? '' : 'disabled'}>${ico('gift')} ${esc(prof(id).name)}</button>`).join('')}</div></div>`).join('');
  const hist = S.spent.slice(-5).reverse().map(x => `<li>${fmtD(x.date)} — ${esc(prof(x.pid)?.name)}: ${esc(x.title)} (−${x.cost})</li>`).join('');
  return `<div class="card"><h2>${hic('gift')}Награды за очки</h2><p class="small">Очки в банке: ${banks}</p><p class="tiny" style="margin-top:0">Награду «оплачивает» партнёр. Выдаём честно и обязательно — иначе система перестанет работать.</p>${rows}
    <button class="btn ghost small" data-act="addReward" style="margin-top:8px">${ico('plus')} Добавить награду</button>${hist ? `<h3>Последние</h3><ul class="small">${hist}</ul>` : ''}</div>`;
}
function contractCard() {
  const c = S.household.contract;
  return `<div class="card" id="contract"><h2>${hic('signature')}Договор</h2><p class="small muted" style="margin-top:0">Обязательство с ценой работает сильнее обещания себе. Отредактируйте под себя и подпишите оба.</p>
    <textarea data-change="contractText" rows="9">${esc(c.text)}</textarea>
    ${PIDS.map(id => toggleRow(`data-change="sign" data-pid="${id}"`, c.signed[id], `Подписываю — ${esc(prof(id).name)}`, c.signed[id] ? `подписано ${fmtDLong(c.signed[id])}` : '')).join('')}</div>`;
}
/* ---------- Уведомления на телефон (Web Push через сервер) ---------- */
const PUSH = { on: null, pids: [], checked: false, busy: false };
const b64uToBytes = s => { const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
function pushEnv() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  return { ios, standalone, ok, perm: 'Notification' in window ? Notification.permission : 'unsupported' };
}
async function pushApi(body) {
  const r = await fetch('api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin', cache: 'no-store' });
  if (!r.ok) throw new Error(r.status === 401 ? 'нужно войти заново' : 'сервер ответил ' + r.status);
  return r.json();
}
/* service worker может не зарегистрироваться (истёк вход, нет сети) — тогда .ready не наступит никогда: ждём не дольше 8 с */
function swReady() { return Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('приложение не установилось полностью — обнови страницу и попробуй ещё раз')), 8000))]); }
async function pushSub() { const reg = await swReady(); return reg.pushManager.getSubscription(); }
async function pushRefresh() {
  if (PUSH.checked || !cloudApp() || !pushEnv().ok) return;
  PUSH.checked = true;
  try { const sub = await pushSub(); if (!sub) { PUSH.on = false; } else { const r = await pushApi({ op: 'status', endpoint: sub.endpoint }); PUSH.on = !!r.on; PUSH.pids = r.pids || []; } }
  catch (e) { PUSH.on = null; }
  const b = $('#pushBox'); if (b) b.innerHTML = pushBoxInner();
}
function pushBoxInner() {
  const e = pushEnv(), r = S.household.reminders, names = ids => ids.map(id => esc(prof(id).name)).join(' и ');
  const head = `<h2>${hic('bell')}Уведомления на этот телефон</h2>`;
  if (!cloudApp()) return head + `<p class="small muted" style="margin:0">Работают в облачной версии приложения — по адресу в интернете. ${DEMO ? 'В демо их нет.' : ''}</p>`;
  if (e.ios && !e.standalone) return head + `<p class="small" style="margin-top:0">iPhone присылает уведомления только приложениям с экрана «Домой» (iOS 16.4 и новее):</p>
    <ol class="small steps"><li>Откройте этот адрес именно в <b>Safari</b> — не во встроенном браузере Telegram или почты.</li><li>Внизу «Поделиться» <span class="kbd">${ico('share')}</span> → <b>«На экран Домой»</b>.</li><li>Откройте приложение с новой иконки и вернитесь сюда: «Ещё → Напоминания».</li></ol>
    <p class="tiny" style="margin:0">Вход и данные подтянутся сами — они на сервере.</p>`;
  if (!e.ok) return head + `<p class="small muted" style="margin:0">Этот браузер не умеет уведомления. На Android откройте приложение в Chrome, на iPhone — в Safari и добавьте на экран «Домой».</p>`;
  if (e.perm === 'denied') return head + `<p class="small" style="margin:0">Уведомления запрещены в настройках. ${e.ios ? 'iPhone: Настройки → Уведомления → «Тренер» → Разрешить.' : 'Нажмите на замок слева от адреса → Уведомления → Разрешить, или в настройках сайта.'} Потом вернитесь сюда.</p>`;
  const who = PUSH.pids.length === 2 ? 'both' : PUSH.pids[0] || (UI.who || 'both');
  const seg = `<div class="seg" id="push-who" data-value="${who}">${[['p1', prof('p1').name], ['p2', prof('p2').name], ['both', 'Обоим']].map(([k, n]) => `<button aria-pressed="${k === who}" data-act="pushWho" data-v="${k}">${esc(n)}</button>`).join('')}</div>`;
  const when = `в ${esc(r.main)}, страховка в ${esc(r.backup)}, в выходные ещё в ${esc(r.weekend)} — <b>только если сегодня ещё не занимались</b>. В воскресенье в ${esc(r.checkin)} — замеры.`;
  if (PUSH.on === null && !PUSH.checked) return head + '<p class="small muted" style="margin:0">Проверяю…</p>';
  if (PUSH.on) return head + `<p class="small" style="margin-top:0"><span style="color:var(--good-ink)">${ico('checkc', 'in')}</span> Включено — ${names(PUSH.pids)}. Напомню ${when}</p>
    <div class="field col"><div class="lab">Кому напоминать на этом телефоне</div>${seg}</div>
    <div class="btn-row"><button class="btn ghost small" data-act="pushTest">${ico('bell')} Проверить</button><button class="btn ghost small" data-act="pushOff">Выключить</button></div>`;
  return head + `<p class="small" style="margin-top:0">Телефон сам напомнит ${when}</p>
    <div class="field col"><div class="lab">Кому напоминать на этом телефоне</div>${seg}</div>
    <button class="btn block accent" data-act="pushOn" ${PUSH.busy ? 'disabled' : ''}>${ico('bell')} Включить напоминания</button>
    <p class="tiny" style="margin-bottom:0">Включите на обоих телефонах — каждый себе. Время меняется ниже.</p>`;
}
const pushCard = () => { setTimeout(pushRefresh, 0); return `<div class="card" id="pushBox">${pushBoxInner()}</div>`; };
function remindersCard() {
  const r = S.household.reminders;
  const f = (k, label, hint) => `<div class="field"><div><div class="lab">${label}</div><div class="hint">${hint}</div></div><input type="time" value="${esc(r[k])}" data-change="hh" data-path="reminders.${k}"></div>`;
  return pushCard() + `<div class="card" id="rem"><h2>${hic('alarm')}Когда напоминать</h2>
    ${f('main', 'Основное, каждый день', 'после укладывания')}${f('backup', '«Страховка»', 'если ещё не позанимались')}${f('weekend', 'Выходные днём', 'дневной сон ребёнка')}${f('checkin', 'Замеры, воскресенье', 'вес, талия, копилка')}
    <p class="tiny">Это время и для уведомлений, и для календаря.</p></div>
    <div class="card"><h2>${hic('calendar')}Или через календарь</h2>
    <p class="small muted" style="margin-top:0">Запасной способ: календарь телефона напомнит в то же время, но не знает, занимались вы уже или нет. Файл создаёт серию напоминаний с разными текстами на каждый день недели.</p>
    <button class="btn block ghost" data-act="downloadIcs" style="margin-top:10px">${ico('calendar')} Скачать напоминания (.ics)</button>
    <details class="acc" style="box-shadow:none"><summary><span class="hic t-ink">${ico('phone')}</span>Как добавить на iPhone и Android</summary><div class="body small">
      <p><b>iPhone:</b> откройте файл на самом iPhone: из почты, AirDrop или скачав его на iPhone с этой страницы в Safari. Нажмите «Добавить все». Напоминания сработают в момент события.</p>
      <p><b>Android (Google Календарь):</b> приложение Google Календаря .ics открывать не умеет. На компьютере откройте <span class="kbd">calendar.google.com</span>, создайте отдельный календарь «Тренер», в его настройках поставьте уведомление «В момент начала». Затем: Настройки → Импорт и экспорт → Импорт → выберите файл и календарь «Тренер». Через минуту события появятся на телефоне.</p>
      <p><b>Samsung Календарь</b> открывает .ics напрямую — просто нажмите на файл.</p>
      <p>Поменяли время — скачайте файл заново. Перед этим удалите старый календарь (Android) или события серии (iPhone).</p></div></details>
    ${toggleRow('data-change="env" data-id="calendar"', S.household.env.calendar, 'Добавили на оба телефона')}
    <details class="acc" style="box-shadow:none"><summary><span class="hic t-ink">${ico('bolt')}</span>Автоматизации: напоминание по событию</summary><div class="body small">${automationsHtml(location.href.split(/[?#]/)[0])}</div></details>
    <p class="tiny" style="margin-bottom:0">Напоминания на конкретную неделю скачиваются из планёрки — блок «Неделя» на главной.</p></div>`;
}
function installCard() {
  return `<div class="card"><h2>${hic('phone')}На главный экран</h2><div class="small">
    <p style="margin-top:0">Сначала приложение нужно выложить на хостинг с HTTPS, например в Yandex Object Storage. Данные при этом остаются в телефоне.</p>
    <p><b>iPhone:</b> откройте ссылку в Safari → «Поделиться» → «На экран „Домой“».</p>
    <p><b>Android:</b> откройте в Chrome → ⋮ → «Установить приложение» или «Добавить на главный экран».</p>
    <p>Положите иконку на место соцсети, которую открываете чаще всего.</p></div>
    <p class="tiny">Ленивый тренер v${APP_VERSION}${DEMO ? ' · демо-режим (данные отдельно от настоящих)' : ''}</p></div>`;
}

/* ============================ модальные окна ============================ */
let modalOnClose = null;
let MODAL_STICKY = false;
function openModal(html, onClose, opts) {
  closeModal(true);
  const back = document.createElement('div');
  back.className = 'modal-back'; back.id = 'modal';
  back.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  MODAL_STICKY = !!(opts && opts.sticky);
  back.addEventListener('click', e => { if (e.target === back && !MODAL_STICKY) closeModal(); });
  document.body.appendChild(back);
  modalOnClose = onClose || null;
  syncScrollLock();
}
function syncScrollLock() { const open = !!($('#modal') || $('#player')); document.body.classList.toggle('noscroll', open); syncLayer(open); }

/* Кнопка «назад» (Android, жест «назад» в Safari) закрывает окно, а не выходит из приложения.
   Пока открыто окно или плеер, в истории лежит одна наша запись: «назад» снимает её — и мы закрываем верхний слой.
   Закрыли окно сами — снимаем запись тихо (POP_SKIP). Запись кладём сразу (в нажатии — так её не пропустит Chrome),
   а снимаем с задержкой: openModal сначала закрывает прошлое окно и тут же открывает новое. */
let LAYER = false, LAYER_T = null, POP_SKIP = false, POP_SKIP_T = null;
function syncLayer(open) {
  clearTimeout(LAYER_T);
  if (open) { if (!LAYER) { try { history.pushState({ lcLayer: 1 }, ''); LAYER = true; } catch (e) { /* file:// и т. п. */ } } return; }
  if (!LAYER) return;
  LAYER_T = setTimeout(() => {
    if ($('#modal') || $('#player') || !LAYER) return;
    LAYER = false; POP_SKIP = true; clearTimeout(POP_SKIP_T); POP_SKIP_T = setTimeout(() => { POP_SKIP = false; }, 1500);
    try { history.back(); } catch (e) { POP_SKIP = false; }
  }, 0);
}
function onBack() {
  if (POP_SKIP) { POP_SKIP = false; return; }          // это мы сами сняли запись
  if (!LAYER) return;                                  // обычная навигация
  LAYER = false;                                       // нашу запись сняла кнопка «назад»
  if ($('#modal')) { if (!MODAL_STICKY) closeModal(); }  // обязательное окно (мастер, «Тренировка прервалась») не закрываем
  else if ($('#player')) {
    if (!PL.finished) A.plStop();                      // как ✕: продолжить / засчитать / выйти без записи
    else if (PL.fin) A.finishSave();                   // экран итогов: сохранить и закрыть
    else if (PL.kind === 'micro') A.microStop();       // «Минута есть!» — хватит на сегодня
  }
  syncScrollLock();                                    // что-то осталось открытым — снова кладём запись
}
function closeModal(silent) {
  if (typeof mwDraftOnClose === 'function') mwDraftOnClose();      // окно записи: введённое остаётся черновиком
  const m = $('#modal'); if (m) m.remove();
  stopSW(); syncScrollLock();
  if (!silent && modalOnClose) { const f = modalOnClose; modalOnClose = null; f(); }
}
const mHead = title => `<div class="modal-head"><h2>${title}</h2><button class="iconbtn" data-act="closeModal" aria-label="Закрыть">${ico('x')}</button></div>`;

/* --- ситуации --- */
function openScenario(id) {
  if (id === 'lazy') return openLazy();
  const sc = SCENARIOS.find(s => s.id === id);
  logEvent('scenario', { key: id }); save();
  openModal(`${mHead(`${hic(emoName(sc.icon) || 'bulb')}${esc(sc.title)}`)}<div class="ifthen"><b>Если-то план</b>${esc(sc.plan)}</div><div>${sc.body}</div>
    <div class="btn-row" style="flex-direction:column;margin-top:12px">${sc.actions.map(scenarioAction).join('')}</div>`);
}
function scenarioAction(a) {
  const pids = whoPids(), both = pids.length > 1 ? ' вдвоём' : '';
  switch (a) {
    case 'stepper10': return PIDS.map(id => `<button class="btn ghost block" data-act="startFor" data-kind="stepper" data-pids="${id}">${ico('play')} 10 мин степпера — ${esc(prof(id).name)}</button>`).join('');
    case 'neck': return `<button class="btn ghost block" data-act="startFor" data-kind="neck" data-pids="${pids.join(',')}">${ico('play')} Шея-спасатель${both} · ~6 мин</button>`;
    case 'min': return `<button class="btn accent block" data-act="startFor" data-kind="min" data-pids="${pids.join(',')}">${ico('play')} Минимум${both} · ~4 мин</button>`;
    case 'shortSolo': return PIDS.map(id => `<button class="btn accent block" data-act="startFor" data-kind="short" data-pids="${id}">${ico('play')} Короткая — ${esc(prof(id).name)}</button>`).join('');
    case 'remind60': return `<button class="btn line block" data-act="remind" data-min="60">${ico('alarm')} Напомнить через 60 минут</button>`;
    case 'remind40': return `<button class="btn line block" data-act="remind" data-min="40">${ico('alarm')} Напомнить через 40 минут</button>`;
    case 'remind180': return `<button class="btn line block" data-act="remind" data-min="180">${ico('alarm')} Уходим: напомнить через 3 часа</button>`;
    case 'joker': return `<button class="btn line block" data-act="joker">${ico('card')} Сегодня отдыхаю (джокеры: ${PIDS.map(id => `${esc(prof(id).name)} ${jokersLeft(id)}`).join(', ')})</button>`;
    case 'pause': return PIDS.map(id => `<button class="btn line block" data-act="pauseToday" data-pid="${id}">${ico('thermo')} Больничный сегодня — ${esc(prof(id).name)}</button>`).join('');
  }
  return '';
}
function openLazy() {
  logEvent('scenario', { key: 'lazy' }); save();
  const pids = whoPids(), t = today();
  const whys = pids.flatMap(id => prof(id).why.filter(Boolean).map(w => ({ id, w })));
  const ms = moodStats();
  let h = mHead(`${hic('sofa')}Окей, давай честно`) + `<p class="big-quote">${esc(coachLine())}</p>`;
  if (whys.length) { const w = pick(whys); h += `<div class="lazy-why">«${esc(w.w)}»<div class="tiny" style="margin-top:6px">— ${esc(prof(w.id).name)}, это твои слова</div></div>`; }
  else h += noteHtml({ tone: 'info', icon: '💡', html: 'Впишите свои «зачем» в «Ещё → Профили». Свои слова убеждают сильнее любых мотиваторов.' });
  if (ms.n >= 3) h += noteHtml({ tone: 'good', icon: '📊', html: `До тренировки у вас в среднем <b>${fmtNum(ms.before)}</b> из 5, после — <b>${fmtNum(ms.after)}</b>. В ${Math.round(ms.better * 100)}% случаев после тренировки было лучше или так же. Проверено ${ms.n} ${plural(ms.n, 'раз', 'раза', 'раз')}.` });
  else h += noteHtml({ tone: 'info', icon: '🔬', html: 'Люди систематически недооценивают, насколько им понравится тренировка: в прогнозе мы помним только тяжёлое начало. Отмечайте настроение до и после — скоро здесь будет ваша собственная статистика.' });
  const done = PIDS.find(id => dayStatus(id, t) === 'done'), notDone = PIDS.find(id => dayStatus(id, t) !== 'done');
  if (done && notDone) h += noteHtml({ tone: 'warn', icon: '👀', html: `<b>${esc(prof(done).name)}</b> сегодня уже позанимался(ась). ${esc(prof(notDone).name)}, команда ждёт.` });
  const left = daysBetween(t, S.household.deadline.date);
  if (left > 0) h += noteHtml({ tone: 'info', icon: '🌊', html: `До «${esc(S.household.deadline.title)}» ${dayWord(left)}.${jarOn() ? ` Каждая тренировка — ${fmtRub(S.household.jar.perWorkout)} в копилку.` : ''}` });
  h += `<div class="card"><b>Сделка:</b> ровно 1 минута. Потом можешь лечь на диван с чистой совестью — или продолжить до Минимума. Обычно продолжают.</div>
    <div class="btn-row" style="flex-direction:column"><button class="btn big accent block" data-act="startFor" data-kind="micro" data-pids="${pids.join(',')}">${ico('play')} Только 1 минуту</button>
    <button class="btn ghost block" data-act="startFor" data-kind="min" data-pids="${pids.join(',')}">Сразу Минимум · 4 мин</button>
    <button class="btn line block" data-act="joker">${ico('card')} Нет, сегодня джокер</button></div>`;
  openModal(h);
}

/* --- напоминания --- */
function openRemind(min) {
  const mw = minWord(min);
  openModal(`${mHead(`${hic('alarm')}Напомнить через ${mw}`)}<p style="margin-top:0">Надёжнее всего — <b>голосом, прямо сейчас</b>, это 10 секунд:</p>
    <div class="ifthen"><b>iPhone</b>«Siri, напомни через ${mw}: тренировка»</div>
    <div class="ifthen"><b>Android</b>«Окей, Google, напомни через ${mw}: тренировка»</div>
    <div class="ifthen"><b>Яндекс</b>«Алиса, напомни через ${mw}: тренировка»</div>
    <div class="btn-row" style="flex-direction:column;margin-top:10px"><button class="btn ghost block" data-act="icsOnce" data-min="${min}">${ico('calendar')} Событие в календарь (.ics)</button>
    <button class="btn ghost block" data-act="alarmSet" data-min="${min}">${ico('bell')} Напомнить в приложении</button></div>
    <p class="tiny">Напоминание в приложении сработает, только пока вкладка открыта. Если её закрыть, оно появится на главном экране при следующем открытии.</p>`);
}
const alarmTimers = [];
function scheduleAlarms() {
  alarmTimers.splice(0).forEach(clearTimeout);
  for (const a of S.alarms) if (!a.done && a.at > Date.now() && a.at - Date.now() < 864e5) alarmTimers.push(setTimeout(() => fireAlarm(a.id), a.at - Date.now()));
}
async function fireAlarm(id) {
  const a = S.alarms.find(x => x.id === id); if (!a || a.done) return;
  toast('⏰ ' + a.text, 6000); beep(880, .3);
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg) reg.showNotification('Ленивый тренер', { body: a.text, icon: 'icons/icon-192.png', tag: 'lc-' + id });
      else new Notification('Ленивый тренер', { body: a.text });
    }
  } catch (e) { /* уведомления недоступны */ }
  if (!PL.on && UI.tab === 'today') render();
}

/* --- чек-ин --- */
function openCheckin() {
  const t = today();
  const card = pid => {
    const p = prof(pid), last = measuresOf(pid).slice(-1)[0] || {}, w = dayRec(pid, t).weight ?? '';
    const f = (k, label, hint) => `<div class="field"><div><div class="lab">${label}</div>${hint ? `<div class="hint">${hint}</div>` : ''}</div><input type="text" inputmode="decimal" id="ci-${pid}-${k}" placeholder="${cell(last[k])}" value="${k === 'weight' ? esc(w) : ''}"></div>`;
    const nv = last.neck ?? 3;
    return `<div class="card"><h2><span class="who"><i class="dot ${pid}"></i>${esc(p.name)}</span></h2>
      ${f('weight', `${ico('scale')}Вес, кг`, 'утром натощак')}${f('waist', `${ico('ruler')}Талия, см`, 'по пупку, на выдохе')}${f('hips', 'Бёдра, см', 'по самой широкой части ягодиц')}
      ${p.sex === 'm' ? f('chest', 'Грудь, см', 'по соскам') : f('thigh', 'Бедро, см', 'самое широкое место, правая нога')}
      <div class="field col"><div class="lab">${ico('neck')}Шея за неделю: <b id="ci-${pid}-neckv">${nv}</b> из 10 <span class="tiny">(0 — не беспокоит)</span></div><input type="range" min="0" max="10" step="1" value="${nv}" id="ci-${pid}-neck" data-input="range" data-target="ci-${pid}-neckv"></div>
      <div class="field col"><div class="lab">${ico('bolt')}Энергия за неделю</div><div class="seg" id="ci-${pid}-energy">${[1, 2, 3, 4, 5].map(v => `<button aria-pressed="false" data-act="segPick" data-group="ci-${pid}-energy" data-v="${v}">${v}</button>`).join('')}</div></div>
      ${toggleRow(`id="ci-${pid}-photo"`, false, `${ico('camera')}Сделал(а) фото`, 'Раз в 2 недели: спереди, сбоку, сзади. Утром, одно место, один свет.')}</div>`;
  };
  openModal(`${mHead(`${hic('ruler')}Замеры недели`)}<p class="small muted" style="margin-top:0">Заполняйте, что есть: пустые поля не сохранятся. В серых подсказках — прошлый замер.</p>${card('p1')}${card('p2')}<button class="btn big block accent" data-act="saveCheckin">Сохранить</button>`);
}
function saveCheckin() {
  const t = today(); let n = 0;
  const bad = PIDS.find(pid => { const el = $(`#ci-${pid}-weight`); return el && el.value !== '' && badWeight(NUMF(el.value)); });
  if (bad) { toast(`${prof(bad).name}: похоже на опечатку — вес в килограммах, например 90,4`, 4000); return; }
  for (const pid of PIDS) {
    const g = k => { const el = $(`#ci-${pid}-${k}`); if (!el || el.value === '') return null; return NUMF(el.value); };
    const rec = { id: uid(), date: t, ts: Date.now(), pid, weight: g('weight'), waist: g('waist'), hips: g('hips'), chest: g('chest'), thigh: g('thigh') };
    const neckEl = $(`#ci-${pid}-neck`); if (neckEl && neckEl.dataset.touched) rec.neck = +neckEl.value;
    const en = $(`#ci-${pid}-energy`); if (en && en.dataset.value) rec.energy = +en.dataset.value;
    if ($(`#ci-${pid}-photo`)?.checked) rec.photo = true;
    const any = ['weight', 'waist', 'hips', 'chest', 'thigh', 'neck', 'energy', 'photo'].some(k => rec[k] != null);
    if (!any) continue;
    Object.keys(rec).forEach(k => rec[k] == null && delete rec[k]);
    S.measures.push(rec); n++;
    if (rec.weight) setWeight(pid, t, rec.weight);      // и стартовый вес, если сегодня день старта
  }
  save(); closeModal(); render();
  toast(n ? '📏 Замеры сохранены. Сравним через неделю!' : 'Ничего не заполнено');
}

/* --- тест силы --- */
let SW = null;
function stopSW() { if (SW) { clearInterval(SW.t); SW = null; } }
function startSW(countdown) {
  stopSW(); ensureAudio();
  const t0 = Date.now(); SW = { countdown };
  const disp = $('#swDisp');
  SW.t = setInterval(() => {
    const el = (Date.now() - t0) / 1000 * SPEED;
    const v = countdown ? Math.max(0, countdown - el) : el;
    const s = Math.ceil(countdown ? v : Math.floor(v));
    if (disp) disp.textContent = `${Math.floor(s / 60)}:${pad2(s % 60)}`;
    if (countdown) {
      if (SW.last !== s && s <= 3 && s > 0) beep(520, .08);
      SW.last = s;
      if (v <= 0) { beep(880, .4); say('Стоп'); stopSW(); }
    }
  }, 100);
  beep(880, .15);
}
function openTest() {
  const card = pid => {
    const p = prof(pid), lv = variant(pid, 'pushup').lvl, last = testsOf(pid).slice(-1)[0];
    return `<div class="card"><h2><span class="who"><i class="dot ${pid}"></i>${esc(p.name)}</span></h2>
      ${last ? `<div class="tiny">Прошлый раз (${fmtD(last.date)}): отжимания ${last.pushups ?? '—'}, планка ${last.plank ?? '—'} с, приседания ${last.squats ?? '—'}</div>` : '<div class="tiny">Первый тест — точка отсчёта. Не геройствуйте, просто честно.</div>'}
      <div class="field"><div><div class="lab">Отжимания — максимум</div><div class="hint">чистая техника, без отдыха</div></div><input type="number" inputmode="numeric" id="ts-${pid}-pushups"></div>
      <div class="field col"><select id="ts-${pid}-pushupLvl" aria-label="Вариант отжиманий">${EX.pushup.v.map((v, i) => `<option value="${i + 1}" ${i + 1 === lv ? 'selected' : ''}>${i + 1}. ${esc(v.n)}</option>`).join('')}</select></div>
      <div class="field"><div><div class="lab">Планка, секунд</div><div class="hint">${esc(variant(pid, 'plank').v.n)}, до потери формы</div></div><input type="number" inputmode="numeric" id="ts-${pid}-plank"></div>
      <div class="field"><div><div class="lab">Приседания за 60 секунд</div><div class="hint">вес тела, полная амплитуда</div></div><input type="number" inputmode="numeric" id="ts-${pid}-squats"></div></div>`;
  };
  openModal(`${mHead(`${hic('gauge')}Тест силы`)}<p class="small muted" style="margin-top:0">Раз в 2 недели, после разминки (2 минуты марша и кошки-коровы). Отдых между упражнениями — 2 минуты.</p>
    <div class="card center"><div class="stopwatch num" id="swDisp">0:00</div><div class="btn-row"><button class="btn ghost small" data-act="swStart">${ico('play')} Секундомер</button><button class="btn ghost small" data-act="swTimer60">${ico('timer')} 60 сек</button><button class="btn line small" data-act="swStop">${ico('stop')} Стоп</button></div></div>
    ${card('p1')}${card('p2')}<button class="btn big block accent" data-act="saveTest">Сохранить (+3 очка)</button>`);
}
function saveTest() {
  const t = today(), who = [];
  for (const pid of PIDS) {
    const g = k => { const el = $(`#ts-${pid}-${k}`); if (!el || el.value === '') return null; const v = parseInt(el.value, 10); return isNaN(v) ? null : v; };
    const rec = { id: uid(), date: t, ts: Date.now(), pid, pushups: g('pushups'), pushupLvl: g('pushupLvl'), plank: g('plank'), plankLvl: variant(pid, 'plank').lvl, squats: g('squats') };
    if (rec.pushups == null && rec.plank == null && rec.squats == null) continue;
    S.tests.push(rec); who.push(pid);
  }
  if (!who.length) { toast('Заполните хотя бы одно поле'); return; }
  recordSessions({ kind: 'test', pids: who, joint: who.length > 1, dur: 600 });
  closeModal(); render(); confetti();
  toast('💪 Тест сохранён. Через 2 недели сравним!');
}

/* --- онбординг --- */
let ONB = 0;
/* --- импорт --- */
let PENDING = null;
/* fromAi — текст из поля «Ответ ИИ»: советы (текст без JSON) сохраняются в «Результаты недели», патч — после проверки */
function handleImportText(text, fromAi) {
  let o = null, err = null;
  try { o = extractJSON(text); } catch (e) { err = e; }
  const isState = !!(o && o.app === 'lazycoach' && o.state);
  const note = fromAi && !isState ? saveAiNote(adviceText(text)) : null;
  /* в ответе есть блок изменений, но JSON в нём сломан — не терять молча: текст остаётся в поле, можно поправить и нажать ещё раз */
  const broken = fromAi && /lazycoach_patch/.test(text) && !(o && o.lazycoach_patch);
  if (broken) {
    render(); const b = $('#pasteBox'); if (b) b.value = text;
    toast(`${note ? 'Советы сохранены, но ' : ''}блок изменений (JSON) не читается — в нём ошибка. Попроси ИИ прислать JSON заново или поправь его в поле и нажми ещё раз`, 7000);
    return;
  }
  if (note) { const b = $('#pasteBox'); if (b) b.value = ''; render(); }
  if (o && o.lazycoach_patch) {
    PENDING = { type: 'patch', P: preparePatch(o) };
    openModal(`${mHead(`${hic('sparkle')}Изменения от ИИ`)}${note ? `<div class="note good"><span class="ic">${ico('checkc')}</span><div>Советы сохранены в «Результаты недели от ИИ».</div></div>` : ''}<p class="small muted" style="margin-top:0">Проверьте перед применением:</p><ul>${PENDING.P.ch.map(c => `<li>${esc(c)}</li>`).join('') || '<li>Изменений нет</li>'}</ul>
      <div class="btn-row"><button class="btn accent" data-act="applyPatch">Применить</button><button class="btn ghost" data-act="closeModal">Отмена</button></div>`);
  } else if (note) {
    toast('📒 Сохранил в «Результаты недели от ИИ». Изменений программы в ответе нет', 3500);
  } else if (!o) {
    toast(fromAi ? 'Ответ слишком короткий — вставьте его целиком' : 'Не получилось прочитать JSON: ' + (err ? err.message : ''), 4000);
  } else if (isState) {
    PENDING = { type: 'state', o };
    const st = o.state;
    openModal(`${mHead(`${hic('upload')}Импорт данных`)}<p>В файле от ${esc((o.exportedAt || '').slice(0, 10))}: тренировок ${st.sessions?.length || 0}, замеров ${st.measures?.length || 0}, тестов ${st.tests?.length || 0}.</p>
      <p class="small muted"><b>«Только записи»</b> добавит тренировки, тесты, замеры и дневник, а имена, настройки и план оставит как есть — так удобно переносить данные со старой версии на компьютере. «Объединить» сведёт ещё и настройки (побеждают изменённые позже). Ничего не удаляется.${cloudApp() ? ' Добавленное само уйдёт на сервер — второй телефон тоже увидит.' : ''}</p>
      <div class="btn-row" style="flex-direction:column"><button class="btn accent block" data-act="mergeImportRec">${ico('plus')} Только записи (рекомендую)</button><button class="btn ghost block" data-act="mergeImport">Объединить всё</button><button class="btn danger block" data-act="replaceImport">Заменить всё</button></div>`);
  } else toast('Это не файл «Ленивого тренера» и не патч от ИИ', 4000);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    ta.remove(); return ok;
  }
}

/* ============================ звук, голос, экран ============================ */
let AC = null, RU_VOICE = null, voicesLoaded = false, WL = null;
function ensureAudio() {
  /* на iPhone после блокировки экрана звук в состоянии «interrupted» — будим при любом нажатии и возврате */
  try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state !== 'running') AC.resume(); } catch (e) { AC = null; }
}
/* Звук в тренировке: голос + сигналы / только сигналы / тихо (вибрация и экран) */
const SOUND_MODES = [{ id: 'voice', ic: 'volume', label: 'Голос' }, { id: 'beep', ic: 'bell', label: 'Сигналы' }, { id: 'silent', ic: 'vibrate', label: 'Тихо' }];
const soundLabel = m => `${ico(m.ic)} ${m.label}`;
const soundMode = () => S.household.soundMode || (S.household.voice === false ? (S.household.sound === false ? 'silent' : 'beep') : 'voice');
function beep(f = 660, d = 0.12) {
  if (soundMode() === 'silent' || !AC) return;
  try {
    const o = AC.createOscillator(), g = AC.createGain(), t0 = AC.currentTime, hr = new Date().getHours();
    const vol = (hr >= 20 || hr < 7) ? 0.1 : 0.3;       // вечером ребёнок спит — тише
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(AC.destination); o.start(t0); o.stop(t0 + d + 0.03);
  } catch (e) { /* без звука */ }
}
function pickVoice() {
  try {
    const vs = speechSynthesis.getVoices(); if (!vs.length) return;
    voicesLoaded = true;
    RU_VOICE = vs.find(v => /^ru/i.test(v.lang) && /Milena|Irina|Svetlana|Google|Yandex|Dariya/i.test(v.name)) || vs.find(v => /^ru/i.test(v.lang)) || null;
  } catch (e) { /* нет синтеза речи */ }
}
function say(text) {
  if (soundMode() !== 'voice' || !('speechSynthesis' in window)) return;
  if (voicesLoaded && !RU_VOICE) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'ru-RU'; if (RU_VOICE) u.voice = RU_VOICE; u.rate = 1.05;
    speechSynthesis.speak(u);
  } catch (e) { /* без голоса */ }
}
/* Экран не гаснет во время тренировки. Одна блокировка за раз; если плеер закрыли, пока запрос шёл, — сразу отпускаем. */
let WL_WANT = false;
async function requestWake() {
  WL_WANT = true;
  if (!('wakeLock' in navigator) || (WL && !WL.released)) return;
  try { const l = await navigator.wakeLock.request('screen'); if (WL_WANT && !(WL && !WL.released)) WL = l; else l.release(); } catch (e) { WL = null; }
}
function releaseWake() { WL_WANT = false; try { if (WL) WL.release(); } catch (e) { /* уже снят */ } WL = null; }
function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* нет вибрации */ } }
function confetti() {
  const c = document.createElement('div'); c.className = 'confetti';
  const cols = ['var(--p1)', 'var(--p2)', 'var(--accent)', 'var(--good)', 'var(--warn)'];
  for (let i = 0; i < 46; i++) {
    const s = document.createElement('i');
    s.style.left = Math.random() * 100 + 'vw'; s.style.background = cols[i % cols.length];
    s.style.animationDuration = (1.4 + Math.random() * 1.4) + 's'; s.style.animationDelay = (Math.random() * .3) + 's';
    s.style.transform = `rotate(${Math.random() * 360}deg)`;
    c.appendChild(s);
  }
  document.body.appendChild(c); setTimeout(() => c.remove(), 3200);
}

/* ============================ плеер ============================ */
const PL = { on: false };
const ARC = 2 * Math.PI * 54;

function startWorkout(kind, pids, opts = {}) {
  ensureAudio(); pickVoice();
  pids = pids.filter(id => prof(id));
  if (!pids.length) return;
  if (kind === 'stepper' && pids.length > 1) pids = [pids[0]];
  const letters = lettersFor(pids);
  const { items, tempo } = buildItems(kind, pids, letters);
  if (opts.skipFirst) items.shift();
  const steps = buildSteps(items);
  clearInterval(PL.timer);
  Object.assign(PL, {
    on: true, finished: false, kind, planned: opts.planned || kind, pids, letters, items, steps, tempo,
    /* время — по настоящим часам (Date.now): на iPhone performance.now стоит, пока экран заблокирован */
    i: 0, stepStart: Date.now(), pausedAt: null, pausedTotal: 0, activeStart: Date.now(), honor: false, date: today(), restored: false,
    workDone: opts.carryWork || 0, totalWork: items.reduce((a, it) => a + it.dur, 0) + (opts.carryWork || 0),
    carryDur: opts.carryDur || 0, mood: opts.mood || {}, lastSec: null, sideDone: false, joint: pids.length > 1, recs: null, fin: null
  });
  let el = $('#player');
  if (!el) { el = document.createElement('div'); el.id = 'player'; el.className = 'player'; document.body.appendChild(el); }
  closeModal(true); syncScrollLock();
  logEvent('start', { kind, pids }); save();
  requestWake(); renderPlayer(); announceStep();
  PL.timer = setInterval(tick, 200);
  plPersist();
}
const curItem = () => { const st = PL.steps[PL.i]; return PL.items[st.type === 'work' ? st.item : st.next]; };
function hasSides(st) { if (st.type !== 'work') return false; const it = PL.items[st.item]; return PL.pids.some(id => variant(id, it.ex[id]).v.s); }

function tick() {
  if (!PL.on || PL.finished || PL.pausedAt) return;
  let skipped = false;
  for (let guard = 0; guard < 200; guard++) {
    const st = PL.steps[PL.i];
    const el = (Date.now() - PL.stepStart) / 1000 * SPEED, rem = st.dur - el;
    if (rem <= 0) {
      const quiet = rem < -1.5;              // догоняем время после сворачивания: без сигналов на каждом шаге
      if (!nextStep(true, quiet)) return;
      skipped = skipped || quiet; continue;
    }
    if (skipped) { skipped = false; announceStep(); }
    const sec = Math.ceil(rem);
    if (sec !== PL.lastSec) {
      PL.lastSec = sec;
      if (sec <= 3) beep(sec === 1 ? 660 : 520, 0.09);
      if (st.type === 'work' && !PL.sideDone && el >= st.dur / 2 && hasSides(st)) {
        PL.sideDone = true; beep(880, .12); setTimeout(() => beep(880, .12), 180); vibrate([80, 60, 80]); say('Смена стороны');
        $$('.side').forEach(s => { s.innerHTML = `${ico('arrowsh')} СМЕНА СТОРОНЫ!`; });
      }
    }
    updatePlayerTime(rem, st);
    if (Date.now() - (PL.savedAt || 0) > 3000) plPersist();
    return;
  }
}
function updatePlayerTime(rem, st) {
  const s = $('#plSecs'); if (s) s.textContent = Math.max(0, Math.ceil(rem));
  const a = $('#plArc'); if (a) a.setAttribute('stroke-dashoffset', (ARC * (1 - rem / st.dur)).toFixed(1));
}
/* Сколько секунд прошло в текущем шаге (на паузе время не идёт) */
function stepElapsed() { const ref = PL.pausedAt || Date.now(); return Math.max(0, (ref - PL.stepStart) / 1000 * SPEED); }
function nextStep(auto, quiet) {
  if (PL.finished) return false;
  if (PL.pausedAt) togglePause();
  const st = PL.steps[PL.i], now = Date.now();
  const el = Math.min(st.dur, stepElapsed());
  if (st.type === 'work') PL.workDone += auto ? st.dur : el;
  PL.stepStart = auto ? PL.stepStart + st.dur * 1000 / SPEED : now;
  PL.i++; PL.lastSec = null; PL.sideDone = false;
  if (PL.i >= PL.steps.length) { finishWorkout(true); return false; }
  plPersist();
  renderPlayer();
  if (!quiet) announceStep();
  return true;
}
function prevStep() {
  let j = PL.i - 1;
  while (j > 0 && PL.steps[j].type !== 'work') j--;
  if (j < 0) j = 0;
  const now = Date.now();
  if (PL.pausedAt) { PL.pausedTotal += now - PL.pausedAt; PL.pausedAt = now; }
  PL.i = j; PL.stepStart = now; PL.lastSec = null; PL.sideDone = false;
  plPersist(); renderPlayer(); announceStep();
}
/* Активное время тренировки, с (без пауз). end — момент конца: по умолчанию сейчас или начало текущей паузы. */
function plActive(end) { return Math.max(0, ((end || PL.pausedAt || Date.now()) - PL.activeStart - PL.pausedTotal) / 1000 * SPEED + PL.carryDur); }
function togglePause() {
  ensureAudio();
  if (PL.pausedAt) { const d = Date.now() - PL.pausedAt; PL.stepStart += d; PL.pausedTotal += d; PL.pausedAt = null; requestWake(); }
  else { PL.pausedAt = Date.now(); try { speechSynthesis.cancel(); } catch (e) { /* нет речи */ } }
  const b = $('#plPauseBtn'); if (b) b.innerHTML = pauseLabel();
  plPersist();
}
function itemSpeech(it) {
  const exs = PL.pids.map(id => it.ex[id]);
  if (PL.pids.length === 1 || exs[0] === exs[1]) return EX[exs[0]].name;
  return PL.pids.map(id => `${prof(id).name} — ${EX[it.ex[id]].name}`).join('. ');
}
function announceStep() {
  const st = PL.steps[PL.i];
  if (st.type === 'prep') say('Приготовьтесь. ' + itemSpeech(PL.items[0]));
  else if (st.type === 'rest') say((st.dur >= 10 ? 'Отдых. ' : '') + 'Дальше: ' + itemSpeech(PL.items[st.next]));
  else {
    beep(880, .25); vibrate(120);
    const prev = PL.steps[PL.i - 1];
    if (!prev || prev.type === 'prep') return;
    if (prev.type !== 'rest') say(itemSpeech(PL.items[st.item]));
  }
}
function exCard(pid, exId) {
  const { ex, v, lvl } = variant(pid, exId), p = prof(pid);
  return `<div class="excard"><button class="techbtn" data-act="tech" data-ex="${exId}" data-pid="${pid}" aria-label="Техника: ${esc(ex.name)}">${ico('help')}</button>${PL.joint ? `<div class="who"><i class="dot ${pid}"></i>${esc(p.name)}</div>` : ''}${figHtml(exId, lvl, PL.joint ? `var(--${pid})` : 'var(--accent)', 'fig-pl')}<div class="en">${esc(ex.name)}</div>
    <div class="vn">${esc(v.n)}${ex.v.length > 1 ? ` · ур. ${lvl}` : ''}</div>${v.d ? `<div class="vn">${esc(v.d)}</div>` : ''}
    ${v.s ? `<span class="side">${ico('arrowsh')} половина времени на каждую сторону</span>` : ''}
    <ul>${ex.cues.map(c => `<li>${esc(c)}</li>`).join('')}</ul>${ex.loopTip && S.household.equipment.band_loop ? `<div class="tip">${ico('band', 'in')} ${esc(ex.loopTip)}</div>` : ''}</div>`;
}
const pauseLabel = () => PL.pausedAt ? `${ico('play')} Дальше` : `${ico('pause')} Пауза`;
function renderPlayer() {
  const el = $('#player'); if (!el) return;
  const st = PL.steps[PL.i], it = curItem();
  const phaseL = st.type === 'work' ? 'РАБОТА' : st.type === 'rest' ? 'ОТДЫХ' : 'ПРИГОТОВЬСЯ';
  const color = st.type === 'work' ? 'var(--accent)' : st.type === 'rest' ? 'var(--good)' : 'var(--warn)';
  const workSteps = PL.steps.filter(s => s.type === 'work').length;
  const doneWork = PL.steps.slice(0, PL.i).filter(s => s.type === 'work').length;
  const blockTxt = `${esc(it.block)}${it.round ? ` · круг ${it.round} из ${it.rounds}` : ''}`;
  const moodRow = st.type === 'prep' ? PL.pids.map(id => `<div style="margin-top:12px"><div class="tiny" style="margin-bottom:5px">${PL.joint ? esc(prof(id).name) + ', н' : 'Н'}астроение сейчас (необязательно):</div><div class="mood">${moodBtns('plMood', PL.mood[id], `data-pid="${id}"`)}</div></div>`).join('') : '';
  el.innerHTML = `<div class="player-inner" style="--ph:${color}">
    <div class="pl-top"><button class="iconbtn" data-act="plStop" aria-label="Завершить">${ico('x')}</button><div class="grow"><div class="ttl">${KINDS[PL.kind].name}${PL.joint ? ' вдвоём' : ''}</div><div class="sub">${blockTxt}</div></div>
      <button class="btn ghost small sndbtn" data-act="plVoice" aria-label="Звук: переключить">${soundLabel(SOUND_MODES.find(m => m.id === soundMode()) || SOUND_MODES[0])}</button></div>
    <div class="pl-progress"><i style="width:${(doneWork / workSteps * 100).toFixed(1)}%"></i></div>
    <div class="tiny center">упражнение ${Math.min(doneWork + 1, workSteps)} из ${workSteps}</div>
    <div class="pl-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" fill="none" stroke="var(--surface-3)" stroke-width="8"/><circle id="plArc" cx="60" cy="60" r="54" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${ARC.toFixed(1)}" stroke-dashoffset="0"/></svg>
      <div class="center"><div class="secs" id="plSecs">${st.dur}</div><div class="phase-l">${phaseL}</div></div></div>
    ${st.type !== 'work' ? '<div class="pl-block">Дальше:</div>' : (() => { const nx = PL.items[st.item + 1]; if (!nx) return '<div class="pl-next">Это последнее упражнение</div>'; const names = [...new Set(PL.pids.map(id => EX[nx.ex[id]].name))]; return `<div class="pl-next">Дальше: ${esc(names.join(' / '))}</div>`; })()}
    <div class="pl-ex ${PL.joint ? 'two' : ''}">${PL.pids.map(id => exCard(id, it.ex[id])).join('')}</div>
    ${moodRow}
    <div class="pl-controls"><button class="btn ghost ctl" data-act="plPrev" aria-label="Назад">${ico('prev')}<small>назад</small></button><button class="btn accent main" data-act="plPause" id="plPauseBtn">${pauseLabel()}</button><button class="btn ghost ctl" data-act="plNext" aria-label="Пропустить">${ico('next')}<small>пропустить</small></button></div></div>`;
  updatePlayerTime(st.dur - Math.min(st.dur, stepElapsed()), st);
}
function creditKind(planned, ratio, active) {
  if (planned === 'stepper' || planned === 'micro') return planned;
  if (ratio >= 0.8) return planned;
  if (planned === 'full' && active >= 600) return 'short';
  if (['full', 'short', 'neck'].includes(planned) && active >= 180) return 'min';
  if (planned === 'min' && ratio >= 0.6) return 'min';
  return 'micro';
}
function finishWorkout(complete) {
  clearInterval(PL.timer); PL.finished = true; releaseWake(); plForget();
  if (!complete) { const st = PL.steps[PL.i]; if (st && st.type === 'work') PL.workDone += Math.min(st.dur, stepElapsed()); }
  if (PL.pausedAt) { PL.pausedTotal += Date.now() - PL.pausedAt; PL.pausedAt = null; }
  /* дошли до конца: время — до конца последнего шага (после блокировки экрана таймер «догоняет» шаги — часы в фоне не в счёт) */
  PL.active = plActive(complete && !PL.honor ? Math.min(Date.now(), PL.stepStart) : Date.now());
  if (PL.honor) { PL.workDone = PL.totalWork; PL.active = Math.max(PL.active, PL.steps.reduce((a, s) => a + s.dur, 0)); }   // «я всё сделал(а)»
  PL.ratio = PL.workDone / PL.totalWork;
  if (PL.kind === 'micro' && complete) return renderMicroOffer();
  const kind = creditKind(PL.kind, PL.ratio, PL.active);
  saveWorkout(kind);
}
function saveWorkout(kind) {
  PL.recs = recordSessions({ kind, planned: PL.planned, pids: PL.pids, date: PL.date, letters: PL.letters, dur: kind === 'stepper' ? PL.workDone : PL.active, moodBefore: PL.mood, joint: PL.joint, tempo: PL.tempo.name });
  PL.credited = kind;
  PL.fin = { mood: {}, fb: Object.fromEntries(PL.pids.map(id => [id, {}])) };
  if (RANK[kind]) { say('Готово! Отличная работа.'); confetti(); beep(660, .15); setTimeout(() => beep(880, .3), 160); }
  renderFinish();
}
function renderMicroOffer() {
  say('Минута есть! Продолжим?');
  $('#player').innerHTML = `<div class="player-inner"><div class="center" style="margin-top:40px"><div class="finbadge flame">${ico('flame')}</div><h2 style="font-size:26px;letter-spacing:-.02em">Минута есть!</h2>
    <p class="muted">Ты уже разогрет(а) — самое трудное позади. Ещё ~3 минуты, и это полноценный Минимум: цепочка не рвётся, +1 очко${jarOn() ? `, +${fmtRub(S.household.jar.perWorkout)} в копилку` : ''}.</p></div>
    <div class="btn-row" style="flex-direction:column;margin-top:auto"><button class="btn big accent block" data-act="microContinue">${ico('play')} Продолжить до Минимума</button><button class="btn ghost block" data-act="microStop">Хватит на сегодня</button></div></div>`;
}
function feedbackExercises(pid) {
  const seen = new Set();
  for (const it of PL.items) { const id = it.ex[pid]; if (id && EX[id].v.length > 1) seen.add(id); }
  return [...seen];
}
function renderFinish() {
  const kind = PL.credited, ok = !!RANK[kind];
  let h = `<div class="player-inner"><div class="center" style="margin-top:18px">${ok ? `<div class="finbadge">${ico('check')}</div>` : `<div class="finbadge calm">${ico(kind === 'stepper' ? 'tv' : 'check')}</div>`}
    <h2 style="font-size:28px;letter-spacing:-.025em">${ok ? 'Готово!' : kind === 'stepper' ? 'Степпер записан' : 'Записано'}</h2><div class="muted">${KINDS[kind].name} · ${fmtMin(PL.recs[0].dur)}</div></div>`;
  if (ok && PL.planned !== kind && PL.planned !== 'micro') h += noteHtml({ tone: 'info', icon: '✅', html: `Засчитано как «${KINDS[kind].name}»: сделано ${Math.round(PL.ratio * 100)}% плана «${KINDS[PL.planned].name}». Тоже победа.` });
  if (kind === 'micro') h += noteHtml({ tone: 'warn', icon: '⏱', html: 'Минутка записана, но в цепочку не идёт: её держит Минимум (4 минуты). Есть ещё 3 минуты?' }) + `<button class="btn accent block" data-act="startFor" data-kind="min" data-pids="${PL.pids.join(',')}">${ico('play')} Минимум · 4 мин</button>`;
  if (kind === 'stepper') h += `<p class="center">+${Math.round(PL.workDone / 60)} мин в дневник. 15 мин за день → +1 очко, 30 мин → +2.</p>`;
  for (const rec of PL.recs) {
    const p = prof(rec.pid), b = rec.bonus || {};
    const parts = [`${KINDS[kind].points} за «${KINDS[kind].name}»`]; if (b.comeback) parts.push(`+${b.comeback} за возвращение`); if (b.joint) parts.push('+1 вдвоём');
    const fbx = ok ? feedbackExercises(rec.pid) : [];
    h += `<div class="card"><div class="card-head"><span class="who"><i class="dot ${rec.pid}"></i>${esc(p.name)}</span><span class="tiny"><span class="fl">${ico('flame', 'in')}</span> ${streak(rec.pid)} · неделя ${weekPoints(rec.pid)}/${p.weeklyGoal}</span></div>
      ${ok ? `<div class="points-big">+${rec.points}</div><div class="center tiny">${parts.join(' · ')}</div>` : ''}
      ${ok ? `<div class="tiny" style="margin:14px 0 5px">Как ты сейчас?</div><div class="mood">${moodBtns('finMood', PL.fin.mood[rec.pid], `data-pid="${rec.pid}"`)}</div>` : ''}
      ${fbx.length ? `<div class="tiny" style="margin:12px 0 4px">Как упражнения? «Легко» поднимет уровень, «тяжело» — опустит.</div>${fbx.map(ex => { const v = variant(rec.pid, ex), f = PL.fin.fb[rec.pid][ex] || 0; return `<div class="fbrow"><div class="n">${esc(v.ex.name)}<small>${esc(v.v.n)}</small></div><div class="fb">${[[-1, 'тяжело'], [0, 'норм'], [1, 'легко']].map(([val, l]) => `<button aria-pressed="${f === val}" data-act="finFb" data-pid="${rec.pid}" data-ex="${ex}" data-v="${val}">${l}</button>`).join('')}</div></div>`; }).join('')}` : ''}</div>`;
  }
  h += `<div class="card"><label class="tiny" for="finNote">${ico('note', 'in')} Заметка к тренировке — если что-то делали по-своему</label><textarea id="finNote" rows="2" maxlength="600" placeholder="Например: вместо выпадов — 20 приседаний, шея не болела">${esc(PL.fin && PL.fin.note || '')}</textarea></div>`;
  h += `<button class="btn big block accent" data-act="finishSave" style="margin-top:6px">Сохранить и закрыть</button></div>`;
  $('#player').innerHTML = h;
}
/* ---------- незаконченная тренировка переживает закрытие приложения ----------
   iPhone выгружает приложение из фона, Android закрывает «назад» — состояние плеера лежит в телефоне.
   При следующем открытии: продолжить с того же места или засчитать. Время, пока приложение было закрыто, — пауза. */
const PL_KEY = STORE_KEY + ':player';
const PL_KEEP = ['kind', 'planned', 'pids', 'letters', 'items', 'steps', 'tempo', 'i', 'stepStart', 'pausedAt', 'pausedTotal', 'activeStart', 'workDone', 'totalWork', 'carryDur', 'mood', 'joint', 'date', 'sideDone'];
function plPersist() {
  if (!PL.on || PL.finished) return;
  PL.savedAt = Date.now();
  try { const o = { v: 1, seenAt: PL.savedAt }; for (const k of PL_KEEP) o[k] = PL[k]; localStorage.setItem(PL_KEY, JSON.stringify(o)); } catch (e) { /* нет места */ }
}
function plForget() { try { localStorage.removeItem(PL_KEY); } catch (e) { /* хранилище недоступно */ } }
function restorePlayer() {
  if (PL.on) return false;
  let o = null; try { o = JSON.parse(localStorage.getItem(PL_KEY) || 'null'); } catch (e) { o = null; }
  if (!o) return false;
  const good = o.v === 1 && KINDS[o.kind] && Array.isArray(o.steps) && o.steps.length && o.i >= 0 && o.i < o.steps.length && Array.isArray(o.items)
    && Array.isArray(o.pids) && o.pids.length && o.pids.every(id => prof(id)) && o.date && o.date >= addDays(today(), -1) && Date.now() - (o.seenAt || 0) < 36 * 3600e3;
  if (!good) { plForget(); return false; }                     // старая или битая — забываем молча
  clearInterval(PL.timer);
  Object.assign(PL, o, { on: true, finished: false, honor: false, lastSec: null, recs: null, fin: null, restored: true });
  if (!PL.pausedAt) PL.pausedAt = Math.min(Date.now(), o.seenAt || Date.now());   // с момента последнего «пульса» — пауза
  let el = $('#player');
  if (!el) { el = document.createElement('div'); el.id = 'player'; el.className = 'player'; document.body.appendChild(el); }
  syncScrollLock(); renderPlayer();
  PL.timer = setInterval(tick, 200);
  A.plStop();
  return true;
}
function closePlayer() {
  clearInterval(PL.timer); PL.on = false; releaseWake(); plForget();
  try { speechSynthesis.cancel(); } catch (e) { /* нет речи */ }
  const el = $('#player'); if (el) el.remove();
  syncScrollLock(); render();
}

/* ============================ действия ============================ */
const A = {
  tab: d => { UI.tab = d.tab; saveUI(); render(); window.scrollTo(0, 0); },
  goto: d => { UI.tab = d.tab; saveUI(); render(); setTimeout(() => { const el = document.getElementById(d.anchor); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30); },
  gotoReminders: () => A.goto({ tab: 'more', anchor: 'rem' }),
  gotoEnv: () => { ENV_EDIT = false; openEnv(); },
  gotoContract: () => A.goto({ tab: 'more', anchor: 'contract' }),
  theme: () => { UI.theme = UI.theme === 'auto' ? 'dark' : UI.theme === 'dark' ? 'light' : 'auto'; saveUI(); applyTheme(); render(); },
  who: d => { UI.who = d.v; saveUI(); render(); },
  level: d => { UI.level = d.v; saveUI(); render(); },
  logPid: d => { UI.logPid = d.v; saveUI(); render(); },
  progPid: d => { UI.progPid = d.v; saveUI(); render(); },
  progrPid: d => { UI.progrPid = d.v; saveUI(); render(); },
  allNotes: () => { UI.allNotes = !UI.allNotes; saveUI(); render(); },
  hideStart: () => { UI.startHidden = true; saveUI(); render(); },
  start: d => startWorkout(d.kind, whoPids()),
  startFor: d => startWorkout(d.kind, d.pids.split(',')),
  scenario: d => openScenario(d.id),
  remind: d => openRemind(+d.min),
  icsOnce: d => { downloadFile('trenirovka.ics', onceEvent(+d.min, 'Пора на тренировку'), 'text/calendar'); toast('📅 Файл скачан — откройте его, чтобы добавить в календарь'); },
  alarmSet: async d => {
    try { if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission(); } catch (e) { /* без уведомлений */ }
    S.alarms.push({ id: uid(), at: Date.now() + (+d.min) * 60e3, text: 'Пора на тренировку 💪 (напоминание через ' + minWord(+d.min) + ')', done: false });
    save(); scheduleAlarms(); closeModal(); render(); toast('🔔 Напомню через ' + minWord(+d.min));
  },
  alarmDone: d => { const a = S.alarms.find(x => x.id === d.id); if (a) a.done = true; S.alarms = S.alarms.filter(x => !x.done || Date.now() - x.at < 864e5); save(); render(); },
  dismissNote: d => { if (d.pid) prof(d.pid).note = null; else S.household.coachNote = null; save(); render(); },
  forfeitDone: d => { logEvent('forfeit', { pid: d.pid, start: d.start }); save(); render(); toast('🎲 Фант засчитан. Начинаем заново — без чувства вины'); },
  tempoUp: d => { const p = prof(d.pid); p.tempo = Math.min(TEMPOS.length - 1, p.tempo + 1); p.tempoChanged = today(); p.updated = Date.now(); save(); render(); toast(`📈 Темп: ${TEMPOS[p.tempo].name}`); },
  tempo: d => { const p = prof(UI.progrPid); p.tempo = +d.v; p.tempoChanged = today(); p.updated = Date.now(); save(); render(); },
  goalAdd: d => { const p = prof(UI.progrPid); p.weeklyGoal = clamp(p.weeklyGoal + (+d.v), 4, 40); p.updated = Date.now(); save(); render(); },
  jokerAdd: d => { S.household.jokersPerWeek = clamp(S.household.jokersPerWeek + (+d.v), 0, 3); S.household.updated = Date.now(); save(); render(); },
  stepperAdd: d => { const t = diaryDate(), cur = dayRec(UI.logPid, t).stepper || 0; setDay(UI.logPid, t, { stepper: Math.max(0, cur + (+d.v)) }); save(); render(); },
  stepsAdd: d => { const t = diaryDate(), cur = dayRec(UI.logPid, t).steps || 0; setDay(UI.logPid, t, { steps: Math.max(0, cur + (+d.v)) }); save(); render(); },
  diaryDay: d => { const n = addDays(diaryDate(), +d.v); if (n > today()) return; if (n < addDays(today(), -180)) { toast('Дальше полугода назад дневник не листается'); return; } DIARY = n === today() ? null : n; render(); },
  diaryToday: () => { DIARY = null; render(); },
  diaryPick: d => { DIARY = d.v === today() ? null : d.v; render(); },
  metric: d => { UI.metric = d.v; saveUI(); render(); },
  editMeasure: d => openMeasureEdit(d.id),
  saveMeasure: d => saveMeasureEdit(d.id),
  delMeasure: d => { const u = undoPoint(); S.measures = S.measures.filter(x => x.id !== d.id); save(); closeModal(); render(); toastUndo('🗑 Замер удалён', u); },
  editTest: d => openTestEdit(d.id),
  saveTestEdit: d => saveTestEdit(d.id),
  delTest: d => { const u = undoPoint(); S.tests = S.tests.filter(x => x.id !== d.id); save(); closeModal(); render(); toastUndo('🗑 Тест удалён (очки за него остались)', u); },
  envEdit: () => { ENV_EDIT = !ENV_EDIT; const b = $('#envBox'); if (b) b.innerHTML = envBody(); else render(); },
  envAdd: () => { S.household.envItems.push({ id: 'u' + uid(), text: 'Новая договорённость — нажмите и измените текст' }); S.household.updated = Date.now(); save(); const b = $('#envBox'); if (b) b.innerHTML = envBody(); },
  envDel: d => { S.household.envItems = S.household.envItems.filter(x => x.id !== d.id); delete S.household.env[d.id]; S.household.updated = Date.now(); save(); const b = $('#envBox'); if (b) b.innerHTML = envBody(); },
  envReset: () => { if (!confirm('Вернуть стандартный список? Ваши правки пунктов пропадут.')) return; S.household.envItems = JSON.parse(JSON.stringify(ENV_CHECKLIST)); save(); const b = $('#envBox'); if (b) b.innerHTML = envBody(); },
  joker: () => {
    const pids = whoPids(), ok = pids.filter(id => jokersLeft(id) > 0);
    if (!ok.length) { toast('Пропуски без штрафа на этой неделе кончились — значит, Минимум. 4 минуты 😉', 4000); return; }
    ok.forEach(id => logEvent('joker', { pid: id })); save(); closeModal(); render();
    toast('🃏 Ок, отдыхай. Если тренировки не будет, утром джокер спишется сам — цепочка цела. Завтра — без вариантов', 5000);
  },
  pauseToday: d => { setDay(d.pid, today(), { pause: true }); save(); closeModal(); render(); toast('🤒 Выздоравливай! Цепочка заморожена'); },
  openCheckin, saveCheckin, openTest, saveTest,
  swStart: () => startSW(0), swTimer60: () => startSW(60), swStop: () => stopSW(),
  segPick: (d, el) => { const g = document.getElementById(d.group); if (!g) return; $$('button', g).forEach(b => b.setAttribute('aria-pressed', b === el)); g.dataset.value = d.v; },
  onboarding: () => openOnboarding(0),
  onbNext: () => setTimeout(() => openOnboarding(ONB + 1), 0),
  onbPrev: () => setTimeout(() => openOnboarding(ONB - 1), 0),
  onbDone: () => {
    S.onboarded = true;
    if (!Object.keys(S.course.done).length) S.course.start = today();
    for (const pid of PIDS) { const p = prof(pid); if (p.startWeight && !dayRec(pid, today()).weight) setDay(pid, today(), { weight: p.startWeight }); }
    logEvent('onboarded'); save(); closeModal(); render();
    toast('🚀 Поехали! Начните со стартовых замеров и теста');
  },
  exOpen: d => { UI.open[d.key] = !UI.open[d.key]; if (UI.preview) delete UI.preview[d.key]; saveUI(); render(); },
  lvlPreview: d => { UI.preview = UI.preview || {}; UI.preview[d.key] = +d.v; render(); },
  lvlSet: d => {
    const p = prof(d.pid), nv = clamp(+d.v, 1, EX[d.ex].v.length); p.levels[d.ex] = nv; p.updated = Date.now();
    if (UI.preview) delete UI.preview[d.key];
    save(); render(); toast(`${EX[d.ex].name}: теперь уровень ${nv} — ${EX[d.ex].v[nv - 1].n}`);
  },
  lvl: d => {
    const p = prof(d.pid), max = EX[d.ex].v.length, nv = clamp((p.levels[d.ex] || 1) + (+d.v), 1, max);
    p.levels[d.ex] = nv; p.updated = Date.now(); save(); render();
    toast(`${EX[d.ex].name}: ур. ${nv} — ${EX[d.ex].v[nv - 1].n}`);
  },
  takeReward: d => {
    const r = S.household.rewards.find(x => x.id === d.id); if (!r || bank(d.pid) < r.cost) return;
    if (!confirm(`${prof(d.pid).name} берёт награду «${r.title}» за ${r.cost} очков?`)) return;
    S.spent.push({ id: uid(), date: today(), ts: Date.now(), pid: d.pid, rewardId: r.id, title: r.title, cost: r.cost });
    save(); render(); confetti(); toast(`🎁 ${prof(otherPid(d.pid)).name}, исполняй!`, 3500);
  },
  addReward: () => { S.household.rewards.push({ id: 'r' + uid(), title: 'Новая награда', cost: 20 }); S.household.updated = Date.now(); save(); render(); },
  delReward: d => { if (!confirm('Удалить награду?')) return; S.household.rewards = S.household.rewards.filter(r => r.id !== d.id); S.household.updated = Date.now(); save(); render(); },
  jarPay: () => { const due = jarEarned() - jarPaidSum(); if (due <= 0) return; const u = undoPoint(); S.jarPaid.push({ id: uid(), date: today(), ts: Date.now(), amount: due }); save(); render(); toastUndo(`🐷 +${fmtRub(due)} на «${S.household.jar.goal}»`, u); },
  downloadIcs: () => { downloadFile('lazy-coach-reminders.ics', buildICS(reminderEvents()), 'text/calendar'); toast('📅 Файл напоминаний скачан'); },
  copyReport: async () => { const ok = await copyText(aiReport()); toast(ok ? '📋 Отчёт скопирован — вставьте его в чат с ИИ' : 'Не удалось скопировать — скачайте .md', 3500); },
  downloadReport: () => downloadFile(`lazycoach-report-${today()}.md`, aiReport(), 'text/markdown'),
  exportJson: () => { downloadFile(`lazycoach-${today()}.json`, JSON.stringify(exportObj(), null, 1)); logEvent('export'); save(); toast('⬇️ Экспорт готов'); },
  importFile: () => $('#fileIn').click(),
  applyPaste: () => { const v = $('#pasteBox')?.value || ''; if (!v.trim()) { toast('Вставьте ответ ИИ в поле'); return; } handleImportText(v, true); },
  aiNoteCopy: async d => { const n = (S.aiNotes || []).find(x => x.id === d.id); if (n) toast(await copyText(n.text) ? '📋 Скопировано' : 'Не удалось скопировать'); },
  ownAll: () => { UI.ownAll = !UI.ownAll; render(); },
  pushOn: async () => {
    if (PUSH.busy) return;
    let perm;
    try { perm = await Notification.requestPermission(); } catch (e) { perm = Notification.permission; }   // первым делом — в жесте нажатия (iPhone)
    if (perm !== 'granted') { toast('Без разрешения уведомлений не получится. Разреши их в настройках телефона', 4500); const b = $('#pushBox'); if (b) b.innerHTML = pushBoxInner(); return; }
    PUSH.busy = true; const b0 = $('#pushBox'); if (b0) b0.innerHTML = pushBoxInner();
    try {
      const reg = await swReady(), { key } = await pushApi({ op: 'key' });
      if (!key) throw new Error('на сервере нет ключа');
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(key) });
      const who = ($('#push-who') || {}).dataset?.value || 'both';
      const r = await pushApi({ op: 'sub', sub: sub.toJSON(), pids: who === 'both' ? ['p1', 'p2'] : [who], tz: new Date().getTimezoneOffset() });
      if (!r.ok) throw new Error(r.error || 'сервер не принял подписку');
      PUSH.on = true; PUSH.pids = r.pids; try { localStorage.setItem(STORE_KEY + ':push', '1'); } catch (e) { /* */ }
      toast('🔔 Напоминания включены. Нажми «Проверить» — придёт тестовое', 4000);
    } catch (e) { toast('Не получилось включить: ' + (e && e.message || e), 5000); }
    PUSH.busy = false; const b = $('#pushBox'); if (b) b.innerHTML = pushBoxInner();
  },
  pushWho: async (d, el) => {
    $('#push-who').dataset.value = d.v; $$('#push-who button').forEach(x => x.setAttribute('aria-pressed', x === el));
    if (!PUSH.on) return;
    try { const sub = await pushSub(); const r = await pushApi({ op: 'sub', sub: sub.toJSON(), pids: d.v === 'both' ? ['p1', 'p2'] : [d.v], tz: new Date().getTimezoneOffset() }); PUSH.pids = r.pids || PUSH.pids; toast('Сохранено'); const b = $('#pushBox'); if (b) b.innerHTML = pushBoxInner(); }
    catch (e) { toast('Не получилось: ' + e.message); }
  },
  pushTest: async () => { try { const sub = await pushSub(); const r = await pushApi({ op: 'test', endpoint: sub && sub.endpoint }); toast(r.ok ? '🔔 Отправил — должно прийти через пару секунд' : 'Не дошло: ' + (r.res || r.error), 4000); } catch (e) { toast('Не получилось: ' + e.message); } },
  pushOff: async () => { try { const sub = await pushSub(); if (sub) { await pushApi({ op: 'unsub', endpoint: sub.endpoint }); await sub.unsubscribe(); } PUSH.on = false; PUSH.pids = []; toast('Напоминания на этом телефоне выключены'); } catch (e) { toast('Не получилось: ' + e.message); } const b = $('#pushBox'); if (b) b.innerHTML = pushBoxInner(); },
  restSet: d => { const p = prof(UI.progrPid); p.restSec = d.v ? +d.v : null; p.updated = Date.now(); save(); render(); toast(d.v ? `Отдых в основной части — ${d.v} с` : 'Отдых — как в темпе'); },
  gateRetry: () => { syncNow().then(() => firstRunGate()); firstRunGate(); },
  gateNew: () => {
    if (!confirm('Точно впервые? Если приложением уже пользуются на другом телефоне, лучше дождаться связи — иначе настройки придётся поправить вручную.')) return;
    SYNC.st.offlineSetup = true; syncSaveState();      // значения из мастера уступят настоящим данным, когда появится связь
    GATE = false; closeModal(true); openOnboarding(0);
  },
  syncRun: async () => { const n = await syncNow(); toast(SYNC.status === 'ok' ? (n ? `☁️ Получено изменений: ${n}` : '☁️ Всё актуально') : SYNC.status === 'auth' ? '🔒 Нужно войти заново' : '⚠️ Нет связи с сервером', 3000); },
  aiNoteDel: d => { const n = (S.aiNotes || []).find(x => x.id === d.id); if (!n) return; const u = undoPoint(); S.aiNotes = S.aiNotes.filter(x => x.id !== d.id); save(); render(); toastUndo(`🗑 Разбор от ${fmtDLong(n.date)} удалён`, u); },
  applyPatch: () => { if (PENDING?.type !== 'patch') return; PENDING.P.apply(); PENDING = null; closeModal(); render(); toast('🤖 Изменения применены'); },
  mergeImport: () => { if (PENDING?.type !== 'state') return; const n = mergeIn(PENDING.o); PENDING = null; closeModal(); render(); toast(`⬆️ Добавлено записей: ${n}`); },
  mergeImportRec: () => { if (PENDING?.type !== 'state') return; const n = mergeIn(PENDING.o, { recordsOnly: true }); PENDING = null; closeModal(); render(); toast(`⬆️ Добавлено записей: ${n}`); },
  replaceImport: () => { if (PENDING?.type !== 'state') return; if (!confirm(cloudApp() ? 'Заменить ВСЕ данные данными из файла — у обоих и на сервере? Чего нет в файле, исчезнет и у партнёра.' : 'Заменить ВСЕ текущие данные данными из файла?')) return; replaceWith(PENDING.o); PENDING = null; closeModal(); render(); toast('Данные заменены'); },
  resetAll: () => {
    if (!confirm(cloudApp() ? 'Удалить все данные — у обоих, и на сервере тоже? Сначала сохраните копию!' : 'Удалить все данные на этом устройстве? Сначала сделайте экспорт!')) return;
    if (!confirm('Точно? Это нельзя отменить.')) return;
    S = defaultState(); DIARY = null; save(); UI.tab = 'today'; UI.startHidden = false; saveUI(); render(); toast('Данные удалены. Настроим всё заново');
    setTimeout(() => openOnboarding(0), 400);
  },
  closeModal: () => closeModal(),
  usageAll: () => { UI.usageAll = !UI.usageAll; render(); },
  undo: () => {
    const u = UNDO; UNDO = null;
    if (u && u.el) u.el.remove();
    if (!u || Date.now() > u.until) return;
    if ((SYNC.gen || 0) !== u.gen) { toast('Не отменилось: пришли изменения со второго телефона — поправь вручную', 4500); return; }
    S = migrate(JSON.parse(u.s)); memo = null; save(); render();
    if ($('#modal .ff-box') && typeof refreshFF === 'function') refreshFF();
    toast('↩️ Отменено');
  },
  plPause: () => togglePause(),
  plNext: () => { ensureAudio(); if (PL.pausedAt) togglePause(); nextStep(false); },
  plPrev: () => prevStep(),
  /* ✕ в плеере: таймер на телефоне может подвести (погас экран, свернули) — даём засчитать на честном слове */
  plStop: () => {
    if (PL.finished) return;
    if (!PL.pausedAt) togglePause();
    const cur = PL.steps[PL.i];
    const doneWork = PL.workDone + (cur && cur.type === 'work' ? Math.min(cur.dur, stepElapsed()) : 0);
    const pct = Math.min(99, Math.round(doneWork / PL.totalWork * 100)), nm = KINDS[PL.planned === 'micro' ? PL.kind : PL.planned].name;
    const partial = creditKind(PL.kind, doneWork / PL.totalWork, plActive());
    const rs = PL.restored, away = Math.max(1, Math.round((Date.now() - PL.pausedAt) / 60000)), wk = PL.steps.filter(x => x.type === 'work').length, wn = Math.min(wk, PL.steps.slice(0, PL.i).filter(x => x.type === 'work').length + 1);   // как «упражнение N из M» в плеере
    PL.restored = false;
    openModal(`${mHead(rs ? 'Тренировка прервалась' : 'Закончить тренировку?')}<p class="small muted" style="margin-top:0">${rs ? `Телефон закрыл приложение посреди тренировки «${esc(nm)}» (${away < 120 ? away + ' мин' : Math.round(away / 60) + ' ч'} назад). Остановились на упражнении ${wn} из ${wk}, по таймеру сделано ${pct}% — «${KINDS[partial].name}»${RANK[partial] ? '' : ', без очков'}.` : `По таймеру сделано ${pct}% — это засчитается как «${KINDS[partial].name}»${RANK[partial] ? '' : ', без очков'}. Если экран гас или телефон откладывали, таймер мог отстать.`}</p>
      <div class="btn-row" style="flex-direction:column">
        <button class="btn accent block" data-act="plHonor">${ico('check')} Я всё сделал(а) — засчитать «${esc(nm)}»</button>
        ${doneWork >= 20 ? `<button class="btn ghost block" data-act="plPartial">${ico('stop')} Засчитать сделанное (${pct}%)</button>` : ''}${doneWork < 20 || rs ? `<button class="btn ghost block" data-act="plAbort">Выйти без записи</button>` : ''}
        <button class="btn ghost block" data-act="plResume">${ico('play')} ${rs ? `Продолжить с упражнения ${wn}` : 'Продолжить тренировку'}</button></div>`, () => { if (PL.on && !PL.finished && PL.pausedAt) togglePause(); }, { sticky: rs });   // после перерыва — выбрать явно
  },
  plHonor: () => { closeModal(true); PL.honor = true; finishWorkout(true); },
  plPartial: () => { closeModal(true); finishWorkout(false); },
  plAbort: () => { closeModal(true); logEvent('abort', { kind: PL.kind }); save(); closePlayer(); },
  plResume: () => { closeModal(); },
  plVoice: () => {
    const i = SOUND_MODES.findIndex(m => m.id === soundMode()), nx = SOUND_MODES[(i + 1) % SOUND_MODES.length];
    S.household.soundMode = nx.id; save();
    if (nx.id !== 'voice') try { speechSynthesis.cancel(); } catch (e) { /* нет речи */ }
    renderPlayer(); toast(nx.id === 'voice' ? '🔊 Голос и сигналы' : nx.id === 'beep' ? '🔔 Только сигналы' : '📳 Тихо: только вибрация и экран');
  },
  plMood: (d, el) => { PL.mood[d.pid] = +d.v; plPersist(); $$(`[data-act="plMood"][data-pid="${d.pid}"]`).forEach(b => b.setAttribute('aria-pressed', b === el)); },
  microContinue: () => startWorkout('min', PL.pids, { skipFirst: true, carryWork: 40, carryDur: PL.active, mood: PL.mood, planned: 'micro' }),
  microStop: () => saveWorkout('micro'),
  finMood: (d, el) => { PL.fin.mood[d.pid] = +d.v; $$(`[data-act="finMood"][data-pid="${d.pid}"]`).forEach(b => b.setAttribute('aria-pressed', b === el)); },
  finFb: (d, el) => { PL.fin.fb[d.pid][d.ex] = +d.v; $$(`[data-act="finFb"][data-pid="${d.pid}"][data-ex="${d.ex}"]`).forEach(b => b.setAttribute('aria-pressed', b === el)); },
  finishSave: () => {
    const msgs = [], note = (($('#finNote') || {}).value || '').trim().slice(0, 600);
    for (const rec of PL.recs || []) {
      if (note) rec.note = note;
      if (PL.fin && PL.fin.mood[rec.pid]) rec.moodAfter = PL.fin.mood[rec.pid];
      const ch = applyFeedback(rec, PL.fin ? PL.fin.fb[rec.pid] : {});
      ch.forEach(c => { msgs.push(`${prof(c.pid).name}: ${EX[c.ex].name} → ${EX[c.ex].v[c.to - 1].n}`); if (c.to > c.from) logEvent('levelup', { pid: c.pid, ex: c.ex, to: c.to }); });
    }
    save(); closePlayer();
    msgs.forEach((m, i) => setTimeout(() => toast((m.includes('→') ? '📈 ' : '') + m, 3500), i * 600));
  }
};

/* ============================ изменения полей ============================ */
const NUMF = v => { const x = parseFloat(String(v).replace(/\s/g, '').replace(',', '.')); return isNaN(x) ? null : x; };
const badWeight = v => v != null && (v < 30 || v > 250);
const C = {
  dayNum: (d, el) => {
    const v = NUMF(el.value), t = diaryDate();
    if (d.k === 'weight') {
      if (v != null && (v < 30 || v > 250)) { toast('Похоже на опечатку: вес в килограммах, например 90,4'); render(); return; }
      setWeight(UI.logPid, t, v); save(); render(); if (v != null) weightToast(UI.logPid, v); return;
    }
    setDay(UI.logPid, t, { [d.k]: d.k === 'steps' && v != null ? Math.max(0, Math.round(v)) : v });
    save(); render();
  },
  food: (d, el) => { const t = diaryDate(), f = { ...(dayRec(UI.logPid, t).food || {}) }; f[d.id] = el.checked; setDay(UI.logPid, t, { food: f }); save(); render(); },
  pause: (d, el) => { setDay(UI.logPid, diaryDate(), { pause: el.checked }); save(); render(); },
  pf: (d, el) => {
    const p = prof(d.pid); if (!p) return;
    if (d.k === 'why0' || d.k === 'why1') p.why[+d.k.slice(3)] = el.value.trim();
    else if (d.k === 'startWeight') { const v = NUMF(el.value); if (v != null && (v < 30 || v > 250)) { toast('Вес в килограммах, например 90'); el.value = p.startWeight ?? ''; return; } p.startWeight = v; if (v) setDay(p.id, p.start, { weight: Math.round(v * 10) / 10 }); }
    else if (d.k === 'goalWeight') {
      const v = NUMF(el.value), sw = parseFloat(p.startWeight);
      if (v != null && (v < 35 || (sw && v >= sw))) { toast(`Цель — вес, к которому идёте, например ${p.sex === 'm' ? 82 : 61}`, 4000); el.value = p.goalWeight ?? ''; return; }
      p.goalWeight = v;
    }
    else if (d.type === 'num') p[d.k] = NUMF(el.value);
    else if (d.k === 'start') {
      if (el.value && el.value <= today()) { p.start = el.value; const w = parseFloat(dayRec(p.id, p.start).weight); if (w > 20) p.startWeight = w; else if (p.startWeight) setDay(p.id, p.start, { weight: p.startWeight }); }
      else toast('Дата старта не может быть в будущем');
    }
    else p[d.k] = el.value.trim() || p[d.k];
    p.updated = Date.now(); save();
    if (!$('#modal')) render();
  },
  envText: (d, el) => { const it = (S.household.envItems || []).find(x => x.id === d.id); if (it) { it.text = el.value.trim() || it.text; S.household.updated = Date.now(); save(); } },
  hh: (d, el) => {
    const parts = d.path.split('.'); let o = S.household;
    for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
    const key = parts[parts.length - 1];
    if ((el.type === 'date' || el.type === 'time') && !el.value) { if (!$('#modal')) render(); return; }   // пустая дата/время — оставляем прежнее
    let v = d.type === 'num' ? NUMF(el.value) : el.value;
    if (d.type === 'num') {
      if (v == null) { if (!$('#modal')) render(); return; }
      if (d.min != null) v = Math.max(+d.min, v);
      if (d.max != null) v = Math.min(+d.max, v);
    }
    o[key] = v;
    S.household.updated = Date.now(); save();
    if (!$('#modal')) render();
  },
  hbool: (d, el) => { S.household[d.k] = el.checked; S.household.updated = Date.now(); save(); },
  equip: (d, el) => { S.household.equipment[d.id] = el.checked; S.household.updated = Date.now(); save(); if (!$('#modal')) render(); },
  env: (d, el) => { S.household.env[d.id] = el.checked; S.household.updated = Date.now(); save(); if ($('#modal')) { const b = $('#envBox'); if (b) b.innerHTML = envBody(); } else render(); },
  slotSwap: (d, el) => { const p = prof(d.pid); p.program[d.l][+d.i] = el.value; p.updated = Date.now(); save(); render(); toast('Слот заменён'); },
  rw: (d, el) => { const r = S.household.rewards.find(x => x.id === d.id); if (!r) return; r[d.k] = d.k === 'cost' ? Math.max(1, parseInt(el.value, 10) || 1) : el.value; S.household.updated = Date.now(); save(); render(); },
  contractText: (d, el) => { S.household.contract.text = el.value; S.household.updated = Date.now(); save(); },
  sign: (d, el) => { S.household.contract.signed[d.pid] = el.checked ? today() : null; if (PIDS.every(id => S.household.contract.signed[id])) { S.household.env.contract = true; confetti(); } S.household.updated = Date.now(); save(); render(); }
};

/* ============================ запуск ============================ */
function seedDemo() {
  const t = today(), start = addDays(t, -34);
  S = defaultState(); S.onboarded = true;
  const [m, f] = S.profiles;
  m.start = f.start = start; m.startWeight = 92; m.goalWeight = 82; f.startWeight = 71; f.goalWeight = 61;
  m.why = ['Чтобы шея не болела по утрам', 'На море — без футболки']; f.why = ['Влезть в любимые джинсы', 'Чтобы ребёнок видел маму спортивной'];
  m.tempo = 1; m.tempoChanged = addDays(t, -12); m.levels.pushup = 5; f.levels.bridge = 2; f.levels.plank = 2;
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const durs = { min: 200, short: 760, full: 1500, neck: 400 };
  for (let i = 0; i <= 34; i++) {
    const d = addDays(start, i), dow = parseD(d).getDay();
    const r = rnd(); let kind = null;
    if (dow === 6 || dow === 0) kind = r < .7 ? 'full' : r < .85 ? 'short' : null;
    else kind = r < .18 ? null : r < .42 ? 'min' : r < .88 ? 'short' : 'neck';
    if (i === 0 || d === t || i === 12 || i === 13) kind = null;
    const g = 'g' + i;
    S.profiles.forEach((p, k) => {
      const pid = p.id;
      const base = p.startWeight - (i / 7) * (k ? 0.33 : 0.5) + (i < 12 ? 0.5 * Math.sin(i / 2.5) : 0);
      if (rnd() < 0.85 && d !== t) setDay(pid, d, { weight: Math.round((base + (rnd() - 0.5) * 1.3) * 10) / 10 });
      setDay(pid, d, { steps: Math.round(3500 + rnd() * 6500), food: { drinks: rnd() < .8, evening: rnd() < .55, protein: rnd() < .7, veg: rnd() < .6 } });
      if (rnd() < 0.2) setDay(pid, d, { stepper: [10, 15, 20, 30][Math.floor(rnd() * 4)] });
      let kk = kind; if (kk && k === 1 && rnd() < .12) kk = null;
      if (kk) S.sessions.push({ id: uid(), group: g, date: d, ts: parseD(d).getTime() + 21.5 * 3600e3, pid, kind: kk, planned: kk, workout: (kk === 'short' || kk === 'full') ? (i % 2 ? 'A' : 'B') : null, dur: durs[kk], points: KINDS[kk].points + 1, bonus: { joint: 1 }, joint: true, tempo: 'Мягкий', moodBefore: 2 + Math.floor(rnd() * 2), moodAfter: 4 + Math.floor(rnd() * 2), fb: {} });
    });
  }
  for (let w = 0; w <= 4; w++) {
    const d = addDays(start, w * 7 + 1);
    S.measures.push({ id: uid(), date: d, ts: 1, pid: 'p1', waist: +(104 - w * 0.9 + rnd() * 0.4).toFixed(1), hips: 106 - w * 0.4, chest: 108 - w * 0.3, neck: Math.max(1, 6 - w), energy: 3 + (w > 2 ? 1 : 0), photo: w % 2 === 0 });
    S.measures.push({ id: uid(), date: d, ts: 2, pid: 'p2', waist: +(84 - w * 0.7 + rnd() * 0.4).toFixed(1), hips: 108 - w * 0.6, thigh: 61 - w * 0.3, neck: Math.max(1, 5 - w), energy: 3, photo: w % 2 === 0 });
  }
  [[1, 6, 22, 15], [15, 9, 35, 20], [29, 11, 48, 24]].forEach(([dd, pu, pl, sq], i) => {
    S.tests.push({ id: uid(), date: addDays(start, dd), ts: 1, pid: 'p1', pushups: pu, pushupLvl: 4, plank: pl + 20, plankLvl: 2, squats: sq + 12 });
    S.tests.push({ id: uid(), date: addDays(start, dd), ts: 2, pid: 'p2', pushups: 5 + i * 3, pushupLvl: 2, plank: pl - 5, plankLvl: 1, squats: sq });
  });
  [[-20, 15, 20, 10], [-13, 20, 25, 12], [-6, 20, 30, 15], [-2, 25, 30, 20]].forEach(([dd, stp, legs, jumps]) => logOwnWorkout({ pids: ['p1'], date: addDays(t, dd), min: stp + 5, name: 'Своя тренировка', note: dd === -2 ? 'Под сериал, шея не болела' : '',
    items: [{ n: 'Степпер', v: stp, u: 'мин' }, { n: 'Подъём ноги с хлопком под ногой', v: legs, u: 'раз' }, { n: 'Скручивания вбок стоя с подъёмом ноги', v: legs, u: 'раз' }, { n: 'Прыжки с хлопком', v: jumps, u: 'раз' }] }));
  logOwnWorkout({ pids: ['p2'], date: addDays(t, -4), min: 40, name: 'Прогулка с коляской', items: [] });
  S.aiNotes = [
    { id: uid(), date: addDays(t, -8), ts: 1, text: '## Итоги недели\n**Он:** 5 дней с тренировкой из 7, средний вес −0,4 кг — в коридоре.\n**Она:** 4 дня, вечерние перекусы 3 раза.\n## На неделю\n- Он: Короткая во вт и чт, степпер 20 мин под сериал.\n- Она: чай без печенья 5 вечеров из 7.' },
    { id: uid(), date: addDays(t, -1), ts: 2, text: '## Итоги недели\n**Он:** свои тренировки со степпером — отлично, подъёмы ноги выросли с 20 до 30. Вес −0,5 кг по среднему.\n**Она:** прогулка 40 минут засчитана, талия −0,7 см.\n## На неделю\n- Он: +1 уровень отжиманий, степпер оставить.\n- Она: 2 Короткие и одна Полная в субботу.\n\n«Минимум сегодня лучше идеального плана на завтра».' }
  ];
  S.events.push({ id: uid(), ts: Date.now(), date: addDays(t, -3), type: 'scenario', key: 'kid' }, { id: uid(), ts: Date.now(), date: addDays(t, -5), type: 'scenario', key: 'ate' });
  S.household.env = { mat: true, gear: true, charger: true, remote: true, calendar: true, baseline: true };
  S.household.contract.signed = { p1: start, p2: start };
  S.household.coachNote = { text: 'Демо: регулярность отличная, вес идёт по нижней границе коридора. На следующей неделе — темп «Обычный» для неё и +1 уровень отжиманий для него.', date: addDays(t, -2) };
  S.jarPaid.push({ id: uid(), date: addDays(t, -6), ts: 1, amount: 3000 });
  S.course.start = start;
  LESSONS.filter(L => !L.season && L.day <= 33 && ![9, 19, 24].includes(L.day)).forEach(L => { S.course.done[L.id] = addDays(start, L.day - 1); });
  const cw = weekStart(t);
  S.weeks[cw] = { plan: defaultPlan(), beer: 5, challenge: 'together3', saved: cw };
  save();
}

function init() {
  load();
  if (DEMO && !S.onboarded) seedDemo();
  loadUI(); UI.wkOff = 0; UI.wkDay = null; applyTheme(); renderTabbar(); render();
  if (history.state && history.state.lcLayer) LAYER = true;      // перезагрузка с открытым окном: запись в истории осталась — она наша
  if (S.onboarded) restorePlayer();
  if (S.onboarded && !PL.on && !(DEMO && /[?&](selftest|open|figs)\b/.test(location.search))) mwDraftResume();   // закрылось посреди записи — окно снова
  if (S.onboarded && !DEMO) track('open');
  syncScrollLock();
  if (LOAD_BROKEN) setTimeout(() => toast(syncAvailable() ? '⚠️ Данные в телефоне не прочитались — загружаю их заново с сервера. Сырая копия сохранена.' : '⚠️ Данные не прочитались. Сырая копия сохранена — загрузите последний экспорт: «Ещё → Данные и ИИ».', 7000), 600);
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
    if (el.matches('input, select, textarea')) return;
    const fn = A[el.dataset.act]; if (!fn) return;
    track(actKey(el.dataset.act, el.dataset));
    e.preventDefault(); fn({ ...el.dataset }, el, e);
  });
  document.addEventListener('change', e => {
    const el = e.target.closest('[data-change]'); if (!el) return;
    const fn = C[el.dataset.change]; if (!fn) return;
    track('~' + el.dataset.change + (el.dataset.k ? ':' + el.dataset.k : ''));
    RENDER_DEFER = true; try { fn({ ...el.dataset }, el); } finally { RENDER_DEFER = false; }
  });
  document.addEventListener('pointerdown', () => { PTR_DOWN = true; }, true);
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { PTR_DOWN = false; if (RENDER_WAIT) setTimeout(flushRender, 0); }, true);
  document.addEventListener('input', e => {
    const el = e.target;
    if (el.closest && el.closest('#mw-form') && typeof mwPreview === 'function') mwPreview();    // окно записи: «как засчитается» — на лету
    if (el.dataset && el.dataset.input === 'range') { el.dataset.touched = '1'; const t = document.getElementById(el.dataset.target); if (t) t.textContent = el.value; }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('#modal') && !MODAL_STICKY) closeModal();
    if (!PL.on || PL.finished || $('#modal')) return;
    if (e.code === 'Space') { e.preventDefault(); togglePause(); }
    if (e.key === 'ArrowRight') { if (PL.pausedAt) togglePause(); nextStep(false); }
    if (e.key === 'ArrowLeft') prevStep();
  });
  $('#fileIn').addEventListener('change', e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const r = new FileReader(); r.onload = () => handleImportText(String(r.result)); r.readAsText(f); e.target.value = '';
  });
  window.addEventListener('pagehide', () => plPersist());
  window.addEventListener('popstate', onBack);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { plPersist(); return; }
    if (PL.on && !PL.finished) { ensureAudio(); if (!PL.pausedAt) requestWake(); }
    /* перерисовать (мог смениться день), но не стирать набранное: поле в фокусе или вставленный ответ ИИ */
    const a = document.activeElement, typing = a && a.closest && a.closest('#view') && a.matches('input, textarea, select');
    if (!PL.on && !$('#modal') && !typing && !(($('#pasteBox') || {}).value || '').trim()) render();
  });
  /* тап по уведомлению, когда приложение уже открыто: service worker не перезагружает страницу (рвёт тренировку), а присылает адрес */
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
    const m = e.data || {}; if (m.type !== 'go' || !m.url) return;
    if (PL.on && !PL.finished) return;                 // идёт тренировка — просто вернулись в неё
    try { const go = new URL(m.url, location.href).searchParams.get('go'); if (go) { QS.set('go', go); handleGo(); } } catch (err) { /* не наш адрес */ }
  });
  try { if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; } } catch (e) { /* нет речи */ }
  /* шапка становится «стеклянной», когда под неё уезжает контент */
  const onScroll = () => document.documentElement.classList.toggle('scrolled', window.scrollY > 6);
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  scheduleAlarms();
  if (location.protocol.startsWith('http')) {
    const l = document.createElement('link'); l.rel = 'manifest'; l.href = 'manifest.webmanifest'; document.head.appendChild(l);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* офлайн-режим недоступен */ });
  }
  /* облачная версия: сначала данные с сервера, потом решаем, нужен ли мастер настройки */
  syncStart(() => { if (!S.onboarded && !DEMO) firstRunGate(); });
}
