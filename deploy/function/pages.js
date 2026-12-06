/* Ленивый тренер — страницы сервера: вход, регистрация, приглашение, о данных, сообщения.
   Без скриптов и внешних файлов: всё в одной странице, светлая и тёмная тема — по системе. */
'use strict';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const env = k => process.env[k] || '';
const SOURCE = () => env('LC_SOURCE') || 'https://github.com/virikon/lazy-coach';

const CSS = `:root{color-scheme:light;--ink:#0f1320;--ink2:#464e61;--card:rgba(255,255,255,.66);--line:rgba(255,255,255,.8);--edge:rgba(16,22,48,.1);--field:rgba(255,255,255,.92);--fline:rgba(16,22,48,.14);--bad:#d13434;--acc:#5a43df;
--art:radial-gradient(60% 40% at 6% -4%,rgba(118,86,255,.24),transparent 72%),radial-gradient(55% 34% at 104% 8%,rgba(46,150,255,.2),transparent 72%),radial-gradient(60% 34% at 96% 104%,rgba(255,128,78,.18),transparent 72%),linear-gradient(180deg,#f6f7fc,#edf0f8 55%,#f2eff6)}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--ink:#f1f3f9;--ink2:#b8becc;--card:rgba(24,27,38,.6);--line:rgba(255,255,255,.12);--edge:rgba(0,0,0,.35);--field:rgba(0,0,0,.28);--fline:rgba(255,255,255,.12);--bad:#ff6b6b;--acc:#a898ff;
--art:radial-gradient(70% 46% at 2% -8%,rgba(112,82,255,.42),transparent 72%),radial-gradient(60% 38% at 106% 12%,rgba(38,132,255,.24),transparent 72%),radial-gradient(70% 40% at 98% 108%,rgba(255,106,60,.18),transparent 72%),linear-gradient(180deg,#10121c,#0a0c12 52%,#0c0b12)}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px 16px;background:var(--art);background-color:#eef0f7;font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
@media(prefers-color-scheme:dark){body{background-color:#0a0c12}}
.box{width:min(400px,100%);padding:28px 24px 24px;border-radius:28px;background:var(--card);-webkit-backdrop-filter:blur(26px) saturate(180%);backdrop-filter:blur(26px) saturate(180%);border:1px solid var(--line);box-shadow:0 24px 60px -24px rgba(0,0,0,.45),0 0 0 1px var(--edge),inset 0 1px 0 rgba(255,255,255,.18)}
.box.wide{width:min(680px,100%)}
.mark{width:56px;height:56px;border-radius:18px;display:flex;align-items:center;justify-content:center;margin-bottom:16px;background:linear-gradient(145deg,#6d55f7,#5036d8);box-shadow:0 14px 30px -12px rgba(90,67,223,.7),inset 0 1px 0 rgba(255,255,255,.3)}
h1{font-size:26px;font-weight:740;letter-spacing:-.025em;margin:0 0 4px}h2{font-size:17px;margin:20px 0 6px}p,li{color:var(--ink2);font-size:14.5px}p{margin:0 0 14px}ul{padding-left:20px;margin:0 0 10px}
label{display:block;font-size:13.5px;font-weight:600;color:var(--ink2);margin:14px 0 6px}.hint{font-size:12.5px;color:var(--ink2);margin-top:5px;opacity:.85}
input[type=text],input[type=password]{width:100%;padding:13px 14px;border:1px solid var(--fline);border-radius:14px;font-size:16px;background:var(--field);color:var(--ink);outline:none}
input:focus{border-color:#7a63fb;box-shadow:0 0 0 3px rgba(122,99,251,.22)}
.check{display:flex;gap:10px;align-items:flex-start;font-weight:500;font-size:13.5px;margin-top:16px}.check input{width:20px;height:20px;margin:1px 0 0;flex:none;accent-color:#6d55f7}
button,.btn{display:block;width:100%;margin-top:22px;min-height:54px;padding:14px;border:0;border-radius:18px;background:linear-gradient(180deg,#6d55f7,#5036d8);color:#fff;font-size:17px;font-weight:650;cursor:pointer;text-align:center;text-decoration:none;box-shadow:0 12px 26px -12px rgba(90,67,223,.75),inset 0 1px 0 rgba(255,255,255,.26)}
button:active{transform:scale(.98)}
a{color:var(--acc)}.alt{margin-top:18px;font-size:14px;color:var(--ink2);text-align:center}.foot{margin-top:14px;font-size:12.5px;text-align:center}
.err{color:var(--bad);font-size:14px;font-weight:600;margin-top:12px}.note{font-size:13.5px;padding:10px 12px;border-radius:12px;background:rgba(122,99,251,.12);color:var(--ink);margin:0 0 6px}`;

const MARK = '<div class="mark" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 7v10M3.5 9.5v5M17.5 7v10M20.5 9.5v5M6.5 12h11"/></svg></div>';

const page = (title, body) => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="theme-color" content="#eef0f7" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#0a0c12" media="(prefers-color-scheme: dark)">
<meta name="robots" content="noindex"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icons/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icons/icon-192.png">
<style>${CSS}</style></head><body>${body}</body></html>`;

const foot = '<div class="foot"><a href="/privacy">Как хранятся данные</a></div>';

function login({ error, login: l, signup } = {}) {
  return page('Ленивый тренер — вход', `<form class="box" method="post" action="/login">${MARK}<h1>Ленивый тренер</h1>
