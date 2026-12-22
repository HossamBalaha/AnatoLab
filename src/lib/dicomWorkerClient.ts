/**
 * dicomWorkerClient.ts — the browser-side client of the DICOM parse worker
 * (DICOM-WORKER): a pool of two workers with per-request id correlation,
 * honest fallbacks and cancellation.
 *
 * Off-main-thread parsing keeps the slice viewer interactive while real
 * files decode. The workers are created lazily and only where the
 * platform allows one (a browser with Worker support); everywhere else —
 * SSR, the test runner, ancient embeddeds — the client transparently
 * parses on the main thread through the same async reader. A worker that
 * fails mid-request (module load error, crash, a rasterizer the worker
 * context lacks) never surfaces a broken stack either: the request is
 * retried once on the main thread — where the full browser codec set
 * lives — and a dead worker leaves the pool.
 */

import { parseDicomFile, DicomError, type DicomSlice } from "@/lib/dicom"
import type { DicomWorkerResponse } from "@/workers/dicom.worker"

/** How many workers the pool keeps (enough to overlap multi-file drops). */
const POOL_SIZE = 2

/** One pending request: its resolvers and the bytes for a main-thread retry. */
interface PendingParse {
  bytes: ArrayBuffer | ArrayBufferLike
  resolve: (slices: DicomSlice[]) => void
  reject: (e: Error) => void
}

/** The pool state — workers by index, the dead ones flagged, each worker's
 *  in-flight request ids tracked for the crash-fallback sweep. */
interface WorkerSlot {
  worker: Worker
  failed: boolean
  mine: Set<number>
}
const slots: WorkerSlot[] = []
let nextId = 1
let nextWorker = 0
const pending = new Map<number, PendingParse>()

/** Whether worker parsing can even start here (browser + Worker support). */
export function dicomWorkerSupported(): boolean {
  return typeof Worker !== "undefined" && typeof window !== "undefined"
}

/** The Data tab's status readout: support, live workers, pending requests. */
export function dicomWorkerStatus(): { supported: boolean; workers: number; pending: number } {
  return {
    supported: dicomWorkerSupported(),
    workers: slots.filter((s) => !s.failed).length,
    pending: pending.size,
  }
}

/** The Vite-native worker module URL (static so the bundler can see it). */
function newWorker(): Worker {
  return new Worker(new URL("../workers/dicom.worker.ts", import.meta.url), { type: "module" })
}

/** Try to build the pool once; null when workers are unavailable here. */
function ensurePool(): WorkerSlot[] | null {
  if (!dicomWorkerSupported()) return null
  if (slots.length > 0) return slots
  try {
    for (let i = 0; i < POOL_SIZE; i++) {
      const slot: WorkerSlot = { worker: newWorker(), failed: false, mine: new Set<number>() }
      slot.worker.onmessage = (ev: MessageEvent<DicomWorkerResponse>) => {
        const { id, result, error } = ev.data
        const waiter = pending.get(id)
        if (waiter == null) return // a cancelled request — drop the reply
        slot.mine.delete(id)
        pending.delete(id)
        if (error == null) waiter.resolve(result ?? [])
        else {
          // the parse failed in the worker — retry once on the main thread,
          // where the full browser rasterizer set lives
          void retryOnMainThread(waiter)
        }
      }
      slot.worker.onerror = () => {
        // the worker itself died (module load failure, crash): its pending
        // requests retry on the main thread, the worker leaves the pool
        slot.failed = true
        for (const id of [...slot.mine]) {
          const waiter = pending.get(id)
          slot.mine.delete(id)
          pending.delete(id)
          if (waiter != null) void retryOnMainThread(waiter)
        }
      }
      slots.push(slot)
    }
    return slots
  } catch {
    // a Worker constructor that throws (some embedded contexts) — the
    // main-thread reader carries everything from here on
    return null
  }
}

/** Retry one request on the main thread (the honest fallback path). */
async function retryOnMainThread(waiter: PendingParse): Promise<void> {
  try {
    waiter.resolve(await parseDicomFile(waiter.bytes))
  } catch (e) {
    waiter.reject(e instanceof Error ? e : new DicomError(String(e)))
  }
}

/** Parse a DICOM file's bytes into slices — through the worker pool when
 *  one exists, on the main thread otherwise. The same reader runs either
 *  way, so results are identical by construction. */
export function ParseDicomAsync(bytes: ArrayBuffer | ArrayBufferLike): Promise<DicomSlice[]> {
  const pool = ensurePool()
  const usable = pool?.filter((s) => !s.failed) ?? []
  if (usable.length === 0) {
    // no workers possible (SSR / tests / all workers dead): the
    // main-thread async reader is the whole path
    return parseDicomFile(bytes)
  }
  const id = nextId++
  const slot = usable[nextWorker++ % usable.length]!
  return new Promise<DicomSlice[]>((resolve, reject) => {
    // keep the bytes for a main-thread retry; they are cloned to the
    // worker, never transferred, so the local copy stays readable
    pending.set(id, { bytes, resolve, reject })
    slot.mine.add(id)
    try {
      slot.worker.postMessage({ id, kind: "parse", bytes } as const)
    } catch (e) {
      slot.mine.delete(id)
      pending.delete(id)
      reject(e instanceof Error ? e : new DicomError(String(e)))
    }
  })
}

/** Cancel every pending parse (a fresh file stack replaced the old one) —
 *  the callers' promises reject with a readable 'cancelled' error. */
export function CancelAllDicomParses(): void {
  for (const waiter of pending.values()) {
    waiter.reject(new DicomError("parse cancelled"))
  }
  pending.clear()
  for (const slot of slots) slot.mine.clear()
}
