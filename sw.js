/**
 * JobThai Go — Service Worker v12
 *
 * Strategy:
 *  - Navigation (HTML): network; offline.html when there is no network
 *  - /api/jobs: network-first (a just-published job must appear on the next load), cached copy only offline
 *  - Other /api/*: bypass SW — always fresh
 *  - CSS/JS: network-first (always fresh), cache only as offline fallback
 */

const STATIC_CACHE = "jobthai-static-v41";
const DATA_CACHE   = "jobthai-data-v41";

const PRECACHE_ASSETS = ["./icon.svg", "./manifest.webmanifest", "./offline.html"];

// ─── Install ──────────────────────────────────────────────────────────────────
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      // addAll fails silently per-item — use individual adds to avoid total failure
      Promise.allSettled(PRECACHE_ASSETS.map((url) => cache.add(url)))
    )
  );
});

// ─── Activate ─────────────────────────────────────────────────────────────────
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== STATIC_CACHE && k !== DATA_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

// ─── Fetch ────────────────────────────────────────────────────────────────────
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Only handle same-origin requests
  if (url.origin !== self.location.origin) return;

  const path = url.pathname;

  // 1. Navigation — always from the network; with no network at all, our own page instead of the browser's error
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(offlinePage));
    return;
  }

  // 2. /api/jobs — network first. (Stale-while-revalidate here showed the previous list on every load,
  //    so a job published a minute ago stayed invisible until a second reload.) The page paints its own
  //    saved copy instantly anyway; this cache only serves when offline.
  if (path === "/api/jobs") {
    event.respondWith(networkFirstData(request));
    return;
  }

  // 3. All other /api/* — bypass (auth, saved, applications need fresh data)
  if (path.startsWith("/api/")) return;

  // 4. runtime-config.js — always fresh (contains credentials)
  if (path === "/runtime-config.js") return;

  // 5. sw.js — always fresh (must revalidate for updates)
  if (path === "/sw.js") return;

  // 6. Static assets — cache-first
  event.respondWith(cacheFirstStrategy(request));
});

async function offlinePage() {
  const cached = await (await caches.open(STATIC_CACHE)).match("./offline.html");
  // A fresh Response: a copy that came through a redirect may not answer a navigation.
  return cached ? new Response(await cached.text(), { headers: { "Content-Type": "text/html; charset=utf-8" } }) : Response.error();
}

// ─── Network-first strategy (fresh code, cache only when offline) ─────────────
async function cacheFirstStrategy(request) {
  const cache = await caches.open(STATIC_CACHE);
  try {
    const response = await fetch(request, { cache: "no-cache" });
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw err;
  }
}

// ─── Network-first for data (cached copy only when offline) ───────────────────
async function networkFirstData(request) {
  const cache = await caches.open(DATA_CACHE);
  try {
    const response = await fetch(request, { cache: "no-store" });
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw err;
  }
}

// ─── Stale-while-revalidate strategy (unused; kept for reference) ─────────────
async function swrStrategy(request) {
  const cache = await caches.open(DATA_CACHE);
  const cached = await cache.match(request);

  // Revalidate in background regardless of cache hit
  const networkPromise = fetch(request.clone()) // clone request before use
    .then((response) => {
      if (response.ok) {
        cache.put(request.clone(), response.clone());
      }
      return response;
    })
    .catch(() => null);

  // Return cached immediately, or wait for network if no cache
  return cached ?? networkPromise;
}
