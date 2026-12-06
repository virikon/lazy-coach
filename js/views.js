/* Ленивый тренер — экраны «Сегодня», «Дневник», «Ещё», сравнение пары, подсказки «?», мастер настройки.
   Подключается после ui.js и path.js. */
'use strict';

const KIND_MIN = k => `${Math.round(planDuration(k, PIDS) / 60)} мин`;
const KIND_TITLE = { min: 'Минимум', short: 'Короткая тренировка', full: 'Полная тренировка', neck: 'Шея-спасатель' };

/* ============================ подсказки «?» ============================ */
const HELP = {
  overview: () => ({ t: '💡 Как это работает за 30 секунд', h: `
    <div class="ifthen"><b>1. Каждый день — хоть что-то</b>Даже Минимум (4 минуты) засчитывается. Выбирайте по силам: Минимум, Короткая (~12 мин) или Полная (~27 мин).</div>
    <div class="ifthen"><b>2. Цепочка ${ico('flame', 'in')} и джокеры ${ico('card', 'in')}</b>Цепочка — дни подряд с тренировкой. Джокер — пропуск без штрафа: ${S.household.jokersPerWeek} в неделю. Нажимать ничего не надо — он спишется сам, цепочка не порвётся.</div>
    <div class="ifthen"><b>3. Никогда два дня подряд</b>Пропустил(а) два дня подряд — выполняешь фант для партнёра. Партнёр выбирает его из вашего списка или наугад, например «${esc(forfeitList()[0])}». Вернулся после настоящего пропуска (джокеры кончились) — +1 очко.</div>
    <div class="ifthen"><b>4. Очки → награды</b>За тренировки, еду, шаги и челленджи. Норма недели — ${prof('p1').weeklyGoal} очков. Накопленное меняется на награды: «Ещё → Награды и копилка».</div>
    <div class="ifthen"><b>5. Планёрка раз в неделю</b>Кнопка под полоской недели на главной: итоги, план «что и когда», челлендж.</div>
    <p class="small muted">Где что: «Сегодня» — начать тренировку. «Дневник» — вес, еда, шаги, свои отметки. «Прогресс» — результаты и сравнение. «Программа» — упражнения и уровни. «Ещё» — настройки, курс, награды.</p>` }),
  jokers: () => ({ t: '🃏 Что такое джокер', h: `
    <p><b>Джокер — пропуск без штрафа.</b> У каждого ${S.household.jokersPerWeek} ${plural(S.household.jokersPerWeek, 'джокер', 'джокера', 'джокеров')} на неделю (пн–вс).</p>
    <p><b>Нажимать ничего не надо.</b> Во вторник не успели — утром джокер спишется сам, и цепочка не порвётся. В понедельник джокеров снова ${S.household.jokersPerWeek}.</p>
    <ul><li>На полоске недели день с джокером отмечен ${ico('card', 'in')}, настоящий пропуск — ${ico('x', 'in')}.</li>
    <li>«Отдых» в плане недели — это тоже джокер.</li>
    <li>Джокеры кончились, а тренировки нет — пропуск: цепочка начнётся заново.</li>
    <li>Два дня подряд без тренировки — фант, даже если это джокеры. Джокер — для одиночных дней.</li>
    <li>Болеете — отметьте «Больничный» в Дневнике: цепочка замрёт, а джокеры не потратятся.</li></ul>
    <p class="small muted">Зачем так: цели с небольшим запасом на пропуски люди выполняют упорнее, чем жёсткие «каждый день без исключений». Количество джокеров — в «Ещё → Настройки».</p>` }),
  forfeit: () => ({ t: '🎲 Что такое фант', h: `<p><b>Фант — маленькое шуточное наказание за два дня подряд без тренировки.</b> Выполняет тот, кто пропустил, — для партнёра.</p>
    <p>Когда это случится, на главной появится кнопка «Выбрать фант»: партнёр выбирает из вашего списка или тянет наугад. Сейчас в списке:</p>
    <ul>${forfeitList().map(f => `<li>${esc(f)}</li>`).join('')}</ul>
    <p>Добавить свои или убрать лишние — «Ещё → Договор и фанты».</p>
    <p class="small muted">Это игра, а не наказание. После фанта просто начинаете заново — с Минимума, без «начну с понедельника».</p>` }),
  streak: () => ({ t: '🔥 Цепочка', h: `<p>Сколько дней с тренировкой идут без настоящего пропуска — от Минимума и выше, или 10+ минут степпера.</p><ul><li>Джокер и больничный цепочку не рвут, но и не увеличивают. Например, тренировки в вс, пн и ср, а во вторник джокер — цепочка 3 дня.</li><li>Рвёт её только пропуск, когда джокеры на неделю уже кончились.</li><li>Тренировка после полуночи засчитывается во вчерашний день: день начинается в 04:00.</li></ul>` }),
  points: () => ({ t: '⭐ Очки и норма недели', h: `<table class="tbl"><tr><td>Минимум</td><td>1</td></tr><tr><td>Короткая · тест силы</td><td>3</td></tr><tr><td>Полная</td><td>5</td></tr>
    <tr><td>Возвращение после настоящего пропуска (не после джокера)</td><td>+1</td></tr><tr><td>Тренировка вдвоём</td><td>+1</td></tr><tr><td>День с едой ${foodGoal()} из ${foodRules().length} (Дневник)</td><td>+1</td></tr><tr><td>Шаги от ${S.household.stepsGoal.toLocaleString('ru-RU')}</td><td>+1</td></tr><tr><td>Степпер 15 / 30 мин</td><td>+1 / +2</td></tr><tr><td>Бонус дня всего — не больше</td><td>+2</td></tr><tr><td>Челлендж недели</td><td>+3</td></tr></table>
    <p class="small muted">Степпер внутри своей тренировки уже засчитан тренировкой — бонусом второй раз не идёт. Челлендж рассчитан на несколько дней, за один вечер его не закрыть.</p>
    <p><b>Норма недели</b> — сколько очков набрать с понедельника по воскресенье. Меняется в «Программе». Очки копятся и меняются на награды: «Ещё → Награды и копилка».</p>` }),
  levels: () => ({ t: '⏱ Минимум, Короткая, Полная', h: `<ul><li><b>Минимум, ~4 мин, 1 очко</b> — 2 главных упражнения и 2 для шеи. Когда совсем нет сил или времени.</li><li><b>Короткая, ~12 мин, 3 очка</b> — разминка, 5 упражнений в 2 круга, шея.</li><li><b>Полная, ~27 мин, 5 очков</b> — разминка, 6 упражнений в 3 круга, степпер, заминка.</li></ul><p>Сами упражнения и их уровни — во вкладке «Программа».</p>` }),
  challenge: () => ({ t: '🎯 Челлендж недели', h: `<p>Небольшая общая задача на неделю: например, «3 тренировки вдвоём» или «6 вечеров без печенья». Выполнили — +3 очка каждому. Челлендж — на неделю: тренировки считаются в разные дни, степпер — до 20 минут в день. Выбирается на планёрке, а без неё — сам, по очереди.</p>` }),
  plan: () => ({ t: '🗓 Планёрка', h: `<p>Раз в неделю, лучше в воскресенье, — 3 минуты вдвоём:</p><ol><li>смотрите итоги недели;</li><li>ставите на каждый день, сколько минут и во сколько, например «вт — 12 мин в 21:15»;</li><li>выбираете челлендж;</li><li>скачиваете напоминания на неделю в календарь.</li></ol><p>План общий на двоих. Конкретный план «день и время» выполняется заметно чаще, чем «постараемся». «Отдых» в плане — это запланированный джокер.</p>` }),
  rank: () => ({ t: '🏅 Звания', h: `<p>Звание растёт от всех заработанных очков: ${RANKS.map(r => `${esc(r.name)} — ${r.min}`).join(', ')}. Траты на награды звание не уменьшают.</p>` }),
  bonus: () => ({ t: '➕ Бонус дня', h: `<p>Дневник даёт очки сверх тренировок: +1 за ${foodGoal()} из ${foodRules().length} правил еды, +1 за шаги от ${S.household.stepsGoal.toLocaleString('ru-RU')}, +1 за 15 минут степпера (+2 за 30). Всего за день — не больше +2. Минуты степпера из своей тренировки уже засчитаны ею — бонусом не идут. Свои отметки очков не дают — они для вас.</p>` }),
  neck: () => ({ t: '🦒 Что такое Шея-спасатель', h: `<p><b>Короткая тренировка для шеи и осанки — ${KIND_MIN('neck')}, ${BLOCKS.neck.length} упражнений.</b> Снимает то самое «тянет по центру» от позы «голова вперёд»: телефон, ноутбук, укачивание ребёнка.</p>
    <p>Внутри: ${[...new Set(BLOCKS.neck.map(sl => EX[slotId(sl)].name))].map(esc).join(', ')}.</p>
    <ul><li>Делайте, когда тянет шею, после долгого сидения — или вместо пропуска: засчитывается как тренировка (+2 очка).</li><li>Двигайтесь медленно, без боли. Боль отдаёт в руку, немеют пальцы, кружится голова — к врачу, а не через силу.</li></ul>` }),
  food: () => ({ t: '🍽 Как отмечать еду', h: `<p><b>Калории не считаем.</b> Вечером отметь, какие правила получилось выполнить сегодня. ${foodGoal()} из ${foodRules().length} — +1 очко.</p>
    <ul>${foodRules().map(r => `<li><b>${emoIco(r.icon || '🍽', 'in', 'utensils')} ${esc(r.name)}</b>${r.hint ? ` — ${esc(r.hint)}` : ''}</li>`).join('')}</ul>
    <p>Правила можно менять под себя: «изменить» в карточке «Еда» — добавить своё (например, «Ужин до 21:00» или «Без пива в будни»), убрать лишнее или вернуть стандартные.</p>
    <p class="small muted">Поле «Что ел(а)» — по желанию: пара слов про срыв или удачный день. ИИ увидит это в отчёте и подскажет, где дыра.</p>` }),
  compare: () => ({ t: '⚖️ Как сравниваем', h: `<p>Вес и талию сравниваем <b>в процентах от своего</b>: так честно, хотя вы весите по-разному. Вес берём средний за 7 дней, а не за один день.</p><p>«−0,4% против −0,2%» — первый похудел на 0,4% своего веса, второй — на 0,2%.</p>` })
};
const helpBtn = topic => `<button class="helpbtn" data-act="help" data-topic="${topic}" aria-label="Что это?">?</button>`;
function openHelp(topic) { const f = HELP[topic]; if (!f) return; const x = f(); openModal(`${mHead(icoTitle(x.t))}${x.h}<button class="btn block accent" data-act="closeModal" style="margin-top:10px">Понятно</button>`); }

/* ============================ Сегодня ============================ */
function startItems() {
  return [
    { ok: PIDS.every(id => measuresOf(id).length), t: 'Стартовые замеры обоих: вес, талия, шея', short: 'замеры', act: 'openCheckin' },
    { ok: PIDS.every(id => testsOf(id).length), t: 'Стартовый тест силы обоих', short: 'тест силы', act: 'openTest' },
    cloudApp()
      ? { ok: (() => { try { return localStorage.getItem(STORE_KEY + ':push') === '1'; } catch (e) { return false; } })(), t: 'Уведомления-напоминания на этом телефоне', short: 'напоминания', act: 'gotoReminders' }
      : { ok: !!S.household.env.calendar, t: 'Напоминания в календаре обоих телефонов', short: 'напоминания', act: 'gotoReminders' },
    { ok: envDoneCount() >= Math.min(5, (S.household.envItems || []).length), t: 'Место для тренировок: договориться и отметить', short: 'место для тренировок', act: 'gotoEnv' },
    { ok: PIDS.every(id => S.household.contract.signed[id]), t: 'Подписать договор', short: 'договор', act: 'gotoContract' }
  ];
}
const startVisible = () => !UI.startHidden && startItems().some(i => !i.ok);
function renderToday() {
  const t = today(), d = parseD(t);
  applyPlanDefault();
  let h = topbar('Ленивый тренер', `${DOW_FULL[d.getDay()]}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`, `<button class="iconbtn" data-act="help" data-topic="overview" aria-label="Как это работает">${ico('help')}</button>`);
  if (saveFailed) h += noteHtml({ tone: 'bad', icon: '⚠️', html: '<b>Браузер не сохраняет данные</b> (приватный режим или запрет хранилища). После закрытия вкладки записи пропадут — сделайте копию данных.' });
  if (!S.onboarded) return h + `<div class="card"><div class="brand">${ico('dumbbell')}</div><h2>Привет! Я ваш ленивый тренер</h2><p class="muted">Настроим всё за 3 минуты: кто тренируется, зачем, когда и по каким правилам.</p><button class="btn big block accent" data-act="onboarding">${ONB > 0 ? 'Продолжить настройку' : 'Настроить'}</button></div>`;
  const ins = insights().filter(n => !(n.key === 'baseline' && startVisible()));
  h += yesterdayCard() + workoutCard() + dayQuickCard();
  if (ins.length) {
    h += noteHtml(ins[0]);
    if (ins.length > 1) h += UI.allNotes ? ins.slice(1).map(noteHtml).join('') + '<button class="linkbtn" data-act="allNotes">Свернуть подсказки</button>' : `<button class="linkbtn" data-act="allNotes">Ещё ${ins.length - 1} ${plural(ins.length - 1, 'подсказка', 'подсказки', 'подсказок')}</button>`;
  }
  h += startChecklist() + weekCard() + statusCard() + scenariosCard() + lessonCardHtml();
  return h;
}

function startChecklist() {
  if (UI.startHidden) return '';
  const items = startItems(), done = items.filter(i => i.ok).length;
  if (done === items.length) return '';
  const next = items.find(i => !i.ok);
  if (!UI.startOpen) return `<button class="card startrow" data-act="startToggle"><span class="e">${hic('flag')}</span><span class="t"><b>Старт: ${done} из ${items.length}</b><small>дальше — ${esc(next.short)}</small></span><span class="ma">${ico('chevr')}</span></button>`;
  return `<div class="card"><div class="card-head"><h2>${hic('flag')}Старт: ${done} из ${items.length}</h2><button class="linkbtn" data-act="startToggle">свернуть</button></div>
    <ul class="startlist">${items.map(i => `<li><span class="check ${i.ok ? 'on' : ''}">${i.ok ? ico('check') : ''}</span><span class="t">${esc(i.t)}</span>${i.ok ? '' : `<button class="btn small ghost" data-act="${i.act}">Сделать</button>`}</li>`).join('')}</ul>
    <button class="linkbtn" data-act="hideStart">Скрыть насовсем</button></div>`;
}

/* Быстрые записи: одно упражнение — сразу в окно записи, курсор на «сколько» */
const QUICK_EX = [{ n: 'Пресс', u: 'раз' }, { n: 'Отжимания', u: 'раз' }, { n: 'Приседания', u: 'раз' }, { n: 'Планка', u: 'сек' }, { n: 'Степпер', u: 'мин' }, { n: 'Прогулка', u: 'мин' }];
const QUICK_NAMED = ['Степпер', 'Прогулка'];          // это активности — их имя становится названием записи
const quickChips = (date, who) => `<div class="chips quickex">${QUICK_EX.map(x => `<button class="chip" data-act="quickLog" data-n="${x.n}" data-u="${x.u}"${date ? ` data-d="${date}"` : ''}${who ? ` data-who="${who}"` : ''}>${ico('plus')} ${x.n}</button>`).join('')}</div>`;

/* Записи тренировок: вдвоём — одной строкой (две записи одной группы), иначе по одной */
function sessGroups(list) {
  const out = [], seen = new Map();
  for (const s of list) {
    const k = s.group && s.joint ? s.group + '|' + s.date : s.id;
    if (seen.has(k)) seen.get(k).push(s); else { const g = [s]; seen.set(k, g); out.push(g); }
  }
  return out;
}
function sessTitle(s) { return isOwn(s) ? (s.custom || 'Своя тренировка') : KINDS[s.kind].name + (s.workout ? ' ' + s.workout : ''); }
/* Строка записи: нажал — открылась карточка (посмотреть, поправить, удалить) */
function sessLine(g) {
  const s = g[0], own = isOwn(s), mins = Math.round((s.dur || 0) / 60);
  const who = g.length > 1 ? 'вдвоём' : esc(prof(s.pid).name);
  const sub = [who, mins ? `${mins} мин` : '', own && RANK[s.kind] ? `= ${KINDS[s.kind].name}` : '', s.kind === 'micro' ? 'без очков' : '', own && s.items && s.items.length ? s.items.slice(0, 3).map(ownItemText).join(', ') + (s.items.length > 3 ? '…' : '') : ''].filter(Boolean).join(' · ');
  return `<button class="sline" data-act="sessOpen" data-id="${esc(s.id)}"><span class="sd">${g.map(x => `<i class="dot ${x.pid}"></i>`).join('')}</span><span class="st"><b>${ico(own ? 'notebook' : 'dumbbell', 'in')} ${esc(sessTitle(s))}</b><small>${sub}</small></span><span class="sp">${g.map(x => '+' + x.points).join(' / ')}</span><span class="ma">${ico('chevr')}</span></button>`;
}

