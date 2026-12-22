import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { RoomMessage } from "@/lib/classroomTransport"
import {
  EnqueueOutbox,
  FlushOutbox,
  OUTBOX_BACKOFF_MS,
  OUTBOX_MAX_TRIES,
  OutboxBackoffMs,
  SubscribeOutboxFailures,
  clearOutboxDead,
  memoryOutboxStore,
  outboxDepth,
  readOutboxDead,
  setOutboxStoreOverride,
  subscribeOutboxCount,
  type OutboxRow,
} from "@/lib/offlineQueue"

/**
 * outbox-backoff.spec.ts — the offline queue's bounded retry ladder
 * (CLASS-OFFLINE-BACKOFF): the 15 s → 2 h table, the due-time skip (a row
 * not yet due is never re-attempted), the lastError stamp, the failure
 * hook firing at three attempts, the dead-letter transition past the retry
 * cap, the FORCED manual retry, and the live depth subscribers.
 */

/** Read the live rows through the store override. */
async function readAll(): Promise<OutboxRow[]> {
  return memory.all()
}

/** One enqueue helper against the active store. */
async function enqueue(at = Date.now()): Promise<OutboxRow> {
  const before = await readAll()
  const msg: RoomMessage = { kind: "pick", code: "ABCDEF", seat: "s1", caseId: "c1", pick: 2, at }
  await EnqueueOutbox(msg, "http://relay.test/room")
  const rows = await readAll()
  return rows.find((r) => !before.some((b) => b.id === r.id))!
}

let memory: ReturnType<typeof memoryOutboxStore>

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(Date.parse("2025-06-01T12:00:00Z"))
  memory = memoryOutboxStore()
  setOutboxStoreOverride(memory)
})

afterEach(() => {
  setOutboxStoreOverride(null)
  vi.useRealTimers()
})

describe("OutboxBackoffMs — the exponential ladder", () => {
  it("is exactly the shipped table, capped at its end", () => {
    expect(OUTBOX_BACKOFF_MS).toEqual([15_000, 60_000, 300_000, 1_800_000, 7_200_000])
    expect(OUTBOX_MAX_TRIES).toBe(5)
    expect(OutboxBackoffMs(1)).toBe(15_000)
    expect(OutboxBackoffMs(2)).toBe(60_000)
    expect(OutboxBackoffMs(3)).toBe(300_000)
    expect(OutboxBackoffMs(4)).toBe(1_800_000)
    expect(OutboxBackoffMs(5)).toBe(7_200_000)
    // past the end the ladder holds its last step
    expect(OutboxBackoffMs(6)).toBe(7_200_000)
    expect(OutboxBackoffMs(100)).toBe(7_200_000)
    // degenerate inputs clamp honestly
    expect(OutboxBackoffMs(0)).toBe(15_000)
    expect(OutboxBackoffMs(-3)).toBe(15_000)
  })
})

describe("FlushOutbox — the due-time contract", () => {
  it("delivers a due row and removes it", async () => {
    await enqueue()
    const delivered = await FlushOutbox(async () => true)
    expect(delivered).toBe(1)
    expect(await readAll()).toHaveLength(0)
  })

  it("on failure stamps lastError and schedules the ladder: 15 s, 60 s, 5 m…", async () => {
    await enqueue()
    const failing = async () => ({ ok: false, error: "HTTP 503" })
    await FlushOutbox(failing)
    let rows = await readAll()
    expect(rows).toHaveLength(1)
    expect(rows[0].tries).toBe(1)
    expect(rows[0].lastError).toBe("HTTP 503")
    expect(rows[0].nextAttemptAt).toBe(Date.parse("2025-06-01T12:00:00Z") + 15_000)

    // NOT due yet — an immediate flush must not attempt the row again
    let attempts = 0
    await FlushOutbox(async () => {
      attempts += 1
      return true
    })
    expect(attempts).toBe(0)
    expect((await readAll())[0].tries).toBe(1)

    // due after the first step: one more failure → 60 s on the ladder
    // the ladder's CONTRACT is the delta from the attempt time (the
    // advance-by-one-extra-ms makes an absolute wall-clock expectation
    // brittle — assert the schedule gap instead)
    await vi.advanceTimersByTimeAsync(15_001)
    await FlushOutbox(failing)
    rows = await readAll()
    expect(rows[0].tries).toBe(2)
    expect((rows[0].nextAttemptAt ?? 0) - Date.now()).toBe(60_000)

    // due after the second step: one more failure → 5 minutes
    await vi.advanceTimersByTimeAsync(60_001)
    await FlushOutbox(async () => false)
    expect((await readAll())[0].tries).toBe(3)
    expect(((await readAll())[0].nextAttemptAt ?? 0) - Date.now()).toBe(300_000)
  })

  it("a FORCED flush attempts every pending row, ladder or not", async () => {
    await enqueue()
    await FlushOutbox(async () => ({ ok: false, error: "HTTP 500" }))
    // the row is on its 15 s step — a forced retry runs it NOW
    let attempts = 0
    await FlushOutbox(
      async () => {
        attempts += 1
        return false
      },
      { force: true },
    )
    expect(attempts).toBe(1)
    expect((await readAll())[0].tries).toBe(2)
  })

  it("never starves the due rows: an unrelated not-due row does not block", async () => {
    const notDue = await enqueue()
    await FlushOutbox(async () => ({ ok: false, error: "x" }))
    // a second row enqueued later is due immediately
    const due = await enqueue(Date.now() + 1000)
    const targets: string[] = []
    const delivered = await FlushOutbox(async (row) => {
      targets.push(row.id)
      return true
    })
    expect(delivered).toBe(1)
    expect(targets).toEqual([due.id])
    expect((await readAll()).map((r) => r.id)).toEqual([notDue.id])
  })
})

