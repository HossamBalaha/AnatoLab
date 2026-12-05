import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ledgerToCsv } from "@/lib/classRoster"
import { exportLedgerCsv, type LedgerRow } from "@/lib/ledger"
import { caseScores, classSummary, seatScores } from "@/lib/peerAnalytics"

/**
 * tests/ledger.spec.ts — Task 6's unit cover: append idempotency on the full
 * row identity, the one-time localStorage → OPFS migration, the graceful
 * localStorage fallback (OPFS refuses), the subscription push, the CSV
 * export format (the legacy one, exactly) and the peer-analytics math
 * including a tied percentile group.
 */

/** The freshly imported module type (each test re-imports after resetModules). */
type LedgerModule = typeof import("@/lib/ledger")

/** A minimal in-memory Storage for the node test environment. */
function makeLocalStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.get(key) ?? null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    },
  }
}

/** A minimal in-memory OPFS root: one directory owning plain text files —
 *  exactly the surface ledger.ts touches (getDirectory → getFileHandle →
 *  getFile().text() / createWritable().write()/close()). */
function makeOpfs(): { root: object; files: Map<string, string> } {
  const files = new Map<string, string>()
  const root = {
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      if (!files.has(name) && !opts?.create) throw new Error("NotFoundError")
      return {
        name,
        async getFile() {
          return { text: async () => files.get(name) ?? "" } as unknown as File
        },
        async createWritable() {
          let text = ""
          return {
            async write(data: string) {
              text += data
            },
            async close() {
              files.set(name, text)
            },
          }
        },
      }
    },
  }
  return { root, files }
}

/** One ledger row with per-test overrides. */
function makeRow(over: Partial<LedgerRow> = {}): LedgerRow {
  return {
    room: "ABCDEF",
    seat: "s01",
    caseId: "case-1",
    caseTitle: "Aortic dissection",
    pick: 2,
    correct: true,
    at: "2025-01-01T10:00:00.000Z",
    ...over,
  }
}

/** A graded pick for a seat (one row per call). */
function pick(seat: string, correct: boolean): LedgerRow {
  return makeRow({ seat, correct, pick: correct ? 2 : 1 })
}

describe("shared OPFS ledger", () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("appendLedgerRowAsync is idempotent on the full row identity", async () => {
    vi.stubGlobal("navigator", {})
    vi.stubGlobal("localStorage", makeLocalStorage())
    const ledger: LedgerModule = await import("@/lib/ledger")
    const row = makeRow()
    // a new row appends
    await expect(ledger.appendLedgerRowAsync(row)).resolves.toBe(true)
    // the SAME identity (room+seat+caseId+pick+at) never double-writes
    await expect(ledger.appendLedgerRowAsync({ ...row })).resolves.toBe(false)
    // a different timestamp is a different row
    await expect(ledger.appendLedgerRowAsync(makeRow({ at: "2025-01-01T10:00:01.000Z" }))).resolves.toBe(true)
    const rows = await ledger.listLedger()
    expect(rows).toHaveLength(2)
  })

  it("migrates the legacy localStorage ledger into OPFS once, deduped, keeping the copy", async () => {
    const ls = makeLocalStorage()
    const legacy = [makeRow(), makeRow({ seat: "s02", correct: false, pick: 1 })]
    // the legacy store even contains a duplicate of its own first row
    ls.setItem("al-grade-ledger", JSON.stringify([...legacy, legacy[0]]))
    const opfs = makeOpfs()
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => opfs.root } })
    vi.stubGlobal("localStorage", ls)
    const ledger: LedgerModule = await import("@/lib/ledger")
    const rows = await ledger.listLedger()
    // the migration deduped by identity
    expect(rows).toHaveLength(2)
    // the rows now live in the OPFS file…
    const stored = JSON.parse(opfs.files.get("grade-ledger.json") ?? "[]") as LedgerRow[]
    expect(stored).toHaveLength(2)
    // …and the localStorage copy is deliberately left in place (other code reads it)
    expect(ls.getItem("al-grade-ledger")).not.toBeNull()
    // a second append of an already-migrated identity is still idempotent
    await expect(ledger.appendLedgerRowAsync(legacy[0]!)).resolves.toBe(false)
  })

  it("falls back to the localStorage store when OPFS is unavailable", async () => {
    vi.stubGlobal("navigator", { storage: { getDirectory: () => Promise.reject(new Error("no OPFS")) } })
    const ls = makeLocalStorage()
    vi.stubGlobal("localStorage", ls)
    const ledger: LedgerModule = await import("@/lib/ledger")
    await expect(ledger.appendLedgerRowAsync(makeRow())).resolves.toBe(true)
    // the row landed in the legacy localStorage store — the fallback is real
    const stored = JSON.parse(ls.getItem("al-grade-ledger") ?? "[]") as LedgerRow[]
    expect(stored).toHaveLength(1)
    expect(stored[0]!.seat).toBe("s01")
    expect(await ledger.listLedger()).toHaveLength(1)
    // clearing drops the memory copy AND the fallback store
    await ledger.clearLedgerAsync()
    expect(await ledger.listLedger()).toHaveLength(0)
    expect(ls.getItem("al-grade-ledger")).toBeNull()
  })

  it("subscribeLedger pushes the current snapshot and follows appends until unsubscribed", async () => {
    vi.stubGlobal("navigator", {})
    vi.stubGlobal("localStorage", makeLocalStorage())
    const ledger: LedgerModule = await import("@/lib/ledger")
    const seen: LedgerRow[][] = []
    const unsubscribe = ledger.subscribeLedger((rows) => seen.push(rows))
    await ledger.appendLedgerRowAsync(makeRow())
    // the immediate empty snapshot, then the append notification
    expect(seen.map((s) => s.length)).toEqual([0, 1])
    unsubscribe()
    await ledger.appendLedgerRowAsync(makeRow({ at: "2025-01-01T10:00:02.000Z" }))
    expect(seen.map((s) => s.length)).toEqual([0, 1])
  })

  it("exportLedgerCsv reuses the legacy classRoster CSV format exactly", () => {
    const rows = [
      makeRow(),
      makeRow({ seat: "s,02", caseTitle: 'The "hard" case, part 2', correct: false, pick: 1, at: "2025-01-02T11:00:00.000Z" }),
    ]
    const csv = exportLedgerCsv(rows)
    // byte-identical with the legacy export
    expect(csv).toBe(ledgerToCsv(rows))
    expect(csv.startsWith("Room,Seat,CaseId,CaseTitle,Pick,Correct,At\n")).toBe(true)
    // quotes wrap commas, doubled quotes escape
    expect(csv).toContain('"s,02"')
    expect(csv).toContain('"The ""hard"" case, part 2"')
    // correct renders yes/no
    expect(csv).toContain(",2,yes,")
    expect(csv).toContain(",1,no,")
    expect(csv.endsWith("\n")).toBe(true)
    // header + two rows + the trailing newline's empty split tail
    expect(csv.split("\n")).toHaveLength(4)
  })
})

