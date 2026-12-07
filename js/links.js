/* Ленивый тренер — вкладка «Тренировки»: с тренером (под таймер, программа), мои (шаблоны), видео (закладки).
   Закладки (раздел «Видео») — свои ссылки на видео-тренировки и сайты, открываются в один тап.
   Список — household.links [{id, url, title, note, min, ts}], синхронизируется одной единицей hh/links.
   null — список ещё не меняли: показываются стандартные LINKS_DEFAULT; при первой правке они копируются в household.links
   (так у телефона, который ещё не обновился, удалённая стандартная закладка не воскресает).
   min — длительность: у закладки-тренировки есть «Записать» (окно записи с названием и минутами). */
'use strict';

const LINKS_MAX = 50;
const LINKS_DEFAULT = [
  { id: 'lk-jo-partner15', url: 'https://www.youtube.com/watch?v=7NZXMDqqJ9c', title: '15 Min Low Impact Partner Workout', note: 'growwithjo · парная: показывают Jo и Larry, каждый повторяет за своим. Без прыжков.', min: 16 },
  { id: 'lk-fizk-2000', url: 'https://www.youtube.com/watch?v=eam4efhf3J0', title: 'Ходьба 2000 шагов за 15 минут', note: 'Физкультурница · на русском, без прыжков, бережёт колени.', min: 15 },
  /* игровые: забег от первого лица — подсказки на экране «прыгай / приседай / уклоняйся»; прыжки можно заменить подъёмом на носки */
  { id: 'lk-subway-pov', url: 'https://www.youtube.com/watch?v=gQT0C2cxmhw', title: 'Subway Surfers Run — от первого лица', note: 'ImmerZone Fitness · игра: бег, прыжки, приседания по подсказкам. 3 минуты — включи 2–3 раза подряд. С прыжками — лучше днём.', min: 3 },
  { id: 'lk-subway-10', url: 'https://www.youtube.com/watch?v=wdpdwtDuTRY', title: 'Subway Surfers Run — длинный забег', note: 'Interactive Studio · та же игра на 10 минут — уже настоящее кардио. С прыжками — лучше днём.', min: 10 },
  { id: 'lk-mario-run', url: 'https://www.youtube.com/watch?v=ZxyurnikeKc', title: 'Super Mario Run — паркур', note: 'Neon Run Club · Марио: прыжки через стены, приседания в туннелях. С прыжками — лучше днём.', min: 6 },
  { id: 'lk-dance-20', url: 'https://www.youtube.com/watch?v=W8VdR2QLnis', title: 'Dance Mode #20 — танцевальная игра', note: 'Immersive Dance Mode · шаги, прыжки, уклоны по подсказкам на экране. Лучше днём.', min: 9 }
];
const LINK_VIDEO_RE = /(^|\.)(youtube\.com|youtu\.be|rutube\.ru|vkvideo\.ru|vk\.com|dzen\.ru|ok\.ru|vimeo\.com)$/i;

/* Ссылка из того, что вставили: «Смотри https://youtu.be/…», «youtu.be/…», просто адрес.
   Только http(s) — в href не попадёт javascript: и прочее. rest — текст вокруг ссылки (годится в название). */
