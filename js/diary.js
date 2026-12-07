/* Ленивый тренер — Дневник: вы оба рядом, без переключателя «кто».
   По дням (лента дней → окно дня), Вес и замеры, Итоги пары (таблица «кто впереди» и общий график).
   «Итог вчера» на главной: recapCard() + то же окно дня в режиме итога.
   Подключается после views.js: renderDiary() здесь заменяет прежний. */
'use strict';

const DX_N = 10;                                            // сколько дней в ленте сразу
const DX_LAB = { food: 'еда', steps: 'шаги', train: 'тренировка' }, DX_ORDER = ['food', 'steps', 'train'];
const DX_SUBS = [['days', 'По дням', 'вы оба рядом — нажми на день'], ['body', 'Вес и замеры', 'вес, замеры, тест силы'], ['results', 'Итоги', 'вы оба на одном экране']];
const DX_PER = [['week', 'Неделя'], ['month', 'Месяц'], ['all', 'С начала']];
const DX_CHARTS = [['w', 'Вес, %'], ['waist', 'Талия, %'], ['min', 'Минуты'], ['push', 'Отжимания']];
let DX = null;                                              // открытое окно дня: { date, opts: { recap }, more }

const dxWho = id => `<span class="dx-who"><i class="dot ${id}"></i><span>${esc(prof(id).name)}</span></span>`;
const dxStart = () => PIDS.map(id => prof(id).start).filter(Boolean).sort()[0] || today();
const dxActive = (pid, d) => { const s = prof(pid).start; return !s || d >= s; };
const dxDateShort = d => `${DOW_SHORT[parseD(d).getDay()]}, ${fmtD(d)}`;
const dxPct = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), 1) + '%';
const dxSkipName = r => (SKIP_REASONS.find(x => x.id === r) || { name: r || 'без причины' }).name;
const dxSkipIco = r => (SKIP_REASONS.find(x => x.id === r) || { ic: 'note' }).ic;
const dxSess = (pid, d) => S.sessions.filter(s => s.pid === pid && s.date === d).sort((a, b) => (a.ts || 0) - (b.ts || 0));
const dxSessName = s => isOwn(s) ? `${s.custom || 'Своя тренировка'}${s.dur >= 60 ? ` ${Math.round(s.dur / 60)} мин` : ''}` : `${(KINDS[s.kind] || { name: s.kind }).name}${s.workout ? ' ' + s.workout : ''}`;
const dxDayPts = (pid, d) => dxSess(pid, d).reduce((a, s) => a + (s.points || 0), 0) + dayBonus(pid, d);
const dxFoodMarked = (pid, d) => Object.values(dayRec(pid, d).food || {}).some(Boolean);
const dxAllOn = (pid, d) => { const f = dayRec(pid, d).food || {}; return foodRules().every(x => f[x.id]); };
const dxSw = (attrs, on, label) => `<label class="dx-sw"><input type="checkbox" ${attrs} ${on ? 'checked' : ''} aria-label="${label}"><i aria-hidden="true"></i></label>`;
function dxDayTitle(d) { const n = daysBetween(d, today()); if (n === 0) return 'Сегодня'; if (n === 1) return 'Вчера'; const w = DOW_FULL[parseD(d).getDay()]; return w[0].toUpperCase() + w.slice(1); }
function dxLastW(pid, before) { const ws = weights(pid).filter(x => x.d < before); return ws.length ? ws[ws.length - 1].w : (parseFloat(prof(pid).startWeight) || null); }
/* Поле потеряло фокус ровно в момент нажатия на кнопку рядом — пересобрать кусок окна после отпускания пальца, иначе нажатие пропадёт */
function dxLater(f) {
  if (!PTR_DOWN) { f(); return; }
  let done = false; const go = () => { if (!done) { done = true; f(); } };
  const up = () => { document.removeEventListener('pointerup', up, true); setTimeout(go, 30); };
  document.addEventListener('pointerup', up, true); setTimeout(go, 900);
}

/* ============================ «Итог вчера» ============================ */
/* Что не заполнено за день — по каждому: train — нет тренировки (и больничного, и причины пропуска), food — ни одной отметки еды,
   steps — шаги не записаны. День, закрытый «Готово» (поле дня rc), и дни до старта профиля — без пропусков. */
function recapPending(date) {
  const out = {};
  for (const pid of PIDS) {
    const r = dayRec(pid, date), miss = [];
    out[pid] = miss;
    if (!dxActive(pid, date) || date > today() || r.rc) continue;
    const st = dayStatus(pid, date);
    if (st !== 'done' && st !== 'pause' && !r.skip) miss.push('train');
    if (!dxFoodMarked(pid, date)) miss.push('food');
    if (!(+r.steps > 0)) miss.push('steps');
  }
  return out;
}
/* Карточка на главной: с 04:00 (начало дня) и пока вчерашний день не подведён. После мастера настройки. */
function recapCard() {
  if (!S.onboarded) return '';
  const y = addDays(today(), -1), pend = recapPending(y), who = PIDS.filter(id => pend[id].length);
  if (!who.length) return '';
  const words = id => DX_ORDER.filter(k => pend[id].includes(k)).map(k => DX_LAB[k]).join(', ');
  const same = who.length === PIDS.length && words(PIDS[0]) === words(PIDS[1]);
  const txt = same ? `${words(who[0])} — у обоих` : who.map(id => `${esc(prof(id).name)}: ${words(id)}`).join(' · ');
  return `<button class="recap" data-act="recapOpen">${hic('sunrise', 'warn')}<span class="rt"><b>Итог вчера · ${dxDateShort(y)}</b><small>${txt}</small></span><span class="go">Подвести</span></button>`;
}