describe("peer analytics", () => {
  it("seatScores ranks seats with the standard percentile rank (ties share the average)", () => {
    // A 100%, B 50%, C 50% (tied), D 0% — N = 4 seats
    const rows = [
      pick("A", true), pick("A", true),
      pick("B", true), pick("B", false),
      pick("C", true), pick("C", false),
      pick("D", false), pick("D", false),
    ]
    const scores = seatScores(rows)
    // accuracy-descending order
    expect(scores.map((s) => s.seat)).toEqual(["A", "B", "C", "D"])
    const bySeat = new Map(scores.map((s) => [s.seat, s]))
    // A: 3 strictly below + half of its 1-sized tie → (3 + 0.5)/4 = 87.5
    expect(bySeat.get("A")!.percentile).toBeCloseTo(87.5)
    // B and C tie: 1 strictly below + half of the 2 tied → (1 + 1)/4 = 50 each
    expect(bySeat.get("B")!.percentile).toBeCloseTo(50)
    expect(bySeat.get("C")!.percentile).toBeCloseTo(50)
    // D: 0 strictly below + half of its 1-sized tie → 0.5/4 = 12.5
    expect(bySeat.get("D")!.percentile).toBeCloseTo(12.5)
  })

  it("a single seat sits at the 50th percentile of itself", () => {
    const scores = seatScores([pick("solo", true), pick("solo", false)])
    expect(scores).toHaveLength(1)
    expect(scores[0]!.answered).toBe(2)
    expect(scores[0]!.correct).toBe(1)
    expect(scores[0]!.accuracy).toBeCloseTo(0.5)
    expect(scores[0]!.percentile).toBeCloseTo(50)
  })

  it("caseScores sorts hardest-first and classSummary totals the class", () => {
    const rows = [
      makeRow({ caseId: "c-easy", caseTitle: "Easy case", seat: "A", correct: true }),
      makeRow({ caseId: "c-easy", caseTitle: "Easy case", seat: "B", correct: true }),
      makeRow({ caseId: "c-hard", caseTitle: "Hard case", seat: "A", correct: false, pick: 0 }),
      makeRow({ caseId: "c-hard", caseTitle: "Hard case", seat: "C", correct: true }),
    ]
    const cases = caseScores(rows)
    expect(cases.map((c) => c.caseId)).toEqual(["c-hard", "c-easy"])
    expect(cases[0]!.answered).toBe(2)
    expect(cases[0]!.correct).toBe(1)
    expect(cases[0]!.accuracy).toBeCloseTo(0.5)
    expect(cases[1]!.accuracy).toBeCloseTo(1)
    expect(classSummary(rows)).toEqual({ seats: 3, answered: 4, accuracy: 0.75 })
    expect(classSummary([])).toEqual({ seats: 0, answered: 0, accuracy: 0 })
  })
})
