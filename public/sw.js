/*
 * AnatoLab service worker — zero-build, hand-rolled.
 * Strategy:
 *   - hashed bundles (dist/assets/*): cache-first (filenames change with content)
 *   - content files (data, diagrams, figures, models): stale-while-revalidate —
 *     served instantly from cache, refreshed in the background, so deploys
 *     reach returning visitors on their next visit
 *   - navigations & runtime fetches: network-first, fall back to cache
 * After the first visit, everything you have seen works offline.
 */
const CACHE_STATIC = 'anatolab-static-v4'
const CACHE_PAGES = 'anatolab-pages-v4'
// the app-level caches the SW never owns but must never sweep: the opt-in
// offline plate cache (PLATE-CACHE-01), the NIH 3D model cache and the
// opt-in offline system-pack cache (systemPackCache.ts). Activate deletes
// every cache NOT in this list, so every app cache rides it too — a sweep
// that missed one once deleted the user's downloaded offline packs on the
// worker's next update.
const CACHE_PLATES = 'anatolab-plates'
const CACHE_NIH_3D = 'anatolab-nih-3d'
const CACHE_SYSTEM_PACKS = 'anatolab-system-packs'
const OUR_CACHES = [CACHE_STATIC, CACHE_PAGES, CACHE_PLATES, CACHE_NIH_3D, CACHE_SYSTEM_PACKS]

// Update choreography: the FIRST install activates immediately (no page is
// running under this worker yet). Later installs HOLD in "waiting" until the
// page accepts the update prompt and posts SKIP_WAITING back — the user
// never gets surprise-reloaded mid-quiz. The page then reloads itself on
// controllerchange (see src/lib/swUpdate.ts).
self.addEventListener('install', () => {
  // first install (no previously active worker) activates immediately; a
  // replacement install waits for the page's SKIP_WAITING prompt answer
  if (!self.registration.active) self.skipWaiting()
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(keys.filter((k) => !OUR_CACHES.includes(k)).map((k) => caches.delete(k)))
      await self.clients.claim()
    })(),
  )
})

/** Vite-emitted bundles carry a content hash in the filename (index-aB3x.js). */
const isHashedBundle = (path) => /\/assets\/[a-zA-Z0-9._-]+-[a-zA-Z0-9_-]{8}\.(js|css|woff2?)$/.test(path)

/** Everything else under /assets/ plus the content directories. */
const isContentAsset = (path) =>
  /\/(data|figures|models)\//.test(path) ||
  /\/assets\/(diagrams|icons|brand)\//.test(path) ||
  /\.(json|svg|png|jpe?g|webp|avif|gif|glb|webmanifest|woff2?)$/.test(path)

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  // hashed bundles: cache-first (immutable by construction). Every branch
  // is wrapped: a throwing handler breaks the page load with
  // NS_ERROR_CORRUPTED_CONTENT (the live field report), while a handler
  // that rejects its respondWith promise degrades to a plain network
  // fetch — the page keeps working even when the cache is misbehaving.
  if (isHashedBundle(url.pathname)) {
    event.respondWith(
      caches
        .open(CACHE_STATIC)
        .then(async (cache) => {
          const hit = await cache.match(req)
          if (hit) return hit
          const res = await fetch(req)
          if (res.ok) cache.put(req, res.clone())
          return res
        })
        .catch(() => fetch(req)),
    )
    return
  }

  // content assets: stale-while-revalidate — instant offline, fresh next visit
  if (isContentAsset(url.pathname)) {
    event.respondWith(
      caches
        .open(CACHE_STATIC)
        .then(async (cache) => {
          const hit = await cache.match(req)
          const refresh = fetch(req)
            .then((res) => {
              if (res.ok) cache.put(req, res.clone())
              return res
            })
            .catch(() => null)
          if (hit) {
            // serve the cached copy now; the refresh lands for the next load
            void refresh
            return hit
          }
          const fresh = await refresh
          return fresh ?? Response.error()
        })
        .catch(() => fetch(req)),
    )
    return
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // Clone SYNCHRONOUSLY, before this handler returns the response:
          // once the page starts reading the body, cloning would throw
          // "Response body is already used". The cache write itself stays
          // async and best-effort (never blocks or breaks navigation).
          if (res.ok) {
            const resClone = res.clone()
            caches
              .open(CACHE_PAGES)
              .then((cache) => cache.put(req, resClone))
              .catch(() => {})
          }
          return res
        })
        .catch(() =>
          caches
            .match(req)
            .then((hit) => hit ?? caches.match('./'))
            .catch(() => fetch(req)),
        ),
    )
  }
})
