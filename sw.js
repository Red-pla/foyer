// Hors ligne : réseau d'abord, copie locale sinon. Ne voit que les fichiers de l'app, jamais les données.
const CACHE = 'foyer-0.4.0';
const FILES = ['./', 'style.css', 'app.js', 'ui.js', 'calendar.js', 'planning.js', 'demo.js', 'budget.js', 'money.js', 'vault.js', 'store.js', 'crypto.js', 'words.js', 'vendor/argon2.umd.min.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('foyer-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