function workoutCard() {
  const pids = whoPids(), lv = UI.level, t = today(), pl = planForDate(t);
  const seg = [['p1', prof('p1').name], ['p2', prof('p2').name], ['both', 'Вдвоём']]
    .map(([k, n]) => `<button aria-pressed="${UI.who === k}" data-act="who" data-v="${k}">${k === 'both' ? ico('users') : `<i class="dot ${k}"></i>`} ${esc(n)}</button>`).join('');
  const done = pids.filter(id => dayStatus(id, t) === 'done');
  const todays = S.sessions.filter(s => s.date === t && pids.includes(s.pid)).sort((a, b) => (a.ts || 0) - (b.ts || 0));
  const lvls = ['min', 'short', 'full'].map(k => `<button class="lvl" aria-pressed="${lv === k}" data-act="level" data-v="${k}"><b>${KINDS[k].name}</b><span>~${fmtMin(planDuration(k, pids))} · ${pts(KINDS[k].points)}</span></button>`).join('');
  const letters = lettersFor(pids), all = [];
  const inside = pids.map(id => {
    const p = prof(id), L = letters[id], n = lv === 'min' ? 2 : lv === 'short' ? 5 : 6;
    const ids = mainSlots(id, L).slice(0, n).concat(lv === 'min' ? ['latraise', 'chintuck'] : []);
    all.push(...ids.map(x => EX[x].name));
    return `<div class="small" style="margin-top:8px"><span class="who"><i class="dot ${id}"></i>${esc(p.name)}</span>${lv === 'min' ? '' : ` — «${esc(PROGRAM_TITLES[p.sex][L])}»`}:
      <div class="exchips">${ids.map(ex => `<button class="exchip" data-act="tech" data-ex="${ex}" data-pid="${id}">${esc(EX[ex].name)}</button>`).join('')}</div></div>`;
  }).join('');
  const uniq = [...new Set(all)], summ = `${uniq.slice(0, 2).join(', ')}${uniq.length > 2 ? ` и ещё ${uniq.length - 2}` : ''}`;
  const progLine = lv === 'min' ? 'Минимум: 2 главных упражнения и 2 для шеи — когда совсем нет сил.' : `Сегодня ${pids.map(id => `${pids.length > 1 ? esc(prof(id).name) + ' — ' : ''}«${esc(PROGRAM_TITLES[prof(id).sex][letters[id]])}»`).join(', ')}. Программы А и Б чередуются, а уровни упражнений растут, когда отмечаешь «легко».`;
  const partial = pids.length > 1 && done.length === 1 ? (() => { const other = pids.find(id => !done.includes(id)); return `<div class="planline"><span>${esc(prof(done[0]).name)} <span style="color:var(--good-ink)">${ico('check', 'in')}</span> · ${esc(prof(other).name)} — ещё нет</span></div>`; })() : '';
  const allDone = done.length === pids.length, tpls = ownTplList();
  return `<div class="card hero ${allDone ? 'done' : ''}"><div class="card-head"><h2>${allDone ? hic('checkc', 'good') + 'Сегодня сделано' : 'Сегодня'}</h2><span class="tiny">${pids.length > 1 ? '+1 очко каждому за «вдвоём»' : ''}</span></div>
    <div class="seg">${seg}</div>${partial}
    ${todays.length ? `<div class="slist">${sessGroups(todays).map(sessLine).join('')}</div>` : ''}
    <button class="btn big block accent" data-act="ownToday">${ico('plus')} ${todays.length ? 'Записать ещё' : 'Записать тренировку'}</button>
    ${tpls.length ? `<div class="tiny" style="margin:10px 0 4px">Мои тренировки — всё заполнится само:</div><div class="chips tplchips">${tpls.map(x => `<button class="chip tpl" data-act="tplLog" data-id="${esc(x.id)}">${ico('star')} ${esc(x.name)}</button>`).join('')}</div>` : ''}
    <div class="tiny" style="margin:8px 0 4px">Быстро — одно упражнение:</div>${quickChips(null, UI.who)}
    <div class="trainer"><div class="lvl-head"><b>С тренером — под таймер</b>${helpBtn('levels')}</div>
      <p class="tiny" style="margin:2px 0 8px">${progLine}</p>
      ${pl ? `<div class="planline" style="margin:0 0 8px">${ico('calendar')}<span>По плану: <b>${KINDS[pl.kind].name}</b>${pl.time ? ` в ${esc(pl.time)}` : ''}</span></div>` : ''}
      <div class="levels">${lvls}</div>
      <button class="btn block line" data-act="start" data-kind="${lv}" style="margin-top:10px">${ico('play')} Начать: ${KIND_TITLE[lv]}${pids.length > 1 ? ' вдвоём' : ''} · ${fmtMin(planDuration(lv, pids))}</button>
      <details class="inside"><summary>Что внутри: ${esc(summ)}</summary><div class="tiny" style="margin-top:6px">Нажми на упражнение — покажу анимацию и технику.</div>${inside}</details></div></div>`;
}

/* Шаги и степпер за сегодня — прямо на главной */
function dayQuickCard() {
  const t = today();
  const row = pid => {
    const r = dayRec(pid, t), nm = esc(prof(pid).name);
    return `<div class="qrow"><span class="who"><i class="dot ${pid}"></i>${nm}</span>
      <label class="qf"><span>${ico('steps', 'in')} шаги</span><input type="number" inputmode="numeric" min="0" placeholder="—" value="${esc(r.steps ?? '')}" data-change="todayNum" data-pid="${pid}" data-k="steps" aria-label="Шаги за сегодня — ${nm}"></label>
      <label class="qf"><span>${ico('tv', 'in')} степпер, мин</span><input type="number" inputmode="numeric" min="0" placeholder="0" value="${esc(r.stepper || '')}" data-change="todayNum" data-pid="${pid}" data-k="stepper" aria-label="Минут степпера за сегодня — ${nm}"></label>
      <button class="chip" data-act="chStep" data-pid="${pid}" data-v="10" aria-label="Плюс 10 минут степпера — ${nm}">+10</button></div>`;
  };
  return `<div class="card"><div class="card-head"><h2>${hic('steps')}Шаги и степпер</h2><span class="tiny">за сегодня ${helpBtn('bonus')}</span></div>${PIDS.map(row).join('')}
    <p class="tiny" style="margin-bottom:0">Степпер от 10 минут засчитывает день, от 15 — +1 очко. Шаги от ${S.household.stepsGoal.toLocaleString('ru-RU')} — +1.</p></div>`;
}

/* Неделя — прежде всего история: все записи по дням, правка в одно нажатие. План — рекомендация, он за шестерёнкой. */
function weekCard() {
  const t = today(), off = Math.min(0, UI.wkOff || 0), ws = addDays(weekStart(t), 7 * off), we = addDays(ws, 6), cur = off === 0;
  const startMin = PIDS.map(id => prof(id).start).sort()[0], plan = weekPlan(ws), nplan = weekPlan(addDays(weekStart(t), 7)), dow = parseD(t).getDay();
  const sel = UI.wkDay && UI.wkDay >= ws && UI.wkDay <= we ? UI.wkDay : null;
  const cs = challengeState(ws), c = cs.c;
  const mark = (id, d) => {
    if (d > t) return '<i class="dot off"></i>';
    const st = dayStatus(id, d);
    return st === 'done' ? `<i class="dot ${id}"></i>` : st === 'joker' ? `<span class="mk j" title="джокер">${ico('card')}</span>` : st === 'pause' ? `<span class="mk s" title="больничный">${ico('thermo')}</span>` : st === 'miss' ? `<span class="mk x" title="пропуск">${ico('x')}</span>` : '<i class="dot off"></i>';
  };
  const days = [0, 1, 2, 3, 4, 5, 6].map(i => {
    const d = addDays(ws, i), r = plan && plan[i], pre = d < startMin;
    const label = pre ? '—' : r && r.kind ? KIND_MIN(r.kind) : plan ? ico('card') : '·';
    return `<button class="wd ${d === t ? 'today' : ''} ${d < t ? 'past' : ''} ${pre ? 'pre' : ''} ${sel === d ? 'sel' : ''}" data-act="wkDay" data-v="${d}" aria-pressed="${sel === d}" aria-label="${fmtDLong(d)}"><span class="dn">${DOW_SHORT[parseD(d).getDay()]}</span><span class="pk ${r && r.kind ? 'k-' + r.kind : ''}">${label}</span><span class="dd">${pre ? '' : PIDS.map(id => mark(id, d)).join('')}</span></button>`;
  }).join('');
  /* список по дням, новые сверху */
  let list = '';
  for (let d = (sel || (we < t ? we : t)); d >= ws; d = addDays(d, -1)) {
    if (d < startMin) break;
    const recs = S.sessions.filter(s => s.date === d).sort((a, b) => (a.ts || 0) - (b.ts || 0));
    const gaps = d < t ? PIDS.filter(id => ['joker', 'miss', 'pause'].includes(dayStatus(id, d))) : [], noWhy = gaps.filter(id => dayStatus(id, d) !== 'pause' && !dayRec(id, d).skip);
    if (recs.length || gaps.length || sel) {
      list += `<div class="wkday"><span>${d === t ? 'Сегодня' : `${DOW_SHORT[parseD(d).getDay()]}, ${fmtD(d)}`}</span><button class="linkbtn" data-act="logDay" data-d="${d}" data-who="${gaps.length === 1 ? gaps[0] : 'both'}">${ico('plus', 'in')} добавить</button></div>`;
      list += recs.length ? sessGroups(recs).map(sessLine).join('') : '';
      if (gaps.length) list += `<div class="wkgap">${gaps.map(id => { const st = dayStatus(id, d), sk = dayRec(id, d).skip; return `<span><i class="dot ${id}"></i>${esc(prof(id).name)} — ${st === 'joker' ? 'джокер' : st === 'pause' ? 'больничный' : 'пропуск'}${sk && sk.r !== 'sick' ? ` · <button class="linkbtn" data-act="skipWhy" data-d="${d}" data-who="${id}" title="Изменить причину">${esc(skipLabel(sk.r).toLowerCase())}</button>` : ''}</span>`; }).join(' · ')}${noWhy.length ? ` <button class="linkbtn" data-act="skipWhy" data-d="${d}" data-who="${noWhy.length > 1 ? 'both' : noWhy[0]}">почему?</button>` : ''}</div>`;
      if (!recs.length && !gaps.length) list += '<div class="wkgap">Записей нет</div>';
    }
    if (sel) break;
  }
  if (!list) list = `<div class="wkgap">${cur ? 'На этой неделе записей пока нет.' : 'Записей нет.'}</div>`;
  const sum = PIDS.map(id => `<span><i class="dot ${id}"></i>${esc(prof(id).name)}: <b>${weekPoints(id, ws)}</b> из ${prof(id).weeklyGoal}</span>`).join('');
  const prog = c.scope === 'team' ? `${Math.min(cs.team, c.target)} из ${c.target}` : PIDS.map(id => `${esc(prof(id).name)} ${Math.min(cs.per[id], c.target)} из ${c.target}`).join(', ');
  const pl = cur ? planForDate(t) : null;
  return `<div class="card" id="week"><div class="card-head"><h2>${hic('calendar')}Неделя</h2>
      <span class="wknav"><button class="iconbtn sm" data-act="wkNav" data-v="-1" aria-label="Прошлая неделя" ${ws <= weekStart(startMin) ? 'disabled' : ''}>${ico('chevl')}</button><span class="tiny">${fmtD(ws)} – ${fmtD(we)}</span><button class="iconbtn sm" data-act="wkNav" data-v="1" aria-label="Следующая неделя" ${cur ? 'disabled' : ''}>${ico('chevr')}</button>${cur ? `<button class="iconbtn sm" data-act="openPlan" data-v="cur" aria-label="План недели: дни, время, челлендж">${ico('sliders')}</button>` : ''}</span></div>
    <div class="weekstrip">${days}</div>
    <div class="tiny wksum">${sum}</div>
    <div class="slist wk">${list}</div>
    ${sel ? '<button class="linkbtn" data-act="wkDay" data-v="">Показать всю неделю</button>' : ''}
    ${cur ? `<div class="tiny planrec">${ico('calendar', 'in')} ${pl ? `План на сегодня: ${KINDS[pl.kind].name}${pl.time ? ` в ${esc(pl.time)}` : ''} — это рекомендация.` : plan ? 'По плану сегодня отдых.' : 'Плана на неделю нет — можно и без него.'} <button class="linkbtn" data-act="openPlan" data-v="cur">${plan ? 'изменить' : 'составить'}</button>${(dow === 6 || dow === 0) && !nplan ? ` · <button class="linkbtn" data-act="openPlan" data-v="next">план на следующую</button>` : ''}</div>
    <div class="small challenge"><span>${emoIco(c.icon, '', 'target')}Челлендж: ${esc(c.title)} — <b>${prog}</b> ${cs.done ? `<span class="ok">${ico('check', 'in')}+3</span>` : ''}</span>${helpBtn('challenge')}</div>
    ${challengeQuick(c)}` : `<div class="small challenge"><span>${emoIco(c.icon, '', 'target')}Челлендж: ${esc(c.title)} — ${cs.done ? `<span class="ok">${ico('check', 'in')} выполнен, +3</span>` : 'не выполнен'}</span></div>`}</div>`;
}
/* Отметить челлендж прямо на главной — без похода в Дневник (степпер — в карточке «Шаги и степпер») */
function challengeQuick(c) {
  const t = today();
  let b = '';
  if (c.id === 'drinks7' || c.id === 'evening6') { const k = c.id === 'drinks7' ? 'drinks' : 'evening'; b = PIDS.map(id => { const on = !!(dayRec(id, t).food || {})[k]; return `<button class="chip ${on ? 'on' : ''}" data-act="chFood" data-pid="${id}" data-k="${k}">${ico(on ? 'check' : 'plus')} ${esc(prof(id).name)}: сегодня да</button>`; }).join(''); }
  else if (c.id === 'food5' || c.id === 'steps4') b = `<button class="chip" data-act="tab" data-tab="diary">${ico('book')} Отметить в Дневнике</button>`;
  return b ? `<div class="chips chq">${b}</div>` : '';
}

function statusCard() {
  const t = today();
  const pc = pid => {
    const p = prof(pid), st = dayStatus(pid, t), s = streak(pid), gp = streakGaps(pid), wp = weekPoints(pid), g = p.weeklyGoal;
    const J = S.household.jokersPerWeek, jl = jokersLeft(pid), lvl = dayLevel(pid, t);
    const mark = st === 'done' ? `<span class="today-mark done">${ico('check')}${['', 'есть', 'Короткая', 'Полная'][lvl]}</span>` : st === 'pause' ? `<span class="today-mark">${ico('thermo')}больничный</span>` : '<span class="today-mark">ещё нет</span>';
    const jk = Array.from({ length: J }, (_, i) => i < jl ? ico('card') : ico('card', 'used')).join('');
    return `<div class="pcard ${pid}"><div class="row"><span class="who"><i class="dot ${pid}"></i>${esc(p.name)}</span>${mark}</div>
      <button class="stat" data-act="help" data-topic="streak"><span class="big">${ico('flame')}${s}</span><span class="lbl">${plural(s, 'день', 'дня', 'дней')} в цепочке${gp && s ? `<br>${gp > 1 ? 'пропуски закрыты джокерами' : 'пропуск закрыт джокером'}` : ''}</span></button>
      <button class="stat" data-act="help" data-topic="jokers"><span class="jokers">${jk || '—'}</span><span class="lbl">${jl ? `пропусков без штрафа: ${jl} из ${J}` : 'пропуски на неделю кончились'}</span></button>
      <button class="stat" data-act="help" data-topic="points"><div class="meter ${pid}"><i style="width:${Math.min(100, wp / g * 100)}%"></i></div><span class="lbl">неделя: <b>${wp}</b> из ${g} очков${wp >= g ? ` ${ico('checkc', 'in')}` : ''}</span></button></div>`;
  };
  const team = weekPoints('p1') + weekPoints('p2'), tg = prof('p1').weeklyGoal + prof('p2').weeklyGoal;
  const jar = jarEarned(), due = jar - jarPaidSum();
  const miss = PIDS.filter(id => !dayRec(id, t).weight && !dayRec(id, t).food);
  return `<div class="card"><div class="card-head"><h2>${hic('users')}Мы</h2><span class="tiny">нажми на цифру — объясню</span></div><div class="duo">${pc('p1')}${pc('p2')}</div>
    <div class="team"><span>${ico('users')}Команда: <b>${team}</b> из ${tg}${team >= tg ? ` <span style="color:var(--good-ink)">${ico('checkc', 'in')} норма недели выполнена</span>` : ' очков'}</span></div>
    ${jarOn() ? `<button class="rowlink" data-act="goto" data-tab="more" data-sub="rewards">${ico('coins')}<span>${fmtRub(jar)} на «${esc(S.household.jar.goal)}»${due > 0 ? ` · перевести ${fmtRub(due)}` : ''}</span><span class="ma">${ico('chevr')}</span></button>` : ''}
    ${miss.length ? `<button class="rowlink warn" data-act="tab" data-tab="diary">${ico('book')}<span>Дневник: вес и еда ещё не внесены${PIDS.length === miss.length ? '' : ' — ' + miss.map(id => esc(prof(id).name)).join(', ')}</span><span class="ma">${ico('chevr')}</span></button>` : ''}</div>`;
}

function scenariosCard() {
  return `<div class="card"><div class="card-head"><h2>${hic('bulb')}Сегодня не до тренировки?</h2><span class="tiny">выбери, что мешает</span></div>
    <p class="small muted" style="margin-top:0">Не пропускаем, а упрощаем: для каждой ситуации — свой короткий выход.</p>
    <div class="scen-grid">${SCENARIOS.map(s => `<button class="scen ${s.id === 'lazy' ? 'lazy' : ''}" data-act="scenario" data-id="${s.id}"><span class="e">${emoIco(s.icon, '', 'bulb')}</span>${esc(s.title)}</button>`).join('')}</div>
    <button class="linkbtn scen-skip" data-act="skipWhy" data-d="${today()}" data-who="both">${ico('note', 'in')} Уже не получилось? Отметь почему — за сегодня или прошлый день</button></div>`;
}

function countdownLine() {
  const dl = S.household.deadline, left = daysBetween(today(), dl.date);
  if (left < 0) return '';
  const need = PIDS.map(pid => {
    const p = prof(pid), tr = weightTrend(pid), cur = tr ? tr.nowAvg : p.startWeight;
    if (!cur || !p.goalWeight) return null;
    const kg = cur - p.goalWeight;
    return kg > 0 ? `${esc(p.name)} −${fmtNum(kg / Math.max(1, left / 7), 2)} кг в неделю` : `${esc(p.name)} — цель достигнута`;
  }).filter(Boolean).join(' · ');
  return `<div class="card flat"><div class="countdown"><span class="e">${hic('hourglass')}</span><div><div class="big">${dayWord(left)} до «${esc(dl.title)}»</div><div class="tiny">${need ? 'Нужный средний темп: ' + need : 'Укажите вес и цель в «Ещё → Профили» — посчитаю нужный темп'}</div></div></div></div>`;
}

