/* Ленивый тренер — линейные иконки интерфейса (свой набор, без библиотек).
   Сетка 24×24, обводка и скругления задаются в CSS (.ico), поэтому все иконки одного веса.
   ico('flame') — inline <svg><use>; спрайт из <symbol> вставляется в документ один раз.
   emoIco('🔥') — иконка вместо эмодзи из данных (заметки, сценарии, правила еды, отметки); неизвестное эмодзи остаётся как есть. */
'use strict';

const ICO = {
  /* вкладки */
  home: '<path d="M4 10.4 12 4l8 6.4V19a1.2 1.2 0 0 1-1.2 1.2h-4.3v-5.6h-5v5.6H5.2A1.2 1.2 0 0 1 4 19z"/>',
  book: '<path d="M5.5 5A1.8 1.8 0 0 1 7.3 3.2H19v14.6H7.3a1.8 1.8 0 0 0-1.8 1.8z"/><path d="M5.5 19.6a1.8 1.8 0 0 0 1.8 1.8H19v-3.6"/><path d="M9.5 7.7h5.5M9.5 11.2h3.5"/>',
  chart: '<path d="M4 4v16h16"/><path d="m7.5 14.5 3.6-4.1 3 2.6 5-6"/>',
  dumbbell: '<path d="M6.5 7v10M3.5 9.5v5M17.5 7v10M20.5 9.5v5M6.5 12h11"/>',
  grid: '<rect x="4" y="4" width="6.6" height="6.6" rx="1.8"/><rect x="13.4" y="4" width="6.6" height="6.6" rx="1.8"/><rect x="4" y="13.4" width="6.6" height="6.6" rx="1.8"/><rect x="13.4" y="13.4" width="6.6" height="6.6" rx="1.8"/>',
  bookmark: '<path d="M6.6 4.6a1.4 1.4 0 0 1 1.4-1.4h8a1.4 1.4 0 0 1 1.4 1.4v15.8L12 16.6l-5.4 3.8z"/>',
  link: '<path d="M10.2 13.8a4 4 0 0 0 5.7 0l3.1-3.1a4 4 0 0 0-5.7-5.7l-1.1 1.1"/><path d="M13.8 10.2a4 4 0 0 0-5.7 0L5 13.3a4 4 0 0 0 5.7 5.7l1.1-1.1"/>',
  external: '<path d="M13.6 4.4h6v6M19.6 4.4l-8.2 8.2"/><path d="M17.6 13.8v4.4a1.6 1.6 0 0 1-1.6 1.6H5.8a1.6 1.6 0 0 1-1.6-1.6V8a1.6 1.6 0 0 1 1.6-1.6h4.4"/>',
  /* действия */
  play: '<path d="M8 5.6v12.8a.8.8 0 0 0 1.2.7l10-6.4a.8.8 0 0 0 0-1.4l-10-6.4A.8.8 0 0 0 8 5.6z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6.5" y="5" width="3.6" height="14" rx="1.1" fill="currentColor" stroke="none"/><rect x="13.9" y="5" width="3.6" height="14" rx="1.1" fill="currentColor" stroke="none"/>',
  prev: '<path d="M18 6.6v10.8a.8.8 0 0 1-1.2.7L9 12.7a.8.8 0 0 1 0-1.4l7.8-5.4a.8.8 0 0 1 1.2.7z" fill="currentColor" stroke="none"/><path d="M6.3 6v12"/>',
  next: '<path d="M6 6.6v10.8a.8.8 0 0 0 1.2.7l7.8-5.4a.8.8 0 0 0 0-1.4L7.2 5.9A.8.8 0 0 0 6 6.6z" fill="currentColor" stroke="none"/><path d="M17.7 6v12"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.2" fill="currentColor" stroke="none"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  check: '<path d="m5 12.6 4.4 4.4L19 7.4"/>',
  checkc: '<circle cx="12" cy="12" r="8.8"/><path d="m8.2 12.3 2.6 2.6 5-5.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  chevr: '<path d="m9.5 5.8 6.2 6.2-6.2 6.2"/>',
  chevl: '<path d="m14.5 5.8-6.2 6.2 6.2 6.2"/>',
  chevd: '<path d="m5.8 9.5 6.2 6.2 6.2-6.2"/>',
  chevu: '<path d="m5.8 14.5 6.2-6.2 6.2 6.2"/>',
  arrowr: '<path d="M4.5 12h15M14 6.5l5.5 5.5-5.5 5.5"/>',
  arrowup: '<path d="M12 19.5v-15M6 10.5l6-6 6 6"/>',
  edit: '<path d="M15.3 4.7a2.2 2.2 0 0 1 3.1 3.1L8.2 18 4 19.9 5.9 15.8z"/><path d="m13.7 6.3 3.1 3.1"/>',
  note: '<path d="M6.2 3.5h8.3l4.3 4.3v12a.8.8 0 0 1-.8.8H6.2a.8.8 0 0 1-.8-.8V4.3a.8.8 0 0 1 .8-.8z"/><path d="M14.3 3.6v4.4h4.4M8.6 12.4h6.8M8.6 16h4.6"/>',
  notebook: '<rect x="5" y="3.4" width="14" height="17.2" rx="2"/><path d="M9 3.4v17.2M12.3 8h3.6M12.3 11.4h3.6"/>',
  trash: '<path d="M4.5 6.8h15M9.6 6.8V4.6h4.8v2.2"/><path d="m6.5 6.8.8 12.2a1.4 1.4 0 0 0 1.4 1.3h6.6a1.4 1.4 0 0 0 1.4-1.3l.8-12.2"/><path d="M10.2 10.8v5.6M13.8 10.8v5.6"/>',
  copy: '<rect x="8.4" y="8.4" width="11.6" height="11.6" rx="2.2"/><path d="M15.6 8.4V6.2A2.2 2.2 0 0 0 13.4 4H6.2A2.2 2.2 0 0 0 4 6.2v7.2a2.2 2.2 0 0 0 2.2 2.2h2.2"/>',
  download: '<path d="M12 4v11M7 10.4l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 16V4.6M7 9.4l5-5 5 5M5 20h14"/>',
  share: '<path d="M12 14.5V3.8M7.6 8 12 3.6 16.4 8"/><path d="M5.2 11.4v7.2a1.6 1.6 0 0 0 1.6 1.6h10.4a1.6 1.6 0 0 0 1.6-1.6v-7.2"/>',
  refresh: '<path d="M19.6 12.4A7.6 7.6 0 1 1 17.4 6.6"/><path d="M19.8 3.8v5h-5"/>',
  repeat: '<path d="M4.2 11.2V10a4 4 0 0 1 4-4h11.2M16 2.6 19.4 6 16 9.4"/><path d="M19.8 12.8V14a4 4 0 0 1-4 4H4.6M8 21.4 4.6 18 8 14.6"/>',
  swap: '<path d="M4.5 8.4h14M15 4.9l3.5 3.5-3.5 3.5M19.5 15.6h-14M9 12.1l-3.5 3.5L9 19.1"/>',
  undo: '<path d="M9 14.4 4.6 10 9 5.6"/><path d="M4.6 10h10.2a4.9 4.9 0 0 1 0 9.8H12"/>',
  arrowsh: '<path d="M3.6 12h16.8M7 8.6 3.6 12 7 15.4M17 8.6l3.4 3.4-3.4 3.4"/>',
  /* состояние и система */
  cloud: '<path d="M7.4 18.6h10.2a3.9 3.9 0 0 0 .5-7.8 6 6 0 0 0-11.6-1.4 4.6 4.6 0 0 0 .9 9.2z"/>',
  lock: '<rect x="5" y="10.4" width="14" height="10" rx="2.2"/><path d="M8.2 10.4V8a3.8 3.8 0 0 1 7.6 0v2.4"/>',
  alert: '<path d="M10.3 4.3a2 2 0 0 1 3.4 0l7.4 12.8a2 2 0 0 1-1.7 3H4.6a2 2 0 0 1-1.7-3z"/><path d="M12 9.6v4.2"/><circle cx="12" cy="16.9" r=".9" fill="currentColor" stroke="none"/>',
  info: '<circle cx="12" cy="12" r="8.8"/><path d="M12 11v5.4"/><circle cx="12" cy="7.9" r=".95" fill="currentColor" stroke="none"/>',
  help: '<circle cx="12" cy="12" r="8.8"/><path d="M9.6 9.5a2.5 2.5 0 0 1 4.9.7c0 1.7-2.5 2.1-2.5 3.7"/><circle cx="12" cy="16.9" r=".95" fill="currentColor" stroke="none"/>',
  bell: '<path d="M6.2 16.4v-5.2a5.8 5.8 0 0 1 11.6 0v5.2l1.5 2H4.7z"/><path d="M10 20.6a2 2 0 0 0 4 0"/>',
  volume: '<path d="M4 9.4h3.4L12 5.6v12.8l-4.6-3.8H4z"/><path d="M15.4 9.2a4 4 0 0 1 0 5.6M18 6.6a7.6 7.6 0 0 1 0 10.8"/>',
  vibrate: '<rect x="8" y="4" width="8" height="16" rx="2.2"/><path d="M4.6 9v6M19.4 9v6"/>',
  moon: '<path d="M19.4 14.6A7.9 7.9 0 0 1 9.4 4.6a7.9 7.9 0 1 0 10 10z"/>',
  sun: '<circle cx="12" cy="12" r="3.9"/><path d="M12 2.8v1.9M12 19.3v1.9M2.8 12h1.9M19.3 12h1.9M5.5 5.5l1.3 1.3M17.2 17.2l1.3 1.3M5.5 18.5l1.3-1.3M17.2 6.8l1.3-1.3"/>',
  contrast: '<circle cx="12" cy="12" r="8.6"/><path d="M12 3.4v17.2a8.6 8.6 0 0 0 0-17.2z" fill="currentColor" stroke="none"/>',
  sliders: '<path d="M4 7.2h9M17.2 7.2H20M4 16.8h2.8M11 16.8h9"/><circle cx="15.1" cy="7.2" r="2.1"/><circle cx="8.9" cy="16.8" r="2.1"/>',
  database: '<ellipse cx="12" cy="6" rx="7" ry="2.6"/><path d="M5 6v12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6M5 12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6"/>',
  devices: '<rect x="3.4" y="5" width="7.6" height="14" rx="1.8"/><rect x="13" y="5" width="7.6" height="14" rx="1.8"/><path d="M6.4 16.2h1.6M16 16.2h1.6"/>',
  phone: '<rect x="6.5" y="3" width="11" height="18" rx="2.6"/><path d="M12 7.6v6.8M9.4 11.8l2.6 2.6 2.6-2.6"/>',
  phoneoff: '<rect x="7" y="3.4" width="10" height="17.2" rx="2.2"/><path d="m4 4 16 16"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.4"/><path d="m15.6 15.6 4.6 4.6"/>',
  sparkle: '<path d="M11 3.6c.6 4 2.6 6 6.6 6.6-4 .6-6 2.6-6.6 6.6-.6-4-2.6-6-6.6-6.6 4-.6 6-2.6 6.6-6.6z"/><path d="M18.4 14.8c.3 1.7 1 2.4 2.6 2.6-1.6.3-2.3 1-2.6 2.6-.3-1.6-1-2.3-2.6-2.6 1.6-.2 2.3-.9 2.6-2.6z"/>',
  bulb: '<path d="M9.2 17.6h5.6M10.2 20.6h3.6"/><path d="M12 3.4a6 6 0 0 0-3.6 10.8c.5.4.7.9.7 1.5v1.9h5.8v-1.9c0-.6.2-1.1.7-1.5A6 6 0 0 0 12 3.4z"/>',
  hash: '<path d="M9.6 4 8 20M16 4l-1.6 16M4.6 9h15M4 15h15"/>',
  /* время и план */
  calendar: '<rect x="4" y="5" width="16" height="15.4" rx="2.2"/><path d="M4 9.6h16M8.4 3v4M15.6 3v4"/>',
  calcheck: '<rect x="4" y="5" width="16" height="15.4" rx="2.2"/><path d="M4 9.6h16M8.4 3v4M15.6 3v4M9.2 14.6l2 2 3.8-3.8"/>',
  clock: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.4V12l3 1.9"/>',
  timer: '<circle cx="12" cy="13.4" r="7.4"/><path d="M12 9.6v3.8l2.4 1.5M9.8 3h4.4M12 3v3"/>',
  alarm: '<circle cx="12" cy="13" r="7"/><path d="M12 9.6V13l2.4 1.5M5.2 4.4 3 6.6M18.8 4.4 21 6.6"/>',
  hourglass: '<path d="M6.8 3.6h10.4M6.8 20.4h10.4"/><path d="M8.2 3.6v2.6a4 4 0 0 0 1.5 3.1L12 11.2l2.3-1.9a4 4 0 0 0 1.5-3.1V3.6M8.2 20.4v-2.6a4 4 0 0 1 1.5-3.1l2.3-1.9 2.3 1.9a4 4 0 0 1 1.5 3.1v2.6"/>',
  flag: '<path d="M5.5 21V4"/><path d="M5.5 4.6h11.4l-2.2 4 2.2 4H5.5"/>',
  /* игра и мотивация */
  flame: '<path d="M12 21c3.6 0 6.2-2.6 6.2-6.1 0-3.3-2-5.7-3.6-7.3-.3 1.9-1.2 3.1-2.5 3.6.3-2.9-.8-5.9-3.1-7.6.2 3.1-1.5 5.1-3 7.1A6.6 6.6 0 0 0 5.8 15c0 3.4 2.6 6 6.2 6z"/>',
  card: '<rect x="5.8" y="3.4" width="12.4" height="17.2" rx="2.2"/><path d="m12 8.2 2.4 3.8-2.4 3.8-2.4-3.8z"/>',
  thermo: '<path d="M14.2 14.6V5.4a2.2 2.2 0 0 0-4.4 0v9.2a4 4 0 1 0 4.4 0z"/><path d="M12 9.5v7"/>',
  target: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r=".9" fill="currentColor" stroke="none"/>',
  star: '<path d="m12 3.8 2.5 5.1 5.6.8-4.1 4 1 5.6-5-2.7-5 2.7 1-5.6-4.1-4 5.6-.8z"/>',
  trophy: '<path d="M7.8 4h8.4v5a4.2 4.2 0 0 1-8.4 0z"/><path d="M7.8 5.8H4.9a3.1 3.1 0 0 0 3.2 4.2M16.2 5.8h2.9a3.1 3.1 0 0 1-3.2 4.2M12 13.2v4M8.6 20.4h6.8M9.6 17.2h4.8v3.2H9.6z"/>',
  medal: '<circle cx="12" cy="15" r="5.4"/><path d="M8.6 10.8 6 3.6h4l2 4.2 2-4.2h4l-2.6 7.2"/><path d="M12 12.6v4.8M10.4 14l1.6-1.4"/>',
  gift: '<rect x="3.6" y="7.6" width="16.8" height="4" rx="1.1"/><path d="M5.2 11.6v8a1 1 0 0 0 1 1h11.6a1 1 0 0 0 1-1v-8M12 7.6v13"/><path d="M12 7.6C10.6 4.2 6.8 3.9 7.2 6.4c.2 1.2 2.6 1.2 4.8 1.2zm0 0c1.4-3.4 5.2-3.7 4.8-1.2-.2 1.2-2.6 1.2-4.8 1.2z"/>',
  coins: '<ellipse cx="12" cy="6.6" rx="6.6" ry="2.6"/><path d="M5.4 6.6v5.2c0 1.4 3 2.6 6.6 2.6s6.6-1.2 6.6-2.6V6.6M5.4 11.8V17c0 1.4 3 2.6 6.6 2.6s6.6-1.2 6.6-2.6v-5.2"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3.6"/><circle cx="8.6" cy="8.6" r="1.15" fill="currentColor" stroke="none"/><circle cx="15.4" cy="8.6" r="1.15" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none"/><circle cx="8.6" cy="15.4" r="1.15" fill="currentColor" stroke="none"/><circle cx="15.4" cy="15.4" r="1.15" fill="currentColor" stroke="none"/>',
  bolt: '<path d="M13.2 3 5.6 13.4H12l-1.2 7.6 7.6-10.4H12z"/>',
  heart: '<path d="M12 19.8s-7.6-4.6-7.6-10a4.3 4.3 0 0 1 7.6-2.7 4.3 4.3 0 0 1 7.6 2.7c0 5.4-7.6 10-7.6 10z"/>',
  sprout: '<path d="M12 20.6v-9.4"/><path d="M12 11.2C12 7.3 9.6 5.2 5 5.2c0 3.9 2.4 6 7 6zm0 2.2c0-3.6 2.4-5.6 7-5.6 0 3.6-2.4 5.6-7 5.6z"/>',
  /* люди */
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.6 20.4c.5-4 3.5-6.4 7.4-6.4s6.9 2.4 7.4 6.4"/>',
  users: '<circle cx="9" cy="8.2" r="3.2"/><path d="M3 19.6c.4-3.4 2.8-5.6 6-5.6s5.6 2.2 6 5.6"/><path d="M15.6 5a3.2 3.2 0 0 1 0 6.3M17.6 14.4c2 .7 3.1 2.6 3.4 5.2"/>',
  neck: '<circle cx="12" cy="6.4" r="3.4"/><path d="M10.4 9.6v3.2M13.6 9.6v3.2"/><path d="M4.4 20.6c.5-4.4 3.4-7.4 7.6-7.4s7.1 3 7.6 7.4"/>',
  signature: '<path d="M14.6 4.6a2.1 2.1 0 0 1 3 3L8.4 16.8 4.8 18l1.2-3.6z"/><path d="M4 21h16"/>',
  cap: '<path d="M2.6 9.4 12 5l9.4 4.4L12 13.8z"/><path d="M6.4 11.4v4.4c1.6 1.4 3.6 2 5.6 2s4-.6 5.6-2v-4.4M21.4 9.4v5"/>',
  bookopen: '<path d="M3 5.4c3-1.1 6-.9 9 1.1 3-2 6-2.2 9-1.1v13.8c-3-1.1-6-.9-9 1.1-3-2-6-2.2-9-1.1z"/><path d="M12 6.5v13.8"/>',
  mat: '<path d="M7.2 9h12.4a1.4 1.4 0 0 1 1.4 1.4v8.2a1.4 1.4 0 0 1-1.4 1.4H7.2"/><circle cx="7.2" cy="14.5" r="5.5"/><circle cx="7.2" cy="14.5" r="2"/>',
  band: '<ellipse cx="12" cy="12" rx="8.4" ry="4.6"/><ellipse cx="12" cy="12" rx="5.2" ry="2"/>',
  pin: '<path d="M9 3.8h6l-1 5.2 3 3v1.6H7V12l3-3z"/><path d="M12 13.6v6.8"/>',
  mappin: '<path d="M12 21s-6.4-5.9-6.4-11a6.4 6.4 0 0 1 12.8 0c0 5.1-6.4 11-6.4 11z"/><circle cx="12" cy="10" r="2.3"/>',
  smile: '<circle cx="12" cy="12" r="8.6"/><path d="M8.6 14.2a4.1 4.1 0 0 0 6.8 0"/><circle cx="9.2" cy="9.8" r=".95" fill="currentColor" stroke="none"/><circle cx="14.8" cy="9.8" r=".95" fill="currentColor" stroke="none"/>',
  /* измерения и активность */
  scale: '<rect x="4" y="4" width="16" height="16" rx="4.2"/><path d="M8.4 9.6a4.6 4.6 0 0 1 7.2 0"/><path d="m12 11.2 1.4-2.1"/>',
  ruler: '<rect x="2.6" y="8" width="18.8" height="8" rx="1.6"/><path d="M6.4 8v3M9.8 8v4.6M13.2 8v3M16.6 8v4.6"/>',
  gauge: '<path d="M4.2 16.4a7.8 7.8 0 1 1 15.6 0"/><path d="m12 16.4 3.6-4.6"/><path d="M4.2 16.4h2M17.8 16.4h2M12 8.6v1.6"/><circle cx="12" cy="16.4" r="1" fill="currentColor" stroke="none"/>',
  camera: '<path d="M4 8.6A1.6 1.6 0 0 1 5.6 7h2.2l1.5-2.2h5.4L16.2 7h2.2A1.6 1.6 0 0 1 20 8.6v8.8a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 17.4z"/><circle cx="12" cy="12.8" r="3.3"/>',
  steps: '<ellipse cx="8.2" cy="8" rx="2.6" ry="4.3"/><path d="M6.6 15.8h3.2"/><ellipse cx="15.8" cy="11.4" rx="2.6" ry="4.3"/><path d="M14.2 19.2h3.2"/>',
  tv: '<rect x="3" y="6" width="18" height="12.6" rx="2.2"/><path d="M8.4 21h7.2M9 3l3 3 3-3"/>',
  activity: '<path d="M3 12h3.8l2.6-6.2 5.2 12.4 2.6-6.2H21"/>',
  walk: '<circle cx="13.2" cy="4.6" r="1.8"/><path d="m9.2 20.6 2.4-5.6 2.6 2.4v3.2M7.6 11.4l2.8-3.4h3l2 3.8 2.4 1M11.6 15l1-6.6"/>',
  gamepad: '<rect x="2.8" y="7.4" width="18.4" height="10.4" rx="5.2"/><path d="M7.6 10.4v4.4M5.4 12.6h4.4"/><circle cx="15.4" cy="11.4" r="1" fill="currentColor" stroke="none"/><circle cx="17.8" cy="13.8" r="1" fill="currentColor" stroke="none"/>',
  stretch: '<circle cx="12" cy="5" r="1.9"/><path d="M4.6 10.6 12 9l7.4 1.6M12 9v5.6M8 20.2l4-5.6 4 5.6"/>',
  sofa: '<path d="M5 11V8.6A2.6 2.6 0 0 1 7.6 6h8.8A2.6 2.6 0 0 1 19 8.6V11"/><path d="M3.4 12.6a1.6 1.6 0 0 1 3.2 0v1h10.8v-1a1.6 1.6 0 0 1 3.2 0V17a1 1 0 0 1-1 1H4.4a1 1 0 0 1-1-1z"/><path d="M6 18v2M18 18v2"/>',
  car: '<path d="M3.6 16v-3.4l2.1-5.1A2 2 0 0 1 7.6 6.2h8.8a2 2 0 0 1 1.9 1.3l2.1 5.1V16a1 1 0 0 1-1 1H4.6a1 1 0 0 1-1-1z"/><path d="M3.6 12.6h16.8M6.2 17v2M17.8 17v2"/><circle cx="7.6" cy="14.8" r=".95" fill="currentColor" stroke="none"/><circle cx="16.4" cy="14.8" r=".95" fill="currentColor" stroke="none"/>',
  video: '<rect x="3" y="5.4" width="18" height="13.2" rx="2.6"/><path d="M10.4 9.4v5.2a.4.4 0 0 0 .6.3l4.2-2.6a.4.4 0 0 0 0-.6L11 9.1a.4.4 0 0 0-.6.3z" fill="currentColor" stroke="none"/>',
  ban: '<circle cx="12" cy="12" r="8.6"/><path d="m5.9 5.9 12.2 12.2"/>',
  wind: '<path d="M3 8.6h10.6a2.5 2.5 0 1 0-2.5-2.5M3 12.6h14.6a2.5 2.5 0 1 1-2.5 2.5M3 16.6h6.6"/>',
  trendup: '<path d="M3.6 17 9.4 11.2l4 4L20.4 8"/><path d="M15.2 8h5.2v5.2"/>',
  trenddown: '<path d="M3.6 7 9.4 12.8l4-4 7 7.2"/><path d="M15.2 16h5.2v-5.2"/>',
  /* еда и привычки */
  utensils: '<path d="M7 3v8M4.8 3v5.2a2.2 2.2 0 0 0 4.4 0V3M7 11v10"/><path d="M17.2 21V3c-2 1-3.2 3.6-3.2 6.6v3.6h3.2"/>',
  cup: '<path d="M6 7.6h12l-1.3 11.8a1.6 1.6 0 0 1-1.6 1.4H8.9a1.6 1.6 0 0 1-1.6-1.4z"/><path d="m12 7.6 1.9-4.4h3M6.6 12.2h10.8"/>',
  cookie: '<path d="M20.4 12.6a8.5 8.5 0 1 1-8.9-9 3 3 0 0 0 4 4 3 3 0 0 0 4.9 5z"/><circle cx="9" cy="10" r=".95" fill="currentColor" stroke="none"/><circle cx="14.2" cy="15" r=".95" fill="currentColor" stroke="none"/><circle cx="9.2" cy="15.6" r=".95" fill="currentColor" stroke="none"/>',
  egg: '<path d="M12 3.4c3.4 0 6.2 5.4 6.2 9.6a6.2 6.2 0 0 1-12.4 0c0-4.2 2.8-9.6 6.2-9.6z"/>',
  leaf: '<path d="M5.6 18.4C5.1 10 10 5.1 19.6 4.6 19.1 14.2 14.2 19 5.6 18.4z"/><path d="m4.6 19.6 8.6-8.6"/>',
  mug: '<path d="M5 7h10v12a1.6 1.6 0 0 1-1.6 1.6H6.6A1.6 1.6 0 0 1 5 19z"/><path d="M15 9.6h2.2a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H15M8.4 10.6v6.4M11.6 10.6v6.4M5 7a2.4 2.4 0 0 1 2.4-3h5.2A2.4 2.4 0 0 1 15 7"/>',
  burger: '<path d="M4.4 11h15.2a7.6 7.6 0 0 0-15.2 0z"/><path d="M3.8 14.4h16.4M5 17.6h14a1.6 1.6 0 0 1-1.6 1.6H6.6A1.6 1.6 0 0 1 5 17.6z"/>',
  candy: '<circle cx="12" cy="12" r="4.2"/><path d="m9 9-3.4-3.4-1.4 3.2 1.6 1.2M15 15l3.4 3.4 1.4-3.2-1.6-1.2"/>',
  bowl: '<path d="M3.6 11.2h16.8a8.4 8.4 0 0 1-16.8 0z"/><path d="M8.4 20.4h7.2M14 11.2l4-6.6"/>',
  drop: '<path d="M12 3.6S6 10.1 6 14.4a6 6 0 0 0 12 0c0-4.3-6-10.8-6-10.8z"/>',
  pill: '<path d="M10.4 4.8a4.8 4.8 0 0 1 6.8 6.8l-5.6 5.6a4.8 4.8 0 0 1-6.8-6.8z"/><path d="m7.6 7.6 6.8 6.8"/>',
  apple: '<path d="M12 7.6c-2-1.5-6.6-1.4-6.6 4 0 4 2.6 8.6 4.6 8.6 1 0 1.4-.5 2-.5s1 .5 2 .5c2 0 4.6-4.6 4.6-8.6 0-5.4-4.6-5.5-6.6-4z"/><path d="M12 7.6c0-2 1-3.6 3-4.2"/>',
  sunrise: '<path d="M3.6 18.4h16.8M7 15a5 5 0 0 1 10 0"/><path d="M12 4.6v3M5.6 8.6 7 10M18.4 8.6 17 10M2.6 15h2M19.4 15h2"/>',
  cart: '<path d="M3 4h2.2l2.1 10.4a1.6 1.6 0 0 0 1.6 1.3h8.6a1.6 1.6 0 0 0 1.6-1.2L20.6 8H6.2"/><circle cx="9.6" cy="19.4" r="1.3"/><circle cx="17" cy="19.4" r="1.3"/>'
};
/* У вкладок свои иконки — те же, что в наборе */
const TAB_ICO = { today: 'home', food: 'utensils', diary: 'book', train: 'dumbbell', more: 'grid' };

