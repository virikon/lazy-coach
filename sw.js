/* Ленивый тренер — service worker: офлайн-режим (сначала сеть, при её отсутствии или сбое сервера — кэш). */
const CACHE = 'lazycoach-v15';
const ASSETS = ['./', 'index.html', 'css/app.css', 'js/content.js', 'js/technique.js', 'js/course.js', 'js/core.js', 'js/sync.js', 'js/icons.js', 'js/ui.js', 'js/path.js', 'js/views.js', 'js/diary.js', 'js/food.js', 'js/links.js', 'js/figures.js', 'js/main.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
const NAV_TIMEOUT = 4000;   // страница: сеть не ответила за 4 с — открываем из кэша, сеть дозагрузит и обновит кэш в фоне

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(ASSETS.map(a => c.add(a).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;
  const nav = req.mode === 'navigate';
  const fromCache = () => caches.match(req).then(m => m || caches.match('index.html'));
  let put = null;
  const net = fetch(req).then(r => {
    if (r.ok && r.type === 'basic') { const copy = r.clone(); put = caches.open(CACHE).then(c => c.put(req, copy)); }
    return r;
  });
  e.waitUntil(net.then(() => put).catch(() => null));   // дать дозагрузить и сохранить в кэш, даже если ответили из кэша
  /* Сервер упал (5xx) — лучше вчерашняя версия из кэша; нет сети — кэш; в кэше ничего — ответ сети как есть */
  const viaNet = net.then(
    r => (r.status >= 500 ? (nav ? fromCache() : caches.match(req)).then(m => m || r) : r),
    err => fromCache().then(m => m || Promise.reject(err)));
  if (!nav) { e.respondWith(viaNet); return; }
  e.respondWith(new Promise((resolve, reject) => {
    let done = false;
    const finish = r => { if (!done) { done = true; resolve(r); } };
    const timer = setTimeout(() => { fromCache().then(m => { if (m) finish(m); }, () => null); }, NAV_TIMEOUT);
    viaNet.then(r => { clearTimeout(timer); finish(r); }, err => { clearTimeout(timer); if (!done) { done = true; reject(err); } });
  }));
});
/* Напоминания с сервера (Web Push): { title, body, url, tag } */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Ленивый тренер', {
    body: d.body || '', tag: d.tag || 'lc', renotify: true, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: d.url || './' }
  }));
});
/* Нажали на уведомление. Окно приложения уже открыто — не перезагружаем его (это оборвало бы идущую тренировку),
   а передаём адрес сообщением { type: 'go', url } и выводим окно вперёд; окна нет — открываем новое. */
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(x => x.url.startsWith(self.registration.scope));
    if (!c) return self.clients.openWindow(url);
    c.postMessage({ type: 'go', url });
    return c.focus().catch(() => null);
  }));
});
