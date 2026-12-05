import { describe, expect, it, beforeAll } from "vitest"
import { existsSync, readFileSync } from "node:fs"
import { buildApkg } from "@/lib/apkgExport"
import type { SrsRow } from "@/lib/srsExport"
import { ApkgImportError, importApkgIntoDeck, importTsvIntoDeck, parseApkg } from "@/lib/apkgImport"
import { useProgressStore } from "@/stores/progress"
import { todayKey } from "@/lib/utils"

/**
 * apkg-import.spec.ts — verifies the REAL Anki binary import (SR-IMPORT-01):
 * a .apkg built by the app's own export (apkgExport.ts, sql.js loaded from
 * the pinned jsDelivr build cached with the repo fixtures) must parse back losslessly
 * (fields, tags, due, interval, ease, reps, lapses) and re-import into the
 * SM-2 deck store; a DEFLATE-compressed archive with a tiny-page SQLite
 * database (overflow chains + interior b-tree pages) must read just as
 * well; a plain .tsv/.csv list must land as new cards; and broken or
 * unsupported packages must fail with readable errors.
 */

// ——— the sql.js module, loaded the Node way (fs-backed wasm) ———————————
let initSqlJsFn: ((opts: { locateFile?: (f: string) => string }) => Promise<{
  Database: new (data?: Uint8Array) => {
    run: (sql: string, params?: unknown[]) => void
    exec: (sql: string) => { columns: string[]; values: unknown[][] }[]
    export: () => Uint8Array
    close: () => void
  }
}>) | null = null

/** sql.js 1.13.0 (MIT) — resolved from the repo's committed fixtures
 *  (tests/fixtures/sql-wasm.{js,wasm}); the legacy /tmp placement still
 *  works for environments that seeded it by hand. */
const SQL_WASM_BASE = (() => {
  const candidates = ['tests/fixtures/sql-wasm', '/tmp/sql-wasm']
  for (const base of candidates) {
    try {
      existsSync(base + '.js')
      existsSync(base + '.wasm')
      return base
    } catch {
      /* try the next candidate */
    }
  }
  return '/tmp/sql-wasm'
})()

beforeAll(async () => {
  // expose the sql.js loader on the global the runtime loader reads
  ;(globalThis as Record<string, unknown>).initSqlJs = (_opts?: { locateFile?: (f: string) => string }) => {
    return initSqlJsFn!({ locateFile: () => SQL_WASM_BASE + ".wasm" }) as unknown as Promise<never>
  }
  const wasmJs = readFileSync(SQL_WASM_BASE + ".js", "utf8")
  const moduleStub = { exports: {} as Record<string, unknown> }
  const factory = new Function("module", "exports", "require", "__dirname", wasmJs)
  factory(moduleStub, moduleStub.exports, (name: string) => {
    if (name === "fs") return { readFileSync, existsSync: () => true }
    if (name === "path") return { dirname: (p: string) => p }
    return {}
  }, SQL_WASM_BASE)
  const mod = moduleStub.exports as { default?: unknown; initSqlJs?: unknown }
  const candidate = (mod.initSqlJs ?? mod.default ?? mod) as typeof initSqlJsFn
  expect(typeof candidate).toBe("function")
  initSqlJsFn = candidate
})

/** Rows with a spread of SM-2 states (new, scheduled, lapsed) — the same
 *  shape apkg-export.spec.ts feeds its writer. */
const ROWS: SrsRow[] = [
  {
    key: "femur",
    front: "Femur",
    back: "The thigh bone — the longest, heaviest bone in the body.",
    tags: ["anatolab", "structure", "skeletal"],
    sm2: { due: "2026-12-10", interval: 6, ease: 2.5, reps: 4, lapses: 0 },
  },
  {
    key: "fact-endo-1",
    front: "Which endocrine axis drives the thyroid?",
    back: "The hypothalamo-pituitary-thyroid axis.",
    tags: ["anatolab", "fact", "endocrine"],
    sm2: null,
  },
  {
    key: "lab-cardiac-01",
    front: "Starling forces: what is Pi (interstitial hydrostatic)?",
    back: "About −3 mmHg — the gel matrix is under slight suction.",
    tags: ["anatolab", "lab", "cardiovascular", "cardiac-cycle"],
    sm2: { due: "2026-11-20", interval: 21, ease: 2.2, reps: 9, lapses: 2 },
  },
]

