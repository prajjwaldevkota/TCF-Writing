// Vite prepends CACHE_NAME and FILES from this build. Never cache runtime requests.
const urls = new Set(FILES);
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      await cache.addAll(FILES.map(path => new Request(path, { cache: "reload", credentials: "omit" })));
      for (const path of FILES) {
        const response = await cache.match(path);
        if (!response || (path !== "/index.html" && response.headers.get("content-type")?.includes("text/html")))
          throw new Error("Incomplete offline build");
      }
    } catch (error) {
      await caches.delete(CACHE_NAME);
      throw error;
    }
  })());
});

// Let open writing sessions finish on their original build before changing versions.
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("ecriture-shell-") && name !== CACHE_NAME) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.search ||
      request.headers.has("Authorization") || request.headers.has("Range")) return;
  const path = url.pathname === "/" && request.mode === "navigate" ? "/index.html" : url.pathname;
  if (!urls.has(path)) return;
  event.respondWith((async () => {
    const cached = await caches.match(path, { cacheName: CACHE_NAME });
    return cached || fetch(request);
  })());
});