/* ============================ Дневник ============================ */
const TRACKER_IDEAS = [
  { name: 'Вода', icon: '💧', type: 'num', unit: 'л', goal: 1.5 },
  { name: 'Сон 7+ часов', icon: '😴', type: 'check' },
  { name: 'Прогулка с ребёнком', icon: '🚶', type: 'check' },
  { name: 'Витамины', icon: '💊', type: 'check' },
  { name: 'Без телефона после 23:00', icon: '📵', type: 'check' },
  { name: 'Растяжка', icon: '🧘', type: 'check' }
];
const TRACKER_ICONS = ['📌', '💧', '😴', '🚶', '💊', '📵', '🧘', '🍎', '🚭', '📖'];
const ACTIVITY_IDEAS = ['Своя тренировка', 'Степпер', 'Прогулка', 'Бассейн', 'Йога', 'Велосипед'];
let TRK_EDIT = false, FOOD_EDIT = false;
/* Идеи своих правил еды — под их ловушки (газировка, вечерний чай с печеньем, пиво и фастфуд по выходным) */
const FOOD_IDEAS = [
  { icon: '🕘', name: 'Ужин до 21:00', hint: 'После укладывания — только чай' },
  { icon: '🍺', name: 'Без пива в будни', hint: 'Пиво — только в «пивной» день' },
  { icon: '🍔', name: 'Без фастфуда', hint: 'Даже в выходные — дома вкуснее' },
  { icon: '💧', name: '1,5 л воды', hint: 'Вода, чай без сахара — считаются' },
  { icon: '🍬', name: 'Сладкое — только после еды', hint: 'Не перекусом, а десертом' },
  { icon: '🥣', name: 'Завтрак с белком', hint: 'Яйца, творог, йогурт' }
];
function lastWeight(pid, before) { const ws = weights(pid).filter(x => x.d <= before); return ws.length ? ws[ws.length - 1].w : (parseFloat(prof(pid).startWeight) || null); }
function renderDiary() {
  const pid = UI.logPid, p = prof(pid), t = diaryDate(), isToday = t === today(), r = dayRec(pid, t), fc = foodCount(pid, t);
  let h = topbar('Дневник', 'вес, еда, шаги и ваши отметки') + personSeg(pid, 'logPid');
  const days = []; for (let i = 6; i >= 0; i--) days.push(addDays(today(), -i));
  const dLabel = isToday ? 'Сегодня' : `${DOW_FULL[parseD(t).getDay()]}, ${fmtDLong(t)}`;
  h += `<div class="card"><div class="daypick">${days.map(d => {
    const rr = dayRec(pid, d), mk = (rr.weight ? '<i class="mk-w"></i>' : '') + (foodOk(pid, d) ? '<i class="mk-f"></i>' : '') + (dayStatus(pid, d) === 'done' ? '<i class="mk-t"></i>' : '');
    return `<button class="dp ${d === t ? 'on' : ''}" data-act="diaryPick" data-v="${d}" aria-label="${fmtDLong(d)}"><span class="dn">${DOW_SHORT[parseD(d).getDay()]}</span><b>${parseD(d).getDate()}</b><span class="mk">${mk}</span></button>`;
  }).join('')}</div>
    <div class="daynav"><button class="iconbtn" data-act="diaryDay" data-v="-1" aria-label="Предыдущий день">${ico('chevl')}</button><div class="dl"><b>${dLabel}</b>${t === p.start ? ' <span class="tag">день старта</span>' : ''}${isToday ? '' : '<br><button class="linkbtn" data-act="diaryToday">к сегодняшнему дню</button>'}</div><button class="iconbtn" data-act="diaryDay" data-v="1" ${isToday ? 'disabled' : ''} aria-label="Следующий день">${ico('chevr')}</button></div>
    <div class="tiny mklegend"><span><i class="mk-w"></i>вес</span><span><i class="mk-f"></i>бонус за еду</span><span><i class="mk-t"></i>тренировка</span><span>бонус дня <b>+${dayBonus(pid, t)}</b> ${helpBtn('bonus')}</span></div></div>`;

  /* вес */
  const tr = weightTrend(pid), ws = weights(pid).filter(x => daysBetween(x.d, t) <= 30 && x.d <= t), lw = lastWeight(pid, addDays(t, -1));
  const spark = ws.length >= 2 ? sparkline(ws.map(x => x.w), `var(--${pid})`) : '';
  h += `<div class="card"><div class="card-head"><h2>${hic('scale')}Вес</h2><span class="tiny">${t === p.start ? 'это и есть «вес на старте» в профиле' : 'утром, после туалета, до еды'}</span></div>
    <div class="bigin"><button class="iconbtn" data-act="wAdj" data-v="-0.1" aria-label="Минус 0,1 кг">${ico('minus')}</button><input type="text" inputmode="decimal" placeholder="${lw ? fmtNum(lw) : '—'}" value="${esc(r.weight ?? '')}" data-change="dayNum" data-k="weight" aria-label="Вес, кг"><button class="iconbtn" data-act="wAdj" data-v="0.1" aria-label="Плюс 0,1 кг">${ico('plus')}</button><span>кг</span></div>
    ${lw && !r.weight ? `<div class="tiny center">В поле — прошлый вес. Кнопки − и + запишут его с поправкой на 0,1.</div>` : ''}
    ${tr ? `<div class="small center">Среднее за 7 дней: <b>${fmtNum(tr.nowAvg)} кг</b>${tr.deltaWeek != null ? ` · за неделю ${fmtSigned(tr.deltaWeek)} кг` : ''}</div>` : '<div class="small center muted">Взвешивайтесь каждое утро — по среднему за неделю видно реальный тренд.</div>'}${spark}</div>`;

  /* активность */
  const sess = S.sessions.filter(s => s.pid === pid && s.date === t);
  h += `<div class="card"><h2>${hic('activity')}Активность</h2>
    <div class="field"><div><div class="lab">${ico('steps')}Шаги</div><div class="hint">от ${S.household.stepsGoal.toLocaleString('ru-RU')} → +1 очко</div></div><input type="number" inputmode="numeric" min="0" placeholder="—" value="${esc(r.steps ?? '')}" data-change="dayNum" data-k="steps" aria-label="Шаги"></div>
    <div class="chips" style="margin:-2px 0 6px">${[1000, 2000, 5000].map(v => `<button class="chip" data-act="stepsAdd" data-v="${v}">+${v.toLocaleString('ru-RU')}</button>`).join('')}</div>
    <div class="field"><div><div class="lab">${ico('tv')}Степпер под сериал</div><div class="hint">15 мин → +1, 30 мин → +2</div></div><div class="stepper-ctl"><button data-act="stepperAdd" data-v="-5" aria-label="Минус 5 минут">−</button><span class="v">${r.stepper || 0} мин</span><button data-act="stepperAdd" data-v="5" aria-label="Плюс 5 минут">+</button></div></div>
    <h3>${ico('dumbbell')}Тренировки и активности ${isToday ? 'сегодня' : 'в этот день'}</h3>
    ${sess.length ? sess.map(sessRowHtml).join('') : '<p class="small muted" style="margin:4px 0">Пока ничего.</p>'}
    <button class="btn ghost small block" data-act="manualWorkout" style="margin-top:6px">${ico('plus')} Тренировка или активность</button>
    ${diarySkipLine(pid, t)}
    <p class="tiny">Занимались по-своему или без приложения — запишите в блокнот: упражнения, сколько раз и минут, заметку. Всё попадёт в «Прогресс» и в отчёт для ИИ.</p></div>`;

  /* еда */
  const fr = foodRules(), fg = foodGoal();
  h += `<div class="card"><div class="card-head"><h2>${hic('utensils', 'good')}Еда ${helpBtn('food')}</h2><button class="linkbtn" data-act="foodEdit">${FOOD_EDIT ? 'готово' : 'изменить'}</button></div>
    ${FOOD_EDIT ? `<p class="small muted" style="margin-top:0">Правила общие для вас двоих. Бонус +1 — за ${fg} из ${fr.length}.</p>
      ${fr.map(f => `<div class="sessrow"><span>${emoIco(f.icon || '🍽', '', 'utensils')}${esc(f.name)}${f.hint ? `<br><span class="tiny">${esc(f.hint)}</span>` : ''}</span><button class="iconbtn sm" data-act="foodDel" data-id="${esc(f.id)}" aria-label="Убрать правило">${ico('trash')}</button></div>`).join('')}
      <div class="addrow"><input id="food-new" type="text" maxlength="50" placeholder="Своё правило, например «Ужин до 21:00»" aria-label="Новое правило"><button class="btn ghost small" data-act="foodAdd">Добавить</button></div>
      <div class="chips" style="margin-top:8px">${FOOD_IDEAS.filter(x => !fr.some(f => f.name === x.name)).map((x, i) => `<button class="chip" data-act="foodIdea" data-i="${FOOD_IDEAS.indexOf(x)}">${ico('plus')} ${esc(x.name)}</button>`).join('')}</div>
      ${S.household.foodRules ? '<button class="linkbtn" data-act="foodReset" style="margin-top:8px">вернуть 4 стандартных</button>' : ''}`
    : `<p class="small muted" style="margin:0 0 4px">Вечером отметь, что получилось сегодня. Калории не считаем. <b>${fc} из ${fr.length}</b> ${fc >= fg ? `· <span style="color:var(--good-ink)">${ico('checkc', 'in')} +1 очко</span>` : `· ${fg} из ${fr.length} = +1 очко`}</p>
      ${fr.map(f => toggleRow(`data-change="food" data-id="${esc(f.id)}"`, (r.food || {})[f.id], `${emoIco(f.icon || '🍽', '', 'utensils')}${esc(f.name)}`, esc(f.hint || ''))).join('')}
      <textarea rows="2" maxlength="300" placeholder="Что ел(а) — по желанию: «вечером чипсы с пивом», «весь день по плану»" data-change="foodNote" style="margin-top:8px" aria-label="Что ел(а) сегодня">${esc(r.foodNote || '')}</textarea>
      ${foodWeekBlock(t)}`}</div>`;

  /* свои отметки */
  const trs = S.household.trackers || [], tv = r.tr || {};
  const trIco = x => emoIco(x.icon || '📌', '', 'pin');
  h += `<div class="card"><div class="card-head"><h2>${hic('pin')}Свои отметки</h2>${trs.length ? `<button class="linkbtn" data-act="trkEdit">${TRK_EDIT ? 'готово' : 'изменить'}</button>` : ''}</div>
    ${trs.length ? trs.map(x => TRK_EDIT
      ? `<div class="sessrow"><span>${trIco(x)}${esc(x.name)}${x.type === 'num' ? ` <span class="tiny">(${esc(x.unit || '')}${x.goal ? ', цель ' + esc(x.goal) : ''})</span>` : ''}</span><button class="iconbtn sm" data-act="trkDel" data-id="${esc(x.id)}" aria-label="Удалить отметку">${ico('trash')}</button></div>`
      : x.type === 'num'
        ? `<div class="field"><div><div class="lab">${trIco(x)}${esc(x.name)}</div>${x.goal ? `<div class="hint">цель ${esc(x.goal)} ${esc(x.unit || '')}${tv[x.id] >= x.goal ? ` · <span style="color:var(--good-ink)">${ico('checkc', 'in')}</span>` : ''}</div>` : ''}</div><input type="text" inputmode="decimal" placeholder="—" value="${esc(tv[x.id] ?? '')}" data-change="trk" data-id="${esc(x.id)}" data-type="num" aria-label="${esc(x.name)}"></div>`
        : toggleRow(`data-change="trk" data-id="${esc(x.id)}"`, tv[x.id], `${trIco(x)}${esc(x.name)}`)).join('')
      : '<p class="small muted" style="margin-top:0">Отмечайте то, что важно именно вам: воду, сон, прогулки, витамины. Очков не дают — это для вас и для отчёта ИИ.</p>'}
    <button class="btn ghost small" data-act="trkAdd" style="margin-top:8px">${ico('plus')} Добавить свою отметку</button></div>`;

  /* настроение и заметка */
  h += `<div class="card"><h2>${hic('smile')}Как день</h2><div class="mood">${moodBtns('dayMood', r.mood)}</div>
    <textarea rows="2" placeholder="Заметка: как спали, что помешало, что получилось…" data-change="dayNote" style="margin-top:10px">${esc(r.note || '')}</textarea>
    ${toggleRow('data-change="pause"', r.pause, `${ico('thermo')}Больничный${isToday ? ' сегодня' : ''}`, 'Цепочка замрёт, джокеры не потратятся. Только если правда болеешь.')}</div>`;
  return h;
}
/* Еда за неделю словами — раз в неделю, на глаз, без калорий; уходит в отчёт для ИИ */
function foodWeekBlock(t) {
  const ws = weekStart(t), pid = UI.logPid, txt = ((S.foodWeek || {})[ws] || {})[pid] || '';
  return `<div class="fweek" id="fweek"><div class="lab">${ico('note')}Неделя словами <span class="tiny">${esc(weekLabel(t))} · ${esc(prof(pid).name)}</span></div>
    <div class="hint">Раз в неделю, на глаз: что ели, где сорвались, что получилось. Калории не нужны — ИИ разберёт и подскажет 1–2 замены.</div>
    <textarea rows="3" maxlength="800" data-change="foodWeek" data-ws="${ws}" placeholder="Например: дома в основном нормально; 2 вечера чипсы; в субботу пицца и пиво; сладкое почти каждый день после обеда" aria-label="Еда за неделю словами">${esc(txt)}</textarea></div>`;
}
function foodRulesEdit(fn) {
  const l = JSON.parse(JSON.stringify(foodRules()));
  fn(l);
  freezeFood();        // прошлые дни сохраняют бонус по старым правилам
  S.household.foodRules = l; S.household.updated = Date.now(); save(); render();
}
function sparkline(vals, col) {
  const W = 300, H = 46, mn = Math.min(...vals), mx = Math.max(...vals), sp = (mx - mn) || 1;
  const pts_ = vals.map((v, i) => `${(i / (vals.length - 1) * (W - 8) + 4).toFixed(1)},${(H - 6 - (v - mn) / sp * (H - 12)).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${pts_}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg><div class="tiny center">вес за последние 30 дней</div>`;
}
function openTrackerAdd() {
  openModal(`${mHead(`${hic('pin')}Своя отметка`)}
    <p class="small muted" style="margin-top:0">Быстро — из готовых:</p><div class="chips">${TRACKER_IDEAS.map((x, i) => `<button class="chip" data-act="trkIdea" data-i="${i}">${emoIco(x.icon, '', 'pin')} ${esc(x.name)}</button>`).join('')}</div>
    <h3>Или своя</h3><div class="card">
    <div class="field col"><label for="tk-name">Название</label><input id="tk-name" class="wide" type="text" maxlength="40" placeholder="Без сладкого"></div>
    <div class="field col"><div class="lab">Значок</div><div class="chips" id="tk-icons">${TRACKER_ICONS.map((ic, i) => `<button class="chip ico-chip ${i === 0 ? 'on' : ''}" data-act="tkIcon" data-v="${ic}" aria-label="Значок ${i + 1}">${emoIco(ic, '', 'pin')}</button>`).join('')}</div><input id="tk-icon" type="hidden" value="📌"></div>
    <div class="field col"><div class="lab">Как отмечать</div><div class="seg" id="tk-type" data-value="check"><button aria-pressed="true" data-act="segPick" data-group="tk-type" data-v="check">${ico('check')} Галочкой</button><button aria-pressed="false" data-act="segPick" data-group="tk-type" data-v="num">${ico('hash')} Числом</button></div></div>
    <div id="tk-num" style="display:none"><div class="field"><label for="tk-unit">Единица</label><input id="tk-unit" type="text" maxlength="10" placeholder="л, ч, раз"></div>
    <div class="field"><label for="tk-goal">Цель на день</label><input id="tk-goal" type="text" inputmode="decimal" placeholder="—"></div></div></div>
    <button class="btn block accent" data-act="trkSave">Добавить</button><p class="tiny">Отметки общие для вас двоих, а значения у каждого свои.</p>`);
}
function addTracker(x) { (S.household.trackers = S.household.trackers || []).push({ id: 't' + uid(), name: x.name, icon: x.icon || '📌', type: x.type === 'num' ? 'num' : 'check', unit: x.unit || '', goal: x.goal ?? null }); S.household.updated = Date.now(); save(); }
/* ---------- блокнот: свои тренировки ---------- */
function sessRowHtml(s) {
  const own = isOwn(s), mins = Math.round((s.dur || 0) / 60);
  const title = own ? `${ico('notebook')}${esc(s.custom || 'Своя тренировка')} · ${mins} мин` : `${ico('dumbbell')}${esc(KINDS[s.kind].name + (s.workout ? ' ' + s.workout : ''))}`;
  const sub = [own ? (s.kind === 'micro' ? 'без очков' : `= ${KINDS[s.kind].name}`) : s.kind === 'micro' ? `не засчитана — ${ico('note', 'in')} поправить, если сделали больше` : '', s.joint ? 'вдвоём' : '', s.manual && !own ? 'вручную' : '', s.edited ? 'поправлено' : ''].filter(Boolean).join(' · ');
  return `<div class="sess"><div class="sessrow"><button class="linkrow" data-act="sessOpen" data-id="${esc(s.id)}">${title}${sub ? ` <span class="tiny">${sub}</span>` : ''}</button><b>+${s.points}</b><button class="iconbtn sm" data-act="editSession" data-id="${esc(s.id)}" aria-label="Посмотреть и изменить запись">${ico('edit')}</button><button class="iconbtn sm" data-act="delSession" data-id="${esc(s.id)}" aria-label="Удалить запись">${ico('trash')}</button></div>
    ${own && s.items && s.items.length ? `<div class="sessitems">${s.items.map(x => `<span>${esc(ownItemText(x))}</span>`).join('')}</div>` : ''}${s.note ? `<div class="sessnote">${ico('note', 'in')} ${esc(s.note)}</div>` : ''}</div>`;
}
let MW_EDIT = null;
const mwRow = (x = {}) => `<div class="mwrow"><input class="mw-n" type="text" maxlength="50" list="mw-exl" placeholder="Упражнение" value="${esc(x.n || '')}" aria-label="Упражнение" data-change="mwName"><input class="mw-v" type="text" inputmode="decimal" placeholder="30" value="${esc(x.v ?? '')}" aria-label="Сколько"><select class="mw-u" aria-label="Единица">${OWN_UNITS.map(u => `<option ${u === (x.u || 'раз') ? 'selected' : ''}>${u}</option>`).join('')}</select><button class="iconbtn sm" data-act="mwDelRow" aria-label="Убрать упражнение">${ico('x')}</button></div>`;
function ownNameList() {
  const names = new Set(['Степпер']);
  for (const e of (S.household.ownEx || [])) if (e.verdict !== 'не стоит') names.add(e.name);   // сначала — словарь от ИИ
  for (const s of S.sessions) for (const x of (s.items || [])) names.add(x.n);
  for (const e of Object.values(EX)) names.add(e.name);
  return [...names].slice(0, 150);
}
function recentOwn(pid) {
  const seen = new Set(), out = [];
  for (const s of S.sessions.filter(x => x.pid === pid && isOwn(x) && x.items && x.items.length).sort((a, b) => (b.ts || 0) - (a.ts || 0))) {
    const k = s.items.map(x => x.n).join('|'); if (seen.has(k)) continue;
    seen.add(k); out.push(s); if (out.length >= 3) break;
  }
  return out;
}
/* Если минут не указали — прикидываем: минуты и секунды как есть, повтор ≈ 3 с, подход ≈ 1,5 мин */
const mwEstimate = items => Math.max(1, Math.ceil(items.reduce((a, x) => a + (x.v || 0) * ({ 'мин': 1, 'сек': 1 / 60, 'раз': 3 / 60, 'подх': 1.5, 'км': 10 }[x.u] || 0), 0)));
function mwItemsFromForm() { return cleanOwnItems($$('#mw-items .mwrow').map(r => ({ n: $('.mw-n', r).value, v: $('.mw-v', r).value, u: $('.mw-u', r).value }))); }
/* Окно «Записать тренировку»: кто → когда → что делали (кнопки упражнений) → минуты → сразу видно, как засчитается.
   Редкое — под «ещё»: название и описание словами, тренировка из приложения без таймера. */
const ACT_NAMES = ['Степпер', 'Прогулка', 'Бассейн', 'Йога', 'Велосипед', 'Бег', 'Растяжка'];   // активность — её имя и есть название записи
/* «Мои тренировки» (шаблоны) в окне записи: нажал — подставились упражнения, цифры и название */
function mwTplBox(cur) {
  const tpls = ownTplList(); if (!tpls.length) return '';
  const t = tpls.find(x => x.id === cur);
  return `<div class="lab" style="margin-top:14px">${ico('star', 'in')} Мои тренировки</div>
    <div class="chips tplchips">${tpls.map(x => `<button class="chip tpl${x.id === cur ? ' on' : ''}" data-act="mwTpl" data-id="${esc(x.id)}">${ico('star')} ${esc(x.name)}</button>`).join('')}</div>
    ${t ? `<div class="tiny tplline">Подставил «${esc(t.name)}» — поправь цифры, если было иначе. <button class="linkbtn" data-act="tplDel" data-id="${esc(t.id)}">Удалить шаблон</button></div>` : ''}`;
}
function mwKeepBox(cur, on) {
  const t = cur && ownTplList().find(x => x.id === cur);
  return t ? toggleRow('id="mw-keep"', on, `Обновить «${esc(t.name)}» этими цифрами`, 'кнопка на главной запомнит новый набор')
    : toggleRow('id="mw-keep"', on, `${ico('star', 'in')} Запомнить как мою тренировку`, 'появится на главной кнопкой — в следующий раз всё заполнится само');
}
function mwTplRefresh() {
  const b = $('#mw-tplbox'); if (b && !MW_EDIT) b.innerHTML = mwTplBox(MW_TPL);
  const k = $('#mw-keepbox'); if (k) k.innerHTML = mwKeepBox(MW_TPL, false);
}
let MW_TPL = null, MW_OPEN = null;
/* opts: noDraft — не подставлять черновик; keepDate / keepWho — день и «кто» заданы явно (важнее черновика) */
function openManualWorkout(editId, whoPre, datePre, opts = {}) {
  const ed = editId ? S.sessions.find(s => s.id === editId) : null;
  if (ed && !isOwn(ed)) { openSessionNote(ed); return; }
  const eid = ed ? ed.id : null, dr = opts.noDraft ? null : mwDraftGet(eid), tpls = ed ? [] : ownTplList();
  const okDate = x => /^\d{4}-\d{2}-\d{2}$/.test(x || '') && x <= today() && x >= addDays(today(), -180);
  const t = dr && !opts.keepDate && okDate(dr.date) ? dr.date : ed ? ed.date : (datePre || diaryDate());
  const pid0 = ed ? ed.pid : UI.logPid, mate = ed ? sessMate(ed) : null;
  const who0 = dr && !opts.keepWho && (dr.who === 'both' || PIDS.includes(dr.who)) ? dr.who : whoPre || pid0;
  const tpl0 = dr && dr.tpl && tpls.some(x => x.id === dr.tpl) ? dr.tpl : null;
  const tplKeys = new Set(tpls.map(x => x.items.map(i => i.n).join('|')));
  const rec = ed ? [] : recentOwn(pid0).filter(s => !tplKeys.has(s.items.map(i => i.n).join('|')));   // шаблон уже есть — «как в прошлый раз» не нужен
  const y = addDays(today(), -1), dsel = t === today() ? 'today' : t === y ? 'yday' : 'other';
  const named = ed && ed.custom && ed.custom !== 'Своя тренировка' && !(ed.items || []).some(x => x.n === ed.custom);
  const items0 = dr ? dr.items || [] : ed && ed.items && ed.items.length ? ed.items : [];
  const min0 = dr ? dr.min : ed ? Math.round((ed.dur || 0) / 60) || '' : '', name0 = dr ? dr.name : named ? ed.custom : '', note0 = dr ? dr.note : ed && ed.note || '';
  const drAt = dr ? new Date(dr.ts) : null, drWhen = drAt ? (Date.now() - dr.ts < 20 * 3600e3 ? 'от ' + drAt.toTimeString().slice(0, 5) : 'от ' + drAt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })) : '';
  openModal(`${mHead(ed ? `${hic('edit')}Своя тренировка` : `${hic('plus')}Записать тренировку`)}<div id="mw-form">
    ${dr ? `<div class="mwdraft">${ico('note', 'in')}<span>Вернул недописанное ${drWhen}</span><button class="linkbtn" data-act="mwDraftDrop">Начать заново</button></div>` : ''}
    ${ed ? `<p class="small muted" style="margin-top:0"><span class="who"><i class="dot ${pid0}"></i>${esc(prof(pid0).name)}</span>${mate ? ` и <span class="who"><i class="dot ${mate.pid}"></i>${esc(prof(mate.pid).name)}</span>` : ''} · сейчас: <b>${KINDS[ed.kind].name}</b>, +${ed.points}</p>`
      : `<div class="seg" id="mw-who" data-value="${who0}">${[['p1', prof('p1').name], ['p2', prof('p2').name], ['both', 'Вдвоём']].map(([k, n]) => `<button aria-pressed="${k === who0}" data-act="segPick" data-group="mw-who" data-v="${k}">${k === 'both' ? ico('users') : `<i class="dot ${k}"></i>`} ${esc(n)}</button>`).join('')}</div>`}
    <div class="seg" id="mw-dsel" style="margin-top:8px">${[['today', 'Сегодня'], ['yday', 'Вчера'], ['other', dsel === 'other' ? fmtD(t) : 'Другой день']].map(([k, n]) => `<button aria-pressed="${dsel === k}" data-act="mwDate" data-v="${k}">${n}</button>`).join('')}</div>
    <input id="mw-date" class="wide" type="date" value="${t}" min="${addDays(today(), -180)}" max="${today()}" aria-label="День тренировки" style="margin-top:8px;${dsel === 'other' ? '' : 'display:none'}">
    <div id="mw-tplbox">${ed ? '' : mwTplBox(tpl0)}</div>
    <div class="lab" style="margin-top:14px">Что делали <span class="tiny">нажми — добавится строка, впиши сколько</span></div>
    <div class="chips quickex" style="margin-top:6px">${QUICK_EX.map(x => `<button class="chip" data-act="mwQuick" data-n="${x.n}" data-u="${x.u}">${ico('plus')} ${x.n}</button>`).join('')}<button class="chip" data-act="mwAddRow">${ico('edit')} Своё</button></div>
    ${rec.length ? `<div class="chips" style="margin-top:6px">${rec.map(s => `<button class="chip ghostchip" data-act="mwRepeat" data-id="${esc(s.id)}">${ico('repeat')} Как ${fmtD(s.date)}: ${esc((s.items || []).slice(0, 2).map(x => x.n).join(', ') || s.custom || 'своя')}${(s.items || []).length > 2 ? '…' : ''}</button>`).join('')}</div>` : ''}
    <div id="mw-items">${items0.map(mwRow).join('')}</div>
    <div class="field"><div><label for="mw-min">Минут всего</label><div class="hint">не помните — посчитаю по списку</div></div><input id="mw-min" type="number" inputmode="numeric" min="1" max="600" placeholder="—" value="${esc(min0 ?? '')}"></div>
    <div class="mwprev" id="mw-prev" aria-live="polite"></div>
    <div id="mw-keepbox">${mwKeepBox(tpl0, !!(dr && dr.keep))}</div>
    <details class="mwmore" ${(ed && (ed.note || named)) || (dr && (dr.note || dr.name)) ? 'open' : ''}><summary>Название и описание словами</summary>
      <div class="field"><label for="mw-name">Название</label><input id="mw-name" type="text" maxlength="40" list="mw-acts" placeholder="Своя тренировка" value="${esc(name0 || '')}"></div>
      <datalist id="mw-acts">${ACT_NAMES.map(n => `<option value="${n}"></option>`).join('')}</datalist>
      <label class="lab" for="mw-note" style="display:block;margin-top:6px">Словами — что делали и как прошло</label>
      <textarea id="mw-note" rows="3" maxlength="600" placeholder="Например: 20 минут степпер, 30 подъёмов ноги с хлопком, 15 прыжков. Шея не болела.">${esc(note0 || '')}</textarea>
      <p class="tiny" style="margin-bottom:0">Можно и без списка: упражнения посчитаю по пунктам описания. Названия потом поправит ИИ и скажет, полезны ли они.</p></details>
    ${ed ? '' : `<details class="mwmore"><summary>Тренировка из приложения, но без таймера</summary><p class="tiny" style="margin:6px 0">Делали по памяти — запишу сразу, одним нажатием:</p><div class="levels">${['min', 'short', 'full'].map(k => `<button class="lvl" data-act="mwApp" data-k="${k}"><b>${KINDS[k].name}</b><span>~${KIND_MIN(k)} · ${pts(KINDS[k].points)}</span></button>`).join('')}</div></details>`}
    <datalist id="mw-exl">${ownNameList().map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist></div>
    ${mate ? toggleRow('id="mw-both"', true, 'У обоих — тренировались вместе', `${esc(prof(pid0).name)} и ${esc(prof(mate.pid).name)}: изменения и удаление — у обоих`) : ''}
    ${ed ? `<div class="btn-row" style="margin-top:10px"><button class="btn accent" data-act="manualSave">Сохранить</button><button class="btn danger" data-act="sessDel" data-id="${esc(ed.id)}">${ico('trash')} Удалить</button></div>` : '<button class="btn big block accent" data-act="manualSave" style="margin-top:10px">Записать</button>'}`);
  MW_EDIT = eid; MW_TPL = tpl0; MW_OPEN = { editId: eid, whoPre, datePre, opts }; MW_LIVE = true;   // после openModal: закрытие прошлого окна сохранило его черновик
  MW_INIT = dr ? null : mwCore(mwFormState());
  mwPreview(true);
  if (dr) mwDraftSave(true);      // окно снова открыто — если телефон выгрузит приложение, оно откроется само
}