<p>Тренировки дома — для пары и для себя. Войти достаточно один раз на каждом телефоне.</p>
<label for="l">Логин</label><input id="l" type="text" name="login" value="${esc(l)}" autocomplete="username" autocapitalize="none" spellcheck="false" required>
<label for="p">Пароль</label><input id="p" name="password" type="password" autocomplete="current-password" required>
<button type="submit">Войти</button>${error ? `<div class="err">${esc(error)}</div>` : ''}
<div class="alt">${signup ? 'Нет аккаунта? <a href="/signup">Создать</a>' : 'Регистрация — по приглашению: попроси ссылку у тех, кто уже пользуется.'}</div>${foot}</form>`);
}

/* invite — { kind, by } или null; first — самый первый аккаунт на пустом сервере */
function signup({ error, values = {}, invite, code, first, already } = {}) {
  const head = invite && invite.kind === 'partner'
    ? [`Общий дневник с ${invite.by}`, `${invite.by} зовёт тебя тренироваться вместе: записи, очки и прогресс будут общими на ваших телефонах.`]
    : invite ? [`Приглашение от ${invite.by}`, 'Создай аккаунт — у тебя будет свой дневник. Позвать партнёра можно потом, в приложении.']
      : first ? ['Первый аккаунт', 'Сервер пока пустой — создай свой аккаунт. Остальные смогут присоединиться по приглашению.']
        : ['Новый аккаунт', 'Логин и пароль — и можно начинать. Позвать партнёра можно потом, в приложении.'];
  return page('Ленивый тренер — регистрация', `<form class="box" method="post" action="/signup">${MARK}<h1>${esc(head[0])}</h1><p>${esc(head[1])}</p>
${already ? `<div class="note">Сейчас на этом телефоне вход как <b>${esc(already)}</b>. Новый аккаунт заменит этот вход.</div>` : ''}
<input type="hidden" name="code" value="${esc(code || '')}">
<label for="l">Логин</label><input id="l" type="text" name="login" value="${esc(values.login)}" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="32" required>
<div class="hint">Латинские буквы, цифры, «_» и «-», от 3 знаков. Его увидит партнёр.</div>
<label for="p">Пароль</label><input id="p" name="password" type="password" autocomplete="new-password" minlength="8" required>
<div class="hint">Не короче 8 знаков. Восстановить пароль нельзя — запиши его.</div>
<label for="p2">Пароль ещё раз</label><input id="p2" name="password2" type="password" autocomplete="new-password" minlength="8" required>
<label class="check"><input type="checkbox" name="consent" value="1" required><span>Согласен(на) на хранение моих данных, в том числе веса и самочувствия, чтобы приложение работало. <a href="/privacy" target="_blank">Подробнее</a></span></label>
<button type="submit">Создать аккаунт</button>${error ? `<div class="err">${esc(error)}</div>` : ''}
<div class="alt">Уже есть аккаунт? <a href="/">Войти</a></div></form>`);
}

function msg(title, text, link = ['/', 'Ко входу']) {
  return page(`Ленивый тренер — ${title}`, `<div class="box">${MARK}<h1>${esc(title)}</h1><p>${esc(text)}</p>${link ? `<a class="btn" href="${esc(link[0])}">${esc(link[1])}</a>` : ''}</div>`);
}

function privacy() {
  const contact = env('LC_CONTACT');
  return page('Ленивый тренер — как хранятся данные', `<div class="box wide">${MARK}<h1>Как хранятся данные</h1>
<p>Коротко: только то, что нужно приложению, только для вас, удаляется по кнопке.</p>
<h2>Что хранится на сервере</h2><ul>
<li>Логин и хеш пароля. Сам пароль не хранится и восстановить его нельзя.</li>
<li>То, что вы вносите в приложение: тренировки, вес и замеры, дневник, заметки, настройки.</li>
<li>Подписка на уведомления, если вы включили напоминания.</li>
<li>Счётчики неудачных попыток входа и регистрации — для защиты от перебора, удаляются через час.</li></ul>
<h2>Зачем</h2><p>Только чтобы приложение работало: общие данные на ваших телефонах и напоминания. Без рекламы, без продажи и передачи третьим лицам.</p>
<h2>Кто видит</h2><p>Вы и ваш партнёр, если вы в одном общем дневнике. Технический доступ к базе есть у того, кто держит этот сервер.</p>
<h2>Здоровье</h2><p>Вес, замеры и самочувствие — сведения о здоровье. Создавая аккаунт, вы соглашаетесь хранить их здесь ради работы приложения. Советы приложения — не медицинская рекомендация: при боли, онемении или головокружении — к врачу.</p>
<h2>Отчёт для ИИ</h2><p>Отчёт вы копируете сами и сами решаете, в какой чат его вставить. Сервер его никуда не отправляет.</p>
<h2>Как удалить</h2><p>«Ещё → Аккаунт → Удалить аккаунт». Если вы в общем дневнике один (одна), удаляются все его данные. Копию можно сохранить заранее: «Ещё → Данные и ИИ → Сохранить копию». Из резервных копий базы данные исчезают, когда истекает срок их хранения.</p>
${contact ? `<h2>Связаться</h2><p>${esc(contact)}</p>` : ''}
<h2>Код</h2><p>Приложение с открытым кодом: <a href="${esc(SOURCE())}">${esc(SOURCE().replace(/^https?:\/\//, ''))}</a>. Его можно запустить и на своём сервере.</p>
<a class="btn" href="/">Назад</a></div>`);
}

module.exports = { login, signup, msg, privacy, esc };
