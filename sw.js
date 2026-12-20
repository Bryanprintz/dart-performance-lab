// Service Worker: App-Shell offline verfÃ¼gbar machen
const VERSION = 'dpl-v1.0.1';
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
  './js/app.js', './js/state.js', './js/router.js',
  './js/core/util.js', './js/core/models.js', './js/core/db.js', './js/core/repo.js', './js/core/stats.js', './js/core/goals.js',
  './js/import/csv.js', './js/import/importer.js', './js/import/sync.js',
  './js/coach/coach.js', './js/training/library.js', './js/training/planner.js',
  './js/ui/ui.js', './js/ui/charts.js',
  './js/views/home.js', './js/views/dashboard.js', './js/views/analysis.js', './js/views/games.js', './js/views/gameForm.js',
  './js/views/training.js', './js/views/exercises.js', './js/views/goalsView.js', './js/views/mentalView.js', './js/views/techniqueView.js',
  './js/views/importView.js', './js/views/profile.js', './js/views/report.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Stale-while-revalidate fÃ¼r eigene Dateien: sofort aus dem Cache, im Hintergrund aktualisieren
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const cached = await cache.match(req, { ignoreSearch: true });
    const network = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (cached) { e.waitUntil(network); return cached; }
    const res = await network;
    if (res) return res;
    if (req.mode === 'navigate') return cache.match('./index.html');
    return new Response('Offline', { status: 503, statusText: 'Offline' });
  }));
});
