/**
 * printImages.ts — PRINT-IMG-READY: the plates are LOADED before the paper.
 *
 * The reported defect: printing a quiz worksheet (microanatomy rounds, any
 * page whose print scope carries hot-linked plates) produced blank plate
 * boxes unless the student had first walked every round so the browser
 * cached each image — "they print but don't load the images; they need me
 * to go through all to load the images". The paper twin builds detached
 * `<img src="https://…">` elements at arm time; `beforeprint` is
 * synchronous, so remote images that are not already in the HTTP cache
 * have no chance to load before the print snapshot.
 *
 * The fix rides the session-scoped preload cache here:
 *
 *  - `preloadPrintImages(urls)` loads every URL (concurrency-limited,
 *    per-image timeout) — the plate cache (PLATE-CACHE-01) is consulted
 *    first, then the network — into a data-URL cache the print clone can
 *    inline synchronously;
 *  - the app's whole plate library rides Wikimedia Commons
 *    `Special:FilePath` redirects, which carry NO CORS headers (a browser
 *    fetch of the redirect chain dies mid-hop), so Wikimedia URLs are
 *    first resolved through the Commons API (`origin=*` — CORS-clean) to
 *    the direct `upload.wikimedia.org` plate, which DOES answer CORS;
 *  - a URL that still cannot be fetched (offline, rate-limited, an exotic
 *    host) falls back to warming the BROWSER image cache (`new Image()` —
 *    no CORS needed for display), so the print-time `<img>` loads from
 *    the HTTP cache instead of the network — exactly the effect the
 *    workaround had, produced automatically;
 *  - `inlinePrintImages(el)` swaps a built print clone's `<img src>` to
 *    its cached data URL — synchronously, at arm time;
 *  - `collectImageUrls(el)` gathers the URLs a print scope references, so
 *    the print button and the Ctrl+P interceptor can preload BEFORE the
 *    dialog opens and only then call `window.print()`.
 *
 * Failures are quiet by design: a URL with no data URL keeps its remote
 * src (the warmed HTTP cache may still serve it), so one dead plate never
 * blocks the worksheet.
 */

/** The session preload cache: remote URL → data URL. Only successes are
 *  cached — a failed load is retried on the next print (the network may be
 *  back), and never poisons the session. */
const dataUrlCache = new Map<string, string>()

/** Wikimedia Special:FilePath → the direct upload.wikimedia.org plate. */
const wikimediaDirect = new Map<string, string>()

/** How many plates download in parallel. */
const CONCURRENCY = 6

/** Per-image timeout (ms) — a slow origin must not stall the print. */
const IMAGE_TIMEOUT_MS = 30_000

/** Whether this URL is preloadable at all (http(s) only, no data/blob). */
function preloadable(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

/** Whether this URL is one of the app's Wikimedia Commons redirects. */
function isWikimediaFilePath(url: string): boolean {
  return /^https:\/\/commons\.wikimedia\.org\/wiki\/Special:FilePath\//i.test(url)
}

/** Resolve a Wikimedia `Special:FilePath/<File>?width=N` URL to the direct
 *  `upload.wikimedia.org` plate through the Commons API. The API endpoint
 *  answers `origin=*` (CORS-clean) and returns the same sized plate the
 *  redirect would have served — `thumburl` when a width is requested, the
 *  original `url` otherwise. The mapping is cached per session. */
async function resolveWikimediaUrl(url: string): Promise<string> {
  const hit = wikimediaDirect.get(url)
  if (hit != null) return hit
  const u = new URL(url)
  const name = decodeURIComponent(u.pathname.replace(/^\/wiki\/Special:FilePath\//i, ''))
  const width = u.searchParams.get('width') ?? ''
  const api = new URL('https://commons.wikimedia.org/w/api.php')
  api.searchParams.set('action', 'query')
  api.searchParams.set('titles', `File:${name}`)
  api.searchParams.set('prop', 'imageinfo')
  api.searchParams.set('iiprop', 'url')
  if (/^\d+$/.test(width)) api.searchParams.set('iiurlwidth', width)
  api.searchParams.set('format', 'json')
  api.searchParams.set('origin', '*')
  const res = await fetchWithTimeout(api.toString())
  if (!res.ok) throw new Error(`api status ${res.status}`)
  const data = (await res.json()) as {
    query?: { pages?: Record<string, { imageinfo?: Array<{ thumburl?: string; url?: string }> }> }
  }
  const pages = data.query?.pages ?? {}
  const first = Object.values(pages)[0]
  const info = first?.imageinfo?.[0]
  const direct = info?.thumburl ?? info?.url
  if (typeof direct !== 'string' || direct.length === 0) throw new Error('no imageinfo')
  wikimediaDirect.set(url, direct)
  return direct
}

/** fetch with the module's per-image timeout. */
async function fetchWithTimeout(url: string): Promise<Response> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), IMAGE_TIMEOUT_MS)
  try {
    return await fetch(url, { mode: 'cors', signal: ctrl.signal })
  } finally {
    clearTimeout(timer)
  }
}

