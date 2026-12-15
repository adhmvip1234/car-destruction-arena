// Offline shell for Car Destruction Arena. The three.js CDN modules are cached
// on first load so the game opens with no internet afterwards.
const CACHE = 'cda-v13';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './src/main.js',
  './src/arena.js',
  './src/cars.js',
  './src/quality.js',
  './src/textures.js',
  './src/audio.js',
  './src/physics.js',
  './src/damage.js',
  './src/bots.js',
  './src/garage.js',
  './src/maps.js',
  './src/mounts.js',
  './src/lan.js',
  './src/net.js',
  './src/art.js',
  './art/start.b64',
  './art/menu.b64',
  './art/icon.b64',
  'https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.min.js',
  'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/geometries/RoundedBoxGeometry.js',
  'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/utils/BufferGeometryUtils.js',
  'https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/dist/cannon-es.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) =>
      Promise.all(
        SHELL.map((u) =>
          c.add(new Request(u, { mode: u.startsWith('http') ? 'cors' : 'same-origin' })).catch(() => null)
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html'));
    })
  );
});
