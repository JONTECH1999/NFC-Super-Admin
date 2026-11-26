const CACHE_NAME = "callingcard-shell-v49";
const MEDIA_CACHE_NAME = "callingcard-media-v1";
const MAX_MEDIA_URLS = 120;
const APP_SHELL = [
  "/manifest.webmanifest",
  "/digiworld-app-circle-180.png",
  "/digiworld-app-circle-192.png",
  "/digiworld-app-circle-512.png",
];

async function cacheCurrentAppShell(cache) {
  const pageResponse = await fetch("/", { cache: "reload" });
  if (!pageResponse.ok) {
    throw new Error(`Unable to cache the app page (HTTP ${pageResponse.status}).`);
  }
  await cache.put("/", pageResponse.clone());

  const html = await pageResponse.text();
  const assetPaths = new Set(
    Array.from(html.matchAll(/(?:src|href)=["']([^"']*\/assets\/[^"']+)["']/g))
      .map((match) => new URL(match[1], self.location.origin).pathname),
  );
  const entryScripts = [...assetPaths].filter((path) => path.endsWith(".js"));

  await Promise.all(entryScripts.map(async (path) => {
    const response = await fetch(path, { cache: "reload" });
    if (!response.ok) {
      throw new Error(`Unable to cache app script ${path} (HTTP ${response.status}).`);
    }
    const source = await response.clone().text();
    await cache.put(path, response);
    for (const match of source.matchAll(/["'](assets\/[^"']+\.(?:js|css))["']/g)) {
      assetPaths.add(`/${match[1]}`);
    }
  }));

  await Promise.all([...assetPaths].map(async (path) => {
    if (await cache.match(path)) return;
    const response = await fetch(path, { cache: "reload" });
    if (!response.ok) {
      throw new Error(`Unable to cache app asset ${path} (HTTP ${response.status}).`);
    }
    await cache.put(path, response);
  }));
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    await cacheCurrentAppShell(cache);
  })());
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
          .filter((key) =>
            (key.startsWith("jontech-") || key.startsWith("callingcard-shell-"))
            && key !== CACHE_NAME
          )
          .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "CACHE_OFFLINE_MEDIA" || !Array.isArray(event.data.urls)) return;

  event.waitUntil((async () => {
    const cache = await caches.open(MEDIA_CACHE_NAME);
    const urls = [...new Set(event.data.urls)]
      .filter((value) => typeof value === "string")
      .slice(0, MAX_MEDIA_URLS);

    await Promise.all(urls.map(async (value) => {
      try {
        const url = new URL(value, self.location.origin);
        if (!["http:", "https:"].includes(url.protocol)) return;
        const key = new Request(url.href, { method: "GET" });
        if (await cache.match(key)) return;

        const response = await fetch(url.href, { mode: "no-cors" });
        if (response.ok || response.type === "opaque") {
          await cache.put(key, response);
        }
      } catch (error) {
        console.warn("Could not cache offline image:", value, error);
      }
    }));
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET") return;

  if (request.destination === "image") {
    event.respondWith((async () => {
      const mediaCache = await caches.open(MEDIA_CACHE_NAME);
      const cached = await mediaCache.match(request);
      if (cached) return cached;

      return fetch(request);
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("/", copy));
          return response;
        })
        .catch(async () => {
          const cachedPage = await caches.match("/");
          if (cachedPage) return cachedPage;
          return Response.error();
        })
    );
    return;
  }

  const isHashedAsset = /\/assets\/[^/]+-[\w-]+\.(?:js|css)$/.test(url.pathname);
  if (isHashedAsset) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
      )
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        return Response.error();
      })
  );
});
