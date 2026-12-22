/**
 * dicom.worker.ts — the off-main-thread DICOM parsing worker (DICOM-WORKER).
 *
 * One module, one job: receive {id, kind: 'parse', bytes} requests, run
 * them through the SAME pure reader lib/dicom.ts exposes (so the worker
 * path and the main-thread path can never drift apart), and post the
 * parsed slices back as {id, result}. The slice pixel buffers ride the
 * transfer list so the decoded floats move to the caller with zero
 * copying. A parse failure becomes {id, error} — never a dead worker:
 * every call is wrapped, and the client falls back to the main-thread
 * reader when a worker cannot even be created.
 */

import { parseDicomFile, type DicomSlice } from "@/lib/dicom"

/** A request the worker understands. */
export interface DicomWorkerRequest {
  /** the caller's correlation id (echoed back verbatim) */
  id: number
  kind: "parse"
  /** the raw DICOM file bytes (sent as a structured-clone copy) */
  bytes: ArrayBuffer
}

/** The reply for one request id. */
export interface DicomWorkerResponse {
  id: number
  result?: DicomSlice[]
  /** a readable failure message (the client retries on the main thread) */
  error?: string
}

/** The worker context — typed defensively so the module compiles under the
 *  DOM lib too (bundlers and vitest never execute it outside a worker). */
const ctx = self as unknown as {
  postMessage: (message: DicomWorkerResponse, transfer?: ArrayBuffer[]) => void
}

/** Handle one parse request: pure parsing + zero-copy pixel transfer. */
async function handle(request: DicomWorkerRequest): Promise<void> {
  const { id, bytes } = request
  try {
    const result = await parseDicomFile(bytes)
    // the decoded pixel buffers transfer to the caller — the worker never
    // touches them again after this post (deduped: a shared buffer must
    // not ride the transfer list twice)
    const transfer = [...new Set(result.map((s) => s.pixels.buffer))].filter(
      (b): b is ArrayBuffer => b instanceof ArrayBuffer,
    )
    ctx.postMessage({ id, result }, transfer)
  } catch (e) {
    ctx.postMessage({ id, error: e instanceof Error ? e.message : String(e) })
  }
}

self.onmessage = (ev: MessageEvent<DicomWorkerRequest>) => {
  const request = ev.data
  if (request == null || request.kind !== "parse") return
  void handle(request)
}
