/* Ленивый тренер — «Путь»: экран уроков/достижений/справочника, план недели, техника, глубокие ссылки.
   Подключается после ui.js. */
'use strict';

if (!UI.pathTab) UI.pathTab = 'lessons';

/* ============================ экран «Путь» ============================ */
function lessonsView() {
  const main = LESSONS.filter(L => !L.season), done = main.filter(lessonDone).length, lod = lessonOfDay();
  let h = `<div class="card"><div class="card-head"><h2>${hic('cap')}Курс «Ленивый старт»</h2><span class="tiny">день ${courseDay()}</span></div>
    <div class="meter"><i style="width:${(done / main.length * 100).toFixed(1)}%"></i></div>
    <p class="small" style="margin-bottom:0">Пройдено ${done} из ${main.length}. В первый месяц новый урок открывается каждый день, дальше — раз в неделю. Урок — минута чтения и одно маленькое задание. Читайте вдвоём.</p>
    ${lod ? `<button class="btn accent block" style="margin-top:10px" data-act="openLesson" data-id="${lod.id}">${ico('bookopen')} Урок: ${esc(lod.title)}</button>` : ''}</div>`;
  const seasonal = LESSONS.filter(L => L.season && (seasonActive(L) || lessonDone(L)));
  if (seasonal.length) h += `<div class="section-title">Сезонные</div><div class="card">${seasonal.map(lessonRow).join('')}</div>`;
  const groups = {};
  main.forEach(L => { const w = L.day <= 28 ? Math.ceil(L.day / 7) : 5; (groups[w] = groups[w] || []).push(L); });
  for (const w of Object.keys(groups)) h += `<div class="section-title">${COURSE_WEEKS[w]}</div><div class="card">${groups[w].map(lessonRow).join('')}</div>`;
  return h;
}
function lessonRow(L) {
  const open = lessonOpen(L), done = lessonDone(L);
  const mark = done ? `<span class="check on">${ico('check')}</span>` : `<span class="check">${open ? '' : ico('lock')}</span>`;
  const sub = done ? `пройден ${fmtD(S.course.done[L.id])}` : open ? esc(L.task) : (L.day ? `откроется через ${dayWord(L.day - courseDay())}` : '');
  return `<div class="lrow ${open ? '' : 'locked'}" ${open ? `data-act="openLesson" data-id="${L.id}" role="button" tabindex="0"` : ''}>${mark}<div class="t"><b>${esc(L.title)}</b><small>${sub}</small></div>${open && !done ? `<span class="tiny">1 мин ${ico('chevr')}</span>` : ''}</div>`;
}
function openLesson(id) {
  const L = LESSONS.find(x => x.id === id); if (!L) return;
  if (!S.course.read[L.id]) { S.course.read[L.id] = today(); save(); }
  const btn = a => a ? `<button class="btn ghost" data-act="lessonAct" data-a="${a.act}" ${dataAttrs(a)}>${iconLabel(esc(a.label))}</button>` : '';
  openModal(`${mHead(`${hic('bookopen')}${esc(L.title)}`)}<div class="lesson">${L.text}</div>
    <div class="ifthen"><b>${ico('target')}Задание</b>${esc(L.task)}</div>
    ${L.act || L.act2 ? `<div class="btn-row">${btn(L.act)}${btn(L.act2)}</div>` : ''}
    <button class="btn big block accent" data-act="lessonDone" data-id="${L.id}" style="margin-top:12px">${ico('check')} ${lessonDone(L) ? 'Уже пройдено' : 'Прочитали, задание сделали'}</button>`);
}
function lessonCardHtml() {
  const L = S.onboarded && lessonOfDay(); if (!L) return '';
  return `<div class="card lesson-card" data-act="openLesson" data-id="${L.id}" role="button" tabindex="0"><div class="countdown"><span class="e">${hic('bookopen')}</span><div style="flex:1;min-width:0"><div class="tiny">Урок дня · 1 минута · день ${courseDay()}</div><b>${esc(L.title)}</b></div><span class="tiny rd">читать ${ico('chevr')}</span></div></div>`;
}

