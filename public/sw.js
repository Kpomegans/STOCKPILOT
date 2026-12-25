// Service Worker StockPilot (PWA)
// Permet l'installation mobile directe (Android / iOS) sans Play Store ni App Store
// tout en évitant tout écran blanc dû à un cache obsolète ou empoisonné.

const CACHE_NAME = 'stockpilot-pwa-v12';
const STATIC_ASSETS = [
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png'
];

function isHtmlResponse(response) {
  const ct = response && response.headers ? response.headers.get('content-type') || '' : '';
  return ct.includes('text/html');
}

function isAssetRequest(url) {
  return (
    url.pathname.startsWith('/assets/') ||
    /\.(?:js|mjs|css|png|jpg|jpeg|svg|webp|ico|woff|woff2)$/i.test(url.pathname)
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch(() => undefined);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Ne jamais intercepter ni mettre en cache les requêtes non-GET ou appels API Supabase/Auth
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    url.hostname.includes('supabase.co') ||
    url.pathname.startsWith('/auth/') ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/sw.js'
  ) {
    return;
  }

  // Navigation HTML : réseau d'abord, repli cache hors-ligne uniquement
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((response) => {
          if (response && response.ok && isHtmlResponse(response)) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Ressources JS/CSS/images : ne jamais mettre en cache une réponse HTML (évite l'écran blanc après déploiement)
  if (isAssetRequest(url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fetchPromise = fetch(request)
          .then((networkResponse) => {
            if (
              networkResponse &&
              networkResponse.status === 200 &&
              networkResponse.type === 'basic' &&
              !isHtmlResponse(networkResponse)
            ) {
              const copy = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return networkResponse;
          })
          .catch(() => cached);

        return cached || fetchPromise;
      })
    );
  }
});
