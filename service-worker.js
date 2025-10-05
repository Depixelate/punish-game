/* Service Worker - Enhanced for maximum persistence */
const CACHE_NAME = 'tapgrid-cache-v20251003-unique';
const ASSETS = [
  "./",
  "./app.js",
  "./assets/final-reward.png",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./index.html",
  "./manifest.json",
  "./offline.html"
];

// Install - cache all assets immediately
self.addEventListener('install', event => {
  console.log('[SW] Installing with cache:', CACHE_NAME);
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(ASSETS))
      .then(() => console.log('[SW] All assets cached'))
  );
  self.skipWaiting();
});

// Activate - claim clients and clean old caches
self.addEventListener('activate', event => {
  console.log('[SW] Activating');
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE_NAME)
          .map(k => {
            console.log('[SW] Deleting old cache:', k);
            return caches.delete(k);
          })
      ))
      .then(() => {
        console.log('[SW] Claiming clients');
        return self.clients.claim();
      })
  );
});

// Fetch - Cache-first strategy for maximum offline capability
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const req = event.request;

  // For HTML navigation requests
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(
      caches.match('./index.html')
        .then(resp => resp || fetch(req))
        .catch(() => caches.match('./offline.html'))
    );
    return;
  }

  // For all other requests - cache first, then network
  event.respondWith(
    caches.match(req)
      .then(cached => {
        if (cached) {
          return cached;
        }
        return fetch(req)
          .then(networkResp => {
            if (networkResp && networkResp.status === 200) {
              caches.open(CACHE_NAME)
                .then(cache => cache.put(req, networkResp.clone()));
            }
            return networkResp;
          })
          .catch(() => caches.match('./offline.html'));
      })
  );
});

// Periodic background sync to keep SW active (helps with persistence)
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'keep-alive') {
    event.waitUntil(keepAlive());
  }
});

async function keepAlive() {
  console.log('[SW] Periodic sync - keeping alive');
  // Touch the cache to keep it active
  const cache = await caches.open(CACHE_NAME);
  return Promise.resolve();
}

// Message handler for client communication
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'CLAIM_CLIENTS') {
    self.clients.claim();
  }
});