/* ---------------------------- достижения и звания ---------------------------- */
function rankLine(pid) {
  const { r, next, pts: p } = rankOf(pid);
  return `<div class="rank"><span class="who"><i class="dot ${pid}"></i>${esc(prof(pid).name)}</span><div class="rk"><b><span class="rkbadge" title="звание ${RANKS.indexOf(r) + 1} из ${RANKS.length}">${RANKS.indexOf(r) + 1}</span>${esc(r.name)}</b><span class="tiny">${p} ${plural(p, 'очко', 'очка', 'очков')}${next ? ` · до «${esc(next.name)}» ${next.min - p}` : ' · высшее звание'}</span></div></div>
    ${next ? `<div class="meter ${pid}"><i style="width:${Math.min(100, (p - r.min) / (next.min - r.min) * 100).toFixed(1)}%"></i></div>` : ''}`;
}
function achView() {
  let h = `<div class="card"><h2>${hic('medal')}Звания</h2>${PIDS.map(rankLine).join('')}<p class="tiny" style="margin-bottom:0">Звание растёт от всех заработанных очков. Траты на награды его не уменьшают.</p></div>`;
  const ACH = ACHIEVEMENTS.filter(a => !(a.off && a.off()) || (a.team ? [null] : PIDS).some(pid => S.ach[achKey(a, pid)]));   // выключенная копилка — её достижение не показываем, если не получено
  const total = ACH.reduce((a, x) => a + (x.team ? 1 : 2), 0), got = Object.keys(S.ach || {}).length;
  h += `<div class="card"><div class="card-head"><h2>${hic('trophy')}Достижения</h2><span class="tiny">${got} из ${total}</span></div><div class="achgrid">`;
  const isGot = a => (a.team ? [null] : PIDS).some(pid => S.ach[achKey(a, pid)]);
  const list = UI.achAll ? ACH : [...ACH.filter(isGot), ...ACH.filter(a => !isGot(a)).slice(0, 3)];
  for (const a of list) {
    const who = a.team ? [null] : PIDS;
    const marks = who.map(pid => { const d = S.ach[achKey(a, pid)]; return d ? (pid ? `<i class="dot ${pid}" title="${esc(prof(pid).name)}: ${fmtD(d)}"></i>` : `<span class="tiny">${fmtD(d)}</span>`) : ''; }).join('');
    const any = who.some(pid => S.ach[achKey(a, pid)]);
    h += `<div class="achtile ${any ? '' : 'off'}" title="${esc(a.desc)}"><div class="ai">${emoIco(a.icon, '', 'medal')}</div><b>${esc(a.title)}</b><small>${esc(a.desc)}</small><div class="am">${marks || (a.team ? '<span class="tiny">вдвоём</span>' : '')}</div></div>`;
  }
  return h + `</div><button class="btn ghost small block" data-act="achAll" style="margin-top:10px">${UI.achAll ? 'Свернуть' : `Все достижения (${ACHIEVEMENTS.length}) ${ico('chevr')}`}</button></div>`;
}
function notifyAchievements() {
  if (!S.onboarded) return;
  const fresh = checkAchievements();
  if (!fresh.length) return;
  save();
  fresh.slice(0, 3).forEach((f, i) => setTimeout(() => toast(`🏅 ${f.a.icon} ${f.a.title}${f.pid ? ' — ' + prof(f.pid).name : ''}`, 4000), 400 + i * 900));
  if (fresh.length > 3) setTimeout(() => toast(`…и ещё ${fresh.length - 3}. Все — во вкладке «Прогресс», внизу`, 4000), 400 + 3 * 900);
  if (!PL.on) setTimeout(confetti, 300);
}

