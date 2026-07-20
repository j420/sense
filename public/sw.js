// SENSE service worker: caches the app shell for offline manual mode. The perception proxy and any
// cross-origin request (weather, model) are never cached.
const CACHE = "sense-shell-v1";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // leave weather / model requests to the network
  if (url.pathname.startsWith("/api/")) return; // never cache the perception proxy

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (cached) {
      // Stale-while-revalidate: serve instantly, refresh in the background.
      event.waitUntil(fetch(request).then((response) => { if (response.ok) cache.put(request, response.clone()); }).catch(() => undefined));
      return cached;
    }
    try {
      const response = await fetch(request);
      if (response.ok) cache.put(request, response.clone());
      return response;
    } catch {
      const shell = await cache.match("/");
      if (shell) return shell; // offline fallback to the cached app shell
      throw new Error("offline and not cached");
    }
  })());
});
