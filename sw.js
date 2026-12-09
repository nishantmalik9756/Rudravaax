const CACHE_NAME = "rudravaax-v2.0.33";

const PRECACHE_FILES = [
  "./",
  "./index.html",
  "./vplay.html",
  "./style.css",
  "./images/logo0.jpeg",
  "./images/logo1.png",
  "./manifest.webmanifest"
];

// INSTALL
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE_FILES))
      .then(() => self.skipWaiting())
  );
});

// ACTIVATE
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// FETCH
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;

  // Do not cache video, audio, or streaming files.
  if (
    url.pathname.includes("/music/") ||
    url.pathname.includes("/videos/") ||
    /\.(mp4|m3u8|ts|m4s|mp3|wav|flac|m4a|aac|ogg)$/i.test(url.pathname)
  ) {
    return;
  }

  // Pages: network first, then the matching cached page.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => {
              cache.put(request, copy);
            });
          }
          return response;
        })
        .catch(async () => {
          return (
            await caches.match(request) ||
            (url.pathname.endsWith("/vplay.html")
              ? await caches.match("./vplay.html")
              : await caches.match("./index.html")) ||
            await caches.match("./index.html")
          );
        })
    );
    return;
  }

  // Other same-origin files: cache first, then network.
  event.respondWith(
    caches.match(request).then(cachedResponse => {
      if (cachedResponse) return cachedResponse;

      return fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(request, copy);
          });
        }
        return response;
      });
    })
  );
});