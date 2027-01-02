// Hors ligne et mises à jour. Chaque version est téléchargée en entier avant d'être utilisée :
// jamais de mélange entre d'anciens et de nouveaux fichiers. Ne voit que l'app, jamais les données.
const VERSION = '0.6.0', CACHE = `foyer-${VERSION}`;
const FILES = ['./', 'style.css', 'app.js', 'ui.js', 'look.js', 'home.js', 'food.js', 'lists.js', 'meals.js', 'info.js', 'calendar.js', 'planning.js', 'demo.js', 'budget.js', 'money.js', 'vault.js', 'store.js', 'crypto.js', 'words.js',
  'vendor/argon2.umd.min.js', 'vendor/nunito.woff2', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE)
  .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('foyer-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
