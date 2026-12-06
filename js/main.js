/* Ленивый тренер — запуск после загрузки всех модулей. */
'use strict';
init();
handleGo();
if (QS.has('figs')) { document.getElementById('view').innerHTML = figGallery(); }

/* Служебное, только в демо: ?demo&tab=diary&sub=rewards&open=plan|env|onb3|help:jokers|tech:pushup|checkin|test|play:short|fin:full
   &theme=light|dark, &scroll=600 (шапка-стекло), &still — без анимаций (для скриншотов headless Chrome: там анимации «замирают» на старте)
   и ?demo&selftest — прогон всех экранов и окон с записью ошибок в <pre id="selftest">. */
if (DEMO) {
  const tab = QS.get('tab'), sub = QS.get('sub'), open = QS.get('open'), day = parseInt(QS.get('day'), 10), theme = QS.get('theme');
  if (day < 0) DIARY = addDays(today(), day);
  if (['light', 'dark', 'auto'].includes(theme)) { UI.theme = theme; applyTheme(); render(); }
  if (QS.has('still')) document.documentElement.classList.add('still');
  if (QS.get('scroll')) setTimeout(() => window.scrollTo(0, +QS.get('scroll')), 300);
  if (tab) { UI.tab = tab; UI.moreSub = sub || null; UI.foodSub = tab === 'food' ? sub : null; if (QS.get('shop')) UI.shopH = QS.get('shop'); render(); }
  if (open) {
    const [k, v] = open.split(':');
    const map = { plan: () => openPlan(), env: () => openEnv(), checkin: () => openCheckin(), test: () => openTest(), help: () => openHelp(v || 'overview'), tech: () => openTech(v || 'pushup', 'p1'), lazy: () => openScenario('lazy'), trk: () => openTrackerAdd(), manual: () => openManualWorkout(),
      own: () => openManualWorkout((S.sessions.find(isOwn) || {}).id), ff: () => openForfeitPick('p1', addDays(today(), -3)), roll: () => rollForfeit(), rcp: () => openRecipe(v || 'omlet'),
      play: () => { startWorkout(v || 'short', whoPids()); if (QS.get('step')) for (let i = +QS.get('step'); i > 0; i--) nextStep(false, true); },
      fin: () => { startWorkout(v || 'short', whoPids()); PL.honor = true; finishWorkout(true); } };
    if (/^onb\d$/.test(k)) openOnboarding(+k.slice(3)); else if (map[k]) map[k]();
  }
  if (QS.has('selftest')) {
    const errs = [], log = [];
    window.addEventListener('error', e => errs.push('window: ' + e.message));
    const dropDraft = () => { try { localStorage.removeItem(MW_DRAFT_KEY); } catch (e) { /* */ } };
    dropDraft();
    const tryIt = (name, f) => { try { f(); log.push('ok ' + name); } catch (e) { errs.push(name + ': ' + e.message); } finally { try { closeModal(true); } catch (e2) { /* */ } dropDraft(); } };
    for (const [t] of TABS) tryIt('tab ' + t, () => { UI.tab = t; UI.moreSub = null; UI.foodSub = null; render(); });
    for (const m of MORE_MENU) tryIt('more ' + m[0], () => { UI.tab = 'more'; UI.moreSub = m[0]; render(); });
    for (const m of FOOD_MENU) tryIt('food ' + m[0], () => { UI.tab = 'food'; UI.foodSub = m[0]; render(); });
    for (const h of ['day', 'week', 'month']) tryIt('shop ' + h, () => { UI.tab = 'food'; UI.foodSub = 'shop'; UI.shopH = h; render(); if (!$('.shoprow') || !shopText(h).includes('Покупки')) throw new Error('empty list'); });
    for (const w of ['A', 'B']) for (let i = 0; i < 7; i++) tryIt(`menu ${w}${i}`, () => { UI.tab = 'food'; UI.foodSub = 'menu'; UI.foodWk = w; UI.foodDay = i; render(); if ($$('.dish').length < 6) throw new Error('dishes'); });
    tryIt('food data', () => {
      const bad = [];
      for (const w of ['A', 'B']) MENU[w].forEach((d, i) => dayIds(d).forEach(id => { if (!RCP_BY[id]) bad.push(`${w}${i}:${id}`); }));
      for (const r of RCP) { if (!RCP_CAT.some(c => c[0] === r.c)) bad.push(r.id + ' cat'); for (const [it] of r.i) if (!FI[it]) bad.push(`${r.id}:${it}`); }
      if (bad.length) throw new Error(bad.join(', '));
      const unused = RCP.filter(r => !['A', 'B'].some(w => MENU[w].some(d => dayIds(d).includes(r.id))) && !SNACK_GROUPS.some(g => g[2].includes(r.id)) && !['syog', 'smayo', 'ovskov', 'snnuts'].includes(r.id));
      if (unused.length) throw new Error('recipes nowhere: ' + unused.map(r => r.id).join(', '));
      for (const w of ['A', 'B']) MENU[w].forEach((d, i) => { const k = dayKcal(d); if (k < 1350 || k > 1750) throw new Error(`kcal ${w}${i} ${k}`); });
    });
    for (const r of RCP) tryIt('recipe ' + r.id, () => { openRecipe(r.id); if (!$('#modal .rcp-steps li')) throw new Error('no steps'); });
    tryIt('recipe two', () => { openRecipe('borsch'); A.rcpTwo({ id: 'borsch', v: '1' }); if (!/на двоих/.test($('#modal [aria-pressed="true"]').textContent)) throw new Error('two'); A.rcpTwo({ id: 'borsch', v: '0' }); });
    tryIt('recipe search', () => {
      UI.tab = 'food'; UI.foodSub = 'recipes'; UI.rcpCat = 'all'; render(); const q = $('#rcp-q'); q.value = 'минтай'; q.dispatchEvent(new Event('input', { bubbles: true }));
      const vis = $$('#rcp-list .rcprow').filter(b => !b.hidden); if (!vis.length || vis.length > 3) throw new Error('search ' + vis.length);
    });
    tryIt('shop tick', () => {
      UI.tab = 'food'; UI.foodSub = 'shop'; UI.shopH = 'week'; UI.shopNext = false; render();
      const el = $('[data-change="shopTick"][data-id="egg"]'); el.checked = true; C.shopTick({ ...el.dataset }, el);
      if (S.household.shop.week.egg !== 1 || shopText('week').includes('Яйца') || !syncUnits(S).has('hh/shop/week/egg')) throw new Error('tick');
      const e2 = $('[data-change="shopTick"][data-id="egg"]'); e2.checked = false; C.shopTick({ ...e2.dataset }, e2); if (S.household.shop.week.egg) throw new Error('untick');
      $('#shop-new').value = 'Тестовый пункт'; A.shopXAdd(); const x = S.household.shopX.find(e => e.n === 'Тестовый пункт'); if (!x || !shopText('week').includes('Тестовый пункт')) throw new Error('shopX');
      A.shopXDel({ id: x.id }); if (S.household.shopX.some(e => e.id === x.id)) throw new Error('shopX del');
      A.shopReset({ v: 'week' }); A.shopNext({ v: '1' }); A.shopNext({ v: '0' });
    });
    tryIt('food rules today', () => {
      UI.tab = 'food'; UI.foodSub = null; UI.foodPid = 'p2'; render(); const id = foodRules()[0].id, was = !!(dayRec('p2', today()).food || {})[id];
      const el = $(`[data-change="ffood"][data-pid="p2"][data-id="${id}"]`); el.checked = !was; C.ffood({ ...el.dataset }, el);
      if (!!(dayRec('p2', today()).food || {})[id] === was) throw new Error('ffood'); el.checked = was; C.ffood({ ...el.dataset }, el); UI.foodPid = null;
    });
    for (const c of ['week', 'month', 'all']) tryIt('cmp ' + c, () => { UI.tab = 'progress'; UI.cmp = c; render(); });
    for (const m of METRICS) tryIt('metric ' + m.id, () => { UI.tab = 'progress'; UI.metric = m.id; render(); });
    for (const k of Object.keys(HELP)) tryIt('help ' + k, () => openHelp(k));
    for (let i = 0; i < ONB_STEPS; i++) tryIt('onb ' + i, () => openOnboarding(i));
    for (const s of SCENARIOS) tryIt('scenario ' + s.id, () => openScenario(s.id));
    for (const id of Object.keys(EX)) tryIt('tech ' + id, () => openTech(id, 'p2'));
    tryIt('plan', () => openPlan()); tryIt('env', () => openEnv()); tryIt('checkin', () => openCheckin()); tryIt('test', () => openTest());
    tryIt('trk', () => openTrackerAdd()); tryIt('manual', () => openManualWorkout());
    tryIt('measureEdit', () => openMeasureEdit(S.measures[0].id)); tryIt('testEdit', () => openTestEdit(S.tests[0].id));
    tryIt('addTracker', () => { addTracker({ name: 'Вода', icon: '💧', type: 'num', unit: 'л', goal: 1.5 }); UI.tab = 'diary'; render(); });
    tryIt('diary back', () => { A.diaryDay({ v: -3 }); });
    tryIt('manual record', () => { recordSessions({ kind: 'short', pids: ['p1'], date: addDays(today(), -1), dur: 700, manual: true }); render(); });
    tryIt('program open', () => { UI.tab = 'program'; UI.open['p1-pushup-A0'] = true; UI.preview = { 'p1-pushup-A0': 3 }; render(); });
    tryIt('forfeit pick', () => openForfeitPick('p1', addDays(today(), -3)));
    tryIt('forfeit roll', () => rollForfeit());
    tryIt('forfeit choose', () => { openForfeitPick('p1', addDays(today(), -3)); A.forfeitChoose({ i: 1 }); if (!S.events.some(e => e.type === 'forfeit' && e.text === forfeitList()[1])) throw new Error('forfeit not logged'); });
    tryIt('forfeit edit', () => { UI.tab = 'more'; UI.moreSub = 'contract'; render(); const n = S.household.forfeits.length; A.ffIdea({ v: 'тестовый фант ' + Date.now() }); A.ffDel({ i: 0 }); if (S.household.forfeits.length !== n || !$('.ff-box')) throw new Error('ff edit'); });
    tryIt('onb forfeit', () => { openOnboarding(4); if (!$('#modal .ff-box')) throw new Error('no ff editor'); A.ffIdea({ v: FORFEIT_IDEAS[7] }); if (!$('#modal .ff-box')) throw new Error('ff refresh'); });
    tryIt('own new', () => {
      UI.tab = 'diary'; UI.logPid = 'p1'; DIARY = null; render(); openManualWorkout(); A.mwIdea({ v: 'Степпер' }); $('.mw-v').value = '20'; A.mwAddRow();
      const r = $$('#mw-items .mwrow').pop(); $('.mw-n', r).value = 'Прыжки с хлопком'; $('.mw-v', r).value = '15'; A.mwAddRow(); $$('#mw-items .mwrow').pop().querySelector('.mw-n').value = 'Подъём ноги с хлопком';
      const st0 = dayRec('p1', today()).stepper || 0; A.manualSave();
      const s = S.sessions.filter(isOwn).pop(); if (!s || s.items.length !== 3 || s.kind !== 'short' || (dayRec('p1', today()).stepper || 0) !== st0 + 20) throw new Error('own save ' + JSON.stringify(s));
    });
    tryIt('own edit', () => { const s = S.sessions.filter(isOwn).pop(), st0 = dayRec(s.pid, s.date).stepper || 0; openManualWorkout(s.id); $('#mw-min').value = '3'; $$('#mw-items .mwrow').slice(1).forEach(r => r.remove()); A.manualSave(); const n = S.sessions.filter(isOwn).pop(); if (n.kind !== 'micro' || S.sessions.includes(s) || (dayRec(n.pid, n.date).stepper || 0) !== st0) throw new Error('own edit'); render(); });
    tryIt('sess note', () => { const s = S.sessions.find(x => !isOwn(x) && RANK[x.kind]); openManualWorkout(s.id); $('#sn-note').value = 'вместо выпадов приседания'; A.sessNoteSave(); if (s.note !== 'вместо выпадов приседания') throw new Error('note'); UI.tab = 'diary'; DIARY = s.date; render(); });
    tryIt('adviceText', () => { const a = adviceText('Совет 1\n```json\n{"lazycoach_patch":1,"note":"x"}\n```\nСовет 2 {а это скобки}'); if (a.includes('lazycoach') || !a.includes('Совет 2') || !a.includes('{а это скобки}')) throw new Error(a); });
    tryIt('ai paste', () => {
      UI.tab = 'more'; UI.moreSub = 'data'; render(); const n0 = S.aiNotes.length;
      $('#pasteBox').value = 'Итоги недели: всё отлично, держите темп и добавьте белок. ' + Date.now() + '\n```json\n{"lazycoach_patch":1,"workouts":[{"who":"' + prof('p2').name + '","date":"' + today() + '","name":"Тест-йога","min":30,"items":[]}]}\n```';
      A.applyPaste(); if (S.aiNotes.length !== n0 + 1) throw new Error('note not saved');
      if (!PENDING || PENDING.type !== 'patch' || !PENDING.P.ch.some(c => c.includes('Тест-йога'))) throw new Error('patch workouts: ' + JSON.stringify(PENDING && PENDING.P.ch));
      A.applyPatch(); if (!S.sessions.some(x => x.custom === 'Тест-йога' && x.pid === 'p2' && x.kind === 'min')) throw new Error('workout not applied');
      if (preparePatch({ workouts: [{ who: 'p2', date: today(), name: 'Тест-йога', min: 30 }] }).ch.some(c => c.startsWith('📓'))) throw new Error('dup not detected');
      if (!$('.ainote')) throw new Error('notes list');
    });
    tryIt('ai text only', () => { const n0 = S.aiNotes.length; handleImportText('Просто советы без изменений программы: больше спать. ' + Date.now(), true); if (S.aiNotes.length !== n0 + 1) throw new Error('text-only note'); });
    tryIt('own text only', () => { UI.tab = 'diary'; render(); openManualWorkout(); $('#mw-note').value = 'отжимания, приседания, планка'; $('#mw-min').value = '15'; A.manualSave(); const s = S.sessions.filter(isOwn).pop(); if (s.kind !== 'short' || (s.items || []).length) throw new Error('text credit ' + s.kind); });
    tryIt('own 5 min', () => { if (ownCredit(5, [], '') !== 'min' || ownCredit(3, [{}], '') !== 'micro' || ownCredit(30, [1, 2, 3, 4, 5], '') !== 'full') throw new Error('ownCredit'); });
    tryIt('session kind fix', () => { const s = S.sessions.find(x => !isOwn(x) && RANK[x.kind]), k = s.kind === 'full' ? 'short' : 'full'; openSessionNote(s); A.snKind({ v: k }, $('#sn-kind .chip')); A.sessNoteSave(); if (s.kind !== k || !s.edited || s.points < KINDS[k].points) throw new Error('kind'); });
    tryIt('comeback recheck', () => {
      const pid = 'p2', d0 = addDays(today(), -12), d1 = addDays(d0, 1), J = S.household.jokersPerWeek;
      S.sessions = S.sessions.filter(s => !(s.pid === pid && (s.date === d0 || s.date === d1))); S.days[pid][d0] = {}; S.household.jokersPerWeek = 0; memo = null;
      try {
        if (dayStatus(pid, d0) !== 'miss') throw new Error('setup ' + dayStatus(pid, d0));
        const [r] = recordSessions({ kind: 'short', pids: [pid], date: d1, dur: 700, manual: true });
        if (r.bonus.comeback !== 1 || r.points !== KINDS.short.points + 1) throw new Error('no comeback ' + r.points);
        recordSessions({ kind: 'min', pids: [pid], date: d0, dur: 240, manual: true });
        if (r.bonus.comeback || r.points !== KINDS.short.points) throw new Error('stale comeback ' + r.points);
        deleteSession(S.sessions.find(s => s.pid === pid && s.date === d0).id, true);
        if (r.bonus.comeback !== 1 || r.points !== KINDS.short.points + 1) throw new Error('comeback not restored ' + r.points);
        S.household.jokersPerWeek = 7; memo = null;                     // тот же пропуск закрыт джокером — бонуса нет
        if (dayStatus(pid, d0) !== 'joker') throw new Error('joker setup');
        r.bonus = { comeback: 2 }; r.points = KINDS.short.points + 2; S.household.pointsV = 1;   // старые правила: +2 и после джокера
        if (!rebalancePoints() || r.bonus.comeback || r.points !== KINDS.short.points || S.household.pointsV !== 2) throw new Error('rebalance ' + r.points);
      } finally { S.household.jokersPerWeek = J; memo = null; }
    });
    tryIt('stepper no double', () => {
      const pid = 'p1', d = addDays(today(), -25); S.sessions = S.sessions.filter(s => !(s.pid === pid && s.date === d)); S.days[pid][d] = {}; memo = null;
      logOwnWorkout({ pids: [pid], date: d, min: 24, name: 'Тест-степпер', items: [{ n: 'Степпер', v: 20, u: 'мин' }, { n: 'Прыжки', v: 10, u: 'раз' }, { n: 'Выпады', v: 10, u: 'раз' }] });
      if (dayRec(pid, d).stepper !== 20 || dayBonus(pid, d) !== 0) throw new Error('stepper paid twice: +' + dayBonus(pid, d));
      recordSessions({ kind: 'stepper', pids: [pid], date: d, dur: 900 });   // ещё 15 мин отдельно под сериал — это бонус
      if (dayBonus(pid, d) !== 1) throw new Error('separate stepper +' + dayBonus(pid, d));
      setDay(pid, d, { steps: 99999, food: Object.fromEntries(foodRules().map(f => [f.id, true])) });
      if (dayBonus(pid, d) !== 2) throw new Error('day cap +' + dayBonus(pid, d));
    });
    tryIt('challenge spread', () => {
      const c = CHALLENGES.find(x => x.id === 'stepper60'), ws = weekStart(today()), t = today(), st = dayRec('p1', t).stepper || 0;
      setDay('p1', t, { stepper: 0 }); const p0 = c.progress(ws, 'p1'); setDay('p1', t, { stepper: 60 }); const p1 = c.progress(ws, 'p1'); setDay('p1', t, { stepper: st || null });
      if (p1 - p0 !== 20) throw new Error('stepper60 per day ' + (p1 - p0));
    });
    tryIt('retro record', () => {
      const y = addDays(today(), -1); UI.tab = 'today'; render(); openManualWorkout(null, 'p2', y);
      if (($('#mw-date') || {}).value !== y) throw new Error('date field'); $('#mw-name').value = 'Тест-вчера'; $('#mw-min').value = '20'; A.manualSave();
      if (!S.sessions.some(s => s.custom === 'Тест-вчера' && s.date === y && s.pid === 'p2')) throw new Error('not recorded for yesterday');
    });
    tryIt('jar off', () => {
      UI.tab = 'more'; UI.moreSub = 'rewards'; render(); C.jarOn({}, { checked: false });
      if (jarOn() || !$('#jar [data-change="jarOn"]') || $('#jar [data-act="jarPay"]') || !aiReport().includes('Копилка выключена')) throw new Error('off');
      UI.tab = 'today'; UI.moreSub = null; render(); if ($('[data-sub="rewards"] .ico')) { const r = $$('.rowlink').find(x => /на «/.test(x.textContent)); if (r) throw new Error('jar row on Today'); }
      openOnboarding(4); if ($('#modal [data-path="jar.perWorkout"]')) throw new Error('onb fields'); closeModal(true);
      C.jarOn({}, { checked: true }); if (!jarOn()) throw new Error('on again');
    });
    tryIt('stepper delete', () => { const t = today(), st0 = dayRec('p1', t).stepper || 0; const [r] = recordSessions({ kind: 'stepper', pids: ['p1'], dur: 600 }); if ((dayRec('p1', t).stepper || 0) !== st0 + 10 || r.stepperMin !== 10) throw new Error('add'); deleteSession(r.id, true); if ((dayRec('p1', t).stepper || 0) !== st0) throw new Error('not subtracted'); });
    tryIt('own edit joint', () => {
      const [a] = logOwnWorkout({ pids: [...PIDS], date: today(), min: 30, name: 'Тест-вдвоём', items: [1, 2, 3, 4, 5].map(i => ({ n: 'Упр ' + i, v: 10, u: 'раз' })) }); const p0 = a.points;
      UI.tab = 'diary'; DIARY = null; render(); openManualWorkout(a.id); $('#mw-note').value = 'правка'; A.manualSave();
      const n = S.sessions.filter(s => s.custom === 'Тест-вдвоём' && s.pid === a.pid).pop(); if (!n.joint || n.points !== p0) throw new Error(`joint lost ${p0} → ${n.points}`);
    });
    tryIt('patch dup inside', () => { const P = preparePatch({ lazycoach_patch: 1, workouts: [1, 2].map(() => ({ who: 'p1', date: today(), name: 'Дубль-тест', min: 10 })) }); if (P.ch.filter(c => c.startsWith('📓')).length !== 1) throw new Error(P.ch.join(' | ')); });
    tryIt('patch broken', () => { UI.tab = 'more'; UI.moreSub = 'data'; render(); const txt = 'Совет недели: спать больше. ' + Date.now() + '\n```json\n{"lazycoach_patch":1,"workouts":[{"who":"p1",}]}\n```'; $('#pasteBox').value = txt; A.applyPaste(); if ($('#pasteBox').value !== txt) throw new Error('text lost'); });
    tryIt('own lib alias', () => { preparePatch({ lazycoach_patch: 1, ownExercises: [{ name: 'Звёздочка-тест', aliases: ['звезда-тест'] }] }).apply(); preparePatch({ lazycoach_patch: 1, ownExercises: [{ name: 'Прыжки звёздочка-тест', aliases: ['звезда-тест'] }] }).apply(); const e = ownExFind('Звёздочка-тест'); if (!e || e.name !== 'Прыжки звёздочка-тест') throw new Error('old name lost'); });
    tryIt('merge no empty food', () => { const d = addDays(today(), -40); S.days.p2[d] = { weight: 70, u: 1 }; mergeIn({ state: { days: { p2: { [d]: { steps: 5000, u: 2 } } } } }, { recordsOnly: true }); if ('food' in S.days.p2[d] || 'tr' in S.days.p2[d]) throw new Error(JSON.stringify(S.days.p2[d])); });
    tryIt('food freeze', () => { const ws = addDays(weekStart(today()), -7), we = addDays(ws, 6), p0 = PIDS.map(id => pointsBetween(id, ws, we)).join(); FOOD_EDIT = true; UI.tab = 'diary'; render(); A.foodIdea({ i: 1 }); const p1 = PIDS.map(id => pointsBetween(id, ws, we)).join(); S.household.foodRules = null; FOOD_EDIT = false; render(); if (p0 !== p1) throw new Error(`${p0} → ${p1}`); });
    tryIt('player background cap', () => { startWorkout('min', ['p1']); PL.activeStart -= 7200e3; PL.stepStart -= 7200e3; tick(); const r = (PL.recs || [])[0]; if (!r || r.dur > planDuration('min', ['p1']) + 5) throw new Error('dur ' + (r && r.dur)); const b = document.querySelector('[data-act="finishSave"]'); if (b) b.click(); closePlayer(); });
    tryIt('player restore', () => {
      const K = STORE_KEY + ':player';
      startWorkout('short', ['p1']); for (let k = 0; k < 3; k++) nextStep(false, true);
      const i0 = PL.i, w0 = PL.workDone; plPersist();
      clearInterval(PL.timer); PL.on = false; const el = $('#player'); if (el) el.remove(); closeModal(true);      // «телефон выгрузил приложение»
      if (!restorePlayer() || PL.i !== i0 || PL.workDone !== w0 || !PL.pausedAt || !$('#modal [data-act="plResume"]') || !$('#modal [data-act="plAbort"]')) throw new Error('restore');
      A.plResume(); if (PL.pausedAt || !PL.on) throw new Error('not resumed');
      A.plStop(); A.plHonor(); if (PL.recs[0].kind !== 'short' || PL.recs[0].date !== today() || localStorage.getItem(K)) throw new Error('honor after restore');
      const b = document.querySelector('[data-act="finishSave"]'); if (b) b.click();
      localStorage.setItem(K, JSON.stringify({ v: 1, kind: 'min', steps: [{ type: 'work', dur: 40 }], items: [], i: 0, pids: ['p1'], date: addDays(today(), -3), seenAt: Date.now() - 3 * 86400e3 }));
      if (restorePlayer() || localStorage.getItem(K)) throw new Error('stale restored');
    });
    tryIt('back button', () => {
      const back = () => window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
      closeModal(true); POP_SKIP = false;
      openForfeitPick('p1', today()); if (!LAYER || !(history.state && history.state.lcLayer)) throw new Error('no history entry');
      back(); if ($('#modal')) throw new Error('modal not closed by back');
      startWorkout('min', ['p1']); back(); if (!$('#modal [data-act="plResume"]') || !PL.pausedAt) throw new Error('back in player → stop dialog');
      back(); if ($('#modal') || !PL.on || PL.pausedAt) throw new Error('back on stop dialog → continue');
      openModal('<div class="onb-step">x</div>', null, { sticky: true }); back(); if (!$('#modal')) throw new Error('sticky closed by back'); closeModal(true);
      A.plStop(); A.plAbort(); POP_SKIP = false;
    });
    tryIt('undo delete', () => {
      UI.tab = 'diary'; DIARY = null; render(); const s = S.sessions[S.sessions.length - 1], n = S.sessions.length;
      A.delSession({ id: s.id }); if (S.sessions.length !== n - 1 || !$('.toast [data-act="undo"]')) throw new Error('no undo toast');
      A.undo(); if (S.sessions.length !== n || !S.sessions.some(x => x.id === s.id) || $('.toast [data-act="undo"]')) throw new Error('not restored');
    });
    tryIt('undo stepper', () => { UI.tab = 'today'; render(); const st = dayRec('p1', today()).stepper || 0; A.chStep({ pid: 'p1', v: 10 }); A.undo(); if ((dayRec('p1', today()).stepper || 0) !== st) throw new Error('stepper not undone'); });
    tryIt('undo after sync', () => { const n = S.measures.length, m = S.measures[0]; A.delMeasure({ id: m.id }); SYNC.gen = (SYNC.gen || 0) + 1; A.undo(); if (S.measures.length !== n - 1) throw new Error('undo over foreign changes'); });
    tryIt('today layout', () => {
      UI.tab = 'today'; UI.who = 'both'; render();
      if (!$('.hero [data-act="ownToday"].accent') || !$('.hero .quickex [data-n="Отжимания"]') || $('[data-act="start"][data-kind="neck"]') || !$('.hero .trainer [data-act="start"]')) throw new Error('hero');
      if (!$('[data-change="todayNum"][data-k="steps"]') || !$('[data-change="todayNum"][data-k="stepper"]')) throw new Error('steps card');
    });
    tryIt('quick log', () => {
      A.quickLog({ n: 'Отжимания', u: 'раз', who: 'p1' }); const r = $$('#mw-items .mwrow').find(x => $('.mw-n', x).value === 'Отжимания');
      if (!r) throw new Error('row'); $('.mw-v', r).value = '25'; $('#mw-min').value = '5'; A.manualSave();
      const x = S.sessions.filter(isOwn).pop(); if (!x || x.pid !== 'p1' || !x.items.some(i => i.n === 'Отжимания' && i.v === 25) || x.kind !== 'min') throw new Error('saved ' + JSON.stringify(x && x.items));
    });
    tryIt('today steps', () => { const el = { value: '8123' }; C.todayNum({ pid: 'p2', k: 'steps' }, el); if (dayRec('p2', today()).steps !== 8123) throw new Error('steps'); });
    tryIt('week history', () => {
      UI.tab = 'today'; UI.wkOff = 0; UI.wkDay = null; render(); if (!$$('#week .sline').length) throw new Error('no records in week');
      A.wkNav({ v: -1 }); if (UI.wkOff !== -1 || !$$('#week .sline').length) throw new Error('prev week');
      const d = addDays(weekStart(today()), -7); A.wkDay({ v: d }); if ($$('#week .wkday').length !== 1) throw new Error('day filter');
      A.wkDay({ v: '' }); A.wkNav({ v: 1 }); if (UI.wkOff !== 0) throw new Error('back');
    });
    tryIt('session move', () => {
      const s = S.sessions.filter(x => !isOwn(x) && RANK[x.kind] && x.date > addDays(today(), -10) && x.date < today()).pop(), mate = sessMate(s), d0 = s.date, to = addDays(d0, -1);
      openSessionNote(s); if (!$('#sn-date') || !$('#sn-min') || !$('#modal [data-act="sessDel"]')) throw new Error('card');
      $('#sn-date').value = to; $('#sn-min').value = '17'; A.sessNoteSave();
      if (s.date !== to || s.dur !== 17 * 60 || (mate && (mate.date !== to || mate.dur !== 17 * 60))) throw new Error('moved ' + s.date);
      A.undo(); if (!S.sessions.some(x => x.id === s.id && x.date === d0)) throw new Error('undo move');
    });
    tryIt('delete both', () => {
      const [a] = logOwnWorkout({ pids: [...PIDS], date: today(), min: 10, name: 'Тест-удалить', items: [] });
      openManualWorkout(a.id); if (!$('#mw-both') || !$('#mw-both').checked || !$('#mw-date')) throw new Error('edit form');
      A.sessDel({ id: a.id }); if (S.sessions.some(x => x.custom === 'Тест-удалить')) throw new Error('not both deleted');
      A.undo(); if (S.sessions.filter(x => x.custom === 'Тест-удалить').length !== 2) throw new Error('undo both');
    });
    tryIt('mw preview', () => {
      UI.tab = 'today'; render(); openManualWorkout(null, 'p1', today());
      if (!$('#mw-prev') || !$('#mw-dsel') || $('#mw-items .mwrow')) throw new Error('form');
      A.mwQuick({ n: 'Пресс', u: 'раз' }); $('.mw-v').value = '30'; mwPreview();
      if (!/без очков/.test($('#mw-prev').textContent)) throw new Error('micro preview: ' + $('#mw-prev').textContent);
      A.mwQuick({ n: 'Отжимания', u: 'раз' }); A.mwQuick({ n: 'Приседания', u: 'раз' }); $('#mw-min').value = '15'; mwPreview();
      if (!/Короткая/.test($('#mw-prev').textContent)) throw new Error('short preview: ' + $('#mw-prev').textContent);
      A.mwDate({ v: 'yday' }, $$('#mw-dsel button')[1]); if ($('#mw-date').value !== addDays(today(), -1)) throw new Error('date chip');
      closeModal(true);
    });
    tryIt('mw app kind', () => {
      openManualWorkout(null, 'p2', today()); const n = S.sessions.length; A.mwApp({ k: 'min' });
      const s = S.sessions[S.sessions.length - 1]; if (S.sessions.length !== n + 1 || s.kind !== 'min' || s.pid !== 'p2' || !s.manual) throw new Error('app kind');
    });
    tryIt('skip reason', () => {
      const y = addDays(today(), -1);
      S.sessions = S.sessions.filter(s => !(s.pid === 'p1' && s.date === y)); S.days.p1[y] = {}; memo = null; UI.tab = 'today'; render();
      if (!$('.ycard [data-act="skipWhy"]') || !$('.ycard [data-act="logDay"]')) throw new Error('card');
      A.skipWhy({ d: y, who: 'p1' }); A.skipPick({ v: 'tired' }, $('#sk-r button')); $('#sk-t').value = 'ребёнок не спал'; A.skipSave();
      if ((dayRec('p1', y).skip || {}).r !== 'tired' || !/не спал/.test(aiReport())) throw new Error('tired');
      A.skipWhy({ d: y, who: 'p1' }); A.skipPick({ v: 'sick' }, $('#sk-r button')); A.skipSave();
      if (!dayRec('p1', y).pause || dayStatus('p1', y) !== 'pause') throw new Error('sick → pause');
      A.skipWhy({ d: y, who: 'p1' }); A.skipPick({ v: 'time' }, $('#sk-r button')); A.skipSave();
      if (dayRec('p1', y).pause || (dayRec('p1', y).skip || {}).r !== 'time') throw new Error('sick undone');
    });
    tryIt('skip past day', () => {
      const d = addDays(today(), -3);
      S.sessions = S.sessions.filter(s => !(s.pid === 'p2' && s.date === d)); S.days.p2[d] = {}; memo = null;
      UI.tab = 'diary'; UI.logPid = 'p2'; DIARY = d; render();
      const b = $('.skipbtn'); if (!b || b.dataset.d !== d) throw new Error('no diary skip button');
      b.click(); if ($('#sk-date').value !== d || !$('#sk-dsel button[aria-pressed="true"][data-v="other"]')) throw new Error('date in modal');
      A.skipPick({ v: 'away' }, $$('#sk-r button')[4]); A.skipSave();
      if ((dayRec('p2', d).skip || {}).r !== 'away' || (dayRec('p1', d).skip || {}).r === 'away') throw new Error('not saved / wrong person');
      render(); if (!$('.skipline') || !/Гости/.test($('.skipline').textContent)) throw new Error('diary line');
      A.skipWhy({ d, who: 'p2' }); A.skDate({ v: 'yday' }, $$('#sk-dsel button')[1]); if (SKIP.date !== addDays(today(), -1) || $('#sk-who').dataset.value !== 'p2') throw new Error('reopen yday');
      closeModal(true);
      A.skipWhy({ d, who: 'p2' }); if (!$('[data-act="skipClear"]')) throw new Error('no clear'); A.skipClear(); if (dayRec('p2', d).skip) throw new Error('not cleared');
      A.skipWhy({ d: today(), who: 'p1' }); if (SKIP.date !== today()) throw new Error('today'); closeModal(true);
      UI.tab = 'today'; render(); if (!$('.scen-skip')) throw new Error('home link');
      DIARY = null;
    });
    tryIt('templates', () => {
      UI.tab = 'today'; UI.who = 'p1'; S.household.ownTpl = []; render();
      if ($('.hero [data-act="tplLog"]')) throw new Error('tpl row without templates');
      openManualWorkout(null, 'p1', today()); A.mwQuick({ n: 'Степпер', u: 'мин' }); $('.mw-v').value = '15'; A.mwQuick({ n: 'Пресс', u: 'раз' }); $$('#mw-items .mw-v')[1].value = '20'; $('#mw-min').value = '18';
      if ($('#mw-name').value) throw new Error('auto name kept: ' + $('#mw-name').value);
      $('#mw-keep').checked = true; A.manualSave();
      const t = ownTplList()[0]; if (!t || t.items.length !== 2 || t.min !== 18 || t.name !== 'Степпер + Пресс') throw new Error('tpl save ' + JSON.stringify(t));
      if (S.sessions.filter(isOwn).pop().custom !== t.name) throw new Error('record name');
      render(); const b = $('.hero [data-act="tplLog"]'); if (!b) throw new Error('no tpl on today');
      b.click();
      if ($$('#mw-items .mwrow').length !== 2 || $('#mw-min').value !== '18' || $('#mw-name').value !== t.name || !$('#mw-tplbox .chip.on')) throw new Error('prefill');
      if (!/Обновить/.test($('#mw-keepbox').textContent)) throw new Error('keep label');
      $$('#mw-items .mw-v')[1].value = '30'; $('#mw-keep').checked = true; const n = ownTplList().length; A.manualSave();
      if (ownTplList().length !== n || ownTplList()[0].items[1].v !== 30) throw new Error('tpl update');
      if (!aiReport().includes('Мои тренировки')) throw new Error('report');
      openManualWorkout(null, 'p1', today()); A.mwTpl({ id: t.id }); A.tplDel({ id: t.id });
      if (ownTplList().length !== n - 1 || $('#mw-tplbox .chip')) throw new Error('tpl delete');
      A.undo(); if (!ownTplList().some(x => x.id === t.id)) throw new Error('tpl undo');
    });
    tryIt('draft', () => {
      UI.tab = 'today'; UI.who = 'p2'; render();
      A.ownToday(); A.segPick({ group: 'mw-who', v: 'p1' }, $('#mw-who button')); A.mwQuick({ n: 'Отжимания', u: 'раз' });
      $('.mw-v').value = '22'; $('.mw-v').dispatchEvent(new Event('input', { bubbles: true }));
      A.mwDate({ v: 'yday' }, $$('#mw-dsel button')[1]);
      closeModal();                                                     // смахнули окно
      A.ownToday();
      if (!$('.mwdraft') || $('#mw-who').dataset.value !== 'p1' || $('#mw-date').value !== addDays(today(), -1) || $('.mw-v').value !== '22') throw new Error('restore ' + localStorage.getItem(MW_DRAFT_KEY));
      if (!(mwDraftAll().new || {}).open) throw new Error('open flag');
      $('#modal').remove(); MW_LIVE = false; syncScrollLock();            // телефон выгрузил приложение с открытым окном
      if (!mwDraftResume() || $('.mw-v').value !== '22') throw new Error('resume');
      A.mwDraftDrop(); if ($('.mwdraft') || $('#mw-items .mwrow') || mwDraftAll().new) throw new Error('drop');
      A.mwQuick({ n: 'Пресс', u: 'раз' }); $('.mw-v').value = '30'; $('#mw-min').value = '5'; mwPreview(); A.manualSave();
      if (mwDraftAll().new) throw new Error('not cleared after save');
      A.ownToday(); if ($('.mwdraft')) throw new Error('stale draft');
    });
    tryIt('draft edit', () => {
      const s = S.sessions.filter(isOwn).pop(), m0 = String(Math.round((s.dur || 0) / 60) || '');
      openManualWorkout(s.id); closeModal(); if (mwDraftAll().edit) throw new Error('unchanged edit saved');
      openManualWorkout(s.id); $('#mw-min').value = '44'; mwPreview(); closeModal();
      openManualWorkout(s.id); if ($('#mw-min').value !== '44' || !$('.mwdraft')) throw new Error('edit draft');
      A.mwDraftDrop(); if ($('#mw-min').value !== m0) throw new Error('edit drop ' + $('#mw-min').value);
    });
    tryIt('usage counters', () => {
      UI.tab = 'today'; render(); const k = 'tab:diary', n0 = ((S.usage || {})[devId()] || { n: {} }).n[k] || 0;
      document.querySelector('[data-act="tab"][data-tab="diary"]').click();
      if ((S.usage[devId()].n[k] || 0) !== n0 + 1) throw new Error('not counted');
      UI.tab = 'more'; UI.moreSub = 'data'; render(); if (!$('#usage .urow')) throw new Error('card'); UI.moreSub = null;
    });
    tryIt('food rules', () => { UI.tab = 'diary'; FOOD_EDIT = true; render(); A.foodIdea({ i: 0 }); if (foodRules().length !== 5 || foodGoal() !== 4) throw new Error('food rules ' + foodRules().length); FOOD_EDIT = false; render(); A.foodReset = A.foodReset; S.household.foodRules = null; render(); });
    tryIt('challenge quick', () => { UI.tab = 'today'; S.weeks[weekStart(today())].challenge = 'stepper60'; render(); const st = dayRec('p1', today()).stepper || 0; A.chStep({ pid: 'p1', v: 10 }); if ((dayRec('p1', today()).stepper || 0) !== st + 10) throw new Error('chStep'); });
    tryIt('own lib patch', () => {
      const P = preparePatch({ lazycoach_patch: 1, ownExercises: [{ name: 'Джампинг-джек', aliases: ['Прыжки с хлопком'], verdict: 'полезно', why: 'кардио' }] }); P.apply();
      if (!S.household.ownEx.some(e => e.name === 'Джампинг-джек') || S.sessions.some(s => (s.items || []).some(x => x.n === 'Прыжки с хлопком'))) throw new Error('rename');
      if (!aiReport().includes('Свои упражнения: словарь')) throw new Error('report lib');
    });
    tryIt('honor stop', () => { startWorkout('min', ['p1']); A.plStop(); if (!$('#modal [data-act="plHonor"]')) throw new Error('no honor'); A.plHonor(); if (PL.credited !== 'min') throw new Error('credited ' + PL.credited); const b = document.querySelector('[data-act="finishSave"]'); if (b) b.click(); });
    tryIt('import records only', () => { const before = S.profiles[0].name; const n = mergeIn({ state: { profiles: [{ id: 'p1', name: 'Чужое', updated: Date.now() + 1e6 }], tests: [{ id: 'tx1', date: '2026-11-28', ts: 1, pid: 'p1', pushups: 9 }] } }, { recordsOnly: true }); if (n < 1 || S.profiles[0].name !== before || !S.tests.some(t => t.id === 'tx1')) throw new Error('recordsOnly'); });
    tryIt('food week', () => {
      UI.tab = 'diary'; UI.logPid = 'p1'; DIARY = null; FOOD_EDIT = false; render();
      const ta = $('#fweek textarea'); if (!ta) throw new Error('no field'); ta.value = 'в основном дома, 2 вечера чипсы, в субботу пицца'; C.foodWeek({ ws: ta.dataset.ws }, ta);
      if (!(S.foodWeek[weekStart(today())] || {}).p1 || !aiReport().includes('2 вечера чипсы')) throw new Error('food week not saved/reported');
      A.foodWeekGo({ ws: addDays(weekStart(today()), -7) }); if (diaryDate() !== addDays(weekStart(today()), -1)) throw new Error('foodWeekGo date');
      DIARY = null;
    });
    tryIt('links', () => {
      const keep = S.household.links; S.household.links = null;
      UI.tab = 'links'; render();
      if ($$('#view .lnk').length !== LINKS_DEFAULT.length || !$('#view a.lnk-open[target="_blank"][rel~="noopener"]')) throw new Error('default rows');
      A.linkAdd(); $('#lk-url').value = 'Смотри https://youtu.be/abc123XYZ00 .'; $('#lk-min').value = '20'; A.linkSave({});
      const x = linksList()[0];
      if (linksList().length !== LINKS_DEFAULT.length + 1 || x.title !== 'Смотри' || x.min !== 20 || x.url !== 'https://youtu.be/abc123XYZ00') throw new Error('add ' + JSON.stringify(x));
      A.linkLog({ id: x.id }); if ($('#mw-name').value !== 'Смотри' || $('#mw-min').value !== '20') throw new Error('log prefill'); mwDraftClear(); closeModal(true);
      A.linkEdit({ id: x.id }); $('#lk-url').value = 'javascript:alert(1)'; A.linkSave({ id: x.id }); if (linksList()[0].url !== x.url) throw new Error('bad url saved'); closeModal(true);
      const n = linksList().length; A.linkDel({ id: LINKS_DEFAULT[0].id });
      if (linksList().length !== n - 1 || linksList().some(y => y.id === LINKS_DEFAULT[0].id)) throw new Error('del');
      A.undo(); if (linksList().length !== n) throw new Error('undo');
      if (!syncUnits(S).has('hh/links')) throw new Error('not synced');
      S.household.links = keep; save(); render();
    });
    tryIt('migrate forfeit', () => { const o = migrate({ household: { forfeit: 'стираю носки' }, profiles: [], days: {}, course: {} }); if (o.household.forfeits[0] !== 'стираю носки' || o.household.forfeits.length !== 4) throw new Error(JSON.stringify(o.household.forfeits)); });
    tryIt('report', () => { const r = aiReport(); if (!r.includes('Курс') || !r.includes('## Блокнот') || !r.includes('## Прошлые разборы ИИ') || !r.includes('Минут трен.')) throw new Error('report incomplete'); });
    tryIt('player', () => { startWorkout('short', ['p1', 'p2']); for (let i = 0; i < 40 && !PL.finished; i++) nextStep(false, true); });
    tryIt('finish save', () => { const b = document.querySelector('[data-act="finishSave"]'); if (b) b.click(); });
    const over = [];
    document.documentElement.style.width = '390px';
    const scan = (name, sel = '#view *') => { const W = 390; $$(sel).forEach(el => { const r = el.getBoundingClientRect(); if (r.width && r.right > W + 1) over.push(`${name}: ${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} right=${Math.round(r.right)} W=${W} w=${Math.round(r.width)}`); }); };
    closePlayer();
    for (const [t] of TABS) { UI.tab = t; UI.moreSub = null; UI.foodSub = null; render(); scan(t); }
    for (const m of MORE_MENU) { UI.tab = 'more'; UI.moreSub = m[0]; render(); scan('more/' + m[0]); }
    for (const m of FOOD_MENU) { UI.tab = 'food'; UI.foodSub = m[0]; render(); scan('food/' + m[0]); }
    for (const h of ['day', 'month']) { UI.tab = 'food'; UI.foodSub = 'shop'; UI.shopH = h; render(); scan('food/shop/' + h); }
    UI.shopH = 'week'; UI.foodSub = null;
    for (const tw of [366, 336]) {           // панель на телефоне шириной 390 и 360: все вкладки (TABS) влезают, ни одна не уже 40 px
      $('#tabbar').style.maxWidth = tw + 'px';
      const bar = $('#tabbar .tabbar-inner'), br = bar.getBoundingClientRect();
      if (bar.scrollWidth > bar.clientWidth + 1) over.push(`tabbar ${tw}: content ${bar.scrollWidth}>${bar.clientWidth}`);
      $$('#tabbar .tab').forEach(t => { const r = t.getBoundingClientRect(); if (r.right > br.right + 1 || r.width < 40) over.push(`tabbar ${tw}: «${t.textContent}» w=${Math.round(r.width)} right=${Math.round(r.right)}>${Math.round(br.right)}`); });
      if ($$('#tabbar .tab').length !== TABS.length) over.push('tabbar: tabs ' + $$('#tabbar .tab').length + ' != ' + TABS.length);
    }
    $('#tabbar').style.maxWidth = '';
    for (const id of ['borsch', 'olivie', 'treat']) { openRecipe(id); const m = $('#modal'); if (m) { m.style.right = 'auto'; m.style.width = '390px'; } scan('modal rcp ' + id, '#modal *'); closeModal(true); }
    for (const [nm, f] of [['manual', () => openManualWorkout()], ['own', () => openManualWorkout(S.sessions.find(isOwn).id)], ['ff', () => openForfeitPick('p1', today())], ['onb4', () => openOnboarding(4)], ['sess', () => openSessionNote(S.sessions.find(x => !isOwn(x) && RANK[x.kind]))], ['ownedit', () => openManualWorkout(S.sessions.find(isOwn).id)], ['skip', () => openSkipWhy(addDays(today(), -1), 'both')], ['skipother', () => openSkipWhy(addDays(today(), -10), 'p1')], ['acctpass', () => A.acctPass()], ['link', () => openLinkEdit(linksList()[0].id)]]) { f(); const m = $('#modal'); if (m) { m.style.right = 'auto'; m.style.width = '390px'; } scan('modal ' + nm, '#modal *'); closeModal(true); }
    const pre = document.createElement('pre'); pre.id = 'selftest';
    pre.textContent = JSON.stringify({ errors: errs, ok: log.length, overflow: over.slice(0, 40), overflowTotal: over.length, docW: document.documentElement.scrollWidth, winW: innerWidth }, null, 1);
    document.body.appendChild(pre);
  }
}