function linkParse(s) {
  const t = String(s || '').trim(); if (!t) return null;
  const m = t.match(/https?:\/\/[^\s<>"']+/i) || t.match(/(?:[a-zа-яё0-9-]+\.)+[a-zа-яё]{2,}(?:\/[^\s<>"']*)?/i);
  if (!m) return null;
  let u = m[0].replace(/[),.;:!?»"']+$/, '');
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  try {
    const x = new URL(u);
    if (!/^https?:$/.test(x.protocol) || !x.hostname.includes('.') || x.href.length > 1000) return null;
    return { url: x.href, rest: t.replace(m[0], ' ').replace(/\s{2,}/g, ' ').replace(/^[\s\-–—:|·.,]+|[\s\-–—:|·.,]+$/g, '') };
  } catch (e) { return null; }
}
const linkHost = url => { try { return new URL(url).hostname.replace(/^(www|m)\./, ''); } catch (e) { return ''; } };
const linkIsVideo = url => LINK_VIDEO_RE.test(linkHost(url));
const linksList = () => (Array.isArray(S.household.links) ? S.household.links : LINKS_DEFAULT).filter(x => x && x.id && linkParse(x.url));
const linkFind = id => linksList().find(x => x.id === id) || null;
/* Первая правка: стандартные закладки становятся своими */
function linksOwn() {
  if (!Array.isArray(S.household.links)) S.household.links = LINKS_DEFAULT.map(x => ({ ...x }));
  return S.household.links.filter(x => x && x.id);
}
function linkSave(o) {
  const p = linkParse(o.url); if (!p) return null;
  const l = linksOwn();
  let x = o.id ? l.find(y => y.id === o.id) : null;
  if (!x) { if (l.length >= LINKS_MAX) return null; x = { id: 'lk' + uid() }; l.unshift(x); }
  const title = String(o.title || '').trim() || p.rest || linkHost(p.url);
  Object.assign(x, { url: p.url, title: title.slice(0, 80), note: String(o.note || '').trim().slice(0, 300), min: clamp(Math.round(parseFloat(o.min) || 0), 0, 300) || null, ts: Date.now() });
  S.household.links = l; S.household.updated = Date.now();
  return x;
}
function linkDelete(id) {
  const l = linksOwn(), x = l.find(y => y.id === id); if (!x) return null;
  S.household.links = l.filter(y => y !== x); S.household.updated = Date.now();
  return x;
}

/* ---------- экран ---------- */
function linkRow(x) {
  const p = linkParse(x.url); if (!p) return '';
  const vid = linkIsVideo(p.url), host = linkHost(p.url), meta = [host, x.min ? `${x.min} мин` : ''].filter(Boolean).join(' · ');
  return `<div class="lnk">
    <a class="menuitem lnk-open" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">
      <span class="mi" style="--tc:${vid ? '#e5484d' : '#6a4ff0'}">${ico(vid ? 'video' : 'link')}</span>
      <span class="mt"><b>${esc(x.title || host)}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}<small class="lnk-host">${esc(meta)}</small></span>
      <span class="ma">${ico('external')}</span></a>
    <div class="lnk-acts">${x.min ? `<button class="chip" data-act="linkLog" data-id="${esc(x.id)}">${ico('plus')} Записать</button>` : ''}<button class="chip" data-act="linkEdit" data-id="${esc(x.id)}">${ico('edit')} Изменить</button></div>
  </div>`;
}
function linksBody() {
  const l = linksList();
  return (l.length ? `<div class="menu lnks">${l.map(linkRow).join('')}</div>`
      : `<div class="card"><p class="small muted" style="margin:0">Пока пусто. Добавь ссылку на видео-тренировку или полезный сайт — будет открываться в один тап.</p></div>`)
    + `<button class="btn ghost block" data-act="linkAdd" style="margin-top:12px">${ico('plus')} Добавить закладку</button>`
    + `<p class="tiny" style="margin:10px 4px 0">Нашли видео — в YouTube «Поделиться» → «Копировать ссылку» и вставь сюда.${cloudApp() ? ' Закладки общие: видны на обоих телефонах.' : ''}</p>`;
}
function openLinkEdit(id) {
  const x = id ? linkFind(id) : null;
  openModal(`${mHead(`${hic('bookmark')}${x ? 'Закладка' : 'Новая закладка'}`)}<div id="lk-form">
    <div class="field col"><label for="lk-url">Ссылка</label><input id="lk-url" class="wide" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="2000" placeholder="https://youtu.be/…" value="${esc(x ? x.url : '')}"></div>
    <div class="field col"><label for="lk-title">Название</label><input id="lk-title" type="text" maxlength="80" placeholder="например, Ходьба 15 минут" value="${esc(x ? x.title : '')}"></div>
    <div class="field"><div><label for="lk-min">Минут</label><div class="hint">если это тренировка — появится «Записать»</div></div><input id="lk-min" type="number" inputmode="numeric" min="1" max="300" placeholder="—" value="${x && x.min ? x.min : ''}"></div>
    <div class="field col"><label for="lk-note">Заметка</label><textarea id="lk-note" rows="2" maxlength="300" placeholder="чем хороша, кто за кем повторяет">${esc(x ? x.note : '')}</textarea></div></div>
    <div class="btn-row" style="margin-top:10px"><button class="btn accent" data-act="linkSave" data-id="${x ? esc(x.id) : ''}">${x ? 'Сохранить' : 'Добавить'}</button>${x ? `<button class="btn danger" data-act="linkDel" data-id="${esc(x.id)}">${ico('trash')} Удалить</button>` : ''}</div>`);
  if (!x) setTimeout(() => { const el = $('#lk-url'); if (el) el.focus(); }, 60);
}

/* ============================ вкладка «Тренировки» ============================
   С тренером (уровни, старт под таймер, программа и темп) · Мои (шаблоны своих тренировок) · Видео (закладки).
   UI.trainSub: coach | own | video; старое «Программа» → coach, «Закладки» → video. */
const TRAIN_SUBS = [['coach', 'С тренером'], ['own', 'Мои'], ['video', 'Видео']];
function renderTrain() {
  if (UI.trainSub === 'program') UI.trainSub = 'coach';
  const sub = TRAIN_SUBS.some(([k]) => k === UI.trainSub) ? UI.trainSub : 'coach';
  let h = topbar('Тренировки', 'с тренером, свои и видео') + `<div class="seg tseg">${TRAIN_SUBS.map(([k, n]) => `<button aria-pressed="${sub === k}" data-act="trainSub" data-v="${k}">${n}</button>`).join('')}</div>`;
  if (sub === 'coach') h += trainerCard() + `<div class="section-title">Программа, уровни и темп</div>` + programBody();
  else if (sub === 'own') h += ownTplCard();
  else h += linksBody();
  return h;
}
/* С тренером — под таймер: кто, уровень, старт; что внутри — с анимацией упражнений */
function trainerCard() {
  const pids = whoPids(), lv = UI.level, t = today(), pl = planForDate(t);
  const seg = [['p1', prof('p1').name], ['p2', prof('p2').name], ['both', 'Вдвоём']]
    .map(([k, n]) => `<button aria-pressed="${UI.who === k}" data-act="who" data-v="${k}">${k === 'both' ? ico('users') : `<i class="dot ${k}"></i>`} ${esc(n)}</button>`).join('');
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
  return `<div class="card hero trainer"><div class="card-head"><h2>${hic('play')}Под таймер</h2>${helpBtn('levels')}</div>
    <div class="seg">${seg}</div>
    <p class="tiny" style="margin:8px 2px">${progLine}${pids.length > 1 ? ' Вдвоём — +1 очко каждому.' : ''}</p>
    ${pl ? `<div class="planline" style="margin:0 0 8px">${ico('calendar')}<span>По плану: <b>${KINDS[pl.kind].name}</b>${pl.time ? ` в ${esc(pl.time)}` : ''}</span></div>` : ''}
    <div class="levels">${lvls}</div>
    <button class="btn big block accent" data-act="start" data-kind="${lv}" style="margin-top:10px">${ico('play')} Начать: ${KIND_TITLE[lv]}${pids.length > 1 ? ' вдвоём' : ''} · ${fmtMin(planDuration(lv, pids))}</button>
    <details class="inside"><summary>Что внутри: ${esc(summ)}</summary><div class="tiny" style="margin-top:6px">Нажми на упражнение — покажу анимацию и технику.</div>${inside}</details></div>`;
}
/* Мои тренировки — шаблоны: «Записать» открывает окно уже заполненным */
function ownTplCard() {
  const l = ownTplList();
  return `<div class="card"><div class="card-head"><h2>${hic('star')}Мои тренировки</h2><span class="tiny">${l.length ? `${l.length} из ${TPL_MAX}` : ''}</span></div>
    ${l.length ? `<div class="tpllist">${l.map(t => `<div class="tplrow"><span class="ri">${ico('star')}</span><span class="rt"><b>${esc(t.name)}</b><small>${esc(t.items.slice(0, 4).map(ownItemText).join(' · ') + (t.items.length > 4 ? '…' : '') + (t.min ? ` · ${t.min} мин` : ''))}</small></span><button class="btn small accent" data-act="tplLog" data-id="${esc(t.id)}">Записать</button><button class="iconbtn sm" data-act="tplDel" data-id="${esc(t.id)}" aria-label="Удалить «${esc(t.name)}»">${ico('trash')}</button></div>`).join('')}</div>`
      : `<p class="small muted" style="margin:0">Свой набор упражнений — например, «Пресс вечером» или «Игра + планка». Запиши тренировку как обычно и нажми в подсказке «Сохранить как мою» — она появится здесь и в окне записи, в «Повторить».</p>`}
    <button class="btn ghost block" data-act="tplNew" style="margin-top:12px">${ico('plus')} Новая своя тренировка</button></div>
    <p class="tiny" style="margin:4px 4px 0">Записанное по-своему засчитывается так же, как с тренером: от 4 минут — Минимум, от 12 минут и 3 упражнений — Короткая, от 25 минут и 5 упражнений — Полная.</p>`;
}

/* Ссылка открывается сама (обычный <a target=_blank>: работает и долгое нажатие «скопировать») — здесь только счётчик «Что нажимают» */
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('a.lnk-open')) track('linkOpen'); });