/** Blob → data URL (browser FileReader path; never rejects). */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(blob)
  })
}

/** Warm the browser image cache — no CORS needed for display. The
 *  print-time `<img>` then loads from the HTTP cache instead of racing the
 *  print snapshot over the network. */
function warmImageCache(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(true)
    img.onerror = () => resolve(false)
    img.src = url
  })
}

/** Fetch one URL into the cache. Resolves with the data URL, or '' when
 *  the plate could not be loaded (never throws — see the module note). */
async function fetchAsDataUrl(url: string): Promise<string> {
  let blob: Blob | null = null
  let fromNetwork = false
  try {
    // the plate cache first: an offline-downloaded plate prints without
    // touching the network (caches.match is a no-op when unsupported)
    try {
      if (typeof caches !== 'undefined') {
        const cache = await caches.open('anatolab-plates')
        const hit = await cache.match(url)
        if (hit != null) blob = await hit.blob()
      }
    } catch {
      /* no cache API / not cached — the network path follows */
    }
    if (blob == null) {
      // the app's plates ride CORS-less redirect URLs (Wikimedia
      // Special:FilePath); the Commons API resolves them to direct
      // CORS-clean plates first
      const target = isWikimediaFilePath(url) ? await resolveWikimediaUrl(url) : url
      const res = await fetchWithTimeout(target)
      if (!res.ok) throw new Error(`status ${res.status}`)
      blob = await res.blob()
      fromNetwork = true
    }
    if (blob.size === 0) throw new Error('empty body')
    const dataUrl = await blobToDataUrl(blob)
    // a sane plate is an image — anything else (an HTML error page) is a
    // failed plate, not paper content
    if (!dataUrl.startsWith("data:image/")) throw new Error("not an image")
    // PRINT-CACHE-BACK: a plate fetched from the network goes INTO the
    // offline plate cache (the same 'anatolab-plates' store the offline
    // download maintains). Wikimedia rate-limits hot refetching (the 429s
    // behind the reported "they print but don't load the images; I have to
    // go through all the rounds first" — every new session refetched
    // every plate until one lucky pass), so the FIRST successful load now
    // persists and every later print reads it locally — offline-proof,
    // rate-limit-proof, instant. Best-effort: a quota rejection leaves the
    // session cache (this function's return) carrying the plate anyway.
    if (fromNetwork) {
      try {
        if (typeof caches !== 'undefined') {
          const cache = await caches.open('anatolab-plates')
          await cache.put(url, new Response(blob, { headers: { 'Content-Type': blob.type || 'image/*' } }))
        }
      } catch {
        /* quota / unsupported — the session data URL still serves this print */
      }
    }
    return dataUrl
  } catch {
    return ''
  }
}

/** Collect every distinct image URL a scope element references. */
export function collectImageUrls(scope: HTMLElement | null | undefined): string[] {
  if (scope == null) return []
  const urls = new Set<string>()
  // the live element or a built paper twin — either carries <img src>
  for (const img of scope.querySelectorAll("img")) {
    const src = img.getAttribute("src") ?? ""
    if (preloadable(src)) urls.add(src)
  }
  return [...urls]
}

