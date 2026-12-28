const CACHE = 'scheduler-v8'; // bump when any file changes
const LIVE = 'prayer-times-live';
const FILES = ['./', 'app.js', 'plan.js', 'schedule.js', 'style.css', 'times.json', 'jamaah.json', 'expected.json', 'starter.json', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('scheduler-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.url.startsWith('https://raw.githubusercontent.com/')) { // newest first, last good copy when offline
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(LIVE).then(c => c.put(e.request, copy))); } return r; }).catch(async err => (await caches.match(e.request)) || Promise.reject(err)));
    return;
  }
  if (e.request.method === 'GET') e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
