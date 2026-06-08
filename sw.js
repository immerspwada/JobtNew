/**
 * JobThai Go — Service Worker v10
 *
 * Strategy:
 *  - Navigation (HTML): bypass SW completely — let browser fetch fresh
 *  - /api/jobs: stale-while-revalidate for fast repeat loads
 *  - Other /api/*: bypass SW — always fresh
 *  - Static assets (CSS/JS): cache-first after first fetch
 */

const STATIC_CACHE = "jobthai-static-v10";
const DATA_CACHE   = "jobthai-data-v10";

const PRECACHE_ASSETS = [
  "./styles.css",
  "./src/main.js",
  "./src/config.js",
  "./src/services/backend.js",
  "./src/services/supabase.js",
  "./src/services/analytics.js",
  "./src/managers/StorageManager.js",
  "./src/managers/ApplicationManager.js",
  "./src/managers/NotificationManager.js",
  "./src/managers/ProfileManager.js",
  "./src/managers/SavedJobsManager.js",
  "./src/managers/SearchManager.js",
  "./src/utils/helpers.js",
  "./src/utils/dom.js",
  "./src/utils/error-handler.js",
  "./src/utils/validation.js",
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

  // 1. Navigation — ALWAYS bypass SW, let browser/Vercel CDN handle
  if (request.mode === "navigate") return;

  // 2. /api/jobs — stale-while-revalidate
  if (path === "/api/jobs") {
    event.respondWith(swrStrategy(request));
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

// ─── Cache-first strategy ─────────────────────────────────────────────────────
async function cacheFirstStrategy(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(STATIC_CACHE);
    cache.put(request, response.clone()); // clone before returning
  }
  return response;
}

// ─── Stale-while-revalidate strategy ─────────────────────────────────────────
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
