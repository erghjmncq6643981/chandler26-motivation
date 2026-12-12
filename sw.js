const cachePrefix = 'ipad-motivation-';
const cacheName = cachePrefix + '32b1472a1a633a69';
const assets = [
  "./assets/pets/basket.webp",
  "./assets/pets/bath.webp",
  "./assets/pets/bed-cream.webp",
  "./assets/pets/bed.webp",
  "./assets/pets/feed-lv1.webp",
  "./assets/pets/feed-lv12.webp",
  "./assets/pets/feed-lv6.webp",
  "./assets/pets/grow-lv12.webp",
  "./assets/pets/grow-lv6.webp",
  "./assets/pets/knit-vest.webp",
  "./assets/pets/lamp.webp",
  "./assets/pets/room.webp",
  "./assets/pets/rug.webp",
  "./assets/pets/run-poses.webp",
  "./assets/pets/shake-lv1.webp",
  "./assets/pets/shake-lv12.webp",
  "./assets/pets/shake-lv6.webp",
  "./assets/pets/shiba-lv1.webp",
  "./assets/pets/shiba-lv12.webp",
  "./assets/pets/shiba-lv6.webp",
  "./assets/pets/soft-cap-lv12.webp",
  "./assets/pets/soft-cap.webp",
  "./assets/pets/study-lv1.webp",
  "./assets/pets/study-lv12.webp",
  "./assets/pets/study-lv6.webp",
  "./assets/pets/study-room.webp",
  "./assets/pets/touch-lv1.webp",
  "./assets/pets/touch-lv12.webp",
  "./assets/pets/touch-lv6.webp",
  "./assets/pets/wake-lv1.webp",
  "./assets/pets/wake-lv12.webp",
  "./assets/pets/wake-lv6.webp",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./index.html",
  "./manifest.webmanifest",
  "./refresh.html",
  "./refresh.js",
  "./src/app.js",
  "./src/cloud-sync.js",
  "./src/homework-parser.js",
  "./src/ledger.js",
  "./src/model.js",
  "./src/pet-art.js",
  "./src/pets.js",
  "./src/points-view.js",
  "./src/shared.js",
  "./src/storage.js",
  "./src/sync-merge.js",
  "./styles.css",
  "./upgrade.html"
];
const scope = self.registration.scope;
const assetUrls = new Set(assets.map(asset => new URL(asset, scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets.map(asset =>
    new Request(new URL(asset, scope), { cache: 'reload' })
  ))));
});

self.addEventListener('message', event => {
  if (event.data === 'activate-update') event.waitUntil(self.skipWaiting());
  if (event.data === 'get-build-version') event.ports[0]?.postMessage('32b1472a1a633a69');
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith(cachePrefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (!url.href.startsWith(scope)) return;
  url.search = '';
  url.hash = '';
  const isEntry = request.mode === 'navigate' &&
    (url.href === scope || url.href === new URL('index.html', scope).href);
  if (!isEntry && !assetUrls.has(url.href)) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(isEntry ? new URL('index.html', scope) : url);
    return cached || fetch(request);
  })());
});