/* ============================ окно дня ============================ */
/* opts.recap — «Итог вчера»: тренировка, еда, шаги и степпер за день + вес сегодня утром, «Готово» закрывает день у обоих */
function openDayEdit(date, opts = {}) {
  const t = today(), s0 = dxStart();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || date > t) date = t;
  if (date < s0 && s0 <= t) date = s0;
  DX = { date, opts: { recap: !!opts.recap }, more: false };
  openModal(`<div id="dx-body">${dxSheet()}</div>`);
}
function dxRefresh() { const b = $('#dx-body'); if (b && DX) b.innerHTML = dxSheet(); }
/* Обновить в открытом окне то, что зависит от введённого (без пересборки полей) */
function dxPatch(pid, date) {
  if (!DX || DX.date !== date || !$('#dx-body')) return;
  const set = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
  set('dx-tr-' + pid, dxTrainCell(pid, date)); set('dx-fc-' + pid, dxFoodCnt(pid, date)); set('dx-pt-' + pid, '+' + dxDayPts(pid, date));
  const a = document.getElementById('dx-all-' + pid); if (a) a.textContent = dxAllOn(pid, date) ? 'снять' : 'все';
}
/* После вложенного окна (запись тренировки, причина пропуска, карточка записи) — вернуться в окно дня */
function dxBack() {
  const st = DX && { date: DX.date, opts: DX.opts };
  return () => { if (st && $('#modal')) modalOnClose = () => { if (!$('#modal')) openDayEdit(st.date, st.opts); }; };
}
function dxFoodCnt(pid, d) {
  if (!dxActive(pid, d)) return '';
  const ok = foodOk(pid, d);
  return `<b class="${ok ? 'ok' : ''}">${foodCount(pid, d)} из ${foodRules().length}</b>${ok ? '<small>+1 очко</small>' : ''}`;
}
function dxTrainCell(pid, d) {
  if (!dxActive(pid, d)) return '<span class="dx-na">—</span>';
  const t = today(), st = dayStatus(pid, d), r = dayRec(pid, d), ss = dxSess(pid, d);
  const more = `<button class="linkbtn dx-add" data-act="dxWas" data-pid="${pid}">${ico('plus', 'in')} ещё</button>`;
  if (ss.length) return ss.map(s => `<button class="dx-ss${RANK[s.kind] ? ' ok' : ''}" data-act="dxSess" data-id="${esc(s.id)}"><span>${esc(dxSessName(s))}</span><b>+${s.points || 0}</b></button>`).join('') + more;
  if (st === 'done') return `<span class="dx-st ok">${ico('checkc', 'in')} степпер ${r.stepper} мин</span>${more}`;
  if (st === 'pause') return `<span class="dx-st">${ico('thermo', 'in')} больничный</span>`;
  if (r.skip) return `<button class="dx-st dx-skip" data-act="dxNo" data-pid="${pid}">${ico(dxSkipIco(r.skip.r), 'in')}<span>${esc(dxSkipName(r.skip.r))}</span>${st === 'joker' ? '<small>джокер</small>' : ''}</button>`;
  if (d === t) return `<div class="dx-yn"><button class="y" data-act="dxWas" data-pid="${pid}">${ico('plus', 'in')} Записать</button></div>`;
  return `<div class="dx-need"><span class="dx-st warn">нет записи${st === 'joker' ? '<small>джокер</small>' : ''}</span><div class="dx-yn"><button class="y" data-act="dxWas" data-pid="${pid}">Была</button><button data-act="dxNo" data-pid="${pid}">Нет</button></div></div>`;
}
function dxSheet() {
  const { date: d, opts } = DX, t = today(), y = addDays(t, -1), rc = opts.recap, s0 = dxStart();
  const fr = foodRules(), fg = foodGoal(), goal = S.household.stepsGoal || 0;
  const close = `<button class="iconbtn" data-act="closeModal" aria-label="Закрыть">${ico('x')}</button>`;
  const rel = [d === t ? 'сегодня' : d === y ? 'вчера' : DOW_FULL[parseD(d).getDay()], PIDS.some(id => prof(id).start === d) ? 'день старта' : ''].filter(Boolean).join(' · ');
  let h = rc
    ? `<div class="modal-head"><h2>${hic('sunrise', 'warn')}Итог вчера</h2><span class="dx-date">${dxDateShort(d)}</span>${close}</div>
      <p class="dx-sub">30 секунд — и вчерашний день закрыт. Можно сразу за обоих.</p>`
    : `<div class="modal-head dx-head"><h2>${hic('calendar')}<span class="dx-ttl">${fmtDLong(d)}<small>${rel}</small></span></h2>
      <button class="iconbtn" data-act="dxDay" data-v="-1" ${d <= s0 ? 'disabled' : ''} aria-label="Предыдущий день">${ico('chevl')}</button><button class="iconbtn" data-act="dxDay" data-v="1" ${d >= t ? 'disabled' : ''} aria-label="Следующий день">${ico('chevr')}</button>${close}</div>`;
  const cell = (pid, f, dd = d) => `<div class="dx-c">${dxActive(pid, dd) ? f(pid) : '<span class="dx-na">—</span>'}</div>`;
  const row = (label, f, dd = d) => `<span class="dx-l">${label}</span>${PIDS.map(pid => cell(pid, f, dd)).join('')}`;
  const num = (k, mode, ph, what, dd = d) => pid => `<input class="dx-in" type="text" inputmode="${mode}" value="${esc(dayRec(pid, dd)[k] ?? '')}" placeholder="${ph(pid)}" data-change="dxNum" data-pid="${pid}" data-d="${dd}" data-k="${k}" aria-label="${esc(prof(pid).name)}: ${what}">`;
  const wph = dd => pid => { const w = dxLastW(pid, dd); return w ? fmtNum(w) : '—'; };

  h += `<div class="dx-grid dx-hrow"><span></span>${PIDS.map(id => `<span class="dx-h">${dxWho(id)}</span>`).join('')}</div>`;
  h += `<div class="dx-grid"><span class="dx-l dx-lh">${ico('dumbbell')}Тренировка</span>${PIDS.map(pid => `<div class="dx-tr" id="dx-tr-${pid}">${dxTrainCell(pid, d)}</div>`).join('')}</div>`;

  h += `<div class="dx-sep"></div><div class="dx-grid"><span class="dx-l dx-lh dx-food">${ico('utensils')}Еда</span>${PIDS.map(pid => `<div class="dx-c">${dxActive(pid, d) ? `<button class="linkbtn dx-all" id="dx-all-${pid}" data-act="dxFoodAll" data-pid="${pid}">${dxAllOn(pid, d) ? 'снять' : 'все'}</button>` : ''}</div>`).join('')}
    ${fr.map(f => `<span class="dx-l dx-rule">${emoIco(f.icon || '🍽', '', 'utensils')}<span>${esc(f.name)}</span></span>${PIDS.map(pid => cell(pid, () => dxSw(`data-change="dxFood" data-pid="${pid}" data-d="${d}" data-id="${esc(f.id)}"`, (dayRec(pid, d).food || {})[f.id], `${esc(prof(pid).name)}: ${esc(f.name)}`))).join('')}`).join('')}
    <span class="dx-l dx-goal">${fg} из ${fr.length} — +1 очко</span>${PIDS.map(pid => `<div class="dx-c dx-fc" id="dx-fc-${pid}">${dxFoodCnt(pid, d)}</div>`).join('')}</div>`;

  h += `<div class="dx-sep"></div><div class="dx-grid">
    ${row(`${ico('steps')}Шаги${goal ? `<small>от ${goal.toLocaleString('ru-RU')} — +1</small>` : ''}`, num('steps', 'numeric', () => '—', 'шаги'))}
    ${row(`${ico('tv')}Степпер, мин<small>15 мин — +1, 30 — +2</small>`, num('stepper', 'numeric', () => '0', 'степпер, минут'))}
    ${rc ? '' : row(`${ico('scale')}Вес, кг`, num('weight', 'decimal', wph(d), 'вес, кг'))}</div>`;

  if (rc) {
    h += `<div class="dx-sep"></div><div class="dx-grid">${row(`${ico('scale')}Вес сегодня<small>утром, до еды</small>`, num('weight', 'decimal', wph(t), 'вес сегодня, кг', t), t)}</div>
      <button class="linkbtn dx-whole" data-act="dxOpen" data-d="${d}">${ico('calendar', 'in')} Весь день: отметки, больничный, заметки</button>`;
  } else {
    const trs = S.household.trackers || [];
    const trv = (pid, x) => (dayRec(pid, d).tr || {})[x.id];
    h += `<div class="dx-sep"></div><div class="dx-grid">
      ${trs.map(x => row(`${emoIco(x.icon || '📌', '', 'pin')}<span>${esc(x.name)}${x.type === 'num' && x.unit ? `, ${esc(x.unit)}` : ''}</span>`, pid => x.type === 'num'
        ? `<input class="dx-in" type="text" inputmode="decimal" value="${esc(trv(pid, x) ?? '')}" placeholder="—" data-change="dxTrk" data-type="num" data-pid="${pid}" data-d="${d}" data-id="${esc(x.id)}" aria-label="${esc(prof(pid).name)}: ${esc(x.name)}">`
        : dxSw(`data-change="dxTrk" data-type="check" data-pid="${pid}" data-d="${d}" data-id="${esc(x.id)}"`, trv(pid, x), `${esc(prof(pid).name)}: ${esc(x.name)}`))).join('')}
      ${row(`${ico('thermo')}Больничный<small>цепочка замрёт</small>`, pid => dxSw(`data-change="dxPause" data-pid="${pid}" data-d="${d}"`, dayRec(pid, d).pause, `${esc(prof(pid).name)}: больничный`))}
      ${row(`${ico('star')}Очки за день`, pid => `<span class="dx-pt" id="dx-pt-${pid}">+${dxDayPts(pid, d)}</span>`)}</div>`;
    const anyNote = PIDS.some(pid => dayRec(pid, d).note || dayRec(pid, d).foodNote);
    h += `<details class="dx-more" id="dx-more"${DX.more || anyNote ? ' open' : ''}><summary>Заметки и «что ели»</summary>
      ${PIDS.filter(pid => dxActive(pid, d)).map(pid => `<div class="dx-notes"><div class="lab">${dxWho(pid)}</div>
        <textarea rows="2" maxlength="500" data-change="dxNote" data-k="note" data-pid="${pid}" data-d="${d}" placeholder="Заметка дня: как спали, что помешало, что получилось" aria-label="${esc(prof(pid).name)}: заметка дня">${esc(dayRec(pid, d).note || '')}</textarea>
        <textarea rows="2" maxlength="300" data-change="dxNote" data-k="foodNote" data-pid="${pid}" data-d="${d}" placeholder="Что ел(а) — по желанию: «вечером чипсы», «весь день по плану»" aria-label="${esc(prof(pid).name)}: что ел(а)">${esc(dayRec(pid, d).foodNote || '')}</textarea></div>`).join('')}
      <button class="linkbtn" data-act="dxRules">${ico('sliders', 'in')} Изменить правила еды и свои отметки</button></details>`;
  }
  h += `<div class="dx-foot"><button class="btn big block accent" data-act="dxDone">Готово</button></div>`;
  return h;
}

