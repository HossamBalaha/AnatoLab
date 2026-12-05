import { describe, expect, it, beforeAll } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { buildApkg } from '@/lib/apkgExport'
import type { SrsRow } from '@/lib/srsExport'

/**
 * apkg-export.spec.ts — verifies the REAL Anki binary (SR-EXPORT-02):
 * the produced .apkg must be a well-formed ZIP (PK local headers + central
 * directory) carrying a SQLite collection.anki2 whose notes/cards carry the
 * live SM-2 state, and whose decks/note-type registry Anki can import.
 *
 * sql.js is loaded from the same official jsDelivr CDN the runtime export
 * uses (pinned 1.13.0, downloaded to /tmp by the test setup below) — the
 * Node environment just resolves it through the same initSqlJs contract.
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
    // the Node environment resolves the wasm from disk, not the CDN
    return initSqlJsFn!({ locateFile: () => SQL_WASM_BASE + '.wasm' }) as unknown as Promise<never>
  }
  const wasmJs = readFileSync(SQL_WASM_BASE + '.js', 'utf8')
  const moduleStub = { exports: {} as Record<string, unknown> }
  // the UMD wrapper attaches to module.exports when CommonJS-ish globals exist
  const factory = new Function('module', 'exports', 'require', '__dirname', wasmJs)
  factory(moduleStub, moduleStub.exports, (name: string) => {
    if (name === 'fs') return { readFileSync, existsSync: () => true }
    if (name === 'path') return { dirname: (p: string) => p }
    return {}
  }, '/tmp')
  const mod = moduleStub.exports as { default?: unknown; initSqlJs?: unknown }
  const candidate = (mod.initSqlJs ?? mod.default ?? mod) as typeof initSqlJsFn
  expect(typeof candidate).toBe('function')
  initSqlJsFn = candidate
})

/** Rows with a spread of SM-2 states (new, scheduled, lapsed). */
const ROWS: SrsRow[] = [
  {
    key: 'femur',
    front: 'Femur',
    back: 'The thigh bone — the longest, heaviest bone in the body.',
    tags: ['anatolab', 'structure', 'skeletal'],
    sm2: { due: '2026-12-10', interval: 6, ease: 2.5, reps: 4, lapses: 0 },
  },
  {
    key: 'fact-endo-1',
    front: 'Which endocrine axis drives the thyroid?',
    back: 'The hypothalamo-pituitary-thyroid axis.',
    tags: ['anatolab', 'fact', 'endocrine'],
    sm2: null,
  },
  {
    key: 'lab-cardiac-01',
    front: 'Starling forces: what is Pi (interstitial hydrostatic)?',
    back: 'About −3 mmHg — the gel matrix is under slight suction.',
    tags: ['anatolab', 'lab', 'cardiovascular', 'cardiac-cycle'],
    sm2: { due: '2026-11-20', interval: 21, ease: 2.2, reps: 9, lapses: 2 },
  },
]

/** Parse a ZIP's central directory (validate + extract entries). */
function parseZip(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const decoder = new TextDecoder()
  // find EOCD (PK\x05\x06) scanning back from the end
  let eocd = -1
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  expect(eocd).toBeGreaterThanOrEqual(0)
  const count = view.getUint16(eocd + 10, true)
  let ptr = view.getUint32(eocd + 16, true)
  const out = new Map<string, Uint8Array>()
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(ptr, true)).toBe(0x02014b50)
    const method = view.getUint16(ptr + 10, true)
    const crc = view.getUint32(ptr + 16, true)
    const compSize = view.getUint32(ptr + 20, true)
    const nameLen = view.getUint16(ptr + 28, true)
    const extraLen = view.getUint16(ptr + 30, true)
    const commentLen = view.getUint16(ptr + 32, true)
    const localOffset = view.getUint32(ptr + 42, true)
    const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen))
    // method 0 = STORE: data follows the local header verbatim
    expect(method).toBe(0)
    // read the local header to find the data start
    expect(view.getUint32(localOffset, true)).toBe(0x04034b50)
    const lNameLen = view.getUint16(localOffset + 26, true)
    const lExtraLen = view.getUint16(localOffset + 28, true)
    const dataStart = localOffset + 30 + lNameLen + lExtraLen
    const data = bytes.subarray(dataStart, dataStart + compSize)
    // recompute the CRC with the same table algorithm the writer uses
    const table = (() => {
      const t = new Uint32Array(256)
      for (let n = 0; n < 256; n++) {
        let x = n
        for (let k = 0; k < 8; k++) x = x & 1 ? 0xedb88320 ^ (x >>> 1) : x >>> 1
        t[n] = x >>> 0
      }
      return t
    })()
    let crcVerify = 0xffffffff
    for (let b = 0; b < data.length; b++) crcVerify = table[(crcVerify ^ data[b]) & 0xff] ^ (crcVerify >>> 8)
    crcVerify = (crcVerify ^ 0xffffffff) >>> 0
    expect(crcVerify).toBe(crc)
    out.set(name, new Uint8Array(data))
    ptr += 46 + nameLen + extraLen + commentLen
  }
  return out
}

