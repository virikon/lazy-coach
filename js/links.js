/* Ленивый тренер — вкладка «Закладки»: свои ссылки на видео-тренировки и сайты, открываются в один тап.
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
function renderLinks() {
  const l = linksList();
  return topbar('Закладки', 'видео и сайты — открыть в один тап')
    + (l.length ? `<div class="menu lnks">${l.map(linkRow).join('')}</div>`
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

/* Ссылка открывается сама (обычный <a target=_blank>: работает и долгое нажатие «скопировать») — здесь только счётчик «Что нажимают» */
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('a.lnk-open')) track('linkOpen'); });

Object.assign(A, {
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
    mwPreview();
  }
});
