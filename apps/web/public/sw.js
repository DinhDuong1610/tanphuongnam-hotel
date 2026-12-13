// Minimal PWA service worker: strictly network-only pass-through.
// Never caches personal data, guest records, or API responses offline.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  // Leave cross-origin requests (the API lives on another origin) to the browser:
  // this worker's own CSP (`default-src 'self'`) would otherwise block them.
  if (new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request));
});
