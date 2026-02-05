const CACHE_NAME = 'vn-agri-map-v2';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
});

self.addEventListener('fetch', (event) => {
  // Skip for non-GET requests or specific URLs
  if (event.request.method !== 'GET') return;

  // Use Network-First strategy for the root page and API calls to ensure auth middleware works
  if (event.request.mode === 'navigate' || event.request.url.includes('/api/')) {
    event.respondWith(
      fetch(event.request)
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // Cache-First for assets
  event.respondWith(
    caches.match(event.request).then((response) => {
      return response || fetch(event.request).then((fetchRes) => {
        return caches.open(CACHE_NAME).then((cache) => {
          // Only cache static assets from our own origin
          if (event.request.url.startsWith(self.location.origin) &&
            (event.request.url.includes('/data/') ||
              event.request.url.includes('/icon/') ||
              event.request.url.match(/\.(js|css|png|jpg|jpeg|svg|json)$/))) {
            cache.put(event.request, fetchRes.clone());
          }
          return fetchRes;
        });
      });
    })
  );
});
