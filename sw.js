// ============================================================
// KCYM Ayroor — service worker (offline support for the PWA)
//
// Strategy
//   Pages (navigations)     network first → cached copy → offline.html
//   Header/footer partials  network first → cached copy
//   CSS / JS / data         stale-while-revalidate
//   Images                  cache first (capped)
//   Tailwind CDN, fonts     stale-while-revalidate (needed to render offline)
//   Audio, analytics, rest  not cached (straight to network)
//
// Bump VERSION whenever this file changes so old caches are cleared.
// ============================================================
const VERSION = "v3";
const PRECACHE = `kcym-precache-${VERSION}`;
const PAGES = `kcym-pages-${VERSION}`;
const ASSETS = `kcym-assets-${VERSION}`;
const IMAGES = `kcym-images-${VERSION}`;
const KEEP = [PRECACHE, PAGES, ASSETS, IMAGES];
const MAX_IMAGES = 80;

const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/about.html",
  "/leadership.html",
  "/events.html",
  "/achievements.html",
  "/youturn.html",
  "/resources.html",
  "/parish.html",
  "/blog.html",
  "/chosen.html",
  "/offline.html",
  "/partials/header.html",
  "/partials/footer.html",
  "/manifest.webmanifest",
  // Scripts and styles, so any page renders offline even if it was never
  // opened online. Pages request them with ?v=N; lookups ignore the query.
  "/assets/css/style.css",
  "/assets/js/main.js",
  "/assets/js/i18n.js",
  "/assets/js/tailwind-config.js",
  "/assets/js/verse-widget.js",
  "/assets/js/lyrics-sync.js",
  "/assets/js/about-timeline.js",
  "/assets/js/events-data.js",
  "/assets/js/achievements-data.js",
  "https://cdn.tailwindcss.com/",
  "/assets/icons/icon-192.png",
  "/assets/icons/icon-512.png",
  "/assets/icons/splash-logo.png",
];

// Third-party hosts the site needs to render offline.
const CDN_HOSTS = ["cdn.tailwindcss.com", "fonts.googleapis.com", "fonts.gstatic.com"];
const IMAGE_HOSTS = ["media.base44.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PRECACHE)
      .then((cache) =>
        // Cache each URL on its own so one failure doesn't block install.
        Promise.all(
          PRECACHE_URLS.map((url) =>
            url.startsWith("http")
              ? // Third-party (Tailwind CDN): opaque response, so fetch + put rather than add.
                fetch(new Request(url, { mode: "no-cors", cache: "reload" }))
                  .then((res) => cache.put(url, res))
                  .catch(() => {})
              : cache.add(new Request(url, { cache: "reload" })).catch(() => {})
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("kcym-") && !KEEP.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  if (req.mode === "navigate") {
    event.respondWith(networkFirstPage(req));
    return;
  }

  if (sameOrigin) {
    const path = url.pathname;
    if (/\.(mp3|m4a|wav|ogg|mp4|webm)$/i.test(path) || req.headers.has("range")) return; // stream audio normally
    if (path.startsWith("/partials/")) {
      event.respondWith(networkFirst(req, PAGES));
      return;
    }
    if (/\.(png|jpe?g|gif|webp|svg|ico|avif)$/i.test(path)) {
      event.respondWith(cacheFirst(req, IMAGES, MAX_IMAGES));
      return;
    }
    if (/\.(css|js|json|webmanifest|pdf)$/i.test(path)) {
      event.respondWith(staleWhileRevalidate(req, ASSETS));
      return;
    }
    return;
  }

  if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(req, ASSETS));
    return;
  }
  if (IMAGE_HOSTS.includes(url.hostname)) {
    event.respondWith(cacheFirst(req, IMAGES, MAX_IMAGES));
    return;
  }
  // Everything else (analytics, Instagram embeds, Google Docs…) goes straight to the network.
});

async function networkFirstPage(req) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    const cached =
      (await cache.match(req, { ignoreSearch: true })) ||
      (await caches.match(req, { ignoreSearch: true })) ||
      (new URL(req.url).pathname === "/" ? await caches.match("/index.html") : null);
    return cached || (await caches.match("/offline.html")) || Response.error();
  }
}

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    return (await cache.match(req, { ignoreSearch: true })) || (await caches.match(req, { ignoreSearch: true })) || Response.error();
  }
}

async function staleWhileRevalidate(req, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);
  const network = fetch(req)
    .then((res) => {
      if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
      return res;
    })
    .catch(() => null);
  return cached || (await network) || (await caches.match(req, { ignoreSearch: true })) || Response.error();
}

async function cacheFirst(req, cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res && (res.ok || res.type === "opaque")) {
      await cache.put(req, res.clone());
      trim(cache, maxEntries);
    }
    return res;
  } catch (e) {
    return Response.error();
  }
}

async function trim(cache, maxEntries) {
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    await Promise.all(keys.slice(0, keys.length - maxEntries).map((k) => cache.delete(k)));
  }
}