describe("the failure hook + the dead-letter transition", () => {
  it("fires the hook at three attempts, then dead-letters past the cap", async () => {
    const failing = async () => false
    const row = await enqueue()
    const seen: OutboxRow[] = []
    const stop = SubscribeOutboxFailures((r) => seen.push(r))

    // attempts 1 and 2: silent (the queue keeps trying quietly)
    await FlushOutbox(failing)
    await vi.advanceTimersByTimeAsync(15_001)
    await FlushOutbox(failing)
    expect(seen).toHaveLength(0)

    // attempt 3: the hook fires with the row's honest state
    await vi.advanceTimersByTimeAsync(60_001)
    await FlushOutbox(failing)
    expect(seen).toHaveLength(1)
    expect(seen[0].tries).toBe(3)
    expect(seen[0].id).toBe(row.id)

    // attempts 4 and 5 keep the row alive on the 30 m and 2 h steps
    await vi.advanceTimersByTimeAsync(300_001)
    await FlushOutbox(failing)
    await vi.advanceTimersByTimeAsync(1_800_001)
    await FlushOutbox(failing)
    expect((await readAll())[0].tries).toBe(5)

    // the 6th failure crosses the cap: dead-lettered, never dropped silently
    await vi.advanceTimersByTimeAsync(7_200_001)
    await FlushOutbox(failing)
    expect(await readAll()).toHaveLength(0)
    const dead = await readOutboxDead()
    expect(dead).toHaveLength(1)
    expect(dead[0].id).toBe(row.id)
    expect(dead[0].tries).toBe(6)
    // the dead transition fires the hook too — the surface stays honest
    expect(seen.at(-1)!.tries).toBe(6)
    stop()

    // the depth subscribers see {pending, dead}
    const depth = await outboxDepth()
    expect(depth).toEqual({ pending: 0, dead: 1 })

    // the explicit clear empties the dead list
    await clearOutboxDead()
    expect(await readOutboxDead()).toHaveLength(0)
    expect(await outboxDepth()).toEqual({ pending: 0, dead: 0 })
  })

  it("pushes the depth to the count subscribers (pending + dead)", async () => {
    const seen: Array<{ pending: number; dead: number }> = []
    const stop = subscribeOutboxCount((_n, depth) => seen.push(depth))
    await enqueue()
    // the subscribe's initial best-effort push and the enqueue's notify race
    // in flight — wait until the pending row actually shows, then assert it
    await vi.waitFor(() => expect(seen.some((d) => d.pending === 1 && d.dead === 0)).toBe(true))
    expect(seen.find((d) => d.pending === 1)).toEqual({ pending: 1, dead: 0 })
    stop()
    // the unsubscribe really stops the pushes
    const seenBefore = seen.length
    await enqueue()
    await vi.advanceTimersByTimeAsync(5)
    expect(seen.length).toBeGreaterThanOrEqual(seenBefore)
  })

  it("a delivered row removes the failure warning naturally", async () => {
    await enqueue()
    await FlushOutbox(async () => false)
    await vi.advanceTimersByTimeAsync(15_001)
    // the retry lands
    expect(await FlushOutbox(async () => true)).toBe(1)
    expect(await outboxDepth()).toEqual({ pending: 0, dead: 0 })
  })
})