/* Эмодзи из данных → иконка набора (вариационный селектор FE0F отбрасывается) */
const EMO = {
  '⚠': 'alert', '🤖': 'sparkle', '⏰': 'alarm', '🎲': 'dice', '🃏': 'card', '🔁': 'repeat', '📍': 'mappin', '📏': 'ruler', '💪': 'dumbbell',
  '📈': 'trendup', '📉': 'trenddown', '💧': 'drop', '🔎': 'search', '🔍': 'search', '📲': 'devices', '🍽': 'utensils', '✍': 'signature', '🗓': 'calendar',
  '📅': 'calendar', '🎯': 'target', '🔥': 'flame', '✅': 'checkc', '✓': 'check', '💡': 'bulb', '📊': 'chart', '🔬': 'search', '👀': 'users',
  '🌊': 'hourglass', '⏱': 'timer', '📒': 'note', '☁': 'cloud', '🔒': 'lock', '🔄': 'refresh', '📋': 'copy', '⬇': 'download', '⬆': 'arrowup',
  '🐷': 'coins', '🎁': 'gift', '🔔': 'bell', '📸': 'camera', '⚖': 'scale', '🦒': 'neck', '⚡': 'bolt', '🏠': 'mat', '❓': 'help', '🎗': 'band',
  '💾': 'database', '🚀': 'flag', '😩': 'sofa', '👶': 'moon', '🚗': 'car', '🤕': 'neck', '🤒': 'thermo', '🧠': 'bulb', '🧸': 'heart',
  '📚': 'bookopen', '📖': 'bookopen', '🎓': 'cap', '👤': 'user', '👫': 'users', '🤝': 'users', '⭐': 'star', '🏅': 'medal', '🏆': 'trophy',
  '➕': 'plus', '＋': 'plus', '🥤': 'cup', '🍪': 'cookie', '🍗': 'egg', '🥗': 'leaf', '🕘': 'clock', '🍺': 'mug', '🍔': 'burger', '🍬': 'candy',
  '🥣': 'bowl', '😴': 'moon', '🚶': 'walk', '💊': 'pill', '📵': 'phoneoff', '🧘': 'stretch', '📌': 'pin', '🍎': 'apple', '🚭': 'ban', '📺': 'tv',
  '👣': 'steps', '🏋': 'dumbbell', '🦾': 'dumbbell', '👟': 'steps', '💥': 'bolt', '🌋': 'flame', '🐦‍🔥': 'repeat', '😤': 'bolt', '💞': 'heart',
  '🦉': 'moon', '🐓': 'sunrise', '👖': 'ruler', '🎉': 'trophy', '🌙': 'moon', '☀': 'sun', '🌗': 'contrast', '⚙': 'sliders', '🎨': 'contrast',
  '📝': 'note', '📓': 'notebook', '🗑': 'trash', '✏': 'edit', '🔊': 'volume', '📳': 'vibrate', '🌱': 'sprout', '🏃': 'activity', '😊': 'smile',
  '😄': 'smile', '🔢': 'hash', '↺': 'repeat', '↩': 'undo', '⏹': 'stop', '⏸': 'pause', '▶': 'play', '⏮': 'prev', '⏭': 'next', '⛔': 'ban',
  '🌬': 'wind', '🎬': 'video', '📤': 'share', '🏖': 'hourglass', '🛋': 'sofa', '📱': 'phone', '🏡': 'home', '🏁': 'flag', '🧩': 'swap',
  '😉': '', '👋': '', '👍': 'checkc'
};
const _emoKey = e => String(e || '').replace(/️/g, '').trim();
const ico = (name, cls) => ICO[name] ? `<svg class="ico${cls ? ' ' + cls : ''}" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>` : '';
const emoName = e => EMO[_emoKey(e)] || '';
/* иконка для эмодзи из данных; fallback — эмодзи или запасная иконка */
const emoIco = (e, cls, fallback) => { const n = emoName(e); return n ? ico(n, cls) : fallback ? ico(fallback, cls) : e ? `<span class="emo${cls ? ' ' + cls : ''}" aria-hidden="true">${e}</span>` : ''; };
/* Первое эмодзи в начале строки: «🎲 Выбрать фант» → { e: '🎲', rest: 'Выбрать фант' } */
const EMO_RE = /^\s*((?:\p{Extended_Pictographic}|[↺↩✓＋■▶⏹⏸⏮⏭])(?:️|‍\p{Extended_Pictographic})*)\s*/u;
function leadEmo(s) { const m = String(s || '').match(EMO_RE); return m ? { e: m[1], rest: String(s).slice(m[0].length) } : { e: '', rest: String(s || '') }; }
/* «🎲 Выбрать фант» → иконка + текст (текст уже экранирован вызывающим) */
const iconLabel = s => { const { e, rest } = leadEmo(s); const n = emoName(e); return n ? `${ico(n)}${rest}` : e ? rest : s; };
const stripEmo = s => String(s || '').replace(/(?:\p{Extended_Pictographic})(?:️|‍\p{Extended_Pictographic})*\s?/gu, '').replace(/\s{2,}/g, ' ').trim();
/* Плашка с иконкой для заголовков карточек и окон; tint: good | warn | bad | p1 | p2 | ink | flame */
const hic = (name, tint) => `<span class="hic${tint ? ' t-' + tint : ''}">${ico(name)}</span>`;
/* Заголовок с эмодзи в начале (подсказки, сценарии) → плашка с иконкой + текст */
const icoTitle = s => { const { e, rest } = leadEmo(s); const n = emoName(e); return n ? hic(n) + rest : e ? rest : s; };

(function injectSprite() {
  const sym = Object.entries(ICO).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${v}</symbol>`).join('');
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  box.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${sym}</svg>`;
  document.body.insertBefore(box, document.body.firstChild);
})();
