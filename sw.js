/**
 * JobThai Go — Service Worker
 * Strategy:
 *  - Static assets (CSS, JS, fonts): Cache-first, immutable 1 year
 *  - Navigation (HTML): Network-first with cached fallback
 *  - API /jobs: Stale-while-revalidate (show cached, refresh in background)
 *  - Other API: Network-only (always fresh)
 */

const STATIC_CACHE = "jobthai-static-v6";
const DATA_CACHE   = "jobthai-data-v6";

// Static assets that never change between sessions (content-addressed)
const PRECACHE_ASSETS = [
  "./styles.css",
  "./src/main.js",
  "./src/config.js",
  "./src/services/backend.js",
  "./src/services/supabase.js",
  "./src/services/analytics.js",
  "./src/managers/StorageManager.js",
  "./src/utils/helpers.js",
  "./src/lib/safe-storage.js",
  "./src/components/JobCard.js",
  "./src/components/JobDetailSheet.js",
  "./src/components/ApplicationsScreen.js",
  "./src/components/ProfileScreen.js",
  "./src/components/SavedJobsScreen.js",
  "./src/components/FilterSheet.js",
  "./src/components/BottomSheet.js",
  "./src/components/Toast.js",
  "./src/components/index.js",
  "./src/data/jobs.js",
  "./icon.svg",
  "./manifest.webmanifest",
];

// ─── Install: precache all static assets ──────────────────────────────────────
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
});

// ─── Activate: clear old caches ───────────────────────────────────────────────
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== STATIC_CACHE && k !== DATA_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

// ─── Fetch: strategy dispatch ──────────────────────────────────────────────────
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const isLocal = url.origin === self.location.origin;
  if (!isLocal) return; // let CDN requests pass through (supabase.js etc.)

  const path = url.pathname;

  // 1. Jobs API — stale-while-revalidate (instant from cache, refresh bg)
  if (path === "/api/jobs") {
    event.respondWith(staleWhileRevalidate(request, DATA_CACHE));
    return;
  }

  // 2. Other API — network only (session, applications, saved need fresh data)
  if (path.startsWith("/api/")) {
    return; // let browser handle normally
  }

  // 3. HTML navigation — network-first, fallback to cached index
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const clone = res.clone();
          caches.open(STATIC_CACHE).then((c) => c.put(request, clone));
          return res;
        })
        .catch(() =>
          caches.match(request).then((cached) =>
            cached || caches.match("./index.html") || caches.match("/")
          )
        )
    );
    return;
  }

  // 4. Static assets — cache-first (they have immutable cache headers)
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((res) => {
        if (res.ok) {
          caches.open(STATIC_CACHE).then((c) => c.put(request, res.clone()));
        }
        return res;
      });
    })
  );
});

// ─── Stale-while-revalidate helper ────────────────────────────────────────────
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const fetchAndUpdate = fetch(request).then((res) => {
    if (res.ok) cache.put(request, res.clone());
    return res;
  });

  // Return cached immediately if available; otherwise wait for network
  return cached || fetchAndUpdate;
}