/** The exporter's guid (a signed 32-bit FNV-1a of "anatolab:" + key). */
function guidOf(key: string): number {
  const s = "anatolab:" + key
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return (h >>> 0) | 0
}

// ——— a small test ZIP writer (STORE or DEFLATE, valid PKZIP) ———————————

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as unknown as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Build a one-entry-per-name ZIP with the chosen compression method —
 *  STORE mirrors apkgExport's writer; DEFLATE mirrors real Anki exports. */
async function buildTestZip(entries: { name: string; data: Uint8Array }[], method: 0 | 8): Promise<Uint8Array> {
  const prepared = await Promise.all(
    entries.map(async (e) => ({
      nameBytes: new TextEncoder().encode(e.name),
      data: method === 8 ? await deflateRaw(e.data) : e.data,
      crc: crc32(e.data),
    })),
  )
  let total = 22
  for (const e of prepared) total += 30 + e.nameBytes.length + e.data.length + 46 + e.nameBytes.length
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  let offset = 0
  const centralStart: number[] = []
  for (const e of prepared) {
    view.setUint32(offset, 0x04034b50, true)
    view.setUint16(offset + 4, 20, true)
    view.setUint16(offset + 6, 0x0800, true)
    view.setUint16(offset + 8, method, true)
    view.setUint16(offset + 10, 0, true)
    view.setUint16(offset + 12, 0x21, true)
    view.setUint32(offset + 14, e.crc, true)
    view.setUint32(offset + 18, e.data.length, true)
    view.setUint32(offset + 22, e.data.length, true)
    view.setUint16(offset + 26, e.nameBytes.length, true)
    view.setUint16(offset + 28, 0, true)
    out.set(e.nameBytes, offset + 30)
    out.set(e.data, offset + 30 + e.nameBytes.length)
    centralStart.push(offset)
    offset += 30 + e.nameBytes.length + e.data.length
  }
  const centralOffset = offset
  for (let i = 0; i < prepared.length; i++) {
    const e = prepared[i]
    view.setUint32(offset, 0x02014b50, true)
    view.setUint16(offset + 4, 20, true)
    view.setUint16(offset + 6, 20, true)
    view.setUint16(offset + 8, 0x0800, true)
    view.setUint16(offset + 10, method, true)
    view.setUint16(offset + 12, 0, true)
    view.setUint16(offset + 14, 0x21, true)
    view.setUint32(offset + 16, e.crc, true)
    view.setUint32(offset + 20, e.data.length, true)
    view.setUint32(offset + 24, e.data.length, true)
    view.setUint16(offset + 28, e.nameBytes.length, true)
    view.setUint16(offset + 30, 0, true)
    view.setUint16(offset + 32, 0, true)
    view.setUint16(offset + 34, 0, true)
    view.setUint16(offset + 36, 0, true)
    view.setUint32(offset + 38, 0, true)
    view.setUint32(offset + 42, centralStart[i], true)
    out.set(e.nameBytes, offset + 46)
    offset += 46 + e.nameBytes.length
  }
  view.setUint32(offset, 0x06054b50, true)
  view.setUint16(offset + 4, 0, true)
  view.setUint16(offset + 6, 0, true)
  view.setUint16(offset + 8, prepared.length, true)
  view.setUint16(offset + 10, prepared.length, true)
  view.setUint32(offset + 12, offset - centralOffset, true)
  view.setUint32(offset + 16, centralOffset, true)
  view.setUint16(offset + 20, 0, true)
  return out
}