/* ---------- черновик окна записи ----------
   Всё введённое лежит в телефоне, пока не нажали «Записать». Окно закрылось (свайп, «назад», тап мимо) —
   при следующем открытии вернётся; телефон выгрузил приложение посреди записи — окно откроется само.
   Два места: новая запись и правка (у правки — id записи). Старше 3 дней — забывается. */
const MW_DRAFT_KEY = STORE_KEY + ':mwdraft', MW_DRAFT_TTL = 3 * 86400e3;
let MW_LIVE = false, MW_INIT = null;
function mwDraftAll() { try { const o = JSON.parse(localStorage.getItem(MW_DRAFT_KEY) || 'null'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
function mwDraftPut(o) { try { if (o.new || o.edit) localStorage.setItem(MW_DRAFT_KEY, JSON.stringify({ new: o.new || null, edit: o.edit || null })); else localStorage.removeItem(MW_DRAFT_KEY); } catch (e) { /* хранилище недоступно */ } }
function mwDraftGet(editId) {
  const all = mwDraftAll(), d = editId ? all.edit : all.new;
  if (!d || typeof d !== 'object' || (editId && d.editId !== editId) || Date.now() - (d.ts || 0) > MW_DRAFT_TTL) return null;
  return { ...d, items: Array.isArray(d.items) ? d.items.filter(x => x && typeof x === 'object').slice(0, 20) : [] };
}
function mwFormState() {
  return {
    who: ($('#mw-who') || {}).dataset?.value || null, date: ($('#mw-date') || {}).value || null,
    items: $$('#mw-items .mwrow').map(r => ({ n: $('.mw-n', r).value, v: $('.mw-v', r).value, u: $('.mw-u', r).value })).filter(x => x.n.trim() || String(x.v).trim()),
    min: ($('#mw-min') || {}).value || '', name: ($('#mw-name') || {}).value || '', note: ($('#mw-note') || {}).value || '',
    tpl: MW_TPL || null, keep: !!($('#mw-keep') || {}).checked
  };
}
const mwCore = st => JSON.stringify([st.date, st.items, st.min, st.name, st.note]);
function mwDraftSave(open) {
  if (!MW_LIVE || !$('#mw-form')) return;
  const st = mwFormState(), all = mwDraftAll(), slot = MW_EDIT ? 'edit' : 'new';
  const worth = MW_EDIT ? mwCore(st) !== MW_INIT || st.keep          // правка: что-то поменяли
    : st.items.some(x => String(x.v).trim()) || st.items.length > 1 || +st.min > 0 || !!st.note.trim() || !!st.name.trim() || st.keep;   // новая: есть что терять
  all[slot] = worth ? { ...st, editId: MW_EDIT || null, open: !!open, ts: Date.now() } : null;
  mwDraftPut(all);
}
/* Записали, удалили или «Начать заново» — черновик больше не нужен (до closeModal: иначе закрытие сохранит его снова) */
function mwDraftClear() {
  if (!MW_LIVE) return;
  MW_LIVE = false;
  const all = mwDraftAll(); all[MW_EDIT ? 'edit' : 'new'] = null; mwDraftPut(all);
}
/* Окно записи закрывается (из closeModal) — введённое остаётся черновиком */
function mwDraftOnClose() { if (MW_LIVE && $('#mw-form')) mwDraftSave(false); MW_LIVE = false; }
/* При запуске: приложение закрылось посреди записи — открыть окно снова */
function mwDraftResume() {
  const all = mwDraftAll(), d = [all.new, all.edit].filter(x => x && x.open && Date.now() - (x.ts || 0) < MW_DRAFT_TTL).sort((a, b) => (b.ts || 0) - (a.ts || 0))[0];
  if (!d) return false;
  if (d.editId && !S.sessions.some(s => s.id === d.editId && isOwn(s))) { all.edit = null; mwDraftPut(all); return false; }
  openManualWorkout(d.editId || null, null, null);
  toast('📝 Вернул недописанную запись — допиши и нажми «Записать»', 4500);
  return true;
}
/* Живая подсказка «как засчитается» — пересчитывается при любом вводе в окне записи; заодно запоминает черновик */
function mwPreview(init) {
  if (!init) mwDraftSave(true);
  const box = $('#mw-prev'); if (!box) return;
  const items = mwItemsFromForm(), note = ($('#mw-note') || {}).value || '', m = parseInt(($('#mw-min') || {}).value, 10) || 0;
  if (!items.length && !m && !note.trim()) { box.innerHTML = `<span class="tiny">Отметь упражнения кнопками выше — или просто укажи минуты.</span>`; return; }
  const mins = m || (items.length ? mwEstimate(items) : 0), k = ownCredit(mins, items, note), n = items.length || Math.min(ownTextCount(note), 8);
  const next = k === 'min' ? 'до Короткой — от 12 мин и 3 упражнений' : k === 'short' ? 'до Полной — от 25 мин и 5 упражнений' : '';
  box.innerHTML = k === 'micro'
    ? `${ico('info', 'in')} Пока без очков: засчитывается от 4 минут.${!m && items.length ? ` <span class="tiny">По списку ≈${mins} мин — если было дольше, впиши минуты.</span>` : ''}`
    : `${ico('checkc', 'in')} Засчитается: <b>${KINDS[k].name}</b> · +${KINDS[k].points}<span class="tiny"> · ${m ? m + ' мин' : '≈' + mins + ' мин по списку'}${n ? `, упражнений: ${n}` : ''}${next ? ` · ${next}` : ''}</span>`;
}

/* ---------- «Вчера без тренировки»: забыли записать — или почему не занимались ---------- */
const skipLabel = r => (SKIP_REASONS.find(x => x.id === r) || { name: r }).name;
function yesterdayCard() {
  const y = addDays(today(), -1), who = PIDS.filter(id => ['joker', 'miss'].includes(dayStatus(id, y)) && !(dayRec(id, y).skip));
  if (!who.length) return '';
  const w = who.length > 1 ? 'both' : who[0];
  return `<div class="card ycard"><div class="card-head"><h2>${hic('calendar')}Вчера без тренировки</h2><span class="tiny">${who.map(id => `<i class="dot ${id}"></i>${esc(prof(id).name)}`).join(' ')}</span></div>
    <div class="btn-row"><button class="btn ghost" data-act="logDay" data-d="${y}" data-who="${w}">${ico('plus')} Забыли записать</button><button class="btn ghost" data-act="skipWhy" data-d="${y}" data-who="${w}">${ico('note')} Не занимались — почему?</button></div></div>`;
}
/* «Почему не занимались» — за сегодня, вчера или любой день до полугода назад (кто, когда, причина, подробности) */
let SKIP = null;
const SKIP_DAYS = 180;
function openSkipWhy(date, who, text) {
  const t = today(), y = addDays(t, -1);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || date > t || date < addDays(t, -SKIP_DAYS)) date = t;
  const pids = who === 'both' ? [...PIDS] : [who].filter(id => PIDS.includes(id));
  if (!pids.length) pids.push(...PIDS);
  const w = pids.length > 1 ? 'both' : pids[0], cur = (dayRec(pids[0], date).skip) || {};
  const dsel = date === t ? 'today' : date === y ? 'yday' : 'other';
  const done = PIDS.filter(id => dayStatus(id, date) === 'done');
  SKIP = { date, r: cur.r || null };
  openModal(`${mHead(`${hic('note')}Почему не занимались`)}<p class="small muted" style="margin-top:0">Без стыда: причина нужна, чтобы видеть закономерности, — её увидит и ИИ в разборе недели.</p>
    <div class="seg" id="sk-who" data-value="${w}">${[['p1', prof('p1').name], ['p2', prof('p2').name], ['both', 'Оба']].map(([k, n]) => `<button aria-pressed="${w === k}" data-act="segPick" data-group="sk-who" data-v="${k}">${esc(n)}</button>`).join('')}</div>
    <div class="seg" id="sk-dsel" style="margin-top:8px">${[['today', 'Сегодня'], ['yday', 'Вчера'], ['other', dsel === 'other' ? fmtD(date) : 'Другой день']].map(([k, n]) => `<button aria-pressed="${dsel === k}" data-act="skDate" data-v="${k}">${n}</button>`).join('')}</div>
    <input id="sk-date" class="wide" type="date" value="${date}" min="${addDays(t, -SKIP_DAYS)}" max="${t}" aria-label="День" data-change="skDate" style="margin-top:8px;${dsel === 'other' ? '' : 'display:none'}">
    ${done.length ? `<p class="tiny" style="margin-bottom:0">${ico('checkc', 'in')} ${done.map(id => esc(prof(id).name)).join(' и ')} в этот день ${done.length > 1 ? 'занимались' : 'занимал(ась)'} — ${done.length > 1 ? 'причина не нужна' : 'причина запишется только второму'}.</p>` : ''}
    <div class="optlist skipopts" id="sk-r" style="margin-top:10px">${SKIP_REASONS.map(x => `<button aria-pressed="${SKIP.r === x.id}" data-act="skipPick" data-v="${x.id}"><b>${ico(x.ic)}${x.name}</b>${x.hint ? `<small>${x.hint}</small>` : ''}</button>`).join('')}</div>
    <label class="lab" for="sk-t" style="display:block;margin-top:10px">Подробнее <span class="tiny">необязательно</span></label>
    <textarea id="sk-t" rows="2" maxlength="200" placeholder="Например: ребёнок не спал до полуночи">${esc(text != null ? text : cur.t || '')}</textarea>
    <button class="btn big block accent" data-act="skipSave" style="margin-top:10px">Сохранить</button>
    ${cur.r ? `<button class="linkbtn" data-act="skipClear" style="margin-top:12px">${ico('trash', 'in')} Убрать причину</button>` : ''}`);
}
/* Сменили день в окне — открыть его заново за этот день (кто и набранный текст сохраняются) */
function skipReopen(date) {
  const who = ($('#sk-who') || {}).dataset?.value || 'both', txt = ($('#sk-t') || {}).value;
  closeModal(true); openSkipWhy(date, who, txt);
}
/* Строка в Дневнике: тренировки не было — почему (за любой день) */
function diarySkipLine(pid, d) {
  const st = dayStatus(pid, d), sk = dayRec(pid, d).skip, isT = d === today();
  if (st === 'done' || st === 'before' || st === 'future') return '';
  if (sk) return `<div class="skipline">${ico(st === 'pause' ? 'thermo' : 'note')}<span>${isT ? 'Сегодня' : 'В этот день'} без тренировки: <b>${esc(skipLabel(sk.r))}</b>${sk.t ? ` — ${esc(sk.t)}` : ''}</span><button class="linkbtn" data-act="skipWhy" data-d="${d}" data-who="${pid}">изменить</button></div>`;
  return `<button class="btn ghost small block skipbtn" data-act="skipWhy" data-d="${d}" data-who="${pid}">${ico('note')} ${isT ? 'Сегодня не до тренировки — отметить почему' : 'Не занимались — отметить почему'}</button>`;
}
const SESS_KINDS = ['micro', 'min', 'short', 'full'];
/* Вторая запись той же тренировки вдвоём (у партнёра) */
const sessMate = s => s && s.joint && s.group ? S.sessions.find(x => x !== s && x.group === s.group && x.date === s.date && x.pid !== s.pid) || null : null;
const MOOD_WORDS = ['', 'плохо', 'так себе', 'нормально', 'хорошо', 'отлично'];
/* Карточка тренировки из приложения: что было, сколько очков и за что; поправить дату, минуты, зачёт, заметку; удалить */
function openSessionNote(s) {
  MW_EDIT = s.id;
  const mate = sessMate(s), b = s.bonus || {}, mins = Math.round((s.dur || 0) / 60);
  const kinds = SESS_KINDS.concat(s.kind === 'neck' ? ['neck'] : []), canKind = kinds.includes(s.kind);
  const parts = [`${KINDS[s.kind].points} за «${KINDS[s.kind].name}»`]; if (b.comeback) parts.push(`+${b.comeback} за возвращение`); if (b.joint) parts.push('+1 вдвоём');
  const info = [s.workout ? `программа ${esc(s.workout)}` : '', s.tempo ? `темп «${esc(s.tempo)}»` : '', s.manual ? 'записано вручную' : 'с тренером, под таймер', s.edited ? 'поправлено' : ''].filter(Boolean).join(' · ');
  const fbList = v => Object.entries(s.fb || {}).filter(([, x]) => x === v).map(([ex]) => EX[ex] ? EX[ex].name : ex);
  const easy = fbList(1), hard = fbList(-1);
  const mood = [s.moodBefore ? `до — ${MOOD_WORDS[s.moodBefore] || s.moodBefore}` : '', s.moodAfter ? `после — ${MOOD_WORDS[s.moodAfter] || s.moodAfter}` : ''].filter(Boolean).join(', ');
  openModal(`${mHead(`${hic('dumbbell')}${esc(sessTitle(s))}`)}
    <p class="small" style="margin-top:0"><span class="who"><i class="dot ${s.pid}"></i>${esc(prof(s.pid).name)}</span>${mate ? ` и <span class="who"><i class="dot ${mate.pid}"></i>${esc(prof(mate.pid).name)}</span>` : ''} · ${s.date === today() ? 'сегодня' : fmtDLong(s.date)} · <b>+${s.points}</b> <span class="tiny">(${parts.join(', ')})</span></p>
    <p class="tiny" style="margin-top:-4px">${info}${mood ? ` · настроение: ${mood}` : ''}</p>
    ${easy.length || hard.length ? `<p class="tiny">${easy.length ? `Легко: ${easy.map(esc).join(', ')}. ` : ''}${hard.length ? `Тяжело: ${hard.map(esc).join(', ')}.` : ''}</p>` : ''}
    <div class="field"><label for="sn-date">Когда</label><input id="sn-date" type="date" value="${s.date}" min="${addDays(today(), -180)}" max="${today()}"></div>
    <div class="field"><label for="sn-min">Минут</label><input id="sn-min" type="number" inputmode="numeric" min="0" max="600" value="${mins || ''}" placeholder="—"></div>
    ${canKind ? `<div class="lab">Засчитано как</div><div class="chips" id="sn-kind" data-value="${s.kind}" style="margin:6px 0 4px">${kinds.map(k => `<button class="chip ${s.kind === k ? 'on' : ''}" data-act="snKind" data-v="${k}">${KINDS[k].name} · ${KINDS[k].points}</button>`).join('')}</div>
      <p class="tiny" style="margin-top:0">Таймер мог отстать (гас экран, сворачивали) — поправь честно. Цепочка и очки пересчитаются.</p>` : ''}
    <label class="lab" for="sn-note">Заметка</label><textarea id="sn-note" rows="3" maxlength="600" placeholder="Что делали по-своему, что было тяжело, что заменили…">${esc(s.note || '')}</textarea>
    ${mate ? toggleRow('id="sn-both"', true, `У обоих — тренировались вместе`, `${esc(prof(s.pid).name)} и ${esc(prof(mate.pid).name)}: дата, минуты, зачёт и удаление поменяются у обоих`) : ''}
    <div class="btn-row" style="margin-top:10px"><button class="btn accent" data-act="sessNoteSave">Сохранить</button><button class="btn danger" data-act="sessDel" data-id="${esc(s.id)}">${ico('trash')} Удалить</button></div>`);
}
/* Перенести запись на другой день: очки «возвращения» пересчитаются, минуты степпера переедут в дневнике */
function moveSession(s, date) {
  if (!s || !date || s.date === date) return false;
  const old = s.date;
  if (s.stepperMin) { setDay(s.pid, old, { stepper: Math.max(0, (dayRec(s.pid, old).stepper || 0) - s.stepperMin) || null }); setDay(s.pid, date, { stepper: (dayRec(s.pid, date).stepper || 0) + s.stepperMin }); }
  s.date = date; s.edited = Date.now(); memo = null;
  for (const d of [addDays(old, -1), old, addDays(date, -1), date]) recheckComeback(s.pid, d);
  return true;
}
/* Поменять, как засчитана тренировка (честная правка, если таймер отстал) */
function setSessionKind(s, k) {
  if (!s || !KINDS[k] || s.kind === k) return false;
  const b = s.bonus || {};
  s.kind = k; s.points = KINDS[k].points + (RANK[k] ? (b.comeback || 0) + (b.joint || (s.joint ? 1 : 0)) : 0);
  if (RANK[k] && s.joint && !b.joint) s.bonus = { ...b, joint: 1 };
  s.edited = Date.now(); memo = null;
  recheckComeback(s.pid, addDays(s.date, -1)); recheckComeback(s.pid, s.date);     // свой бонус и бонус следующего дня
  return true;
}

/* ============================ сравнение пары ============================ */
function pctWeight(pid, from) {
  const ws = weights(pid); if (ws.length < 2) return null;
  const first = ws[0].d, base = from < first ? first : from;
  const a = avg7(from < first ? addDays(first, 6) : from, ws), b = avg7(ws[ws.length - 1].d, ws);
  if (a == null || b == null || daysBetween(base, ws[ws.length - 1].d) < 3) return null;
  return { pct: (b - a) / a * 100, kg: b - a };
}
function pctMeasure(pid, key, from) {
  const ms = measuresOf(pid).filter(m => m[key] != null); if (ms.length < 2) return null;
  const base = ms.filter(m => m.date <= from).slice(-1)[0] || ms[0], last = ms[ms.length - 1];
  if (base === last) return null;
  return { pct: (last[key] - base[key]) / base[key] * 100, abs: last[key] - base[key] };
}
function pointsBetween(pid, a, b) {
  let p = 0;
  for (const s of S.sessions) if (s.pid === pid && s.date >= a && s.date <= b) p += s.points || 0;
  for (let d = a; d <= b; d = addDays(d, 1)) p += dayBonus(pid, d);
  return p;
}
function doneDaysBetween(pid, a, b) { let n = 0; for (let d = a; d <= b; d = addDays(d, 1)) if (dayStatus(pid, d) === 'done') n++; return n; }
function compareCard() {
  const per = UI.cmp || 'week', t = today();
  const from = per === 'week' ? addDays(t, -7) : per === 'month' ? addDays(t, -30) : PIDS.map(id => prof(id).start).sort()[0];
  const from1 = per === 'week' ? addDays(t, -6) : per === 'month' ? addDays(t, -29) : from;      // счётчики: ровно 7 / 30 дней, включая сегодня
  const name = id => `<b>${esc(prof(id).name)}</b>`;
  const pct = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), 1) + '%';
  const lossRow = (title, a, b, hint) => {
    const va = a ? a.pct : null, vb = b ? b.pct : null;
    if (va == null && vb == null) return `<div class="cmprow"><div class="ct">${title}</div><div class="tiny muted">${hint}</div></div>`;
    const mx = Math.max(Math.abs(va || 0), Math.abs(vb || 0), 0.1);
    const bar = (id, v) => `<div class="cbar"><span class="cn"><i class="dot ${id}"></i>${esc(prof(id).name)}</span><span class="ctrack"><i style="width:${v == null ? 0 : Math.abs(v) / mx * 100}%;background:${v != null && v > 0 ? 'var(--ink-3)' : `var(--${id})`}"></i></span><b>${v == null ? '—' : pct(v) + (v > 0 ? ' (набор)' : '')}</b></div>`;
    let verdict = '';
    if (va != null && vb != null) {
      /* «вровень», если после округления до 0,1% цифры одинаковые — иначе выходит «впереди: −0,7% против −0,7%» */
      if (va <= 0 && vb <= 0) verdict = pct(va) === pct(vb) ? 'Идёте вровень' : `${name(va < vb ? 'p1' : 'p2')} впереди: ${pct(Math.min(va, vb))} против ${pct(Math.max(va, vb))}`;
      else if (va > 0 && vb > 0) verdict = 'Пока у обоих небольшой набор — смотрите на талию и силу, а первые недели это часто вода.';
      else { const good = va <= 0 ? 'p1' : 'p2'; verdict = `${name(good)} уже минус, у ${name(otherPid(good))} пока ${pct(good === 'p1' ? vb : va)}`; }
    }
    return `<div class="cmprow"><div class="ct">${title}</div>${bar('p1', va)}${bar('p2', vb)}${verdict ? `<div class="small">${verdict}</div>` : ''}</div>`;
  };
  const cnt = (title, va, vb, one, few, many) => {
    const mx = Math.max(va, vb, 1);
    const bar = (id, v) => `<div class="cbar"><span class="cn"><i class="dot ${id}"></i>${esc(prof(id).name)}</span><span class="ctrack"><i style="width:${v / mx * 100}%;background:var(--${id})"></i></span><b>${v}</b></div>`;
    const d = Math.abs(va - vb), verdict = d === 0 ? 'Поровну' : `${name(va > vb ? 'p1' : 'p2')} впереди на ${d} ${plural(d, one, few, many)}`;
    return `<div class="cmprow"><div class="ct">${title}</div>${bar('p1', va)}${bar('p2', vb)}<div class="small">${verdict}</div></div>`;
  };
  const wa = pctWeight('p1', from), wb = pctWeight('p2', from);
  const team = (wa ? wa.kg : 0) + (wb ? wb.kg : 0);
  return `<div class="card"><div class="card-head"><h2>${hic('users')}Мы вдвоём ${helpBtn('compare')}</h2></div>
    <div class="seg">${[['week', 'Неделя'], ['month', 'Месяц'], ['all', 'С начала']].map(([k, n]) => `<button aria-pressed="${per === k}" data-act="cmp" data-v="${k}">${n}</button>`).join('')}</div>
    ${lossRow(`${ico('scale')}<span>Вес: на сколько % похудели (среднее за 7 дней)</span>`, wa, wb, 'Мало взвешиваний за период — нужно хотя бы 3–4 утра.')}
    ${lossRow(`${ico('ruler')}<span>Талия: на сколько % уменьшилась</span>`, pctMeasure('p1', 'waist', from), pctMeasure('p2', 'waist', from), 'Нужно минимум 2 замера талии.')}
    ${cnt(`${ico('dumbbell')}<span>Дней с тренировкой</span>`, doneDaysBetween('p1', from1, t), doneDaysBetween('p2', from1, t), 'день', 'дня', 'дней')}
    ${cnt(`${ico('star')}<span>Очки</span>`, pointsBetween('p1', from1, t), pointsBetween('p2', from1, t), 'очко', 'очка', 'очков')}
    ${(wa || wb) ? `<div class="note good" style="margin-bottom:0"><span class="ic">${ico('users')}</span><div>Командный результат по весу: <b>${fmtSigned(team, 1)} кг</b> на двоих.</div></div>` : ''}</div>`;
}