export interface PreloadProgress {
  /** images already settled (loaded, warmed or failed) */
  done: number
  /** the total being preloaded */
  total: number
}

export interface PreloadResult {
  /** plates now cached as data URLs (paper renders them from memory) */
  ok: number
  /** plates whose fetch failed but whose browser cache was warmed (the
   *  print-time <img> loads from the HTTP cache) */
  warm: number
  /** plates that could be neither fetched nor warmed (kept as remote src) */
  failed: number
  /** plates that were ALREADY cached before this call */
  cached: number
  /** the total considered */
  total: number
}

/** Preload a set of image URLs into the session cache. Never rejects; a
 *  failed plate is counted (and its browser cache warmed), not thrown —
 *  the paper prints without it. Failures are NOT cached as final: the
 *  next print retries them (the network may be back by then). */
export async function preloadPrintImages(
  urls: string[],
  onProgress?: (p: PreloadProgress) => void,
): Promise<PreloadResult> {
  const all = [...new Set(urls.filter(preloadable))]
  const pending = all.filter((u) => !dataUrlCache.has(u))
  const total = pending.length
  const cached = all.filter((u) => dataUrlCache.get(u) != null).length
  let ok = 0
  let warm = 0
  let failed = 0
  let done = 0

  const queue = [...pending]
  const worker = async (): Promise<void> => {
    for (;;) {
      const url = queue.shift()
      if (url == null) return
      const dataUrl = await fetchAsDataUrl(url)
      if (dataUrl.length > 0) {
        dataUrlCache.set(url, dataUrl)
        ok += 1
      } else if (await warmImageCache(url)) {
        // no data URL (CORS-less host, rate limit, offline origin…) — but
        // the browser image cache now holds the plate, which is exactly
        // what the manual walk-through used to produce
        warm += 1
      } else {
        failed += 1
      }
      done += 1
      onProgress?.({ done, total })
    }
  }
  const lanes = Math.min(CONCURRENCY, Math.max(1, total))
  await Promise.all(Array.from({ length: lanes }, worker))
  return { ok, warm, failed, cached, total: all.length }
}

/** The cached data URL for a URL, when one loaded (undefined = none). */
export function cachedPrintDataUrl(url: string): string | undefined {
  return dataUrlCache.get(url)
}

/** Swap a built print clone's <img> sources to their cached data URLs.
 *  Synchronous by design: `armPrintScope` calls this on the clone it hands
 *  to the print portal, so plates render from memory in the same pass. */
export function inlinePrintImages(clone: HTMLElement): void {
  for (const img of clone.querySelectorAll("img")) {
    const src = img.getAttribute("src") ?? ""
    const dataUrl = dataUrlCache.get(src)
    if (dataUrl != null && dataUrl.length > 0) {
      img.setAttribute("src", dataUrl)
    }
    // data URL or remote: the paper path never lazy-loads and never
    // double-decodes
    img.setAttribute("loading", "eager")
    img.setAttribute("decoding", "sync")
  }
}

/** Kick a URL set preloading in the background (fire-and-forget prefetch —
 *  e.g. the microanatomy rounds prefetch their plates the moment the
 *  round list is built, so the later print is instant). */
export function prefetchPrintImages(urls: string[]): void {
  void preloadPrintImages(urls).catch(() => undefined)
}

/** Resolve the direct CORS-clean plate URL for any hot-linked plate —
 *  shared with the offline plate cache (PLATE-CACHE-01), whose downloads
 *  hit the same CORS-less redirect chain. A non-Wikimedia URL (or an
 *  unresolvable one) resolves to itself. */
export async function resolvePlateUrl(url: string): Promise<string> {
  if (!isWikimediaFilePath(url)) return url
  try {
    return await resolveWikimediaUrl(url)
  } catch {
    return url
  }
}
