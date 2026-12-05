/**
 * plateCache.ts — the opt-in offline plate cache (PLATE-CACHE-01): an
 * explicit "download plates for offline study" action that fetches every
 * hot-linked plate (the real figures, the real diagrams and the histology
 * slides) into a dedicated Cache API cache on this device — restoring the
 * offline richness WITHOUT shipping a single image file in the repo
 * (IMG-HL: the plates always load from their original websites; this cache
 * is the student's own opt-in copy, never a bundled one).
 *
 * The viewers resolve through cachedPlateSrc(): a cached plate renders from
 * its local blob while everything else keeps hot-linking — one code path,
 * zero shipped files.
 */

import { resolvePlateUrl } from '@/lib/printImages'
const PLATE_CACHE = 'anatolab-plates'

/** Whether the Cache API is available at all (secure contexts, older
 *  browsers) — the UI degrades to "unavailable" instead of failing. */
export function plateCacheSupported(): boolean {
  return typeof caches !== 'undefined'
}

/** Every plate URL the library hot-links: the real-figure plates, the real
 *  diagram plates and the histology slides. Resolves to the union of the
 *  three manifests — empty when the manifests cannot be read (the UI shows
 *  the honest zero instead of pretending). */
export async function listPlateUrls(): Promise<string[]> {
  const urls = new Set<string>()
  const read = async (path: string, pick: (m: Record<string, unknown>) => string[]) => {
    try {
      const res = await fetch(path)
      if (!res.ok) return
      const m = (await res.json()) as Record<string, unknown>
      for (const u of pick(m)) {
        if (typeof u === 'string' && u.startsWith('https://')) urls.add(u)
      }
    } catch {
      /* a missing manifest contributes nothing */
    }
  }
  const base = import.meta.env.BASE_URL ?? '/'
  await Promise.all([
    read(`${base}data/figures.json`, (m) => ((m.figures as { url?: string }[]) ?? []).map((f) => f.url ?? '')),
    read(`${base}data/diagrams.json`, (m) => ((m.diagrams as { url?: string }[]) ?? []).map((d) => d.url ?? '')),
    read(`${base}data/histology.json`, (m) => ((m.slides as { url?: string }[]) ?? []).map((s) => s.url ?? '')),
  ])
  return [...urls]
}

/** How many plates are cached right now, against the full library. */
export async function plateCacheStats(): Promise<{ cached: number; total: number }> {
  const total = (await listPlateUrls()).length
  if (!plateCacheSupported()) return { cached: 0, total }
  try {
    const cache = await caches.open(PLATE_CACHE)
    let cached = 0
    for (const url of await listPlateUrls()) {
      if (await cache.match(url)) cached += 1
    }
    return { cached, total }
  } catch {
    return { cached: 0, total }
  }
}

/** Download every plate into the offline cache — the explicit opt-in. The
 *  caller receives honest progress (done, total); the resolve carries the
 *  ok/failed tallies so the completion state never overclaims. Quota or
 *  network failures are counted, never thrown: a partial library is still
 *  a working offline library, and the re-run covers the rest. */
export async function downloadPlates(
  onProgress?: (done: number, total: number) => void,
): Promise<{ ok: number; failed: number; total: number }> {
  if (!plateCacheSupported()) return { ok: 0, failed: 0, total: 0 }
  const urls = await listPlateUrls()
  const cache = await caches.open(PLATE_CACHE)
  let done = 0
  let ok = 0
  let failed = 0
  // a small concurrency pool — four plates in flight keeps the sweep fast
  // without hammering the origin
  const queue = [...urls]
  const worker = async () => {
    for (;;) {
      const url = queue.shift()
      if (url == null) return
      try {
        const hit = await cache.match(url)
        if (hit == null) {
          // PLATE-CORS: the app's plates ride Wikimedia Special:FilePath
          // redirects, which carry no CORS headers (the fetch dies
          // mid-redirect); the shared resolver maps them to the direct
          // CORS-clean upload.wikimedia.org plates first
          const direct = await resolvePlateUrl(url)
          const res = await fetch(direct, { mode: 'cors' })
          if (!res.ok) throw new Error(`status ${res.status}`)
          // best-effort put — a quota rejection is a counted failure, not a
          // thrown one
          await cache.put(url, res.clone())
        }
        ok += 1
      } catch {
        failed += 1
      }
      done += 1
      onProgress?.(done, urls.length)
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
  return { ok, failed, total: urls.length }
}

/** Drop the whole offline plate cache (Settings → Data → Clear). */
export async function clearPlateCache(): Promise<void> {
  if (!plateCacheSupported()) return
  try {
    await caches.delete(PLATE_CACHE)
  } catch {
    /* nothing to drop */
  }
}

/** Resolve a plate URL to its cached blob URL — null when not cached. The
 *  caller falls back to the remote hot-link (the normal path). Blob URLs
 *  stay owned by the caller (revoke on swap). */
export async function cachedPlateSrc(url: string | null | undefined): Promise<string | null> {
  if (url == null || !plateCacheSupported()) return null
  try {
    const cache = await caches.open(PLATE_CACHE)
    const hit = await cache.match(url)
    if (hit == null) return null
    const blob = await hit.blob()
    return URL.createObjectURL(blob)
  } catch {
    return null
  }
}