/* ============================ Ещё: меню и разделы ============================ */
const MORE_MENU = [
  ['profiles', 'user', 'Профили', 'имена, рост, вес на старте и цель, «зачем»', '#3f86f0'],
  ['contract', 'signature', 'Договор и фанты', 'правила вдвоём', '#8b6cf6'],
  ['rewards', 'gift', 'Награды и копилка', 'очки → призы, деньги на море', '#f2763a'],
  ['course', 'cap', 'Курс «Ленивый старт»', 'уроки по минуте в день', '#16a394'],
  ['ref', 'bookopen', 'Как это работает', 'словарик, правила, методика', '#3a9e63'],
  ['place', 'mat', 'Место для тренировок', 'договорённости, список меняется под вас', '#d9952a'],
  ['rem', 'bell', 'Напоминания', 'уведомления на телефон, календарь', '#e5484d'],
  ['install', 'phone', 'На главный экран', 'iPhone и Android', '#5f6b82'],
  ['account', 'lock', 'Аккаунт', 'вход, партнёр, приглашения друзей', '#2f9e8f'],
  ['data', 'sparkle', 'Данные и ИИ', 'сервер, разбор с ИИ, копия данных', '#6a4ff0'],
  ['settings', 'sliders', 'Настройки', 'цель-дедлайн, звук, тема, джокеры, сброс', '#707a8e']
];
const MORE_GROUPS = [['Мы вдвоём', ['profiles', 'contract', 'rewards']], ['Учиться', ['course', 'ref', 'place']], ['Телефон', ['rem', 'install']], ['Данные и настройки', ['account', 'data', 'settings']]];
const menuTxt = m => m[0] === 'rewards' && !jarOn() ? ['Награды', 'очки → призы'] : [m[2], m[3]];
function renderMore() {
  const sub = UI.moreSub, item = MORE_MENU.find(m => m[0] === sub);
  if (!item) {
    const row = id => { const m = MORE_MENU.find(x => x[0] === id), [, ic, , , tint] = m, [t, d] = menuTxt(m); return `<button class="menuitem" data-act="moreSub" data-v="${id}"><span class="mi" style="--tc:${tint}">${ico(ic)}</span><span class="mt"><b>${t}</b><small>${d}</small></span><span class="ma">${ico('chevr')}</span></button>`; };
    const shown = id => id !== 'account' || cloudApp();       // аккаунт — только в версии с сервером
    return topbar('Ещё', 'настройки, курс, награды') + MORE_GROUPS.map(([g, ids]) => `<div class="section-title">${g}</div><div class="menu">${ids.filter(shown).map(row).join('')}</div>`).join('')
      + `<p class="tiny center" style="margin-top:16px">Ленивый тренер v${APP_VERSION}${DEMO ? ' · демо-режим' : ''}</p>`;
  }
  let h = `<div class="topbar"><button class="iconbtn" data-act="moreBack" aria-label="Назад к меню">${ico('chevl')}</button><div class="grow"><h1>${menuTxt(item)[0]}</h1><div class="sub">${menuTxt(item)[1]}</div></div></div>`;
  switch (sub) {
    case 'profiles': h += PIDS.map(profileCard).join(''); break;
    case 'course': h += lessonsView(); break;
    case 'ref': h += glossaryCard() + techBasicsCard() + guideBody(); break;
    case 'place': h += `<p class="small" style="margin-top:0"><b>Что это.</b> Не уборка и не покупки, а несколько договорённостей, которые сокращают путь от «надо бы» до «начали». Отметьте, что уже сделали. Пункт не подходит — поменяйте или удалите.</p><div class="card" id="envBox">${envBody()}</div>`; break;
    case 'rewards': h += jarCard() + rewardsCard(); break;
    case 'contract': h += forfeitCard() + contractCard(); break;
    case 'rem': h += remindersCard(); break;
    case 'account': h += accountCard(); break;
    case 'data': h += dataCard(); break;
    case 'settings': h += deadlineCard() + appearanceCard() + settingsCard(); break;
    case 'install': h += installCard(); break;
  }
  return h;
}
function glossaryCard() {
  return `<div class="card"><h2>${hic('bookopen')}Словарик</h2>${['overview', 'levels', 'jokers', 'forfeit', 'streak', 'points', 'bonus', 'food', 'challenge', 'plan', 'rank', 'compare'].map(k => `<button class="menuitem slim" data-act="help" data-topic="${k}"><span class="mt"><b>${icoTitle(HELP[k]().t)}</b></span><span class="ma">${ico('chevr')}</span></button>`).join('')}</div>`;
}
/* ============================ аккаунт (версия с сервером) ============================
   Вход, партнёр (общий дневник), приглашения друзей, смена пароля, выход, удаление. Сервер — deploy/function/auth.js. */
