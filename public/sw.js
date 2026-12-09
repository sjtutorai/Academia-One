const CACHE_NAME = 'sj-academia-one-shell-v13';
const STATIC_ASSETS = [
  '/',
  '/logo.png',
  '/manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => undefined),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept cross-origin APIs, backend routes, or Google site verification files
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (/^\/google[a-z0-9]+\.html$/i.test(url.pathname)) return;
  // Never serve favicons from stale SW cache
  if (/^\/(favicon|sj-favicon|sj-apple-touch-icon|apple-touch-icon|mstile|icon-maskable)/i.test(url.pathname)) return;

  // Never intercept Vite dev server modules or unbundled source files (/src/*, /@vite/*, .ts/.tsx)
  if (
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/node_modules/') ||
    /\.(ts|tsx|jsx)(\?.*)?$/i.test(url.pathname)
  ) {
    return;
  }

  // Network-first for HTML navigation so users always get fresh app state & CSS hashes
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/', copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(() => caches.match('/').then((cached) => cached || Response.error())),
    );
    return;
  }

  // Cache hashed production Vite bundles (/assets/*) and webmanifest
  const isHashedAsset = /^\/assets\/.+-[a-zA-Z0-9_-]{6,}\.(js|css)$/i.test(url.pathname);
  const isStaticMedia = /\.(woff2?|webmanifest)$/i.test(url.pathname);

  if (isHashedAsset || isStaticMedia) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      }),
    );
  }
});
