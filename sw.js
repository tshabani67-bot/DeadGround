// Dead Ground – Offline-Cache. Spiel-Code und Seite werden immer frisch geladen, große Dateien kommen aus dem Cache.
// Jede neue Version (20261225-1210) löscht den alten Code; Grafik und Modelle bleiben, solange sie sich nicht geändert haben.
const V = 'dg-20261225-1210', A = 'dg-daten-a73e47d7d8';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== A).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const big = /\/(assets|lib|icons)\//.test(u.pathname);
  e.respondWith(big
    ? caches.open(A).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })))
    : fetch(e.request, { cache: 'no-store' }).then(r => { if (r.ok) { const cl = r.clone(); caches.open(V).then(c => c.put(e.request, cl)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