const ACCT = { me: null, err: null, checked: false, busy: false, link: null };
async function acctApi(body) {
  const r = await fetch('api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin', cache: 'no-store' });
  let j = null; try { j = await r.json(); } catch (e) { /* не JSON */ }
  if (r.status === 401) throw new Error('Вход истёк — открой приложение заново и войди');
  if (!r.ok) throw new Error((j && j.message) || 'Сервер ответил ' + r.status);
  return j || {};
}
async function acctRefresh(force) {
  if ((ACCT.checked && !force) || !cloudApp()) return;
  ACCT.checked = true;
  try { ACCT.me = await acctApi({ op: 'me' }); ACCT.err = null; } catch (e) { ACCT.err = e.message || String(e); }
  const b = $('#acctBox'); if (b) b.innerHTML = acctInner();
}
function accountCard() {
  if (!cloudApp()) return `<div class="card"><h2>${hic('lock')}Аккаунт</h2><p class="small muted" style="margin:0">Аккаунты — в версии с сервером. ${DEMO ? 'В демо их нет.' : 'Сейчас данные хранятся только в этом браузере.'}</p></div>`;
  setTimeout(() => acctRefresh(), 0);
  return `<div class="card" id="acctBox">${acctInner()}</div>`;
}
function acctLinkBox() {
  const L = ACCT.link; if (!L) return '';
  const until = new Date(L.exp).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  return `<div class="invlink"><div class="tiny">${L.kind === 'partner' ? 'Ссылка для партнёра' : 'Ссылка для друга'} — одноразовая, действует до ${until}</div>
    <input class="wide" id="acct-link" type="text" readonly value="${esc(L.url)}" aria-label="Ссылка-приглашение">
    <div class="btn-row"><button class="btn ghost small" data-act="acctCopy">${ico('copy')} Скопировать</button>${navigator.share ? `<button class="btn ghost small" data-act="acctShare">${ico('share')} Отправить</button>` : ''}</div></div>`;
}
function acctInner() {
  const m = ACCT.me, head = `<h2>${hic('lock')}Аккаунт</h2>`;
  if (!m) return head + `<p class="small muted" style="margin:0">${ACCT.err ? esc(ACCT.err) : 'Загружаю…'}</p>${ACCT.err ? `<button class="btn ghost small" data-act="acctReload" style="margin-top:8px">${ico('refresh')} Повторить</button>` : ''}`;
  const others = m.members.filter(x => x !== m.login);
  let h = head + `<p class="small" style="margin-top:0">Вход: <b>${esc(m.login)}</b>${others.length ? ` · общий дневник с <b>${others.map(esc).join(', ')}</b>` : m.legacy ? ' · один вход на двоих' : ''}</p>`;
  if (m.canPartner) h += `<div class="acctrow"><div class="lab">${ico('users')} Партнёр</div><p class="small muted">${m.legacy
    ? 'Сейчас вы входите под одним логином — так можно и дальше. А можно дать партнёру свой логин и пароль: данные останутся общими.'
    : 'Позови партнёра — у вас будет общий дневник: записи, очки и сравнение на обоих телефонах.'}</p>
    <button class="btn ghost small" data-act="acctInvite" data-k="partner" ${ACCT.busy ? 'disabled' : ''}>${ico('plus')} Позвать партнёра</button></div>`;
  if (m.canFriends) h += `<div class="acctrow"><div class="lab">${ico('gift')} Друзья</div><p class="small muted">Ссылка для тех, кто хочет свой дневник — для себя или для пары.${m.mode === 'open' ? ' Регистрация открыта: можно дать и просто адрес приложения.' : ''}</p>
    <button class="btn ghost small" data-act="acctInvite" data-k="friend" ${ACCT.busy ? 'disabled' : ''}>${ico('plus')} Пригласить друзей</button></div>`;
  h += acctLinkBox();
  h += `<div class="btn-row" style="margin-top:14px"><button class="btn ghost small" data-act="acctPass">${ico('lock')} Сменить пароль</button><button class="btn ghost small" data-act="acctLogout">Выйти</button></div>
    <p class="tiny" style="margin-bottom:0"><a href="privacy" target="_blank" rel="noopener">Как хранятся данные</a> · <button class="linkbtn" data-act="acctDelete">Удалить аккаунт</button></p>`;
  return h;
}
function acctRedraw() { const b = $('#acctBox'); if (b) b.innerHTML = acctInner(); }
/* Выйти: сначала отправить несохранённое, потом стереть данные этого аккаунта в телефоне и отписать телефон от напоминаний */
async function acctLeave(to) {
  try {
    if (typeof pushEnv === 'function' && pushEnv().ok && 'serviceWorker' in navigator) {
      const sub = await Promise.race([pushSub(), new Promise(r => setTimeout(() => r(null), 2500))]).catch(() => null);
      if (sub) { await pushApi({ op: 'unsub', endpoint: sub.endpoint }).catch(() => null); await sub.unsubscribe().catch(() => null); }
    }
  } catch (e) { /* не страшно */ }
  localWipe();
  location.href = to;
}
Object.assign(A, {
  acctReload: () => { ACCT.checked = false; ACCT.err = null; acctRedraw(); acctRefresh(true); },
  acctInvite: async d => {
    if (ACCT.busy) return;
    ACCT.busy = true; acctRedraw();
    try { const r = await acctApi({ op: 'invite', kind: d.k }); ACCT.link = { url: new URL(r.url, location.href).href, kind: r.kind, exp: r.exp }; }
    catch (e) { toast(e.message || String(e), 4500); }
    ACCT.busy = false; acctRedraw();
  },
  acctCopy: async () => { if (!ACCT.link) return; toast(await copyText(ACCT.link.url) ? '📋 Ссылка скопирована — отправь её в мессенджере' : 'Не скопировалось — выдели ссылку и скопируй вручную', 3500); },
  acctShare: async () => {
    const L = ACCT.link; if (!L || !navigator.share) return;
    try { await navigator.share({ title: 'Ленивый тренер', text: L.kind === 'partner' ? 'Давай тренироваться вместе — общий дневник в Ленивом тренере' : 'Попробуй Ленивого тренера — тренировки дома без героизма', url: L.url }); } catch (e) { /* отменили */ }
  },
  acctPass: () => openModal(`${mHead(`${hic('lock')}Сменить пароль`)}
    <div class="field col"><label for="ap-old">Текущий пароль</label><input id="ap-old" class="wide" type="password" autocomplete="current-password"></div>
    <div class="field col"><label for="ap-new">Новый пароль</label><input id="ap-new" class="wide" type="password" autocomplete="new-password" minlength="8"><div class="hint">не короче 8 знаков</div></div>
    <div class="field col"><label for="ap-new2">Новый пароль ещё раз</label><input id="ap-new2" class="wide" type="password" autocomplete="new-password"></div>
    <button class="btn block accent" data-act="acctPassSave">Сменить</button>
    <p class="tiny">На других телефонах с этим логином нужно будет войти заново — с новым паролем.</p>`),
  acctPassSave: async () => {
    const o = $('#ap-old').value, n = $('#ap-new').value, n2 = $('#ap-new2').value;
    if (n.length < 8) { toast('Новый пароль — не короче 8 знаков'); return; }
    if (n !== n2) { toast('Новые пароли не совпадают'); return; }
    try { await acctApi({ op: 'password', old: o, new: n }); closeModal(); toast('🔒 Пароль сменён', 3500); }
    catch (e) { toast(e.message || String(e), 4000); }
  },
  acctLogout: async () => {
    if (!confirm('Выйти из аккаунта на этом телефоне? Данные останутся на сервере — войдёшь снова, и всё вернётся.')) return;
    await syncNow();
    const left = SYNC.status === 'ok' ? 0 : syncDiff().length;
    if (left && !confirm(`Нет связи с сервером: изменений, которые ещё не ушли, — ${left}. При выходе они пропадут. Всё равно выйти?`)) return;
    await acctLeave('logout');
  },
  acctDelete: () => {
    const m = ACCT.me || { members: [] }, others = m.members.filter(x => x !== m.login);
    openModal(`${mHead(`${hic('trash', 'bad')}Удалить аккаунт`)}
      ${others.length
        ? `<p class="small" style="margin-top:0">Удалится твой вход <b>${esc(m.login)}</b>. Общий дневник останется у <b>${others.map(esc).join(', ')}</b> — со всеми записями, и твоими тоже.</p>`
        : `<p class="small" style="margin-top:0"><b>Удалятся все данные с сервера</b>: тренировки, вес, дневник, настройки${m.legacy ? ' — у вас обоих: вы входите под одним логином' : ''}. Вернуть их будет нельзя.</p>
          <button class="btn ghost small" data-act="exportJson">${ico('download')} Сначала сохранить копию</button>`}
      <div class="field col" style="margin-top:12px"><label for="ad-pw">Пароль — для подтверждения</label><input id="ad-pw" class="wide" type="password" autocomplete="current-password"></div>
      <button class="btn block danger" data-act="acctDeleteGo">Удалить навсегда</button>`);
  },
  acctDeleteGo: async () => {
    const pw = $('#ad-pw').value; if (!pw) { toast('Введи пароль'); return; }
    if (!confirm('Точно удалить? Это нельзя отменить.')) return;
    try { await acctApi({ op: 'delete', password: pw }); } catch (e) { toast(e.message || String(e), 4000); return; }
    closeModal(true); toast('Аккаунт удалён', 2500);
    setTimeout(() => acctLeave('./'), 600);
  }
});

/* ============================ фанты ============================ */
const forfeitList = () => { const l = (S.household.forfeits || []).filter(Boolean); return l.length ? l : FORFEIT_IDEAS.slice(0, 4); };
function forfeitEditor() {
  const list = S.household.forfeits || [], ideas = FORFEIT_IDEAS.filter(x => !list.includes(x));
  return `<div class="ff-box">${list.length ? list.map((f, i) => `<div class="sessrow"><span>${ico('dice')}${esc(f)}</span><button class="iconbtn sm" data-act="ffDel" data-i="${i}" aria-label="Убрать фант «${esc(f)}»">${ico('trash')}</button></div>`).join('') : '<p class="small muted">Список пуст — добавьте хотя бы один фант.</p>'}
    <div class="addrow"><input id="ff-new" type="text" maxlength="60" placeholder="Свой фант, например «массаж ног»" aria-label="Новый фант"><button class="btn ghost small" data-act="ffAdd">Добавить</button></div>
    ${ideas.length ? `<div class="tiny" style="margin:10px 0 4px">Идеи — нажмите, чтобы добавить:</div><div class="chips">${ideas.map(x => `<button class="chip" data-act="ffIdea" data-v="${esc(x)}">${ico('plus')} ${esc(x)}</button>`).join('')}</div>` : ''}</div>`;
}
function refreshFF() { S.household.updated = Date.now(); save(); $$('.ff-box').forEach(b => { b.outerHTML = forfeitEditor(); }); }
function forfeitCard() {
  return `<div class="card"><h2>${hic('dice')}Фанты ${helpBtn('forfeit')}</h2><p class="small muted" style="margin-top:0">Кто пропустил 2 дня подряд — выполняет фант для партнёра. Партнёр выбирает из этого списка или тянет наугад.</p>${forfeitEditor()}</div>`;
}
let FF_PICK = null;
function openForfeitPick(pid, start) {
  const p = prof(pid), partner = prof(PIDS.find(x => x !== pid));
  FF_PICK = { pid, start };
  openModal(`${mHead(`${hic('dice')}Фант`)}<p style="margin-top:0"><b>${esc(p.name)}</b>: два дня подряд без тренировки. <b>${esc(partner.name)}</b>, выбирай фант — или пусть решит случай.</p>
    <div class="optlist">${forfeitList().map((f, i) => `<button data-act="forfeitChoose" data-i="${i}"><b>${esc(f)}</b></button>`).join('')}</div>
    <button class="btn accent block" data-act="forfeitRandom" style="margin-top:10px">${ico('dice')} Наугад</button>
    <p class="tiny">Это игра, а не наказание. После фанта — начинаем заново, с Минимума. Список меняется в «Ещё → Договор и фанты».</p>`);
}
function rollForfeit() {
  const list = forfeitList(), fin = Math.floor(Math.random() * list.length);
  openModal(`${mHead(`${hic('dice')}Наугад`)}<div class="ffroll" id="ffRoll" aria-live="polite">${ico('dice')}</div>
    <div id="ffAfter" style="visibility:hidden"><div class="btn-row"><button class="btn accent" data-act="forfeitChoose" data-i="${fin}">Принято</button><button class="btn ghost" data-act="forfeitRandom">Ещё раз</button></div></div>`);
  const el = $('#ffRoll'); let k = 0;
  const tick = () => {
    if (!el || !el.isConnected) return;
    if (k < 12) { el.textContent = list[(fin + k + 1) % list.length]; k++; setTimeout(tick, 60 + k * 14); }
    else { el.textContent = list[fin]; el.classList.add('done'); const a = $('#ffAfter'); if (a) a.style.visibility = ''; }
  };
  tick();
}
function appearanceCard() {
  const sm = soundMode();
  return `<div class="card"><h2>${hic('contrast')}Вид и звук</h2>
    <div class="field col"><div class="lab">Тема</div><div class="seg">${[['auto', 'contrast', 'Как в телефоне'], ['light', 'sun', 'Светлая'], ['dark', 'moon', 'Тёмная']].map(([k, ic, n]) => `<button aria-pressed="${UI.theme === k}" data-act="setTheme" data-v="${k}">${ico(ic)} ${n}</button>`).join('')}</div></div>
    <div class="field col"><div class="lab">Звук в тренировке</div><div class="seg">${SOUND_MODES.map(m => `<button aria-pressed="${sm === m.id}" data-act="setSound" data-v="${m.id}">${soundLabel(m)}</button>`).join('')}</div><div class="hint">«Тихо» — только вибрация и экран, когда ребёнок спит. После 20:00 сигналы и так тише.</div></div></div>`;
}
function profileCard(pid) {
  const p = prof(pid), tr = weightTrend(pid), ms = measuresOf(pid), first = ms[0];
  const f = (k, label, type = 'number', extra = '') => `<div class="field"><label for="pf-${pid}-${k}">${label}</label><input id="pf-${pid}-${k}" type="${type}" ${extra} value="${esc(p[k] ?? '')}" data-change="pf" data-pid="${pid}" data-k="${k}" data-type="${type === 'number' || extra.includes('decimal') ? 'num' : 'str'}"></div>`;
  return `<div class="card"><h2><span class="who"><i class="dot ${pid}"></i>${esc(p.name)}</span></h2>
    ${f('name', 'Имя', 'text', 'maxlength="20"')}${f('age', 'Возраст', 'number', 'inputmode="numeric"')}${f('height', 'Рост, см', 'number', 'inputmode="numeric"')}
    ${f('start', 'Дата старта', 'date', `max="${today()}"`)}${f('startWeight', 'Вес на старте, кг', 'text', 'inputmode="decimal"')}${f('goalWeight', 'Хочу весить, кг', 'text', `inputmode="decimal" placeholder="например, ${p.sex === 'm' ? 82 : 61}"`)}
    <div class="sync"><span>${ico('scale')}Сейчас (среднее за 7 дней): <b>${tr ? fmtNum(tr.nowAvg) + ' кг' : '—'}</b></span><span class="tiny">«Вес на старте» и вес в Дневнике за день старта — одно и то же значение: меняется в любом месте.</span>
      <span>${ico('ruler')}Стартовые замеры: ${first ? `талия ${cell(first.waist)} см · ${fmtD(first.date)}` : 'ещё нет'}</span>
      <div class="btn-row"><button class="btn ghost small" data-act="goto" data-tab="progress">История замеров</button><button class="btn ghost small" data-act="tab" data-tab="diary">Дневник</button></div></div>
    <div class="field col"><label>Зачем мне это (своими словами) — покажу, когда будет лень</label>
      <input class="wide" type="text" maxlength="140" placeholder="${p.sex === 'm' ? 'Чтобы шея не болела по утрам' : 'Влезть в любимые джинсы'}" value="${esc(p.why[0] || '')}" data-change="pf" data-pid="${pid}" data-k="why0" style="margin-top:6px">
      <input class="wide" type="text" maxlength="140" placeholder="${p.sex === 'm' ? 'На море — без футболки' : 'Чтобы ребёнок видел маму спортивной'}" value="${esc(p.why[1] || '')}" data-change="pf" data-pid="${pid}" data-k="why1" style="margin-top:6px"></div></div>`;
}
function jarCard() {
  const h0 = S.household, jar = jarEarned(), paid = jarPaidSum(), due = jar - paid;
  const sw = toggleRow('data-change="jarOn"', jarOn(), 'Копилка включена', 'деньги за каждую тренировку — на общую цель');
  if (!jarOn()) return `<div class="card" id="jar"><h2>${hic('coins')}Копилка</h2>${sw}<p class="tiny" style="margin-bottom:0">Выключена: суммы не считаются и нигде не показываются. Очки, награды и звания работают как раньше.</p></div>`;
  return `<div class="card" id="jar"><h2>${hic('coins')}Копилка</h2>${sw}
    <div class="field"><label>За тренировку, ₽</label><input type="number" inputmode="numeric" value="${esc(h0.jar.perWorkout)}" data-change="hh" data-path="jar.perWorkout" data-type="num" data-min="0" data-max="100000"></div>
    <div class="field"><label>На что копим</label><input type="text" maxlength="40" value="${esc(h0.jar.goal)}" data-change="hh" data-path="jar.goal"></div>
    <div class="field"><label>Цель, ₽</label><input type="number" inputmode="numeric" value="${esc(h0.jar.target)}" data-change="hh" data-path="jar.target" data-type="num" data-min="1"></div>
    <div class="meter"><i style="width:${Math.min(100, jar / Math.max(1, h0.jar.target) * 100)}%"></i></div>
    <p class="small">Заработано: <b>${fmtRub(jar)}</b> (${M().done.size} тренировочных дней на двоих) · переведено: ${fmtRub(paid)} · <b>к переводу: ${fmtRub(due)}</b></p>
    <button class="btn block ${due > 0 ? 'accent' : 'ghost'}" data-act="jarPay" ${due > 0 ? '' : 'disabled'}>Перевели ${fmtRub(Math.max(0, due))} на счёт «${esc(h0.jar.goal)}»</button>
    <p class="tiny">Заведите отдельный накопительный счёт и переводите каждое воскресенье. Деньги, которые видно, мотивируют сильнее обещаний.</p></div>`;
}
function deadlineCard() {
  const dl = S.household.deadline;
  return `<div class="card"><h2>${hic('hourglass')}Цель-дедлайн</h2>
    <div class="field"><label>Событие</label><input type="text" maxlength="30" value="${esc(dl.title)}" data-change="hh" data-path="deadline.title"></div>
    <div class="field"><label>Дата</label><input type="date" value="${esc(dl.date)}" data-change="hh" data-path="deadline.date"></div></div>`;
}