describe("apkg binary import", () => {
  it("round-trips the app's own .apkg export losslessly", async () => {
    const zip = await buildApkg(ROWS)
    const deck = await parseApkg(zip)
    // the note type from the col row's models JSON
    expect(deck.modelName).toBe("AnatoLab Card")
    expect(deck.fieldNames).toEqual(["Front", "Back"])
    expect(deck.cards).toHaveLength(3)

    // the scheduled femur card: fields, tags and schedule columns
    const femur = deck.cards[0]
    expect(femur.fields).toEqual(["Femur", "The thigh bone — the longest, heaviest bone in the body."])
    expect(femur.tags).toEqual(["anatolab", "structure", "skeletal"])
    expect(femur.due).toBe(20) // day number anchored at the earliest due (2026-11-20)
    expect(femur.interval).toBe(6)
    expect(femur.ease).toBe(2.5)
    expect(femur.reps).toBe(4)
    expect(femur.lapses).toBe(0)

    // the lapsed lab card
    const lab = deck.cards[2]
    expect(lab.fields).toEqual([
      "Starling forces: what is Pi (interstitial hydrostatic)?",
      "About −3 mmHg — the gel matrix is under slight suction.",
    ])
    expect(lab.tags).toEqual(["anatolab", "lab", "cardiovascular", "cardiac-cycle"])
    expect(lab.due).toBe(0) // the earliest due date IS the collection anchor day
    expect(lab.interval).toBe(21)
    expect(lab.ease).toBe(2.2)
    expect(lab.reps).toBe(9)
    expect(lab.lapses).toBe(2)

    // the unreviewed card stays new (factor 0 → ease 0 at the parse level)
    const fresh = deck.cards[1]
    expect(fresh.fields).toEqual(["Which endocrine axis drives the thyroid?", "The hypothalamo-pituitary-thyroid axis."])
    expect(fresh.interval).toBe(0)
    expect(fresh.ease).toBe(0)
    expect(fresh.reps).toBe(0)
    expect(fresh.lapses).toBe(0)
  }, 120000)

  it("imports the .apkg into the SM-2 deck store with its schedule", async () => {
    const zip = await buildApkg(ROWS)
    const result = await importApkgIntoDeck(zip, { deckPrefix: "rt" })
    expect(result).toEqual({ imported: 3, skipped: 0, model: "AnatoLab Card" })

    const flashcards = useProgressStore.getState().flashcards
    // day numbers re-anchor on the collection's crt (the earliest due date)
    expect(flashcards[`rt:${guidOf("femur")}`]).toEqual({
      ease: 2.5,
      interval: 6,
      due: "2026-12-10",
      reps: 4,
      lapses: 0,
    })
    expect(flashcards[`rt:${guidOf("lab-cardiac-01")}`]).toEqual({
      ease: 2.2,
      interval: 21,
      due: "2026-11-20",
      reps: 9,
      lapses: 2,
    })
    // the unreviewed card enters as a fresh newCard()
    expect(flashcards[`rt:${guidOf("fact-endo-1")}`]).toEqual({
      ease: 2.5,
      interval: 0,
      due: todayKey(),
      reps: 0,
      lapses: 0,
    })
  }, 120000)

  it("reads a DEFLATE zip with a tiny-page SQLite database (overflow chains + interior pages)", async () => {
    const SQL = await initSqlJsFn!({})
    const db = new SQL.Database()
    try {
      // a 1024-byte page size forces the col row's models JSON into an
      // overflow chain and 40 notes into interior b-tree pages
      db.run("PRAGMA page_size = 1024")
      // the column ORDER differs from the canonical Anki schema on
      // purpose — the reader indexes columns by name, not position
      db.run(
        "CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, models text not null)",
      )
      db.run(
        "CREATE TABLE notes (id integer primary key, guid integer not null, mid integer not null, tags text not null, flds text not null)",
      )
      db.run(
        "CREATE TABLE cards (id integer primary key, nid integer not null, ord integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null)",
      )
      const crt = Math.floor(Date.parse("2026-11-01") / 1000)
      // a >2 KB model payload: only the overflow-chain reader can see it
      const models = JSON.stringify({
        "7": {
          name: "Basic",
          desc: "x".repeat(2400),
          flds: [
            { name: "Front", ord: 0 },
            { name: "Back", ord: 1 },
          ],
        },
      })
      db.run("INSERT INTO col (id, crt, mod, models) VALUES (1, ?, 0, ?)", [crt, models])
      for (let i = 1; i <= 40; i++) {
        db.run("INSERT INTO notes (id, guid, mid, tags, flds) VALUES (?, ?, 7, ?, ?)", [
          i,
          1000 + i,
          `tag_${i}`,
          `Front ${i}\u001fBack <b>${i}</b> &amp; more`,
        ])
        db.run(
          "INSERT INTO cards (id, nid, ord, queue, due, ivl, factor, reps, lapses) VALUES (?, ?, 0, 2, ?, ?, ?, ?, ?)",
          [i, i, i % 5, 5, 2000 + i * 10, 3, i % 2],
        )
      }
      const sqliteBytes = db.export()
      // real Anki exports DEFLATE their collection
      const zip = await buildTestZip(
        [
          { name: "collection.anki21", data: sqliteBytes },
          { name: "media", data: new TextEncoder().encode("{}") },
        ],
        8,
      )

      const deck = await parseApkg(zip)
      // modelName "Basic" proves the models JSON came through the overflow chain
      expect(deck.modelName).toBe("Basic")
      expect(deck.fieldNames).toEqual(["Front", "Back"])
      expect(deck.cards).toHaveLength(40)
      const first = deck.cards[0]
      // HTML stripped, entities decoded once, fields split on \x1f
      expect(first.fields).toEqual(["Front 1", "Back 1 & more"])
      // tags: underscores become spaces
      expect(first.tags).toEqual(["tag 1"])
      expect(first.interval).toBe(5)
      expect(first.ease).toBe(2.01)
      expect(first.reps).toBe(3)

      const result = await importApkgIntoDeck(zip)
      expect(result.imported).toBe(40)
      expect(result.model).toBe("Basic")
      const flashcards = useProgressStore.getState().flashcards
      // queue 2 + due day 1 re-anchors at crt (2026-11-01) → 2026-11-02
      expect(flashcards["anki:1001"]).toEqual({
        ease: 2.01,
        interval: 5,
        due: "2026-11-02",
        reps: 3,
        lapses: 1,
      })
    } finally {
      db.close()
    }
  }, 120000)

  it("imports front/back .tsv and .csv lists as new cards", () => {
    const tsv = [
      "#separator:Comma",
      "Mitochondrion\tThe cell's power plant",
      "Ribosome\tProtein synthesis",
      "",
      "OnlyOneColumn",
      "A comma line,also imported",
    ].join("\n")
    const result = importTsvIntoDeck(tsv, { deckPrefix: "tsv" })
    expect(result.imported).toBe(3)
    expect(result.skipped).toBe(1)
    expect(result.model).toBe("Text")

    const flashcards = useProgressStore.getState().flashcards
    // every line lands as a newCard under a stable hash id
    const id = (front: string, back: string): string => {
      const s = front + "\u001f" + back
      let h = 0x811c9dc5
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i)
        h = Math.imul(h, 0x01000193) >>> 0
      }
      return `tsv:${(h >>> 0).toString(16)}`
    }
    expect(flashcards[id("Mitochondrion", "The cell's power plant")]).toEqual({
      ease: 2.5,
      interval: 0,
      due: todayKey(),
      reps: 0,
      lapses: 0,
    })
    // the comma-separated fallback line imports through the same shape
    expect(flashcards[id("A comma line", "also imported")]).toEqual({
      ease: 2.5,
      interval: 0,
      due: todayKey(),
      reps: 0,
      lapses: 0,
    })
    // re-importing the same list is idempotent (same stable ids)
    const again = importTsvIntoDeck(tsv, { deckPrefix: "tsv" })
    expect(again.imported).toBe(3)
  })

  it("refuses zstd-only .apkg exports with the compatible-export hint", async () => {
    const zip = await buildTestZip(
      [{ name: "collection.anki21b", data: new TextEncoder().encode("zstd-compressed bytes") }],
      0,
    )
    const err = await parseApkg(zip).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApkgImportError)
    expect((err as ApkgImportError).code).toBe("zstd")
    expect((err as ApkgImportError).message).toMatch(/zstd|compatible/i)
  })

  it("fails readably on files that are not .apkg packages", async () => {
    const notZip = new TextEncoder().encode("plainly not a zip archive")
    await expect(parseApkg(notZip)).rejects.toThrow(ApkgImportError)
    await expect(parseApkg(notZip)).rejects.toThrow(/ZIP/i)
    await expect(importApkgIntoDeck(new Uint8Array(8))).rejects.toThrow(/ZIP/i)

    // a valid ZIP with no Anki collection inside
    const noCollection = await buildTestZip(
      [{ name: "media", data: new TextEncoder().encode("{}") }],
      0,
    )
    await expect(parseApkg(noCollection)).rejects.toThrow(/no Anki collection/i)

    // a collection entry that is not SQLite
    const notSqlite = await buildTestZip(
      [{ name: "collection.anki2", data: new TextEncoder().encode("definitely not a database") }],
      0,
    )
    await expect(importApkgIntoDeck(notSqlite)).rejects.toThrow(/SQLite/i)
  })
})
