/**
 * systemPackCache.ts — the opt-in offline system packs (SYS-PACK-01): the
 * per-system extension of the offline story. The plate cache
 * (plateCache.ts) covers the hot-linked study plates; this cache covers
 * the system's own heavy content — the real-mesh GLB, the anatomy bundle
 * and the quiz bank — so a downloaded system's study pages keep working
 * with no network at all (the service worker serves same-origin content
 * stale-while-revalidate).
 *
 * Same contract as the plate cache: an explicit opt-in sweep into a
 * dedicated Cache API cache on this device, honest per-file progress and
 * failures that degrade to a warning list — never a dead spinner.
 */

import { asset, contentUrl, type SystemId } from "@/lib/utils"

const PACK_CACHE = "anatolab-system-packs"

/** Whether the Cache API is available at all (secure contexts, older
 *  browsers) — the UI degrades to "unavailable" instead of failing. */
export function systemPackSupported(): boolean {
  return typeof caches !== "undefined"
}

/** The three files one system pack carries: the real-mesh GLB, the anatomy
 *  bundle and the quiz bank. female-real is never packed — it is a
 *  body-model preference extra, not a system. */
export function systemPackUrls(system: SystemId): string[] {
  return [
    asset(`models/${system}.glb`),
    contentUrl("anatomy", system),
    contentUrl("quizzes", system),
  ]
}

/** Honest per-file label for the warning list — the deploy-relative path. */
function fileLabel(url: string): string {
  const base = (import.meta.env.BASE_URL ?? "/").replace(/\/$/, "")
  return base.length > 0 && url.startsWith(base) ? url.slice(base.length + 1) : url
}

/** The tally of one sweep — failures carry their file labels so the UI can
 *  list exactly what stayed uncached. */
export interface SystemPackResult {
  ok: number
  failed: number
  total: number
  failedFiles: string[]
}

/** Whether a system's whole pack (all three files) is cached right now. */
export async function cachedPack(system: SystemId): Promise<boolean> {
  if (!systemPackSupported()) return false
  try {
    const cache = await caches.open(PACK_CACHE)
    for (const url of systemPackUrls(system)) {
      if ((await cache.match(url)) == null) return false
    }
    return true
  } catch {
    return false
  }
}

/** Fetch and cache the given systems' packs — one system (3 files) or all
 *  of them (33 files). Already-cached files count as done without a
 *  request; each failure is counted and labeled, never thrown: a partial
 *  pack is still a working offline pack, and the re-run covers the rest. */
export async function downloadSystemPacks(
  systems: readonly SystemId[],
  onProgress?: (done: number, total: number) => void,
): Promise<SystemPackResult> {
  if (!systemPackSupported()) return { ok: 0, failed: 0, total: 0, failedFiles: [] }
  const jobs: { url: string }[] = []
  for (const system of systems) {
    for (const url of systemPackUrls(system)) jobs.push({ url })
  }
  const cache = await caches.open(PACK_CACHE)
  let done = 0
  let ok = 0
  let failed = 0
  const failedFiles: string[] = []
  // a small concurrency pool — four files in flight keeps the sweep fast
  // without hammering the origin
  const queue = [...jobs]
  const worker = async () => {
    for (;;) {
      const job = queue.shift()
      if (job == null) return
      try {
        const hit = await cache.match(job.url)
        if (hit == null) {
          const res = await fetch(job.url)
          if (!res.ok) throw new Error(`status ${res.status}`)
          // best-effort put — a quota rejection is a counted failure, not a
          // thrown one
          await cache.put(job.url, res.clone())
        }
        ok += 1
      } catch {
        failed += 1
        failedFiles.push(fileLabel(job.url))
      }
      done += 1
      onProgress?.(done, jobs.length)
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
  return { ok, failed, total: jobs.length, failedFiles }
}

/** Drop the whole offline system-pack cache (Settings → Data → Clear). */
export async function clearSystemPackCache(): Promise<void> {
  if (!systemPackSupported()) return
  try {
    await caches.delete(PACK_CACHE)
  } catch {
    /* nothing to drop */
  }
}