/* ============================ мастер настройки ============================ */
const PLAN_PRESETS = [
  { id: 'light', name: 'Лёгкий старт', kinds: ['min', 'min', 'short', 'min', null, 'full', 'min'], goal: 10, d: '1 Короткая, 1 Полная в субботу, в остальные дни по 4 минуты, пятница — отдых · ≈55 мин в неделю' },
  { id: 'std', name: 'Стандарт', kinds: ['short', 'min', 'short', 'min', null, 'full', 'min'], goal: 12, d: '2 Короткие, 1 Полная, 3 дня по 4 минуты, пятница — отдых · ≈1 ч в неделю' },
  { id: 'active', name: 'Активно', kinds: ['short', 'short', 'min', 'short', null, 'full', 'full'], goal: 16, d: '3 Короткие, 2 Полные, 1 день по 4 минуты, пятница — отдых · ≈1,5 ч в неделю' }
];
const ONB_STEPS = 6;
function openOnboarding(step = 0) {
  ONB = clamp(step, 0, ONB_STEPS - 1);
  const dots = `<div class="dots-steps">${Array.from({ length: ONB_STEPS }, (_, i) => `<i class="${i === ONB ? 'on' : ''}"></i>`).join('')}</div><div class="tiny center">шаг ${ONB + 1} из ${ONB_STEPS} · всё можно поменять потом в «Ещё»</div>`;
  const h0 = S.household, r = h0.reminders;
  let body = '';
  if (ONB === 0) body = `<div class="brand">${ico('dumbbell')}</div><h2 style="font-size:24px">Я — ваш ленивый тренер</h2>
    <p>Я не требую силы воли. Я помню за вас, уговариваю, считаю и показываю результат там, где весы его ещё не видят. Настроим всё за 3 минуты. Три правила:</p>
    <div class="ifthen"><b>${ico('timer')}Минимум каждый день</b>4 минуты засчитываются. Долгое укладывание, гости, «после еды» — Минимум успевается всегда.</div>
    <div class="ifthen"><b>${ico('card')}Джокеры — пропуски без штрафа</b>${h0.jokersPerWeek} в неделю. Во вторник не успели — ничего нажимать не надо: джокер спишется сам, цепочка не порвётся. В понедельник джокеров снова ${h0.jokersPerWeek}.</div>
    <div class="ifthen"><b>${ico('repeat')}Никогда два дня подряд</b>Пропустил(а) два дня подряд — выполняешь фант для партнёра: «мою посуду 3 дня», «массаж спины» — партнёр выберет из вашего списка. А за возвращение после настоящего пропуска (когда джокеры кончились) +1 очко.</div>`;
  if (ONB === 1) body = `<h2>Кто тренируется</h2><p class="small muted">${S.onboarded ? 'Вес на старте — от него считается прогресс. Сегодняшний вес вносите в Дневнике.' : 'Вес — сегодняшний, можно примерно: он станет «весом на старте».'}</p>` + PIDS.map(pid => {
    const p = prof(pid);
    const f = (k, label, type = 'number', extra = '') => `<div class="field"><label>${label}</label><input type="${type}" ${extra} value="${esc(p[k] ?? '')}" data-change="pf" data-pid="${pid}" data-k="${k}" data-type="${type === 'number' || extra.includes('decimal') ? 'num' : 'str'}"></div>`;
    return `<div class="card"><h3 style="margin-top:0"><span class="who"><i class="dot ${pid}"></i>${pid === 'p1' ? 'Он' : 'Она'}</span></h3>${f('name', 'Как называть', 'text', 'maxlength="20"')}${f('age', 'Возраст', 'number', 'inputmode="numeric"')}${f('height', 'Рост, см', 'number', 'inputmode="numeric"')}${f('startWeight', S.onboarded ? 'Вес на старте, кг' : 'Вес сейчас, кг', 'text', 'inputmode="decimal"')}${f('goalWeight', 'Хочу весить, кг', 'text', `inputmode="decimal" placeholder="например, ${pid === 'p1' ? 82 : 61}"`)}</div>`;
  }).join('');
  if (ONB === 2) body = `<h2>Зачем вам это?</h2><p class="small muted">Своими словами, по-честному. Когда будет лень, я покажу именно эти фразы: свои слова убеждают сильнее чужих.</p>` + PIDS.map(pid => {
    const p = prof(pid);
    return `<div class="card"><h3 style="margin-top:0"><span class="who"><i class="dot ${pid}"></i>${esc(p.name)}</span></h3>
      <input class="wide" type="text" maxlength="140" placeholder="${p.sex === 'm' ? 'Чтобы шея не болела по утрам' : 'Влезть в любимые джинсы'}" value="${esc(p.why[0] || '')}" data-change="pf" data-pid="${pid}" data-k="why0">
      <input class="wide" type="text" maxlength="140" placeholder="${p.sex === 'm' ? 'На море — без футболки' : 'Чтобы ребёнок видел маму спортивной'}" value="${esc(p.why[1] || '')}" data-change="pf" data-pid="${pid}" data-k="why1" style="margin-top:8px"></div>`;
  }).join('') + `<div class="card"><div class="field"><label>К чему готовимся</label><input type="text" maxlength="30" value="${esc(h0.deadline.title)}" data-change="hh" data-path="deadline.title"></div>
    <div class="field"><label>Когда</label><input type="date" value="${esc(h0.deadline.date)}" data-change="hh" data-path="deadline.date"></div></div>`;
  if (ONB === 3) body = `<h2>Когда и чем</h2>
    <div class="card"><h3 style="margin-top:0">Напоминания</h3><div class="field"><div><div class="lab">После укладывания</div><div class="hint">основное</div></div><input type="time" value="${esc(r.main)}" data-change="hh" data-path="reminders.main"></div>
    <div class="field"><div><div class="lab">«Страховка»</div><div class="hint">если ещё не позанимались</div></div><input type="time" value="${esc(r.backup)}" data-change="hh" data-path="reminders.backup"></div>
    <div class="field"><div><div class="lab">Выходные днём</div><div class="hint">дневной сон ребёнка</div></div><input type="time" value="${esc(r.weekend)}" data-change="hh" data-path="reminders.weekend"></div></div>
    <div class="card"><h3 style="margin-top:0">Неделя для начала</h3>${PLAN_PRESETS.map(pp => `<label class="toggle"><input type="radio" name="preset" value="${pp.id}" data-change="preset" ${(h0.planPreset || 'std') === pp.id ? 'checked' : ''}><span class="t"><b>${pp.name}</b><small>${pp.d}</small><small>Цель: ${pp.goal} очков в неделю</small></span></label>`).join('')}<p class="tiny">Потом меняется на планёрке.</p></div>
    <div class="card"><h3 style="margin-top:0">Что есть дома, кроме степпера, упоров, коврика и гантелей</h3>${EQUIPMENT.map(e => toggleRow(`data-change="equip" data-id="${e.id}"`, h0.equipment[e.id], esc(e.name), esc(e.hint))).join('')}</div>`;
  if (ONB === 4) body = `<h2>Правила игры</h2>
    <div class="card"><div class="field"><div><div class="lab">${ico('card')}Пропусков без штрафа в неделю</div><div class="hint">у каждого</div></div><div class="stepper-ctl"><button data-act="jokerAddOnb" data-v="-1" aria-label="Меньше">−</button><span class="v" id="onbJ">${h0.jokersPerWeek}</span><button data-act="jokerAddOnb" data-v="1" aria-label="Больше">+</button></div></div>
    <div class="field col"><div class="lab">${ico('dice')}Фанты: что делает тот, кто пропустил 2 дня подряд</div><div class="hint">Партнёр выберет один из списка — или наугад</div>${forfeitEditor()}</div>
    ${toggleRow('data-change="jarOn"', jarOn(), `${ico('coins')}Копилка за тренировки`, 'деньги за каждую тренировку на общую цель; можно выключить — очки и награды останутся')}
    ${jarOn() ? `<div class="field"><label>${ico('coins')}В копилку за тренировку, ₽</label><input type="number" inputmode="numeric" value="${esc(h0.jar.perWorkout)}" data-change="hh" data-path="jar.perWorkout" data-type="num" data-min="0" data-max="100000"></div>
    <div class="field"><label>На что копим</label><input type="text" maxlength="40" value="${esc(h0.jar.goal)}" data-change="hh" data-path="jar.goal"></div>` : ''}</div>
    <div class="card"><h3 style="margin-top:0">${ico('signature')}Договор</h3><details><summary>Прочитать договор (8 пунктов)</summary><div class="small" style="white-space:pre-line;margin-top:8px">${esc(h0.contract.text)}</div></details>
    ${PIDS.map(id => toggleRow(`data-change="sign" data-pid="${id}"`, h0.contract.signed[id], `Подписываю — ${esc(prof(id).name)}`)).join('')}</div>`;
  if (ONB === 5) body = `<div class="brand">${ico('flag')}</div><h2>Готово!</h2>
    ${cloudApp() ? `<div class="note good"><span class="ic">${ico('cloud')}</span><div><b>Данные общие.</b> Откройте этот же адрес на втором телефоне и войдите — записи видны обоим и обновляются сами.</div></div>` : `<div class="card"><h3 style="margin-top:0">Где вести записи?</h3><p class="small muted" style="margin-top:0">Данные хранятся в телефоне, где их вносят.</p>
    <div class="optlist" id="devices" data-value="${h0.devices || 'one'}">${[['one', 'На одном телефоне вдвоём', 'проще всего: один «тренерский» телефон'], ['two', 'Каждый на своём', 'раз в неделю обмениваетесь файлом — напомню']].map(([k, n, d]) => `<button aria-pressed="${(h0.devices || 'one') === k}" data-act="setDevices" data-v="${k}"><b>${n}</b><small>${d}</small></button>`).join('')}</div></div>`}
    <p class="small">Сделайте сегодня (10–15 минут) — через месяц будет с чем сравнить:</p>
    <div class="btn-row" style="flex-direction:column">
      <button class="btn ghost block" data-act="onbGo" data-to="openCheckin">${ico('ruler')} Стартовые замеры: вес, талия, шея</button>
      <button class="btn ghost block" data-act="onbGo" data-to="openTest">${ico('gauge')} Стартовый тест силы</button>
      <button class="btn ghost block" data-act="downloadIcs">${ico('calendar')} Напоминания в календарь (.ics)</button></div>
    <p class="tiny">Место для тренировок обсудите потом — пункт «Старт» на главной. Первые 2 недели темп мягкий: важнее не разболеться и не бросить.</p>`;
  const nav = `<div class="btn-row" style="margin-top:14px">${ONB > 0 ? '<button class="btn ghost" data-act="onbPrev">Назад</button>' : ''}${ONB < ONB_STEPS - 1 ? '<button class="btn accent" data-act="onbNext">Дальше</button>' : '<button class="btn accent big block" data-act="onbDone">Поехали!</button>'}</div>`
    + (S.onboarded ? '<button class="btn ghost block" data-act="closeModal" style="margin-top:8px">Закрыть — всё уже сохранено</button>' : '');   // повторная настройка: можно выйти на любом шаге
  openModal(`<div class="onb-step">${dots}${body}</div>${nav}`, () => { if (S.onboarded) render(); }, { sticky: !S.onboarded });
}
function applyPreset(id) {
  const pp = PLAN_PRESETS.find(x => x.id === id) || PLAN_PRESETS[1];
  S.household.planPreset = pp.id;
  PIDS.forEach(pid => { prof(pid).weeklyGoal = pp.goal; prof(pid).updated = Date.now(); });
  const ws = weekStart(today()), r = S.household.reminders;
  if (!S.weeks) S.weeks = {};
  S.weeks[ws] = { plan: pp.kinds.map((k, i) => ({ kind: k, time: i >= 5 && k === 'full' ? r.weekend : r.main })), beer: 5, challenge: weekChallenge(ws).id, saved: today() };
  S.household.updated = Date.now(); save();
}
function finishOnboarding() {
  /* первая настройка без записей: старт — сегодня (мастер могли начать пару дней назад — эти дни не пропуски) */
  const fresh = !S.onboarded && !S.sessions.length;
  S.onboarded = true; S.onboardedAt = today();
  if (!Object.keys(S.course.done).length) S.course.start = today();
  for (const pid of PIDS) {
    const p = prof(pid), old = p.start;
    if (fresh && old !== today()) {
      p.start = today(); p.updated = Date.now();
      const r = (S.days[pid] || {})[old];
      if (r && p.startWeight && +r.weight === +p.startWeight && Object.keys(r).every(k => k === 'weight' || k === 'u')) setDay(pid, old, { weight: null });   // вес из шага 1 переезжает на сегодня
    }
    p.start = p.start > today() ? today() : p.start;
    if (p.startWeight) setDay(pid, p.start, { weight: p.startWeight });
  }
  if (!weekPlan(weekStart(today()))) applyPreset(S.household.planPreset || 'std');
  logEvent('onboarded'); save(); closeModal(); render();
}