/* ---------------------------- справочник: техника ---------------------------- */
function techBasicsCard() {
  return `<div class="card"><h2>${hic('checkc')}Техника: 7 правил</h2>${TECH_BASICS.map(b => `<div class="ifthen"><b>${esc(b.t)}</b>${esc(b.d)}</div>`).join('')}
    <p class="small muted" style="margin-bottom:0">По каждому упражнению — частые ошибки, где должно чувствоваться и видео: кнопка ${ico('help', 'in')} в тренировке или в «Программе».</p></div>`;
}
function techHtml(exId, pid) {
  const ex = EX[exId], t = TECH[exId] || {}, fp = PIDS.includes(pid) ? pid : UI.progrPid;
  const fig = figHtml(exId, variant(fp, exId).lvl, `var(--${fp})`, 'fig-tech');
  const lv = PIDS.map(id => { const v = variant(id, exId); return `<div class="small" style="margin:2px 0"><span class="who"><i class="dot ${id}"></i>${esc(prof(id).name)}</span>: ${ex.v.length > 1 ? `ур. ${v.lvl} — ` : ''}${esc(v.v.n)}${v.v.d ? ` <span class="muted">(${esc(v.v.d)})</span>` : ''}</div>`; }).join('');
  return `${fig}${fig ? `<p class="tiny center" style="margin-top:0">Схема — ${esc(prof(fp).name)}, уровень ${variant(fp, exId).lvl}</p>` : ''}${ex.why ? `<p style="margin-top:0"><b>Зачем:</b> ${esc(ex.why)}</p>` : ''}${lv}
    <h3 class="th good">${ico('checkc')}Как правильно</h3><ul>${ex.cues.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
    ${t.mistakes ? `<h3 class="th bad">${ico('ban')}Частые ошибки</h3><ul>${t.mistakes.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
    ${t.feel ? `<p><b>${ico('target', 'in')} Где чувствовать:</b> ${esc(t.feel)}</p>` : ''}${t.breath ? `<p><b>${ico('wind', 'in')} Дыхание:</b> ${esc(t.breath)}</p>` : ''}
    ${ex.loopTip ? `<p>${ico('band', 'in')} ${esc(ex.loopTip)}</p>` : ''}
    ${ex.v.length > 1 ? `<h3>Уровни — от лёгкого к сложному</h3><ol class="small">${ex.v.map(x => `<li>${esc(x.n)}${x.d ? ` — <span class="muted">${esc(x.d)}</span>` : ''}${x.s ? ` ${ico('arrowsh', 'in')}` : ''}</li>`).join('')}</ol>` : ''}
    <h3 class="th">${ico('video')}Посмотреть, как делают</h3><div class="btn-row">${videoLinks(exId).map(l => `<a class="btn ghost small" href="${l.url}" target="_blank" rel="noopener">${l.name}</a>`).join('')}</div>
    <p class="tiny">Откроется поиск «${esc(t.q || ex.name)}». Выбирайте ролики тренеров или реабилитологов и сверяйте с подсказками выше.</p>`;
}
function openTech(exId, pid) {
  if (!isEx(exId)) return;
  const paused = PL.on && !PL.finished && !PL.pausedAt;          // пауза от этого окна — снимается при любом закрытии (✕, тап мимо)
  if (paused) togglePause();
  openModal(`${mHead(hic('help') + esc(EX[exId].name))}${techHtml(exId, pid)}${PL.on && !PL.finished ? `<button class="btn big block accent" data-act="techResume" style="margin-top:10px">${ico('play')} Продолжить тренировку</button>` : ''}`,
    () => { if (paused && PL.on && !PL.finished && PL.pausedAt) togglePause(); });
}

/* ============================ план недели ============================ */
let PLAN = null, PLAN_DRAFTS = {};
function openPlan(which) {
  /* «Эта/Следующая» — черновики обеих недель живут, пока окно открыто: переключение не сбрасывает правки */
  if (!which) PLAN_DRAFTS = {}; else if (PLAN) PLAN_DRAFTS[PLAN.ws] = PLAN;
  const t = today(), cur = weekStart(t), nxt = addDays(cur, 7), dow = parseD(t).getDay();
  const ws = which === 'cur' ? cur : which === 'next' ? nxt : (dow === 0 || dow === 6) ? nxt : cur;
  const ex = (S.weeks || {})[ws] || {};
  PLAN = PLAN_DRAFTS[ws] || { ws, plan: JSON.parse(JSON.stringify(ex.plan || defaultPlan())), beer: ex.beer ?? 5, challenge: ex.challenge || weekChallenge(ws).id };
  renderPlanModal();
}
function planSum() { return PLAN.plan.reduce((a, r) => a + (r.kind ? KINDS[r.kind].points : 0), 0); }
function weekReview(ws) {
  const t = today();
  return PIDS.map(pid => {
    const p = prof(pid); let done = 0, jk = 0, ms = 0;
    for (let i = 0; i < 7; i++) { const d = addDays(ws, i); if (d > t) break; const st = dayStatus(pid, d); if (st === 'done') done++; if (st === 'joker') jk++; if (st === 'miss') ms++; }
    return { pid, name: p.name, pts: weekPoints(pid, ws), goal: p.weeklyGoal, done, jk, ms, streak: streak(pid) };
  });
}
function renderPlanModal() {
  const { ws } = PLAN, t = today(), cur = weekStart(t);
  const reviewWs = ws > cur ? cur : addDays(ws, -7);
  const rev = weekReview(reviewWs).map(r => `<div class="small"><span class="who"><i class="dot ${r.pid}"></i>${esc(r.name)}</span>: <b>${r.pts}</b>/${r.goal} очков · ${r.done} дн. с тренировкой · джокеры ${r.jk} · пропуски ${r.ms}</div>`).join('');
  const cs = challengeState(reviewWs);
  const days = PLAN.plan.map((r, i) => {
    const d = addDays(ws, i);
    return `<div class="planrow" id="pr-${i}"><div class="pd"><b>${DOW_SHORT[parseD(d).getDay()]}</b><span class="tiny">${fmtD(d)}</span></div>
      <div class="seg">${[['', 'отдых'], ['min', '4'], ['short', '12'], ['full', '27']].map(([k, n]) => `<button aria-pressed="${(r.kind || '') === k}" data-act="planKind" data-i="${i}" data-v="${k}">${n}</button>`).join('')}</div>
      <input type="time" value="${esc(r.time || '')}" data-change="planTime" data-i="${i}" ${r.kind ? '' : 'disabled'} aria-label="Время"></div>`;
  }).join('');
  const goals = PIDS.map(id => prof(id).weeklyGoal);
  const beerOpts = ['—', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map((n, i) => `<option value="${i - 1}" ${PLAN.beer === i - 1 ? 'selected' : ''}>${n}</option>`).join('');
  openModal(`${mHead(`${hic('calendar')}Планёрка — план недели`)}
    <div class="seg"><button aria-pressed="${ws === cur}" data-act="planWeek" data-v="cur">Эта неделя</button><button aria-pressed="${ws !== cur}" data-act="planWeek" data-v="next">Следующая</button></div>
    <div class="card"><h3 style="margin-top:0">Итоги ${reviewWs === cur ? 'этой' : 'прошлой'} недели</h3>${rev}
      <div class="small" style="margin-top:6px">${emoIco(cs.c.icon, 'in', 'target')} Челлендж «${esc(cs.c.title)}»: ${cs.done ? `<span style="color:var(--good-ink)">${ico('check', 'in')} выполнен, +3 каждому</span>` : 'не выполнен'}</div>
      <button class="linkbtn" data-act="shareWeek" data-ws="${reviewWs}">${ico('share')} Поделиться итогами</button></div>
    <div class="card"><h3 style="margin-top:0">${fmtD(ws)} – ${fmtD(addDays(ws, 6))}: что и когда</h3>
      <p class="tiny" style="margin-top:0">План общий на двоих. Цифры — минуты: 4 — Минимум, 12 — Короткая, 27 — Полная. «Отдых» — запланированный джокер. Ставьте реалистично: конкретный день и время выполняются чаще, чем «постараемся».</p>${days}
      <div class="small" id="planSum" style="margin-top:8px">По плану: <b>${planSum()}</b> очков на каждого (норма ${goals.join(' / ')}). Плюс бонусы за еду, шаги и «вдвоём».</div>
      <div class="field"><label>${ico('mug')}«Пивной» день</label><select data-change="planBeer">${beerOpts}</select></div></div>
    <div class="card"><h3 style="margin-top:0">${ico('target')}Челлендж недели · +3 каждому</h3>${CHALLENGES.filter(c => challengeOk(c) || PLAN.challenge === c.id).map(c => `<label class="toggle"><input type="radio" name="planch" value="${c.id}" data-change="planCh" ${PLAN.challenge === c.id ? 'checked' : ''}><span class="t">${emoIco(c.icon, '', 'target')}${esc(c.title)}<small>${c.scope === 'team' ? 'общий счёт' : 'каждому'}</small></span></label>`).join('')}</div>
    <div class="btn-row" style="flex-direction:column"><button class="btn big accent block" data-act="planSave" data-ics="1">${ico('calcheck')} Сохранить + напоминания (.ics)</button><button class="btn ghost block" data-act="planSave">Сохранить без файла</button></div>
    <p class="tiny">Файл с напоминаниями на неделю: iPhone — откройте его и нажмите «Добавить все». Google Календарь — импорт через calendar.google.com. Постоянные ежедневные напоминания остаются как были.</p>`);
}
function weekSummaryText(ws) {
  const r = weekReview(ws), cs = challengeState(ws);
  return [`🏋️ Ленивый тренер — неделя ${fmtD(ws)}–${fmtD(addDays(ws, 6))}`,
    ...r.map(x => `${x.name}: ${x.pts}/${x.goal} очков, ${x.done} дн. с тренировкой, 🔥 ${x.streak}`),
    `${cs.c.icon} Челлендж «${cs.c.title}»: ${cs.done ? 'выполнен ✅' : 'не выполнен'}`,
    ...(jarOn() ? [`🐷 Копилка «${S.household.jar.goal}»: ${fmtRub(jarEarned())}`] : []),
    `🌊 До «${S.household.deadline.title}»: ${dayWord(Math.max(0, daysBetween(today(), S.household.deadline.date)))}`].join('\n');
}
function planIcs(ws) {
  const ev = [];
  PLAN.plan.forEach((r, i) => {
    const d = addDays(ws, i);
    if (!r.kind || d < today()) return;               // прошедшие дни — не нужны
    /* постоянный UID: повторный файл заменит событие в календаре, а не добавит второе */
    ev.push({ uid: `plan-${d}`, start: atTime(d, r.time || S.household.reminders.main), min: 15, title: `🏋️ По плану: ${KINDS[r.kind].name}`, desc: `${KINDS[r.kind].name} — ${pts(KINDS[r.kind].points)}. Нет сил — Минимум 4 минуты тоже засчитывается. Не пропускаем два дня подряд.` });
  });
  return buildICS(ev, 'Ленивый тренер — план недели');
}
function planLineHtml() {
  const t = today(), p = planForDate(t), has = weekPlan(weekStart(t));
  if (p) return `<div class="planline">${ico('calendar')}<span>По плану сегодня: <b>${KINDS[p.kind].name}</b>${p.time ? ` в ${esc(p.time)}` : ''}</span></div>`;
  if (has) return `<div class="planline">${ico('calendar')}<span>По плану сегодня отдых. Хочется — Минимум не помешает.</span></div>`;
  return `<button class="linkbtn" data-act="openPlan">${ico('calendar')} Спланировать неделю (3 минуты)</button>`;
}
function challengeLineHtml() {
  const cs = challengeState(weekStart(today())), c = cs.c;
  const prog = c.scope === 'team' ? `${Math.min(cs.team, c.target)}/${c.target}` : PIDS.map(id => `${esc(prof(id).name)} ${Math.min(cs.per[id], c.target)}/${c.target}`).join(' · ');
  return `<div class="tiny" style="margin-top:6px">${emoIco(c.icon, 'in', 'target')} Челлендж недели: ${esc(c.title)} — ${prog} ${cs.done ? `${ico('check', 'in')} +3` : ''} · <button class="linkbtn" data-act="openPlan">план недели</button></div>`;
}
function applyPlanDefault() {
  const t = today(), p = planForDate(t);
  if (UI.levelDay === t) return;
  if (!S.sessions.some(s => RANK[s.kind])) { UI.level = 'short'; UI.levelDay = t; saveUI(); return; }   // первая — Короткая, чтобы познакомиться
  if (p && ['min', 'short', 'full'].includes(p.kind)) { UI.level = p.kind; UI.levelDay = t; saveUI(); }
}

/* ============================ глубокие ссылки ?go= ============================ */
function handleGo() {
  const go = QS.get('go'); if (!go || !S.onboarded) return;
  QS.delete('go');
  try { history.replaceState(null, '', location.pathname + (DEMO ? '?demo' : '')); } catch (e) { /* file:// */ }
  if (PL.on) return;                                  // идёт (или восстановлена) тренировка — её окно важнее
  if (go === 'lazy') return openScenario('lazy');
  if (go === 'plan') return openPlan();
  if (go === 'checkin') return openCheckin();
  if (go === 'test') return openTest();
  if (['min', 'short', 'full', 'neck'].includes(go)) {
    const pids = whoPids();
    openModal(`${mHead(`${hic('dumbbell')}Готовы?`)}<p class="big-quote">${esc(coachLine())}</p>
      <button class="btn big accent block" data-act="start" data-kind="${go}">${ico('play')} ${KINDS[go].name}${pids.length > 1 ? ' вдвоём' : ''} · ~${fmtMin(planDuration(go, pids))}</button>
      <p class="tiny">Кто тренируется: ${pids.map(id => esc(prof(id).name)).join(' и ')}. Поменять — на главном экране.</p>`);
  }
}

/* ============================ действия ============================ */
Object.assign(A, {
  pathTab: d => { UI.pathTab = d.v; saveUI(); render(); },
  pathRef: () => { UI.tab = 'guide'; UI.pathTab = 'ref'; saveUI(); render(); window.scrollTo(0, 0); },
  openLesson: d => openLesson(d.id),
  lessonAct: d => { closeModal(true); const f = A[d.a]; if (f) f({ ...d, act: d.a }); },
  lessonDone: d => {
    if (!S.course.done[d.id]) { S.course.done[d.id] = today(); logEvent('lesson', { id: d.id }); save(); toast('📚 Урок пройден'); }
    closeModal(); render();
  },
  tech: d => openTech(d.ex, d.pid),
  techResume: () => { closeModal(); if (PL.on && PL.pausedAt) togglePause(); },
  openPlan: () => openPlan(),
  planWeek: d => openPlan(d.v),
  planKind: (d, el) => {
    const r = PLAN.plan[+d.i]; r.kind = d.v || null;
    const row = document.getElementById('pr-' + d.i);
    $$('button', row).forEach(b => b.setAttribute('aria-pressed', b === el));
    const ti = $('input[type="time"]', row); ti.disabled = !r.kind;
    if (r.kind && !r.time) { r.time = r.kind === 'full' ? S.household.reminders.weekend : S.household.reminders.main; ti.value = r.time; }
    const s = $('#planSum b'); if (s) s.textContent = planSum();
  },
  planSave: d => {
    if (!S.weeks) S.weeks = {};
    S.weeks[PLAN.ws] = { plan: PLAN.plan, beer: PLAN.beer, challenge: PLAN.challenge, saved: today() };
    logEvent('plan', { ws: PLAN.ws }); save();
    if (d.ics) downloadFile(`plan-${PLAN.ws}.ics`, planIcs(PLAN.ws), 'text/calendar');
    closeModal(); render();
    toast(d.ics ? '🗓 План сохранён, файл напоминаний скачан' : '🗓 План сохранён');
  },
  shareWeek: async d => {
    const text = weekSummaryText(d.ws);
    try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    toast(await copyText(text) ? '📋 Итоги скопированы' : 'Не удалось скопировать');
  }
});
Object.assign(C, {
  planTime: (d, el) => { PLAN.plan[+d.i].time = el.value; },
  planBeer: (d, el) => { PLAN.beer = +el.value; },
  planCh: (d, el) => { if (el.checked) PLAN.challenge = el.value; }
});