/* ============================ экран Дневника ============================ */
function renderDiary() {
  const sub = DX_SUBS.some(x => x[0] === UI.diarySub) ? UI.diarySub : 'days', cur = DX_SUBS.find(x => x[0] === sub);
  let h = topbar('Дневник', cur[2]);
  h += `<div class="seg dx-seg">${DX_SUBS.map(([k, n]) => `<button aria-pressed="${sub === k}" data-act="dxSub" data-v="${k}">${n}</button>`).join('')}</div>`;
  return h + (sub === 'body' ? dxBodyView() : sub === 'results' ? dxResultsView() : dxDaysView());
}

/* ---------- По дням ---------- */
function dxDaysView() {
  const t = today(), lim = addDays(t, -180), s0 = dxStart(), first = s0 > lim ? s0 : lim, n = UI.dxN || DX_N, days = [];
  for (let d = t; d >= first && days.length < n; d = addDays(d, -1)) days.push(d);
  let h = days.length ? days.map(dxDayCard).join('') : '<div class="card"><p class="small muted" style="margin:0">Дни появятся с даты старта в профилях.</p></div>';
  if (days.length && days[days.length - 1] > first) h += `<button class="btn ghost block dx-moredays" data-act="dxMore">${ico('chevd')} Показать ещё</button>`;
  return h + dxFoodWeekCard() + dxRulesCard();
}
function dxTrainSum(pid, d) {
  const st = dayStatus(pid, d), r = dayRec(pid, d), ss = dxSess(pid, d);
  if (ss.length) {
    const pts = ss.reduce((a, s) => a + (s.points || 0), 0);
    return { cls: ss.some(s => RANK[s.kind]) ? 'ok' : '', html: `${esc(ss.length > 1 ? `${ss.length} ${plural(ss.length, 'запись', 'записи', 'записей')}` : dxSessName(ss[0]))} +${pts}` };
  }
  if (st === 'done') return { cls: 'ok', html: `степпер ${r.stepper} мин` };
  if (st === 'pause') return { cls: 'mut', html: 'больничный' };
  if (r.skip) return { cls: 'mut', html: esc(dxSkipName(r.skip.r)) };
  if (st !== 'joker' && st !== 'miss') return { cls: 'mut', html: '—' };
  return { cls: 'warn', html: st === 'joker' ? 'нет · джокер' : 'нет записи' };
}
function dxDayCard(d) {
  const t = today(), n = daysBetween(d, t), pend = n > 0 && n <= 7 ? recapPending(d) : null;
  const need = pend && PIDS.some(id => pend[id].length), fr = foodRules(), goal = S.household.stepsGoal || 0;
  const v = (cls, html) => `<span class="v ${cls}">${html}</span>`;
  const rows = [
    ['Трен.', pid => { const x = dxTrainSum(pid, d); return v(x.cls, x.html); }],
    ['Вес', pid => { const w = parseFloat(dayRec(pid, d).weight); return w > 20 ? v('', fmtNum(w)) : v('mut', '—'); }],
    ['Еда', pid => dxFoodMarked(pid, d) ? v(foodOk(pid, d) ? 'ok' : '', `${foodCount(pid, d)} из ${fr.length}`) : v('mut', '—')],
    ['Шаги', pid => { const s = +dayRec(pid, d).steps; return s > 0 ? v(goal && s >= goal ? 'ok' : '', s.toLocaleString('ru-RU')) : v('mut', '—'); }]
  ];
  if (PIDS.some(id => dayRec(id, d).stepper)) rows.push(['Степпер', pid => { const m = dayRec(pid, d).stepper; return m ? v('', `${m} мин`) : v('mut', '—'); }]);
  return `<button class="dx-day${need ? ' need' : ''}${n === 0 ? ' now' : ''}" data-act="dxOpen" data-d="${d}">
    <span class="dh"><b>${dxDayTitle(d)}</b><span class="tiny">${n <= 1 ? dxDateShort(d) : fmtD(d)}</span>${need ? `<span class="dx-needt">${ico('alert', 'in')} заполнить</span>` : ''}<span class="ma">${ico('chevr')}</span></span>
    <span class="dx-dg"><span></span>${PIDS.map(id => `<span class="h">${dxWho(id)}</span>`).join('')}
    ${rows.map(([l, f]) => `<span class="l">${l}</span>${PIDS.map(id => dxActive(id, d) ? f(id) : v('mut', '—')).join('')}`).join('')}</span></button>`;
}
/* Еда за неделю словами — раз в неделю, на глаз; уходит в отчёт для ИИ (неделя — та, что в DIARY, иначе текущая) */
function dxFoodWeekCard() {
  const t = diaryDate(), ws = weekStart(t), cur = weekStart(today()), w = (S.foodWeek || {})[ws] || {};
  return `<div class="card dx-fw" id="fweek"><div class="card-head"><h2>${hic('note')}Еда за неделю словами</h2><span class="tiny">${esc(weekLabel(t))}</span></div>
    <p class="tiny" style="margin-top:0">Раз в неделю, на глаз: что ели, где сорвались, что получилось. Калории не нужны — ИИ разберёт и подскажет 1–2 замены.</p>
    ${PIDS.map(pid => `<label class="lab" for="fw-${pid}">${dxWho(pid)}</label><textarea id="fw-${pid}" rows="2" maxlength="800" data-change="dxFoodWeek" data-ws="${ws}" data-pid="${pid}" placeholder="Например: дома в основном нормально; 2 вечера чипсы; в субботу пицца" aria-label="${esc(prof(pid).name)}: еда за неделю">${esc(w[pid] || '')}</textarea>`).join('')}
    <div class="dx-fwnav"><button class="linkbtn" data-act="dxFw" data-v="-1">${ico('chevl', 'in')} прошлая неделя</button>${ws < cur ? `<button class="linkbtn" data-act="dxFw" data-v="1">следующая ${ico('chevr', 'in')}</button>` : ''}</div></div>`;
}
/* Правила еды (общие) и свои отметки — здесь их меняют; отмечают — в окне дня */
function dxRulesCard() {
  const fr = foodRules(), fg = foodGoal(), trs = S.household.trackers || [];
  const trIco = x => emoIco(x.icon || '📌', '', 'pin');
  let h = `<div class="card dx-rules" id="dx-rules"><div class="card-head"><h2>${hic('utensils', 'good')}Правила еды ${helpBtn('food')}</h2><button class="linkbtn" data-act="foodEdit">${FOOD_EDIT ? 'готово' : 'изменить'}</button></div>`;
  h += FOOD_EDIT ? `<p class="small muted" style="margin-top:0">Правила общие для вас двоих. Бонус +1 — за ${fg} из ${fr.length}.</p>
      ${fr.map(f => `<div class="sessrow"><span>${emoIco(f.icon || '🍽', '', 'utensils')}${esc(f.name)}${f.hint ? `<br><span class="tiny">${esc(f.hint)}</span>` : ''}</span><button class="iconbtn sm" data-act="foodDel" data-id="${esc(f.id)}" aria-label="Убрать правило">${ico('trash')}</button></div>`).join('')}
      <div class="addrow"><input id="food-new" type="text" maxlength="50" placeholder="Своё правило, например «Ужин до 21:00»" aria-label="Новое правило"><button class="btn ghost small" data-act="foodAdd">Добавить</button></div>
      <div class="chips" style="margin-top:8px">${FOOD_IDEAS.filter(x => !fr.some(f => f.name === x.name)).map(x => `<button class="chip" data-act="foodIdea" data-i="${FOOD_IDEAS.indexOf(x)}">${ico('plus')} ${esc(x.name)}</button>`).join('')}</div>
      ${S.household.foodRules ? '<button class="linkbtn" data-act="foodReset" style="margin-top:8px">вернуть 4 стандартных</button>' : ''}`
    : `<p class="tiny" style="margin-top:0">Общие для вас двоих: ${fg} из ${fr.length} за день — +1 очко. Отмечать — нажми на день.</p>
      <div class="chips dx-static">${fr.map(f => `<span class="chip">${emoIco(f.icon || '🍽', '', 'utensils')}${esc(f.name)}</span>`).join('')}</div>`;
  h += `<div class="card-head dx-trh"><h3>${ico('pin')}Свои отметки</h3>${trs.length ? `<button class="linkbtn" data-act="trkEdit">${TRK_EDIT ? 'готово' : 'изменить'}</button>` : ''}</div>`;
  h += trs.length ? (TRK_EDIT
      ? trs.map(x => `<div class="sessrow"><span>${trIco(x)}${esc(x.name)}${x.type === 'num' ? ` <span class="tiny">(${esc(x.unit || '')}${x.goal ? ', цель ' + esc(x.goal) : ''})</span>` : ''}</span><button class="iconbtn sm" data-act="trkDel" data-id="${esc(x.id)}" aria-label="Удалить отметку">${ico('trash')}</button></div>`).join('')
      : `<div class="chips dx-static">${trs.map(x => `<span class="chip">${trIco(x)}${esc(x.name)}</span>`).join('')}</div>`)
    : '<p class="tiny" style="margin-top:0">Вода, сон, прогулки, витамины — что важно именно вам. Очков не дают, видны в окне дня и в отчёте ИИ.</p>';
  return h + `<button class="btn ghost small" data-act="trkAdd" style="margin-top:8px">${ico('plus')} Добавить свою отметку</button></div>`;
}