/* ============================ действия ============================ */
const _segPick = A.segPick;
Object.assign(A, {
  tab: d => { if (d.tab === 'diary' && UI.tab !== 'diary') DIARY = null; UI.tab = d.tab; if (d.tab === 'more') UI.moreSub = null; if (d.tab === 'food') UI.foodSub = null; saveUI(); render(); window.scrollTo(0, 0); },
  goto: d => { const map = { jar: 'rewards', rem: 'rem', contract: 'contract', view: 'profiles', data: 'data' }; if (d.tab === 'diary' && UI.tab !== 'diary') DIARY = null; UI.tab = d.tab; if (d.tab === 'more') UI.moreSub = d.sub || map[d.anchor] || null; saveUI(); render(); window.scrollTo(0, 0); },
  gotoReminders: () => A.goto({ tab: 'more', sub: 'rem' }),
  gotoContract: () => A.goto({ tab: 'more', sub: 'contract' }),
  gotoEnv: () => { ENV_EDIT = false; A.goto({ tab: 'more', sub: 'place' }); },
  pathRef: () => A.goto({ tab: 'more', sub: 'ref' }),
  moreSub: d => { ENV_EDIT = false; UI.moreSub = d.v; saveUI(); render(); window.scrollTo(0, 0); },
  moreBack: () => { UI.moreSub = null; saveUI(); render(); window.scrollTo(0, 0); },
  help: d => openHelp(d.topic),
  cmp: d => { UI.cmp = d.v; saveUI(); render(); },
  startToggle: () => { UI.startOpen = !UI.startOpen; saveUI(); render(); },
  showWorkout: () => { UI.showWorkout = today(); render(); },
  openPlan: d => openPlan(d && d.v),
  setTheme: d => { UI.theme = d.v; saveUI(); applyTheme(); render(); },
  setSound: d => { S.household.soundMode = d.v; S.household.updated = Date.now(); save(); render(); },
  setDevices: (d, el) => { S.household.devices = d.v; S.household.updated = Date.now(); save(); $$('#devices button').forEach(b => b.setAttribute('aria-pressed', b === el)); },
  segPick: (d, el) => {
    _segPick(d, el);
    if (d.group === 'mw-kind') { const c = $('#mw-custom'); if (c) c.style.display = d.v === 'custom' ? '' : 'none'; }
    if (d.group === 'tk-type') { const c = $('#tk-num'); if (c) c.style.display = d.v === 'num' ? '' : 'none'; }
    if (d.group === 'mw-who') mwPreview();      // черновик помнит и «кто»
  },
  dayMood: d => { const t = diaryDate(), cur = dayRec(UI.logPid, t).mood; setDay(UI.logPid, t, { mood: cur === +d.v ? null : +d.v }); save(); render(); },
  wAdj: d => {
    const t = diaryDate(), cur = parseFloat(dayRec(UI.logPid, t).weight) || lastWeight(UI.logPid, addDays(t, -1));
    if (!cur) { toast('Сначала введите вес'); return; }
    const v = Math.round((cur + (+d.v)) * 10) / 10; setWeight(UI.logPid, t, v); save(); render(); weightToast(UI.logPid, v);
  },
  delSession: d => { const s = S.sessions.find(x => x.id === d.id); if (!s) return; const u = undoPoint(); deleteSession(d.id); render(); toastUndo(`🗑 Удалено: «${s.custom || KINDS[s.kind].name}» (+${s.points}). Очки пересчитаны`, u); },
  editSession: d => openManualWorkout(d.id),
  foodEdit: () => { FOOD_EDIT = !FOOD_EDIT; render(); },
  foodWeekGo: d => {
    DIARY = d.ws && d.ws < weekStart(today()) ? addDays(d.ws, 6) : null; FOOD_EDIT = false;
    UI.tab = 'diary'; saveUI(); render();
    setTimeout(() => { const el = $('#fweek'); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); const ta = $('textarea', el); if (ta) ta.focus({ preventScroll: true }); } }, 60);
  },
  foodAdd: () => { const v = (($('#food-new') || {}).value || '').trim().slice(0, 50); if (!v) { toast('Напиши правило'); return; } foodRulesEdit(l => l.push({ id: 'f' + uid(), icon: '🍽', name: v, hint: '' })); toast('🍽 Правило добавлено'); },
  foodIdea: d => { const x = FOOD_IDEAS[+d.i]; if (x) foodRulesEdit(l => l.push({ id: 'f' + uid(), ...x })); },
  foodDel: d => { const u = undoPoint(), n0 = foodRules().length; foodRulesEdit(l => { if (l.length <= 1) { toast('Нужно хотя бы одно правило'); return; } const i = l.findIndex(f => f.id === d.id); if (i >= 0) l.splice(i, 1); }); if (foodRules().length < n0) toastUndo('🗑 Правило удалено', u); },
  foodReset: () => { if (!confirm('Вернуть 4 стандартных правила еды?')) return; freezeFood(); S.household.foodRules = null; S.household.updated = Date.now(); save(); render(); },
  /* главная: быстрые отметки челленджа недели */
  chStep: d => { const u = undoPoint(), t = today(), cur = dayRec(d.pid, t).stepper || 0; setDay(d.pid, t, { stepper: cur + (+d.v || 10) }); save(); render(); const cs = challengeState(weekStart(t)); toastUndo(`📺 ${prof(d.pid).name}: +${d.v} мин степпера · за неделю ${cs.per ? cs.per[d.pid] : ''} из ${cs.c.target}`, u); },
  chFood: d => { const t = today(), f = { ...(dayRec(d.pid, t).food || {}) }; f[d.k] = !f[d.k]; setDay(d.pid, t, { food: f }); save(); render(); },
  logDay: d => { DIARY = null; openManualWorkout(null, d.who, d.d, { keepDate: !!d.d, keepWho: !!d.who }); },
  /* «Мои тренировки»: с главной — окно записи уже заполненным; в окне — подставить; удалить шаблон */
  tplLog: d => { DIARY = null; if (UI.who !== 'both') UI.logPid = UI.who; openManualWorkout(null, UI.who, null, { noDraft: true }); A.mwTpl(d); },
  mwTpl: d => {
    const t = ownTplList().find(x => x.id === d.id), box = $('#mw-items'); if (!t || !box) return;
    MW_TPL = t.id;
    box.innerHTML = t.items.map(mwRow).join('');
    const m = $('#mw-min'), nm = $('#mw-name'); if (m) m.value = t.min || ''; if (nm) nm.value = t.name;
    mwTplRefresh(); mwPreview();
  },
  tplDel: d => {
    const u = undoPoint(), t = ownTplDelete(d.id); if (!t) return;
    if (MW_TPL === t.id) MW_TPL = null;
    save(); mwTplRefresh(); mwPreview(); render();
    toastUndo(`🗑 Шаблон «${t.name}» удалён — записи остались`, u);
  },
  mwDraftDrop: () => { const o = MW_OPEN || {}; mwDraftClear(); openManualWorkout(o.editId || null, o.whoPre, o.datePre, { ...(o.opts || {}), noDraft: true }); },
  ownToday: () => { DIARY = null; if (UI.who !== 'both') UI.logPid = UI.who; openManualWorkout(null, UI.who); },
  snKind: (d, el) => { const box = $('#sn-kind'); if (!box) return; box.dataset.value = d.v; $$('#sn-kind .chip').forEach(b => b.classList.toggle('on', b === el)); },
  sessNoteSave: () => {
    const s = S.sessions.find(x => x.id === MW_EDIT); if (!s) { closeModal(); return; }
    const date = ($('#sn-date') || {}).value || s.date, minEl = $('#sn-min');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today() || date < addDays(today(), -180)) { toast('Выберите день: от сегодня и до полугода назад'); return; }
    const u = undoPoint(), mate = ($('#sn-both') || {}).checked ? sessMate(s) : null, recs = mate ? [s, mate] : [s];
    const v = ($('#sn-note').value || '').trim().slice(0, 600); if (v) s.note = v; else delete s.note;
    const k = ($('#sn-kind') || {}).dataset?.value, mins = minEl && minEl.value !== '' ? clamp(Math.round(NUMF(minEl.value) || 0), 0, 600) : null;
    let changed = false, moved = false;
    for (const r of recs) {
      if (k && setSessionKind(r, k)) changed = true;
      if (mins != null && Math.round((r.dur || 0) / 60) !== mins) { r.dur = mins * 60; r.edited = Date.now(); changed = true; }
      if (moveSession(r, date)) moved = true;
    }
    MW_EDIT = null; memo = null; save(); closeModal(); render();
    if (changed || moved) toastUndo(`✅ Сохранено: «${KINDS[s.kind].name}», +${s.points}${moved ? ' · за ' + fmtDLong(date) : ''}${mate ? ' · у обоих' : ''}`, u);
    else toast(v ? '📝 Заметка сохранена' : 'Сохранено');
  },
  sessOpen: d => { const s = S.sessions.find(x => x.id === d.id); if (!s) return; if (isOwn(s)) openManualWorkout(s.id); else openSessionNote(s); },
  sessDel: d => {
    const s = S.sessions.find(x => x.id === d.id); if (!s) return;
    const mate = ($('#sn-both') || $('#mw-both') || {}).checked ? sessMate(s) : null, u = undoPoint();
    deleteSession(s.id); if (mate) deleteSession(mate.id);
    if ($('#mw-form')) mwDraftClear();
    MW_EDIT = null; closeModal(); render();
    toastUndo(`🗑 Удалено: «${sessTitle(s)}»${mate ? ' у обоих' : ''}. Очки пересчитаны`, u);
  },
  wkNav: d => { UI.wkOff = Math.min(0, (UI.wkOff || 0) + (+d.v || 0)); UI.wkDay = null; render(); const w = $('#week'); if (w) w.scrollIntoView({ block: 'nearest' }); },
  wkDay: d => { UI.wkDay = d.v && UI.wkDay !== d.v ? d.v : null; render(); const w = $('#week'); if (w) w.scrollIntoView({ block: 'nearest' }); },
  quickLog: d => {
    DIARY = null;
    const who = d.who || UI.who; if (who !== 'both' && PIDS.includes(who)) UI.logPid = who;
    openManualWorkout(null, who, d.d || today(), { keepDate: !!d.d });
    A.mwQuick({ n: d.n, u: d.u });
  },
  mwQuick: d => {
    const box = $('#mw-items'); if (!box) return;
    let r = $$('#mw-items .mwrow').find(x => !$('.mw-n', x).value.trim());
    if (!r) { box.insertAdjacentHTML('beforeend', mwRow()); r = $$('#mw-items .mwrow').pop(); }
    $('.mw-n', r).value = d.n; $('.mw-u', r).value = d.u || 'раз';
    const nm = $('#mw-name'), named = $$('#mw-items .mwrow').filter(x => $('.mw-n', x).value.trim()).length;
    if (nm && !nm.value.trim() && QUICK_NAMED.includes(d.n) && named === 1) { nm.value = d.n; nm.dataset.auto = d.n; }   // одна активность — она и название
    else if (nm && named > 1 && nm.dataset.auto && nm.value === nm.dataset.auto) { nm.value = ''; delete nm.dataset.auto; }   // добавили ещё — это уже тренировка, не «Степпер»
    $('.mw-v', r).focus(); mwPreview();
  },
  manualWorkout: () => openManualWorkout(),
  mwIdea: d => {
    const n = $('#mw-name'); if (n) n.value = d.v === 'Своя тренировка' ? '' : d.v;
    if (d.v === 'Степпер' && !mwItemsFromForm().some(x => /степпер/i.test(x.n))) {
      let r = $$('#mw-items .mwrow').find(x => !$('.mw-n', x).value.trim());
      if (!r) { $('#mw-items').insertAdjacentHTML('beforeend', mwRow()); r = $$('#mw-items .mwrow').pop(); }
      $('.mw-n', r).value = 'Степпер'; $('.mw-u', r).value = 'мин'; $('.mw-v', r).focus();
    }
  },
  mwAddRow: () => { $('#mw-items').insertAdjacentHTML('beforeend', mwRow()); const r = $$('#mw-items .mwrow').pop(); if (r) $('.mw-n', r).focus(); mwPreview(); },
  mwDelRow: (d, el) => { const r = el.closest('.mwrow'); if (r) r.remove(); mwPreview(); },
  mwDate: (d, el) => {
    const i = $('#mw-date'); if (!i) return;
    $$('#mw-dsel button').forEach(b => b.setAttribute('aria-pressed', b === el));
    if (d.v === 'other') { i.style.display = ''; i.focus(); try { if (i.showPicker) i.showPicker(); } catch (e) { /* не везде есть */ } return; }
    i.value = d.v === 'yday' ? addDays(today(), -1) : today(); i.style.display = 'none';
    mwPreview();
  },
  /* тренировка из приложения без таймера — записать сразу */
  mwApp: d => {
    const who = ($('#mw-who') || {}).dataset?.value || UI.logPid, pids = who === 'both' ? [...PIDS] : [who], date = ($('#mw-date') || {}).value || today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today() || date < addDays(today(), -180)) { toast('Выберите день: от сегодня и до полугода назад'); return; }
    const u = undoPoint(), recs = recordSessions({ kind: d.k, planned: d.k, pids, date, dur: planDuration(d.k, pids), joint: pids.length > 1, manual: true });
    mwDraftClear(); MW_EDIT = null; closeModal(); render(); toastUndo(`💪 Записано: ${KINDS[d.k].name} +${recs[0].points}${date === today() ? '' : ' · за ' + fmtDLong(date)}`, u);
  },
  skipWhy: d => openSkipWhy(d.d, d.who),
  skipPick: (d, el) => { if (SKIP) SKIP.r = d.v; $$('#sk-r button').forEach(b => b.setAttribute('aria-pressed', b === el)); },
  skDate: (d, el) => {
    if (d.v !== 'other') { skipReopen(d.v === 'yday' ? addDays(today(), -1) : today()); return; }
    const i = $('#sk-date'); if (!i) return;
    $$('#sk-dsel button').forEach(b => b.setAttribute('aria-pressed', b === el));
    i.style.display = ''; i.focus(); try { if (i.showPicker) i.showPicker(); } catch (e) { /* не везде есть */ }
  },
  skipClear: () => {
    if (!SKIP) return;
    const who = ($('#sk-who') || {}).dataset?.value || 'both', date = SKIP.date, u = undoPoint();
    const pids = (who === 'both' ? [...PIDS] : [who]).filter(id => PIDS.includes(id) && dayRec(id, date).skip);
    for (const pid of pids) {
      const patch = { skip: null }; if (dayRec(pid, date).skip.r === 'sick') patch.pause = null;
      setDay(pid, date, patch); memo = null; recheckComeback(pid, date);
    }
    SKIP = null; save(); closeModal(); render(); toastUndo('🗑 Причина убрана', u);
  },
  skipSave: () => {
    if (!SKIP || !SKIP.r) { toast('Выбери причину'); return; }
    const who = ($('#sk-who') || {}).dataset?.value || 'both', t = (($('#sk-t') || {}).value || '').trim().slice(0, 200), u = undoPoint(), r = SKIP.r, date = SKIP.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today() || date < addDays(today(), -SKIP_DAYS)) { toast('Выбери день: от сегодня и до полугода назад'); return; }
    const pids = (who === 'both' ? [...PIDS] : [who]).filter(id => PIDS.includes(id) && dayStatus(id, date) !== 'done');
    if (!pids.length) { toast('В этот день тренировка уже записана'); return; }
    for (const pid of pids) {
      const prev = dayRec(pid, date).skip, patch = { skip: t ? { r, t } : { r } };
      if (r === 'sick') patch.pause = true; else if (prev && prev.r === 'sick') patch.pause = null;
      setDay(pid, date, patch); memo = null; recheckComeback(pid, date);
    }
    SKIP = null; save(); closeModal(); render();
    toastUndo((r === 'sick' ? '🤒 Отмечено: больничный — цепочка не порвалась' : `📝 Причина сохранена: ${skipLabel(r).toLowerCase()}`) + (date === today() ? '' : ` · ${fmtDLong(date)}`), u);
  },
  mwRepeat: d => {
    const s = S.sessions.find(x => x.id === d.id); if (!s) return;
    $('#mw-items').innerHTML = (s.items || []).map(mwRow).join('');
    $('#mw-name').value = s.custom && s.custom !== 'Своя тренировка' ? s.custom : '';
    $('#mw-min').value = Math.round((s.dur || 0) / 60) || '';
    toast('↺ Подставил прошлую — поправьте цифры'); mwPreview();
  },
  manualSave: () => {
    const ed = MW_EDIT ? S.sessions.find(s => s.id === MW_EDIT) : null, u = undoPoint();
    const kind = ed ? 'custom' : ($('#mw-kind') || {}).dataset?.value || 'custom';
    const mate = ed && ($('#mw-both') || {}).checked ? sessMate(ed) : null;
    const who = ed ? (mate ? 'both' : ed.pid) : ($('#mw-who') || {}).dataset?.value || UI.logPid;
    const pids = who === 'both' ? [...PIDS] : [who], date = ($('#mw-date') || {}).value || (ed ? ed.date : diaryDate());
    if ((!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today() || date < addDays(today(), -180))) { toast('Выберите день: от сегодня и до полугода назад'); return; }
    const when = date === today() ? '' : ` · за ${fmtDLong(date)}`;
    if (kind === 'custom') {
      const items = mwItemsFromForm(), note = $('#mw-note').value;
      const name = $('#mw-name').value.trim() || (items.length === 1 && ACT_NAMES.includes(items[0].n) ? items[0].n : '');   // одна активность — она и название
      let mins = parseInt($('#mw-min').value, 10) || 0, est = false;
      if (!items.length && !mins && !note.trim()) { toast('Опиши, что делал(а): списком или словами'); return; }
      if (!mins) {
        if (!items.length) { toast('Сколько минут это заняло? Хотя бы примерно'); $('#mw-min').focus(); return; }
        mins = mwEstimate(items); est = true;
      }
      /* «Запомнить как мою тренировку» — шаблон на главной; подставленный шаблон поднимается вверх списка */
      const keep = !!($('#mw-keep') || {}).checked, tplId = MW_TPL, tp0 = tplId ? ownTplList().find(x => x.id === tplId) : null;
      const tp = keep ? ownTplSave({ id: tplId, name: name || (tp0 ? tp0.name : ''), items, min: est ? (tp0 ? tp0.min : null) : mins }) : null;
      if (!keep && tp0) ownTplTouch(tp0.id);
      if (keep) track('mwKeep');
      mwDraftClear();
      if (ed) { deleteSession(ed.id, true); if (mate) deleteSession(mate.id, true); }
      const r0 = logOwnWorkout({ pids, date, min: mins, items, name: name || (tp ? tp.name : ''), note, joint: ed ? !!ed.joint : undefined })[0];   // правка записи «вдвоём» не отнимает очко
      MW_EDIT = null; closeModal(); render();
      const tmsg = !keep ? '' : tp ? ` · «${tp.name}» теперь кнопкой на главной` : ' · шаблон не сохранён: нужен список упражнений';
      toastUndo(`${r0.kind === 'micro' ? '📓 Записано в блокнот — для очков нужно от 4 минут' : `💪 ${r0.custom} · ${mins} мин = ${KINDS[r0.kind].name} +${r0.points}`}${when}${est ? ` · минуты посчитал примерно (${mins}), поправить — ✏️` : ''}${tmsg}`, u, 7000);
      return;
    }
    const recs = recordSessions({ kind, planned: kind, pids, date, dur: planDuration(kind, pids), joint: pids.length > 1, manual: true });
    mwDraftClear(); closeModal(); render(); toastUndo(`💪 Записано: ${KINDS[kind].name} +${recs[0].points}${when}`, u);
  },
  ffAdd: () => { const i = $('#ff-new'), v = (i && i.value || '').trim().slice(0, 60); if (!v) { toast('Напишите фант'); return; } const l = S.household.forfeits = S.household.forfeits || []; if (!l.includes(v)) l.push(v); refreshFF(); toast('🎲 Фант добавлен'); },
  ffIdea: d => { const l = S.household.forfeits = S.household.forfeits || []; if (!l.includes(d.v)) l.push(d.v); refreshFF(); },
  ffDel: d => { const l = S.household.forfeits || []; if (l.length <= 1) { toast('Нужен хотя бы один фант'); return; } const u = undoPoint(), x = l[+d.i]; l.splice(+d.i, 1); S.household.updated = Date.now(); save(); refreshFF(); toastUndo(`🗑 Фант «${x}» удалён`, u); },
  forfeitPick: d => openForfeitPick(d.pid, d.start),
  forfeitRandom: () => rollForfeit(),
  forfeitChoose: d => {
    const list = forfeitList(), text = list[+d.i] || list[0], pk = FF_PICK || {}, u = undoPoint();
    if (pk.pid) logEvent('forfeit', { pid: pk.pid, start: pk.start, text });
    FF_PICK = null; save(); closeModal(); render();
    toastUndo(`🎲 Фант: «${text}». Начинаем заново — без чувства вины`, u, 7000);
  },
  trkAdd: () => openTrackerAdd(),
  trkEdit: () => { TRK_EDIT = !TRK_EDIT; render(); },
  tkIcon: (d, el) => { $('#tk-icon').value = d.v; $$('#tk-icons .chip').forEach(b => b.classList.toggle('on', b === el)); },
  trkIdea: d => { addTracker(TRACKER_IDEAS[+d.i]); closeModal(); render(); toast('📌 Отметка добавлена'); },
  trkSave: () => {
    const name = ($('#tk-name').value || '').trim(); if (!name) { toast('Введите название'); return; }
    addTracker({ name, icon: $('#tk-icon').value || '📌', type: $('#tk-type').dataset.value || 'check', unit: $('#tk-unit').value.trim(), goal: NUMF($('#tk-goal').value) });
    closeModal(); render(); toast('📌 Отметка добавлена');
  },
  trkDel: d => { const x = (S.household.trackers || []).find(t => t.id === d.id); if (!x) return; const u = undoPoint(); S.household.trackers = S.household.trackers.filter(t => t.id !== d.id); S.household.updated = Date.now(); save(); render(); toastUndo(`🗑 Отметка «${x.name}» убрана (прошлые значения остались в данных)`, u); },
  onboarding: () => openOnboarding(ONB || 0),
  onboarding0: () => openOnboarding(0),
  achAll: () => { UI.achAll = !UI.achAll; saveUI(); render(); },
  onbNext: () => setTimeout(() => { if (ONB === 3 && !weekPlan(weekStart(today()))) applyPreset(S.household.planPreset || 'std'); openOnboarding(ONB + 1); }, 0),
  onbPrev: () => setTimeout(() => openOnboarding(ONB - 1), 0),
  onbGo: d => { finishOnboarding(); const f = A[d.to]; if (f) setTimeout(() => f({}), 50); },
  onbDone: () => { finishOnboarding(); toast('🚀 Поехали! Начните со стартовых замеров и теста'); },
  jokerAddOnb: d => { S.household.jokersPerWeek = clamp(S.household.jokersPerWeek + (+d.v), 0, 3); S.household.updated = Date.now(); save(); const v = $('#onbJ'); if (v) v.textContent = S.household.jokersPerWeek; }
});
function weightToast(pid, v) { const tr = weightTrend(pid); toast(`⚖️ ${fmtNum(v)} кг записан${tr ? ` · среднее за 7 дней ${fmtNum(tr.nowAvg)}` : ''}`); }
Object.assign(C, {
  /* «Почему не занимались»: выбрали другой день в календаре */
  skDate: (d, el) => {
    const v = el.value, t = today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v > t || v < addDays(t, -SKIP_DAYS)) { toast('Выбери день: от сегодня и до полугода назад'); return; }
    skipReopen(v);
  },
  /* главная: шаги и минуты степпера за сегодня */
  todayNum: (d, el) => {
    const v = NUMF(el.value), t = today();
    if (v != null && (v < 0 || (d.k === 'steps' && v > 100000) || (d.k === 'stepper' && v > 600))) { toast('Похоже на опечатку'); render(); return; }
    const u = undoPoint(); setDay(d.pid, t, { [d.k]: v == null ? null : Math.round(v) }); save(); render();
    if (d.k === 'stepper' && v) toastUndo(`📺 ${prof(d.pid).name}: степпер ${Math.round(v)} мин сегодня${v >= 10 ? ' — день засчитан' : ''}`, u);
  },
  jarOn: (d, el) => {
    S.household.jar = S.household.jar || {}; S.household.jar.on = !!el.checked; S.household.updated = Date.now(); save();
    if ($('#modal .onb-step')) openOnboarding(ONB); else render();
    toast(el.checked ? '🐷 Копилка включена' : 'Копилка выключена — очки и награды остались');
  },
  /* «Степпер 20» с единицей «раз» — частая ошибка: для ходьбы, степпера и т. п. ставим минуты, для планки — секунды */
  mwName: (d, el) => {
    const r = el.closest('.mwrow'), u = r && $('.mw-u', r); if (!u || u.value !== 'раз') return;
    if (/планк|вис|стойк/i.test(el.value)) u.value = 'сек';
    else if (/степпер|ходьб|прогул|велос|бег|плава|танц|йог|растяж|зарядк|скакалк/i.test(el.value)) u.value = 'мин';
  },
  foodNote: (d, el) => { setDay(UI.logPid, diaryDate(), { foodNote: el.value.trim().slice(0, 300) || null }); save(); },
  foodWeek: (d, el) => {
    const v = el.value.trim().slice(0, 800), w = (S.foodWeek = S.foodWeek || {})[d.ws] = S.foodWeek[d.ws] || {};
    if (v) w[UI.logPid] = v; else delete w[UI.logPid];
    save(); if (v) toast('📝 Неделя записана — попадёт в отчёт для ИИ');
  },
  trk: (d, el) => {
    const t = diaryDate(), r = dayRec(UI.logPid, t), tr = { ...(r.tr || {}) };
    tr[d.id] = d.type === 'num' ? NUMF(el.value) : el.checked;
    if (tr[d.id] == null || tr[d.id] === false) delete tr[d.id];
    setDay(UI.logPid, t, { tr }); save(); render();
  },
  dayNote: (d, el) => { setDay(UI.logPid, diaryDate(), { note: el.value.trim().slice(0, 500) }); save(); },
  preset: (d, el) => { if (el.checked) { const ws = weekStart(today()); if (S.weeks) delete S.weeks[ws]; applyPreset(el.value); } }
});