Object.assign(A, {
  trainSub: d => { UI.trainSub = d.v; saveUI(); render(); window.scrollTo(0, 0); },
  /* новая своя тренировка: окно записи, «Запомнить как мою» уже включено */
  tplNew: () => {
    DIARY = null; openManualWorkout(null, UI.who, today(), { noDraft: true, keepDate: true, keepWho: true });
    const k = $('#mw-keep'); if (k) { k.checked = true; const det = k.closest('details'); if (det) det.open = true; }
  },
  linkAdd: () => openLinkEdit(null),
  linkEdit: d => openLinkEdit(d.id),
  linkSave: d => {
    const el = $('#lk-url'); if (!el) return;
    if (!linkParse(el.value)) { toast('Вставь ссылку — например, https://youtu.be/…'); el.focus(); return; }
    if (!d.id && linksList().length >= LINKS_MAX) { toast(`Больше ${LINKS_MAX} закладок не помещается — удали ненужные`); return; }
    const x = linkSave({ id: d.id || null, url: el.value, title: $('#lk-title').value, note: $('#lk-note').value, min: $('#lk-min').value });
    if (!x) return;
    save(); closeModal(); render();
    toast(d.id ? '✏ Закладка сохранена' : '📌 Закладка добавлена');
  },
  linkDel: d => {
    const u = undoPoint(), x = linkDelete(d.id); if (!x) return;
    save(); closeModal(); render();
    toastUndo(`🗑 Закладка «${x.title}» удалена`, u);
  },
  /* Посмотрели видео — окно записи с названием и минутами закладки; упражнения можно дописать */
  linkLog: d => {
    const x = linkFind(d.id); if (!x) return;
    DIARY = null; if (UI.who !== 'both') UI.logPid = UI.who;
    openManualWorkout(null, UI.who, null, { noDraft: true });
    const nm = $('#mw-name'), m = $('#mw-min');
    if (nm) { nm.value = String(x.title || '').slice(0, 40); const det = nm.closest('details'); if (det) det.open = true; }
    if (m && x.min) m.value = x.min;
    /* видео-тренировка — комплекс движений: засчитывается как тренировка, а не как одно упражнение */
    const box = $('#mw-items');
    if (box) { box.insertAdjacentHTML('beforeend', mwRow({ n: 'Видео-тренировка', v: x.min || '', u: 'мин' })); }
    mwPreview();
  }
});
