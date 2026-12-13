const CACHE_NAME = "vplay-shell-v1";
const APP_PAGES = [
  "./",
  "./index.html",
  "./vmplay.html",
  "./vplayer.html"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);

    // Ek missing page se poora service worker install fail nahi hoga.
    await Promise.all(
      APP_PAGES.map(url =>
        cache.add(url).catch(error =>
          console.warn("Could not cache:", url, error)
        )
      )
    );

    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();

    await Promise.all(
      keys
        .filter(key => key.startsWith("vplay-") && key !== CACHE_NAME)
        .map(key => caches.delete(key))
    );

    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  // POST, doosri websites aur video files ko cache nahi karte.
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    /\.(mp4|mkv|m3u8|ts|m4s|mpd)$/i.test(url.pathname)
  ) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);

        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone());
        }

        return response;
      } catch {
        return (
          await caches.match(request) ||
          await caches.match("./index.html") ||
          new Response("Aankh Khol Ke Dekh Net Band Hai Tera.", {
            status: 503,
            headers: { "Content-Type": "text/plain" }
          })
        );
      }
    })());

    return;
  }

  const isStaticAsset =
    /\.(css|js|png|jpe?g|webp|svg|ico|woff2?)$/i.test(url.pathname);

  if (!isStaticAsset) return;

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;

    const response = await fetch(request);

    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }

    return response;
  })());
});