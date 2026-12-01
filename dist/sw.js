// Offline for Chromalie. Two rules:
//
// 1. The studio itself (pages of the site, scripts, styles, the catalogue) is fetched from the
//    network every time and a copy kept; the copy is used only when the network fails. So a visitor
//    with a connection always gets the current site, and one without gets the last one they loaded.
// 2. Artwork (pages/, thumbs/) never changes under a name, so it is served from the copy once there
//    is one and fetched only the first time.
//
// Nothing is downloaded ahead of time: what works offline is the studio and the pages this device
// has already opened. Saved colouring lives in IndexedDB and never depended on the network.
// Requests to other sites (the anonymous counts) are left alone.
const SHELL = 'chromalie-shell-1', ART = 'chromalie-art-1';
const SHELL_LIMIT = 150, ART_LIMIT = 400;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('chromalie-') && name !== SHELL && name !== ART) await caches.delete(name);
  await self.clients.claim();
})()));

// Oldest first out. Entries come back from keys() in the order they were stored.
async function trim(cache, limit) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(key);
}
async function keep(name, limit, request, response) {
  if (!response || response.status !== 200 || response.type !== 'basic') return;
  const cache = await caches.open(name);
  await cache.put(request, response);
  trim(cache, limit);
}

self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || request.headers.has('range')) return;
  const art = /\/(pages|thumbs)\/[^/]+\.webp$/.test(url.pathname);
  event.respondWith((async () => {
    if (art) {
      const hit = await caches.match(request);
      if (hit) return hit;
      const response = await fetch(request);
      event.waitUntil(keep(ART, ART_LIMIT, request, response.clone()));
      return response;
    }
    try {
      const response = await fetch(request);
      event.waitUntil(keep(SHELL, SHELL_LIMIT, request, response.clone()));
      return response;
    } catch (error) {
      const hit = await caches.match(request) || (request.mode === 'navigate' ? await caches.match(new URL('./', location.href).href) || await caches.match(new URL('index.html', location.href).href) : null);
      if (hit) return hit;
      throw error;
    }
  })());
});