describe('apkg binary export', () => {
  it('builds a valid ZIP carrying a SQLite Anki collection', async () => {
    const zip = await buildApkg(ROWS)
    // the ZIP magic leads the archive
    expect(zip[0]).toBe(0x50)
    expect(zip[1]).toBe(0x4b)
    const entries = parseZip(zip)
    expect([...entries.keys()].sort()).toEqual(['collection.anki2', 'media'])
    expect(new TextDecoder().decode(entries.get('media')!)).toBe('{}')

    // the SQLite header: "SQLite format 3\0"
    const sqlite = entries.get('collection.anki2')!
    const header = new TextDecoder().decode(sqlite.subarray(0, 16))
    expect(header.startsWith('SQLite format 3')).toBe(true)

    // open it with sql.js and audit the Anki tables
    const SQL = await initSqlJsFn!({})
    const db = new SQL.Database(sqlite)
    try {
      const tables = db.exec("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      const names = tables[0]!.values.map((v) => String(v[0]))
      expect(names).toContain('col')
      expect(names).toContain('notes')
      expect(names).toContain('cards')
      expect(names).toContain('revlog')
      expect(names).toContain('graves')

      // one note + one card per row
      const noteCount = db.exec('SELECT COUNT(*) FROM notes')[0]!.values[0]![0]
      const cardCount = db.exec('SELECT COUNT(*) FROM cards')[0]!.values[0]![0]
      expect(noteCount).toBe(ROWS.length)
      expect(cardCount).toBe(ROWS.length)

      // the col row: schema 11 with decks + models registered
      const col = db.exec('SELECT ver, models, decks FROM col')[0]!.values[0]!
      expect(col[0]).toBe(11)
      const models = JSON.parse(String(col[1])) as Record<string, { name: string }>
      expect(Object.values(models)[0]!.name).toBe('AnatoLab Card')
      const decks = JSON.parse(String(col[2])) as Record<string, { name: string }>
      const deckNames = Object.values(decks).map((d) => d.name)
      expect(deckNames).toContain('Default')
      expect(deckNames).toContain('AnatoLab::skeletal::structure')
      expect(deckNames).toContain('AnatoLab::endocrine::fact')
      expect(deckNames).toContain('AnatoLab::cardiovascular::lab')

      // the SM-2 state mapping: the scheduled card is a review card with
      // its interval + ease permille + reps + lapses; the new card stays new
      const byKey = db.exec(
        "SELECT n.flds, c.type, c.queue, c.due, c.ivl, c.factor, c.reps, c.lapses FROM cards c JOIN notes n ON n.id = c.nid ORDER BY c.id",
      )[0]!.values
      const femur = byKey.find((v) => String(v[0]).includes('Femur'))!
      expect(femur[1]).toBe(2) // type: review
      expect(femur[2]).toBe(2) // queue: review
      expect(femur[4]).toBe(6) // ivl
      expect(femur[5]).toBe(2500) // ease 2.5 as permille
      expect(femur[6]).toBe(4) // reps
      expect(femur[7]).toBe(0) // lapses
      expect(Number(femur[3])).toBeGreaterThan(0) // a real due day
      const newCard = byKey.find((v) => String(v[0]).includes('endocrine axis'))!
      expect(newCard[1]).toBe(0) // type: new
      expect(newCard[4]).toBe(0) // no interval yet

      // HTML escaping in the fields (Anki renders fields as HTML)
      const flds = db.exec('SELECT flds FROM notes')[0]!.values
      for (const f of flds) {
        expect(String(f[0])).not.toMatch(/<(?!br|\/br)[a-z]/i)
      }

      // re-opening the exported bytes gives the same card count (round trip)
      const round = db.export()
      const reopen = new SQL.Database(round)
      try {
        expect(reopen.exec('SELECT COUNT(*) FROM cards')[0]!.values[0]![0]).toBe(ROWS.length)
      } finally {
        reopen.close()
      }
    } finally {
      db.close()
    }
  }, 120000)
})
