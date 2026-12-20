// Service Worker: App-Shell offline verfügbar machen
const VERSION = 'dpl-v1.2.0';
const SDK_CACHE = 'dpl-firebase-sdk';
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
  './js/app.js', './js/state.js', './js/router.js',
  './js/core/util.js', './js/core/models.js', './js/core/db.js', './js/core/repo.js', './js/core/stats.js', './js/core/goals.js',
  './js/import/csv.js', './js/import/importer.js', './js/import/sync.js', './js/import/ocr.js',
  './js/sync/engine.js', './js/sync/cloud.js', './js/sync/firebase-config.js',
  './js/coach/coach.js', './js/training/library.js', './js/training/planner.js',
  './js/ui/ui.js', './js/ui/charts.js',
  './js/views/home.js', './js/views/dashboard.js', './js/views/analysis.js', './js/views/games.js', './js/views/gameForm.js',
  './js/views/training.js', './js/views/exercises.js', './js/views/goalsView.js', './js/views/mentalView.js', './js/views/techniqueView.js',
  './js/views/importView.js', './js/views/profile.js', './js/views/report.js', './js/views/screenshotView.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== SDK_CACHE && k !== 'dpl-share').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Stale-while-revalidate für eigene Dateien: sofort aus dem Cache, im Hintergrund aktualisieren
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Über „Teilen“ an die App gesendeter Screenshot: zwischenspeichern und Screenshot-Seite öffnen
  if (req.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const form = await req.formData();
        const file = form.getAll('image').find((f) => f && f.type && f.type.startsWith('image/'));
        if (file) await (await caches.open('dpl-share')).put('shared-image', new Response(file, { headers: { 'Content-Type': file.type } }));
      } catch { /* ohne Bild weiter zur Seite */ }
      return Response.redirect('./index.html#/screenshot?shared=1', 303);
    })());
    return;
  }
  if (req.method !== 'GET') return;
  // Firebase-SDK (versionierte, unveränderliche Dateien): einmal laden, danach aus dem Cache
  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    e.respondWith(caches.open(SDK_CACHE).then(async (cache) => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;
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