/* ---------- Вес и замеры ---------- */
function dxBodyView() {
  const t = today(), tr = Object.fromEntries(PIDS.map(id => [id, weightTrend(id)]));
  const dv = (x, dec = 1) => x == null ? '<span class="dx-v">—</span>' : `<span class="dx-v ${x < -0.05 ? 'good' : x > 0.05 ? 'bad' : ''}">${Math.abs(x) < 0.05 ? '±0' : fmtSigned(x, dec)}</span>`;
  let h = `<div class="card dx-w"><div class="card-head"><h2>${hic('scale')}Вес</h2><span class="tiny">утром, до еды</span></div>
    <div class="dx-grid dx-g3"><span></span>${PIDS.map(id => `<span class="dx-h">${dxWho(id)}</span>`).join('')}
    <span class="dx-l">Сегодня, кг</span>${PIDS.map(pid => `<div class="dx-c">${dxActive(pid, t) ? `<input class="dx-in" type="text" inputmode="decimal" value="${esc(dayRec(pid, t).weight ?? '')}" placeholder="${(w => w ? fmtNum(w) : '—')(dxLastW(pid, t))}" data-change="dxNum" data-pid="${pid}" data-d="${t}" data-k="weight" aria-label="${esc(prof(pid).name)}: вес сегодня, кг">` : '—'}</div>`).join('')}
    <span class="dx-l">Среднее за 7 дней</span>${PIDS.map(pid => `<span class="dx-v">${tr[pid] ? fmtNum(tr[pid].nowAvg) : '—'}</span>`).join('')}
    <span class="dx-l">За неделю</span>${PIDS.map(pid => dv(tr[pid] ? tr[pid].deltaWeek : null)).join('')}
    <span class="dx-l">Со старта</span>${PIDS.map(pid => dv(tr[pid] ? tr[pid].deltaTotal : null)).join('')}</div>
    <p class="tiny" style="margin-bottom:0">За день вес гуляет на 0,5–1 кг из-за воды — смотрите на среднее за 7 дней. Вес за прошлые дни — в окне дня.</p></div>`;
  h += `<div class="btn-row dx-btns"><button class="btn ghost" data-act="openCheckin">${ico('ruler')} Замеры</button><button class="btn ghost" data-act="openTest">${ico('gauge')} Тест силы</button></div>`;
  return h + dxMeasCard() + dxTestCard();
}
/* Таблица «последнее значение и изменение со старта» — по каждому рядом; up — лучше, когда больше */
function dxFirstLastTbl(rows, list, up) {
  return `<div class="dx-ctbl"><span class="h"></span>${PIDS.map(id => `<span class="h">${dxWho(id)}</span>`).join('')}
    ${rows.map(([l, key, unit]) => `<span class="l">${l}</span>${PIDS.map(pid => {
      const k = typeof key === 'function' ? key(pid) : key, fl = firstLast(list(pid), k);
      if (!fl) return '<span class="v"><b>—</b></span>';
      const dlt = fl.last - fl.first, cls = fl.n < 2 || Math.abs(dlt) < 1e-9 ? '' : (dlt > 0) === up ? 'good' : 'bad';
      return `<span class="v"><b>${fmtNum(fl.last)}${unit === 'с' ? ' с' : ''}</b><small class="${cls}">${fl.n < 2 ? 'старт' : `${fmtSigned(dlt, up ? 0 : 1)} ${unit}`}</small></span>`;
    }).join('')}`).join('')}</div>`;
}
function dxHistTbl(pid, list, cols, act) {
  if (!list.length) return '';
  return `<div class="dx-hp">${dxWho(pid)}</div><div class="tbl-wrap"><table class="tbl"><tr><th>Дата</th>${cols.map(([, n]) => `<th>${n}</th>`).join('')}<th></th></tr>${list.slice().reverse().map(x => `<tr><td>${fmtD(x.date)}</td>${cols.map(([k]) => `<td>${cell(x[k])}</td>`).join('')}<td><button class="iconbtn sm" data-act="${act}" data-id="${esc(x.id)}" aria-label="Изменить">${ico('edit')}</button></td></tr>`).join('')}</table></div>`;
}
function dxMeasCard() {
  const last = PIDS.map(id => measuresOf(id).slice(-1)[0]).filter(Boolean);
  if (!last.length) return `<div class="card"><h2>${hic('ruler')}Замеры</h2><p class="small muted" style="margin:0">Раз в неделю — талия, бёдра, грудь или бедро. Здесь будет видно, сколько ушло со старта у каждого.</p></div>`;
  const third = pid => prof(pid).sex === 'm' ? 'chest' : 'thigh', same = third('p1') === third('p2');
  const rows = [['Талия', 'waist', 'см'], ['Бёдра', 'hips', 'см'], [same ? (third('p1') === 'chest' ? 'Грудь' : 'Бедро') : 'Грудь / бедро', third, 'см']];
  const lastTxt = PIDS.map(id => { const m = measuresOf(id).slice(-1)[0]; return m ? `${esc(prof(id).name)} — ${fmtD(m.date)}` : ''; }).filter(Boolean).join(', ');
  const cols = pid => [['weight', 'Вес'], ['waist', 'Талия'], ['hips', 'Бёдра'], [third(pid), third(pid) === 'chest' ? 'Грудь' : 'Бедро']];
  return `<div class="card"><div class="card-head"><h2>${hic('ruler')}Замеры</h2><span class="tiny">со старта</span></div>
    ${dxFirstLastTbl(rows, measuresOf, false)}<p class="tiny" style="margin:8px 0 0">Последний замер: ${lastTxt}.</p>
    <details class="dx-hist" id="dx-mh"${UI.dxMhOpen ? ' open' : ''}><summary>${ico('chevd')}Вся история — исправить или удалить</summary>${PIDS.map(pid => dxHistTbl(pid, measuresOf(pid), cols(pid), 'editMeasure')).join('')}</details></div>`;
}
function dxTestCard() {
  if (!PIDS.some(id => testsOf(id).length)) return `<div class="card"><h2>${hic('gauge')}Тест силы</h2><p class="small muted" style="margin:0">Раз в 2 недели: отжимания, планка, приседания за минуту. Первый тест — точка отсчёта.</p></div>`;
  const rows = [['Отжимания', 'pushups', 'раз'], ['Планка', 'plank', 'с'], ['Приседания', 'squats', 'раз']];
  const cols = [['pushups', 'Отжим.'], ['plank', 'Планка'], ['squats', 'Присед.']];
  return `<div class="card"><div class="card-head"><h2>${hic('gauge')}Тест силы</h2><span class="tiny">со старта</span></div>
    ${dxFirstLastTbl(rows, testsOf, true)}
    <details class="dx-hist" id="dx-th"${UI.dxThOpen ? ' open' : ''}><summary>${ico('chevd')}Вся история — исправить или удалить</summary>${PIDS.map(pid => dxHistTbl(pid, testsOf(pid), cols, 'editTest')).join('')}</details></div>`;
}

