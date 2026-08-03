const CACHE_VERSION = 'didi-shell-v11.16.0-20260803';
const RUNTIME_CACHE = 'didi-runtime-v11.16.0-20260803';
const PRECACHE_URLS = [
  '/manifest.json', '/icon.svg', '/adidas-trefoil-mark.svg', '/didi-mark.svg', '/didi-snowflake-source.svg', '/DIDI_SNOWFLAKE_LICENSE.txt',
  '/assets/russian-winter-panel-house.jpg', '/assets/PHOTO_CREDITS.txt',
  '/assets/winter-themes/white-yard.webp', '/assets/winter-themes/snow-road.webp',
  '/assets/winter-themes/panel-house.webp', '/assets/winter-themes/panel-courtyard.webp',
  '/assets/winter-themes/frosted-block.webp', '/assets/winter-themes/blue-hour.webp',
  '/assets/winter-themes/night-snow.webp', '/assets/winter-themes/quiet-courtyard.webp',
  '/assets/russia-atlas/white-nights.jpg', '/assets/russia-atlas/metro-red.jpg',
  '/assets/russia-atlas/dacha-summer.jpg', '/assets/russia-atlas/polar-night.jpg',
  '/audio/ambient/LICENSES.md', '/audio/music/LICENSES.md',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => Promise.all(
        cacheNames
          .filter((cacheName) => cacheName !== CACHE_VERSION && cacheName !== RUNTIME_CACHE)
          .map((cacheName) => caches.delete(cacheName)),
      ))
      .then(() => self.clients.claim()),
  );
});

async function fetchAndCache(request, cacheKey = request) {
  const response = await fetch(request);
  if (response && response.ok && response.status !== 206 && response.type === 'basic') {
    const cache = await caches.open(RUNTIME_CACHE);
    await cache.put(cacheKey, response.clone());
  }
  return response;
}


async function navigationResponse(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match('/index.html');
  const network = fetch(request, { cache: 'no-store' }).then(async (response) => {
    if (response.ok && response.type === 'basic') {
      await cache.put('/index.html', response.clone());
    }
    return response;
  });

  try {
    return await network;
  } catch (error) {
    // Fall back only after a real network failure, never merely because the response is slow.
    if (cached) return cached;
    throw error;
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  return fetchAndCache(request);
}

async function staleWhileRevalidate(request, event) {
  const cached = await caches.match(request);
  const update = fetchAndCache(request).catch(() => undefined);
  if (cached) {
    event.waitUntil(update);
    return cached;
  }
  return (await update) || new Response('资源暂时不可用', { status: 503 });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/sw.js') return;

  // Let the browser handle audio byte-range requests directly. Safari, iPhone PWA and Android often request MP3 files with Range headers; Cache Storage cannot store 206 partial responses.
  if (url.pathname.startsWith('/audio/')) {
    event.respondWith(fetch(request));
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(navigationResponse(request).catch(async () => (
      (await caches.match('/index.html')) || new Response('应用暂时无法启动，请检查网络后重试。', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    )));
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(staleWhileRevalidate(request, event));
    return;
  }

  event.respondWith(cacheFirst(request).catch(() => new Response('资源暂时不可用', { status: 503 })));
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (event.data?.type === 'CLEAR_CACHE') {
    event.waitUntil(
      caches.keys()
        .then((cacheNames) => Promise.all(cacheNames.map((cacheName) => caches.delete(cacheName))))
        .then(() => event.ports[0]?.postMessage({ success: true })),
    );
  }
});