/* ---------- Итоги ---------- */
function dxPeriod(per) {
  const t = today();
  const from = per === 'week' ? addDays(t, -7) : per === 'month' ? addDays(t, -30) : dxStart();
  const from1 = per === 'week' ? addDays(t, -6) : per === 'month' ? addDays(t, -29) : from;   // счётчики: ровно 7 / 30 дней, включая сегодня
  return { t, from, from1 };
}
function dxPctWeight(pid, from) {
  const ws = weights(pid); if (ws.length < 2) return null;
  const first = ws[0].d, last = ws[ws.length - 1].d, base = from < first ? first : from;
  const a = avg7(from < first ? addDays(first, 6) : from, ws), b = avg7(last, ws);
  if (a == null || b == null || daysBetween(base, last) < 3) return null;
  return (b - a) / a * 100;
}
function dxPctMeasure(pid, key, from) {
  const ms = measuresOf(pid).filter(m => m[key] != null && m[key] !== ''); if (ms.length < 2) return null;
  const base = ms.filter(m => m.date <= from).slice(-1)[0] || ms[0], last = ms[ms.length - 1];
  return base === last ? null : (last[key] - base[key]) / base[key] * 100;
}
function dxPoints(pid, a, b) {
  let p = 0;
  for (const s of S.sessions) if (s.pid === pid && s.date >= a && s.date <= b) p += s.points || 0;
  for (let d = a; d <= b; d = addDays(d, 1)) p += dayBonus(pid, d);
  return p;
}
const dxMinutes = (pid, a, b) => Math.round(S.sessions.filter(s => s.pid === pid && s.date >= a && s.date <= b).reduce((x, s) => x + (s.dur || 0), 0) / 60);
function dxDoneDays(pid, a, b) { let n = 0; for (let d = a; d <= b; d = addDays(d, 1)) if (dayStatus(pid, d) === 'done') n++; return n; }
/* Строки таблицы «кто впереди»: k — число для сравнения (больше — лучше), eps — разница, которую ещё считаем ничьей */
function dxResultRows(from, from1, t) {
  const testRow = (l, key, unit) => ({ l, eps: 0.5, v: pid => {
    const ts = testsOf(pid).filter(x => x[key] != null && x[key] !== '');
    if (!ts.length) return { b: '—' };
    const last = ts[ts.length - 1], base = ts.filter(x => x.date <= from).slice(-1)[0] || ts[0], dlt = +last[key] - +base[key];
    return base === last ? { b: `${last[key]}${unit}`, s: 'один тест', sc: 'n' } : { b: `${last[key]}${unit}`, s: fmtSigned(dlt, 0), sc: dlt > 0 ? 'good' : dlt < 0 ? 'bad' : 'n', k: dlt };
  } });
  return [
    { l: 'Вес, ср. 7 дн.', eps: 0.05, v: pid => { const tr = weightTrend(pid), p = dxPctWeight(pid, from); return { b: tr ? fmtNum(tr.nowAvg) : '—', s: p != null ? dxPct(p) : '', sc: p == null ? '' : p < -0.05 ? 'good' : p > 0.05 ? 'bad' : 'n', k: p != null ? -p : null }; } },
    { l: 'Талия', eps: 0.05, v: pid => { const fl = firstLast(measuresOf(pid), 'waist'), p = dxPctMeasure(pid, 'waist', from); return { b: fl ? fmtNum(fl.last) : '—', s: p != null ? dxPct(p) : '', sc: p == null ? '' : p < -0.05 ? 'good' : p > 0.05 ? 'bad' : 'n', k: p != null ? -p : null }; } },
    { l: 'Дней с трен.', eps: 1e-9, v: pid => { const st = prof(pid).start, a = st && st > from1 ? st : from1, n = Math.max(0, daysBetween(a, t) + 1), c = n ? dxDoneDays(pid, a, t) : 0; return { b: c, s: `из ${n}`, sc: 'n', k: n ? c / n : null }; } },
    { l: 'Минуты', eps: 0.5, v: pid => { const m = dxMinutes(pid, from1, t); return { b: m, s: 'мин', sc: 'n', k: m }; } },
    { l: 'Очки', eps: 0.5, v: pid => { const p = dxPoints(pid, from1, t); return { b: p, k: p }; } },
    testRow('Отжимания', 'pushups', ''), testRow('Планка', 'plank', ' с'), testRow('Приседания', 'squats', '')
  ];
}
function dxResultsView() {
  const per = DX_PER.some(x => x[0] === UI.dxPer) ? UI.dxPer : 'month', { t, from, from1 } = dxPeriod(per);
  const wins = { p1: 0, p2: 0 }; let cmpN = 0;
  const body = dxResultRows(from, from1, t).map(r => {
    const v = PIDS.map(pid => r.v(pid)); let win = null;
    if (v[0].k != null && v[1].k != null) { cmpN++; if (Math.abs(v[0].k - v[1].k) > r.eps) { win = v[0].k > v[1].k ? PIDS[0] : PIDS[1]; wins[win]++; } }
    return `<span class="l">${r.l}</span>${PIDS.map((pid, i) => `<span class="v${win === pid ? ' win' : ''}"><b>${v[i].b}</b>${v[i].s ? `<small class="${v[i].sc || ''}">${v[i].s}</small>` : ''}</span>`).join('')}`;
  }).join('');
  const nm = id => `<b>${esc(prof(id).name)}</b>`;
  const lead = !cmpN ? 'Сравним, когда наберутся данные: взвешивания, замеры, тренировки.'
    : wins.p1 === wins.p2 ? `Идёте вровень: каждый впереди в ${wins.p1} из ${cmpN}.`
    : (([a, b]) => `${ico('trophy', 'in')} ${nm(a)} впереди в ${wins[a]} из ${cmpN}, ${nm(b)} — в ${wins[b]}.`)(wins.p1 > wins.p2 ? ['p1', 'p2'] : ['p2', 'p1']);
  return `<div class="card dx-res"><div class="seg dx-per">${DX_PER.map(([k, n]) => `<button aria-pressed="${per === k}" data-act="dxPer" data-v="${k}">${n}</button>`).join('')}</div>
    <div class="dx-ctbl"><span class="h"></span>${PIDS.map(id => `<span class="h">${dxWho(id)}</span>`).join('')}${body}</div>
    <p class="small dx-lead">${lead}</p><p class="tiny" style="margin-bottom:0">Зелёная черта — кто впереди. Вес и талия — в процентах от своего: так честно. Тесты — прирост за период.</p></div>`
    + dxChartCard(per, from, t) + dxOwnBox();
}
const DX_CHART_O = {
  w: { label: 'Вес в процентах от начала периода', fmt: v => dxPct(v), tick: v => dxPct(v), zero: true, minPad: 0.3, note: 'Среднее за 7 дней — в процентах от начала периода. Ниже — лучше.', empty: 'Нужно хотя бы 2 взвешивания за период.' },
  waist: { label: 'Талия в процентах от начала периода', fmt: v => dxPct(v), tick: v => dxPct(v), zero: true, minPad: 0.5, note: 'Талия — в процентах от замера в начале периода. Ниже — лучше.', empty: 'Нужно минимум 2 замера талии.' },
  min: { label: 'Минуты тренировок по неделям', fmt: v => `${Math.round(v)} мин`, tick: v => fmtNum(v, 0), floor: true, minPad: 5, note: 'Минуты всех записанных тренировок за неделю; подпись — понедельник. Текущая неделя ещё идёт.', empty: 'Пока нет записанных тренировок.' },
  push: { label: 'Отжимания в тесте силы', fmt: v => `${Math.round(v)} раз`, tick: v => fmtNum(v, 0), floor: true, minPad: 2, note: 'Максимум отжиманий в тесте силы (раз в 2 недели). Выше — лучше.', empty: 'Пройдите тест силы — здесь появится рост.' }
};
function dxSeries(k, from, t) {
  if (k === 'min') {
    const s0 = weekStart(dxStart()), w1 = weekStart(t); let w0 = weekStart(from);
    while (daysBetween(w0, w1) < 21 && w0 > s0) w0 = addDays(w0, -7);          // хотя бы 4 недели
    if (w0 < s0) w0 = s0;
    const wks = []; for (let w = w0; w <= w1; w = addDays(w, 7)) wks.push(w);
    return PIDS.map(pid => ({ pid, pts: wks.filter(w => addDays(w, 6) >= (prof(pid).start || w)).map(w => ({ d: w, y: weekMinutes(pid, w) })) }));
  }
  return PIDS.map(pid => {
    if (k === 'w') {
      const ws = weights(pid), inP = ws.filter(x => x.d >= from && x.d <= t); if (inP.length < 2) return { pid, pts: [] };
      const base = avg7(inP[0].d, ws);
      return { pid, pts: inP.map(x => ({ d: x.d, y: (avg7(x.d, ws) - base) / base * 100 })) };
    }
    const key = k === 'waist' ? 'waist' : 'pushups', list = (k === 'waist' ? measuresOf(pid) : testsOf(pid)).filter(x => x[key] != null && x[key] !== '');
    const base = list.filter(x => x.date <= from).slice(-1)[0] || list[0]; if (!base) return { pid, pts: [] };
    const pts = list.slice(list.indexOf(base));
    return { pid, pts: pts.map(x => ({ d: x.date, y: k === 'waist' ? (+x.waist - +base.waist) / +base.waist * 100 : +x.pushups })) };
  });
}
/* Две линии на одном графике (lineChart рисует одну) — подсказка при касании та же (CHARTS + bindCharts) */
function dxLines(id, series, o) {
  const W = 340, H = 180, L = 40, R = 48, T = 12, B = 24;
  const all = series.flatMap(s => s.pts);
  if (!all.length) return `<p class="small muted dx-nochart">${o.empty}</p>`;
  const dates = all.map(p => p.d).sort(); let d0 = dates[0], d1 = dates[dates.length - 1];
  if (d0 === d1) { d0 = addDays(d0, -3); d1 = addDays(d1, 3); }
  const span = Math.max(1, daysBetween(d0, d1));
  const ys = all.map(p => p.y).concat(o.zero ? [0] : []);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = Math.max((y1 - y0) * 0.12, o.minPad || 0.5); y0 -= pad; y1 += pad;
  if (o.floor && y0 < 0) y0 = 0;
  const x = d => L + daysBetween(d0, d) / span * (W - L - R), y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label)}">`;
  niceTicks(y0, y1, 4).forEach(tv => { if (tv < y0 || tv > y1) return; s += `<line x1="${L}" x2="${W - R}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${o.zero && Math.abs(tv) < 1e-9 ? 'var(--axis)' : 'var(--grid)'}" stroke-width="1"/><text x="${L - 6}" y="${(y(tv) + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="var(--ink-2)">${o.tick(tv)}</text>`; });
  const xl = span > 4 ? [d0, addDays(d0, Math.round(span / 2)), d1] : [d0, d1];
  xl.forEach((d, i) => { s += `<text x="${x(d).toFixed(1)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : i === xl.length - 1 ? 'end' : 'middle'}" font-size="11" fill="var(--ink-2)">${fmtD(d)}</text>`; });
  const ends = [];
  for (const se of series) {
    const c = `var(--${se.pid})`, p = se.pts; if (!p.length) continue;
    if (p.length > 1) s += `<path d="${p.map((q, i) => `${i ? 'L' : 'M'}${x(q.d).toFixed(1)},${y(q.y).toFixed(1)}`).join('')}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (p.length <= 12) p.forEach(q => { s += `<circle cx="${x(q.d).toFixed(1)}" cy="${y(q.y).toFixed(1)}" r="3.2" fill="${c}" fill-opacity=".35"/>`; });
    const lp = p[p.length - 1]; ends.push({ c, cx: x(lp.d), cy: y(lp.y), v: lp.y });
  }
  if (ends.length === 2 && Math.abs(ends[0].cy - ends[1].cy) < 14) {        // подписи последних точек не наезжают друг на друга
    const [hi, lo] = ends[0].cy <= ends[1].cy ? ends : [ends[1], ends[0]], mid = (hi.cy + lo.cy) / 2;
    hi.ly = mid - 7; lo.ly = mid + 7;
  }
  for (const e of ends) s += `<circle cx="${e.cx.toFixed(1)}" cy="${e.cy.toFixed(1)}" r="4.6" fill="${e.c}" stroke="var(--ring)" stroke-width="2.2"/><text x="${(e.cx + 8).toFixed(1)}" y="${((e.ly ?? e.cy) + 4).toFixed(1)}" font-size="11.5" font-weight="700" fill="var(--ink)">${o.tick(e.v)}</text>`;
  s += `<line class="xh" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="var(--axis)" stroke-width="1" stroke-dasharray="3 3" opacity="0"/>`;
  s += `<circle class="xdot" r="4.6" cx="0" cy="0" fill="var(--ink-2)" stroke="var(--ring)" stroke-width="2.2" opacity="0"/>`;
  s += `<rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent"/></svg>`;
  const dts = [...new Set(all.map(p => p.d))].sort();
  CHARTS[id] = { W, xs: dts.map(d => {
    const vals = series.map(se => ({ pid: se.pid, p: se.pts.find(q => q.d === d) })).filter(v => v.p);
    return { x: x(d), y: y(vals[0].p.y), html: `${fmtD(d)}<br>${vals.map(v => `${esc(prof(v.pid).name)} <b>${o.fmt(v.p.y)}</b>`).join(' · ')}` };
  }) };
  return `<div class="chart" data-chart="${id}">${s}<div class="tt" role="status"></div></div>`;
}
function dxChartCard(per, from, t) {
  const k = DX_CHARTS.some(x => x[0] === UI.dxChart) ? UI.dxChart : 'w', o = DX_CHART_O[k];
  return `<div class="card dx-chart"><div class="chips dx-chips">${DX_CHARTS.map(([id, n]) => `<button class="chip ${id === k ? 'on' : ''}" data-act="dxChart" data-v="${id}">${n}</button>`).join('')}</div>
    ${dxLines(`dx-${k}-${per}`, dxSeries(k, from, t), o)}
    <div class="legend">${PIDS.map(pid => `<span><i class="line" style="background:var(--${pid})"></i>${esc(prof(pid).name)}</span>`).join('')}</div>
    <p class="tiny" style="margin-bottom:0">${o.note}</p></div>`;
}
/* Рост своих упражнений из блокнота — у обоих, свёрнуто */
function dxOwnBox() {
  const per = PIDS.map(pid => ({ pid, st: ownStats(pid) }));
  if (!per.some(x => x.st.length)) return '';
  const rowH = (pid, e) => {
    const d = e.pts.length >= 2 ? e.last.v - e.first.v : null, dec = e.u === 'км' ? 1 : 0;
    return `<div class="ownrow"><div class="on"><b>${esc(e.n)}</b><span class="tiny">${fmtD(e.last.d)} · ${fmtNum(e.last.v, dec)} ${esc(e.u)} · лучшее ${fmtNum(e.best, dec)}</span></div>
      ${miniSpark(e.pts.map(p => p.v), `var(--${pid})`)}<span class="delta ${d == null || Math.abs(d) < 1e-9 ? 'neutral' : d > 0 ? 'up-good' : 'bad'}">${d == null ? 'новое' : fmtSigned(d, dec)}</span></div>`;
  };
  return `<details class="card dx-own" id="dx-own"${UI.dxOwnOpen ? ' open' : ''}><summary>${hic('notebook')}<b>Рост своих упражнений</b><span class="ma">${ico('chevd')}</span></summary>
    ${per.map(({ pid, st }) => `<div class="dx-hp">${dxWho(pid)}</div>${st.length ? st.slice(0, 8).map(e => rowH(pid, e)).join('') : '<p class="tiny">Пока нет своих упражнений с цифрами.</p>'}`).join('')}</details>`;
}

/* ============================ обработчики ============================ */
const DX_OPEN_KEYS = { 'dx-own': 'dxOwnOpen', 'dx-mh': 'dxMhOpen', 'dx-th': 'dxThOpen' };
document.addEventListener('toggle', e => {                 // раскрытые блоки не схлопываются при пересборке экрана
  const el = e.target; if (!el || !el.id) return;
  if (el.id === 'dx-more') { if (DX) DX.more = el.open; }
  else if (DX_OPEN_KEYS[el.id]) UI[DX_OPEN_KEYS[el.id]] = el.open;
}, true);

Object.assign(A, {
  dxSub: d => { UI.diarySub = d.v; saveUI(); render(); window.scrollTo(0, 0); },
  dxMore: () => { UI.dxN = (UI.dxN || DX_N) + 14; render(); },
  dxOpen: d => openDayEdit(d.d),
  recapOpen: () => openDayEdit(addDays(today(), -1), { recap: true }),
  dxDay: d => { if (!DX) return; const n = addDays(DX.date, +d.v || 0); if (n > today() || n < dxStart()) return; openDayEdit(n); },
  dxFoodAll: d => {
    if (!DX || !PIDS.includes(d.pid)) return;
    const date = DX.date, f = { ...(dayRec(d.pid, date).food || {}) }, on = !dxAllOn(d.pid, date);
    for (const x of foodRules()) f[x.id] = on;
    setDay(d.pid, date, { food: f }); save(); dxRefresh(); render();
  },
  dxWas: d => { if (!DX) return; const back = dxBack(); openManualWorkout(null, d.pid, DX.date, { keepDate: true, keepWho: true }); back(); },
  dxNo: d => { if (!DX) return; const back = dxBack(); openSkipWhy(DX.date, d.pid); back(); },
  dxSess: d => {
    const s = S.sessions.find(x => x.id === d.id); if (!s) return;
    const back = dxBack(); if (isOwn(s)) openManualWorkout(s.id); else openSessionNote(s); back();
  },
  /* «Готово»: прошедший день подведён (поле дня rc у обоих) — пропадает «Итог вчера» и подсветка в ленте */
  dxDone: () => {
    if (!DX) { closeModal(); return; }
    const { date: d, opts } = DX, pids = PIDS.filter(id => dxActive(id, d));
    if (d < today()) { for (const pid of pids) setDay(pid, d, { rc: 1 }); save(); }
    DX = null; closeModal(); render();
    if (opts.recap) toast(`✅ Вчерашний день закрыт · ${pids.map(id => `${prof(id).name} +${dxDayPts(id, d)}`).join(', ')}`);
  },
  dxRules: () => {
    DX = null; closeModal(true); FOOD_EDIT = true; UI.tab = 'diary'; UI.diarySub = 'days'; saveUI(); render();
    setTimeout(() => { const el = $('#dx-rules'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
  },
  dxPer: d => { UI.dxPer = d.v; saveUI(); render(); },
  dxChart: d => { UI.dxChart = d.v; saveUI(); render(); },
  dxFw: d => { const ws = addDays(weekStart(diaryDate()), 7 * (+d.v || 0)); DIARY = ws < weekStart(today()) ? addDays(ws, 6) : null; render(); },
  /* «Как ели на неделе?» из заметок: Дневник → По дням → блок «Еда за неделю словами» за эту неделю */
  foodWeekGo: d => {
    DIARY = d.ws && d.ws < weekStart(today()) ? addDays(d.ws, 6) : null; FOOD_EDIT = false;
    UI.tab = 'diary'; UI.diarySub = 'days'; saveUI(); render();
    setTimeout(() => { const el = $('#fweek'); if (!el) return; el.scrollIntoView({ behavior: 'smooth', block: 'center' }); const ta = $$('textarea', el).find(x => !x.value) || $('textarea', el); if (ta) ta.focus({ preventScroll: true }); }, 60);
  }
});

Object.assign(C, {
  dxNum: (d, el) => {
    const pid = d.pid, date = d.d, k = d.k, v = NUMF(el.value);
    if (!PIDS.includes(pid) || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') || date > today()) return;
    if (k === 'weight') {
      if (badWeight(v)) { toast('Похоже на опечатку: вес в килограммах, например 90,4'); el.value = dayRec(pid, date).weight ?? ''; return; }
      setWeight(pid, date, v);
    } else if (k === 'steps') setDay(pid, date, { steps: v == null ? null : Math.max(0, Math.round(v)) });
    else if (k === 'stepper') { setDay(pid, date, { stepper: v == null ? null : clamp(Math.round(v), 0, 600) || null }); memo = null; recheckComeback(pid, date); }
    else return;
    save(); dxLater(() => dxPatch(pid, date)); render();
    if (k === 'weight' && v != null) { const tr = weightTrend(pid); toast(`⚖️ ${prof(pid).name}: ${fmtNum(Math.round(v * 10) / 10)} кг${tr ? ` · среднее за 7 дней ${fmtNum(tr.nowAvg)}` : ''}`); }
  },
  dxFood: (d, el) => {
    if (!PIDS.includes(d.pid)) return;
    const f = { ...(dayRec(d.pid, d.d).food || {}) }; f[d.id] = el.checked;
    setDay(d.pid, d.d, { food: f }); save(); dxLater(() => dxPatch(d.pid, d.d)); render();
  },
  dxTrk: (d, el) => {
    if (!PIDS.includes(d.pid)) return;
    const tr = { ...(dayRec(d.pid, d.d).tr || {}) };
    tr[d.id] = d.type === 'num' ? NUMF(el.value) : el.checked;
    if (tr[d.id] == null || tr[d.id] === false) delete tr[d.id];
    setDay(d.pid, d.d, { tr }); save(); render();
  },
  dxPause: (d, el) => {
    if (!PIDS.includes(d.pid)) return;
    const r = dayRec(d.pid, d.d), patch = { pause: el.checked || null };
    if (!el.checked && r.skip && r.skip.r === 'sick') patch.skip = null;          // «болел(а)» без больничного не бывает
    setDay(d.pid, d.d, patch); memo = null; recheckComeback(d.pid, d.d); save(); dxLater(() => dxPatch(d.pid, d.d)); render();
  },
  dxNote: (d, el) => {
    if (!PIDS.includes(d.pid) || !['note', 'foodNote'].includes(d.k)) return;
    setDay(d.pid, d.d, { [d.k]: el.value.trim().slice(0, d.k === 'note' ? 500 : 300) || null }); save();
  },
  dxFoodWeek: (d, el) => {
    if (!PIDS.includes(d.pid) || !d.ws) return;
    const v = el.value.trim().slice(0, 800), w = (S.foodWeek = S.foodWeek || {})[d.ws] = S.foodWeek[d.ws] || {};
    if (v) w[d.pid] = v; else delete w[d.pid];
    save(); if (v) toast('📝 Неделя записана — попадёт в отчёт для ИИ');
  }
});

if (typeof ACT_LABELS === 'object') Object.assign(ACT_LABELS, {
  dxSub: 'Дневник: раздел', dxOpen: 'Дневник: открыли день', dxDay: 'Окно дня: листали дни', dxMore: 'Дневник: показать ещё',
  dxWas: 'Окно дня: «Была» / записать', dxNo: 'Окно дня: «Нет» — почему', dxSess: 'Окно дня: открыли запись', dxFoodAll: 'Окно дня: еда «все»',
  dxDone: 'Окно дня: Готово', recapOpen: 'Итог вчера — открыли', dxPer: 'Итоги: период', dxChart: 'Итоги: график', dxRules: 'Окно дня: правила еды',
  dxFw: 'Еда за неделю: листали', '~dxFood': 'Окно дня: еда', '~dxNum:weight': 'Окно дня: вес', '~dxNum:steps': 'Окно дня: шаги',
  '~dxNum:stepper': 'Окно дня: степпер', '~dxPause': 'Окно дня: больничный', '~dxTrk': 'Окно дня: свои отметки', '~dxNote:note': 'Окно дня: заметка',
  '~dxNote:foodNote': 'Окно дня: что ели', '~dxFoodWeek': 'Еда за неделю словами'
});
