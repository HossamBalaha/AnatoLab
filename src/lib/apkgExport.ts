/**
 * apkgExport.ts — the REAL Anki .apkg binary export (SR-EXPORT-02).
 *
 * Builds a genuine Anki package in the browser: a SQLite database
 * (collection.anki2, the Anki 2.1 "legacy schema 11" that every current
 * Anki client imports natively) plus the empty `media` manifest, wrapped
 * in a ZIP archive and downloaded as one `.apkg` file. Each of AnatoLab's
 * SM-2 rows becomes a real note + card carrying its LIVE schedule (due
 * day, interval, ease as permille factor, reps, lapses), organized into
 * one deck per system × kind so the imported collection reads exactly
 * like the in-app deck tree.
 *
 * Dependencies stay honest (TRUSTED-ECOSYSTEM): the ZIP layer is a small
 * in-house STORE-mode writer (valid PKZIP, deterministic, zero deps) and
 * the SQLite layer is sql.js — the widely adopted SQLite-to-WASM compile
 * — loaded AT RUNTIME from its official jsDelivr CDN, so the repository
 * keeps shipping no binary assets and the app works offline except for
 * this explicit export action. When the CDN is unreachable the caller
 * falls back to the plain CSV export with a clear toast, never a silent
 * failure.
 */

import { buildSrsRows, type SrsRow, type SrsKind } from "@/lib/srsExport"
import {
  BuildMediaManifest,
  MediaFileName,
  OccluderOverlaySvg,
  type OcclusionCard,
} from "@/lib/ankiOcclusion"
import { SYSTEMS, type SystemId } from "@/lib/utils"

/** The pinned sql.js build on the official jsDelivr CDN (no `latest`). */
const SQLJS_VERSION = "1.13.0"
const SQLJS_BASE = `https://cdn.jsdelivr.net/npm/sql.js@${SQLJS_VERSION}/dist/`

/** The shape of the sql.js module once injected. */
interface SqlJsModule {
  Database: new (data?: Uint8Array) => SqlJsDatabase
}
interface SqlJsDatabase {
  run(sql: string, params?: unknown[]): void
  exec(sql: string): { columns: string[]; values: unknown[][] }[]
  export(): Uint8Array
  close(): void
}

/** The injected sql.js entry (one load per session, cached). */
let sqljsPromise: Promise<SqlJsModule> | null = null

/** Load sql.js at runtime from its CDN — resolved once, then cached. The
 *  loader reads `initSqlJs` from window when one exists and falls back to
 *  the global object (Node/test environments inject it there directly). */
function loadSqlJs(): Promise<SqlJsModule> {
  if (sqljsPromise) return sqljsPromise
  sqljsPromise = new Promise<SqlJsModule>((resolve, reject) => {
    const g = (typeof window !== "undefined" ? window : globalThis) as unknown as {
      initSqlJs?: (opts: { locateFile: (file: string) => string }) => Promise<SqlJsModule>
    }
    if (typeof g.initSqlJs === "function") {
      void g.initSqlJs({ locateFile: (file: string) => SQLJS_BASE + file }).then(resolve, reject)
      return
    }
    if (typeof document === "undefined") {
      reject(new Error("sql.js needs a browser DOM or a preloaded initSqlJs"))
      return
    }
    const script = document.createElement("script")
    script.src = SQLJS_BASE + "sql-wasm.js"
    script.async = true
    script.onload = () => {
      const w2 = window as unknown as { initSqlJs?: (opts: { locateFile: (file: string) => string }) => Promise<SqlJsModule> }
      if (typeof w2.initSqlJs !== "function") {
        reject(new Error("sql.js loader did not attach initSqlJs"))
        return
      }
      void w2.initSqlJs({ locateFile: (file: string) => SQLJS_BASE + file }).then(resolve, reject)
    }
    script.onerror = () => reject(new Error("sql.js CDN unreachable"))
    document.head.appendChild(script)
  })
  // a failed load may be retried later — drop the dead promise
  sqljsPromise.catch(() => {
    sqljsPromise = null
  })
  return sqljsPromise
}

/** Whether the .apkg path can even try (script injection allowed). */
export function apkgExportSupported(): boolean {
  return typeof document !== "undefined" && typeof window !== "undefined"
}

// ——— the minimal ZIP writer (STORE mode — valid PKZIP, zero deps) ——————

/** CRC-32 lookup table (the standard reflected polynomial). */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

/** CRC-32 of a byte buffer. */
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

/** One entry of the archive under construction. */
interface ZipEntry {
  nameBytes: Uint8Array
  data: Uint8Array
  crc: number
}

/** Encode a filename as UTF-8 with the UTF-8 flag set in the header. */
function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

/** Write a little-endian 16/32-bit value into the buffer at an offset. */
function writeLe16(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value & 0xffff, true)
}
function writeLe32(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value >>> 0, true)
}

/** Build a STORE-mode ZIP from the named entries (PKZIP spec: local file
 *  headers + file data + central directory + end-of-central-directory). */
function buildZip(entries: { name: string; data: Uint8Array }[]): Uint8Array {
  const prepared: ZipEntry[] = entries.map((e) => {
    const nameBytes = encodeUtf8(e.name)
    return { nameBytes, data: e.data, crc: crc32(e.data) }
  })
  // total sizes: each local header is 30 + nameLen; central entry is 46 + nameLen; EOCD is 22
  let total = 22
  for (const e of prepared) total += 30 + e.nameBytes.length + e.data.length + 46 + e.nameBytes.length
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  let offset = 0
  const centralStart: number[] = []
  for (const e of prepared) {
    // local file header (PK\x03\x04)
    writeLe32(view, offset, 0x04034b50)
    writeLe16(view, offset + 4, 20) // version needed
    writeLe16(view, offset + 6, 0x0800) // flags: UTF-8 names
    writeLe16(view, offset + 8, 0) // method: STORE
    writeLe16(view, offset + 10, 0) // mod time
    writeLe16(view, offset + 12, 0x21) // mod date (1996-01-01, fixed)
    writeLe32(view, offset + 14, e.crc)
    writeLe32(view, offset + 18, e.data.length) // compressed
    writeLe32(view, offset + 22, e.data.length) // uncompressed
    writeLe16(view, offset + 26, e.nameBytes.length)
    writeLe16(view, offset + 28, 0) // extra length
    out.set(e.nameBytes, offset + 30)
    out.set(e.data, offset + 30 + e.nameBytes.length)
    centralStart.push(offset)
    offset += 30 + e.nameBytes.length + e.data.length
  }
  const centralOffset = offset
  for (let i = 0; i < prepared.length; i++) {
    const e = prepared[i]
    // central directory header (PK\x01\x02)
    writeLe32(view, offset, 0x02014b50)
    writeLe16(view, offset + 4, 20) // version made by
    writeLe16(view, offset + 6, 20) // version needed
    writeLe16(view, offset + 8, 0x0800) // flags: UTF-8
    writeLe16(view, offset + 10, 0) // method: STORE
    writeLe16(view, offset + 12, 0) // time
    writeLe16(view, offset + 14, 0x21) // date
    writeLe32(view, offset + 16, e.crc)
    writeLe32(view, offset + 20, e.data.length)
    writeLe32(view, offset + 24, e.data.length)
    writeLe16(view, offset + 28, e.nameBytes.length)
    writeLe16(view, offset + 30, 0) // extra
    writeLe16(view, offset + 32, 0) // comment
    writeLe16(view, offset + 34, 0) // disk number
    writeLe16(view, offset + 36, 0) // internal attrs
    writeLe32(view, offset + 38, 0) // external attrs
    writeLe32(view, offset + 42, centralStart[i])
    out.set(e.nameBytes, offset + 46)
    offset += 46 + e.nameBytes.length
  }
  // end of central directory (PK\x05\x06)
  writeLe32(view, offset, 0x06054b50)
  writeLe16(view, offset + 4, 0) // disk
  writeLe16(view, offset + 6, 0) // start disk
  writeLe16(view, offset + 8, prepared.length)
  writeLe16(view, offset + 10, prepared.length)
  writeLe32(view, offset + 12, offset - centralOffset)
  writeLe32(view, offset + 16, centralOffset)
  writeLe16(view, offset + 20, 0) // comment length
  return out
}

// ——— the Anki collection schema (schema 11, the 2.1 "legacy" import) ——

const ANKI_SCHEMA = `
CREATE TABLE col (
  id integer primary key,
  crt integer not null,
  mod integer not null,
  scm integer not null,
  ver integer not null,
  vtm integer not null,
  usn integer not null,
  ls integer not null,
  conf text not null,
  models text not null,
  decks text not null,
  dconf text not null,
  tags text not null
);
CREATE TABLE notes (
  id integer primary key,
  guid integer not null,
  mid integer not null,
  mod integer not null,
  usn integer not null,
  tags text not null,
  flds text not null,
  sfld integer not null,
  csum integer not null,
  flags integer not null,
  data text not null
);
CREATE TABLE cards (
  id integer primary key,
  nid integer not null,
  did integer not null,
  ord integer not null,
  mod integer not null,
  usn integer not null,
  type integer not null,
  queue integer not null,
  due integer not null,
  ivl integer not null,
  factor integer not null,
  reps integer not null,
  lapses integer not null,
  left integer not null,
  odue integer not null,
  odid integer not null,
  flags integer not null,
  data text not null
);
CREATE TABLE revlog (
  id integer primary key,
  cid integer not null,
  usn integer not null,
  ease integer not null,
  ivl integer not null,
  lastIvl integer not null,
  factor integer not null,
  time integer not null,
  type integer not null
);
CREATE TABLE graves (
  usn integer not null,
  oid integer not null,
  type integer not null
);
CREATE INDEX ix_notes_usn on notes (usn);
CREATE INDEX ix_cards_usn on cards (usn);
CREATE INDEX ix_revlog_usn on revlog (usn);
CREATE INDEX ix_cards_nid on cards (nid);
CREATE INDEX ix_revlog_cid on revlog (cid);
CREATE INDEX ix_cards_due on cards (did, queue, due);
`

/** A stable 32-bit hash of a string (the note checksum Anki de-dupes on). */
function fieldChecksum(text: string): number {
  // the first 8 hex chars of a simple FNV-1a — Anki only needs a stable
  // value to spot identical first fields
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

/** A deterministic signed guid number from the SM-2 key. */
function guidOf(key: string): number {
  return fieldChecksum("anatolab:" + key) | 0
}

/** Escape HTML in card fields (Anki renders fields as HTML). */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

/** Which deck a row lands in — "AnatoLab::<System>::<kind>". */
function deckNameOf(row: SrsRow): string {
  const system = row.tags.find((t) => (SYSTEMS as readonly string[]).includes(t)) ?? "library"
  const kind = row.tags.find((t) => t === "structure" || t === "fact" || t === "lab") ?? "card"
  return `AnatoLab::${system.replace(/-/g, " ")}::${kind}`
}

/** Build the .apkg bytes for the given rows (throws on CDN failure). */
export async function buildApkg(rows: SrsRow[]): Promise<Uint8Array> {
  const SQL = await loadSqlJs()
  const db = new SQL.Database()
  try {
    db.run(ANKI_SCHEMA)
    const nowSec = Math.floor(Date.now() / 1000)
    // the collection's day-0 anchor: the earliest due date among the rows
    // (or today) — card due day numbers are measured from this epoch
    let anchorMs = Date.now()
    for (const r of rows) {
      const t = Date.parse(r.sm2?.due ?? "")
      if (Number.isFinite(t) && t < anchorMs) anchorMs = t
    }
    const crt = Math.floor(
      (Number.isFinite(anchorMs) ? new Date(new Date(anchorMs).toDateString()).getTime() : Date.now()) / 1000,
    )
    const dayOf = (iso: string): number => {
      const t = Date.parse(iso)
      if (!Number.isFinite(t)) return 0
      return Math.max(0, Math.floor((t / 1000 - crt) / 86400))
    }

    // ——— the deck registry: one deck per system × kind ———
    const deckIds = new Map<string, number>()
    const decksJson: Record<string, unknown> = {
      "1": {
        id: 1,
        name: "Default",
        mod: nowSec,
        usn: 0,
        lrnToday: [0, 0],
        revToday: [0, 0],
        newToday: [0, 0],
        timeToday: [0, 0],
        collapsed: false,
        browserCollapsed: false,
        desc: "",
        dyn: 0,
        conf: 1,
        extendNew: 10,
        extendRev: 50,
      },
    }
    let nextDeckId = 2
    for (const r of rows) {
      const name = deckNameOf(r)
      if (!deckIds.has(name)) {
        const id = nextDeckId++
        deckIds.set(name, id)
        decksJson[String(id)] = {
          id,
          name,
          mod: nowSec,
          usn: 0,
          lrnToday: [0, 0],
          revToday: [0, 0],
          newToday: [0, 0],
          timeToday: [0, 0],
          collapsed: false,
          browserCollapsed: false,
          desc: "Exported from AnatoLab",
          dyn: 0,
          conf: 1,
          extendNew: 10,
          extendRev: 50,
        }
      }
    }

    // ——— the note type: Front / Back, one template ———
    const modelId = 1607392319000
    const modelJson: Record<string, unknown> = {
      [String(modelId)]: {
        id: modelId,
        name: "AnatoLab Card",
        type: 0,
        mod: nowSec,
        usn: 0,
        sortf: 0,
        did: 1,
        tmpls: [
          {
            name: "Card 1",
            ord: 0,
            qfmt: "{{Front}}",
            afmt: "{{FrontSide}}<hr id=answer>{{Back}}",
            bqfmt: "",
            bafmt: "",
            tags: [],
          },
        ],
        flds: [
          { name: "Front", ord: 0, sticky: false, rtl: false, font: "Arial", size: 20, media: [] },
          { name: "Back", ord: 1, sticky: false, rtl: false, font: "Arial", size: 20, media: [] },
        ],
        css: ".card { font-family: arial; font-size: 20px; text-align: center; color: black; background-color: white; }",
        latexPre: "\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n",
        latexPost: "\\end{document}",
        req: [[0, "all", [0]]],
        tags: [],
        vers: [],
      },
    }

    const confJson: Record<string, unknown> = {
      nextPos: 1,
      estTimes: true,
      activeDecks: [1],
      sortType: "noteFld",
      timeLim: 0,
      sortBackwards: false,
      addToCur: true,
      curDeck: 1,
      newBury: true,
      newSpread: 0,
      dueCounts: true,
      curModel: String(modelId),
      // AnatoLab's SM-2 schedule ticks at calendar-day granularity (the
      // store's due dates are plain day keys), so the collection keeps
      // Anki's own day-collapse default: review-history days fold after 20
      // minutes of idle, matching the daily cadence the deck names carry
      collapseTime: 1200,
    }
    const dconfJson: Record<string, unknown> = {
      "1": {
        id: 1,
        name: "Default",
        replayq: true,
        lapse: { delays: [10], mult: 0, minInt: 1, leechFails: 8, leechAction: 0 },
        rev: { perDay: 200, fuzz: true, minSpace: 1, maxIvl: 36500, ease4: 1.3, bury: true, ivlFct: 1 },
        timer: 0,
        maxTaken: 60,
        mod: nowSec,
        usn: 0,
        new: { separate: true, delays: [1, 10], ints: [1, 4, 7], initialFactor: 2500, bury: true, perDay: 20, order: 1 },
      },
    }

    db.run(
      "INSERT INTO col (id, crt, mod, scm, ver, vtm, usn, ls, conf, models, decks, dconf, tags) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [
        1,
        crt,
        nowSec,
        nowSec,
        11,
        0,
        0,
        0,
        JSON.stringify(confJson),
        JSON.stringify(modelJson),
        JSON.stringify(decksJson),
        JSON.stringify(dconfJson),
        "",
      ],
    )

    // ——— one note + one card per row, plus the review history —————————
    // Every REVIEWED card (reps > 0) also writes ONE revlog row so the
    // imported collection knows the card is mid-schedule, not new. HONESTY
    // NOTE: AnatoLab persists only per-card aggregates (interval, ease,
    // reps, lapses), not a per-review history, so this is ONE SYNTHETIC
    // row reflecting the card's CURRENT scheduling state — not a replay
    // of every past review. The button maps to 3 (an in-time review) or
    // 2 (a card that has lapsed), the interval is the current ivl in
    // days, lastIvl is approximated backwards from ivl / ease, and new
    // cards (reps = 0) correctly carry no revlog at all.
    const insertNote =
      "INSERT INTO notes (id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
    const insertCard =
      "INSERT INTO cards (id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
    const insertRevlog =
      "INSERT INTO revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) VALUES (?,?,?,?,?,?,?,?,?)"
    const newLine = (text: string) => text.replace(/\r?\n/g, "<br>")
    let cardId = 1
    // revlog ids are millisecond timestamps — one distinct, ordered slot
    // per reviewed card, anchored on the export moment
    const revlogIdBase = nowSec * 1000
    for (const r of rows) {
      const noteId = cardId
      const front = escapeHtml(newLine(r.front))
      const back = escapeHtml(newLine(r.back))
      const tags = r.tags.join(" ")
      db.run(insertNote, [
        noteId,
        guidOf(r.key),
        modelId,
        nowSec,
        0,
        tags,
        front + "\u001f" + back,
        r.front,
        fieldChecksum(r.front),
        0,
        "",
      ])
      const reviewed = r.sm2 != null && r.sm2.reps > 0
      const dueDay = reviewed ? dayOf(r.sm2!.due) : 0
      const ivl = reviewed ? Math.max(1, Math.min(36500, r.sm2!.interval)) : 0
      const factor = reviewed ? Math.max(1300, Math.min(5000, Math.round(r.sm2!.ease * 1000))) : 0
      db.run(insertCard, [
        cardId,
        noteId,
        deckIds.get(deckNameOf(r)) ?? 1,
        0,
        nowSec,
        0,
        reviewed ? 2 : 0, // type: 2 = review, 0 = new
        reviewed ? 2 : 0, // queue: 2 = review, 0 = new
        dueDay,
        ivl,
        factor,
        r.sm2?.reps ?? 0,
        r.sm2?.lapses ?? 0,
        0,
        0,
        0,
        0,
        "",
      ])
      if (reviewed) {
        // the synthetic review-history row — type 2 (a real review), the
        // button a lapsed card would have pressed (2) vs an in-time one (3)
        const ease = r.sm2!.lapses > 0 ? 2 : 3
        const lastIvl = Math.max(1, Math.round(r.sm2!.interval / Math.max(1.3, r.sm2!.ease)))
        db.run(insertRevlog, [revlogIdBase + cardId, cardId, -1, ease, ivl, lastIvl, factor, 60000, 2])
      }
      cardId++
    }

    // ——— wrap: collection.anki2 + the empty media manifest ———
    const sqliteBytes = db.export()
    const zip = buildZip([
      { name: "collection.anki2", data: sqliteBytes },
      { name: "media", data: encodeUtf8("{}") },
    ])
    return zip
  } finally {
    db.close()
  }
}

/** Trigger a binary download for a blob under a filename. */
export function downloadBinaryFile(filename: string, bytes: Uint8Array, mime = "application/octet-stream"): void {
  const blob = new Blob([bytes as unknown as BlobPart], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

/** Export one system's decks as a real .apkg (binary Anki package). */
export async function exportSystemSrsDeckApkg(system: SystemId): Promise<{ count: number }> {
  const rows = await buildSrsRows(system, ["structure", "fact", "lab"] as const satisfies readonly SrsKind[])
  if (rows.length === 0) return { count: 0 }
  const bytes = await buildApkg(rows)
  const stamp = new Date().toISOString().slice(0, 10)
  downloadBinaryFile(`anatolab-srs-${system}-${stamp}.apkg`, bytes)
  return { count: rows.length }
}

// ——— the image-occlusion export (a parallel collection path) ——————————

/** The occlusion note type's id (its own model, distinct from the SRS card). */
const OCCLUSION_MODEL_ID = 1742000001000

/** The deck every occlusion note lands in. */
const OCCLUSION_DECK_NAME = "AnatoLab::Occlusion"

/** Build the occlusion note's three fields as Anki-renderable HTML.
 *
 *  - Image (the back side): the clean artwork plus the expected answer
 *  - Test (the front side): the cloze-style header plus the artwork with
 *    the occluder rectangles drawn as an absolutely-positioned SVG overlay
 *  - Header: the short question line carried above both sides */
function occlusionFields(card: OcclusionCard, mediaName: string): { image: string; test: string; header: string } {
  const answer = escapeHtml(card.answer)
  const image = `<img src="${mediaName}"><br><b>${answer}</b>`
  // the overlay svg spans the whole image box — inline styles keep the
  // note self-contained (no deck CSS needed)
  const overlay = OccluderOverlaySvg(card.occluders).replace(
    "<svg ",
    '<svg style="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none" ',
  )
  const test =
    `<div style="position:relative">` +
    `<img src="${mediaName}" style="width:100%;display:block">` +
    overlay +
    `</div>`
  const header = escapeHtml("Image occlusion — name the structure hidden under the box.")
  return { image, test, header }
}

/** Build a REAL Anki .apkg of image-occlusion notes (SR-OCCL-01): a
 *  SQLite collection in the same schema-11 format as buildApkg, plus a
 *  media payload — each card's artwork bytes shipped as a numbered zip
 *  entry and mapped through the `media` manifest, so AnkiDroid/desktop
 *  render the occluded image out of the box. Identical artwork (same
 *  bytes) is deduplicated into ONE media file shared by its notes. */
export async function buildOcclusionApkg(cards: OcclusionCard[]): Promise<Uint8Array> {
  if (cards.length === 0) throw new Error("no occlusion cards to export")
  const SQL = await loadSqlJs()
  const db = new SQL.Database()
  try {
    db.run(ANKI_SCHEMA)
    const nowSec = Math.floor(Date.now() / 1000)
    const crt = Math.floor(new Date(new Date().toDateString()).getTime() / 1000)

    // ——— the media payload: dedupe identical artwork bytes by crc+length ———
    const mediaNames: string[] = []
    const mediaIndexOf = new Map<string, number>()
    for (const card of cards) {
      const key = `${crc32(card.imageBytes)}:${card.imageBytes.length}:${card.imageExt}`
      if (!mediaIndexOf.has(key)) {
        mediaIndexOf.set(key, mediaNames.length)
        mediaNames.push(MediaFileName(mediaNames.length, card.imageExt))
      }
    }

    // ——— the deck registry: Default + the one occlusion deck ———
    const deckJson: Record<string, unknown> = {
      "1": {
        id: 1,
        name: "Default",
        mod: nowSec,
        usn: 0,
        lrnToday: [0, 0],
        revToday: [0, 0],
        newToday: [0, 0],
        timeToday: [0, 0],
        collapsed: false,
        browserCollapsed: false,
        desc: "",
        dyn: 0,
        conf: 1,
        extendNew: 10,
        extendRev: 50,
      },
      "2": {
        id: 2,
        name: OCCLUSION_DECK_NAME,
        mod: nowSec,
        usn: 0,
        lrnToday: [0, 0],
        revToday: [0, 0],
        newToday: [0, 0],
        timeToday: [0, 0],
        collapsed: false,
        browserCollapsed: false,
        desc: "Exported from AnatoLab",
        dyn: 0,
        conf: 1,
        extendNew: 10,
        extendRev: 50,
      },
    }

    // ——— the note type: Image / Test / Header, one template ———
    const modelJson: Record<string, unknown> = {
      [String(OCCLUSION_MODEL_ID)]: {
        id: OCCLUSION_MODEL_ID,
        name: "AnatoLab Occlusion",
        type: 0,
        mod: nowSec,
        usn: 0,
        sortf: 0,
        did: 2,
        tmpls: [
          {
            name: "Card 1",
            ord: 0,
            qfmt: "{{Header}}<br>{{Test}}",
            afmt: "{{Header}}<br>{{Image}}",
            bqfmt: "",
            bafmt: "",
            tags: [],
          },
        ],
        flds: [
          { name: "Image", ord: 0, sticky: false, rtl: false, font: "Arial", size: 20, media: [] },
          { name: "Test", ord: 1, sticky: false, rtl: false, font: "Arial", size: 20, media: [] },
          { name: "Header", ord: 2, sticky: false, rtl: false, font: "Arial", size: 16, media: [] },
        ],
        css: ".card { font-family: arial; font-size: 20px; text-align: center; color: black; background-color: white; }",
        latexPre: "\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n",
        latexPost: "\\end{document}",
        req: [[0, "all", [0]]],
        tags: [],
        vers: [],
      },
    }

    const confJson: Record<string, unknown> = {
      nextPos: 1,
      estTimes: true,
      activeDecks: [1],
      sortType: "noteFld",
      timeLim: 0,
      sortBackwards: false,
      addToCur: true,
      curDeck: 1,
      newBury: true,
      newSpread: 0,
      dueCounts: true,
      curModel: String(OCCLUSION_MODEL_ID),
      collapseTime: 1200,
    }
    const dconfJson: Record<string, unknown> = {
      "1": {
        id: 1,
        name: "Default",
        replayq: true,
        lapse: { delays: [10], mult: 0, minInt: 1, leechFails: 8, leechAction: 0 },
        rev: { perDay: 200, fuzz: true, minSpace: 1, maxIvl: 36500, ease4: 1.3, bury: true, ivlFct: 1 },
        timer: 0,
        maxTaken: 60,
        mod: nowSec,
        usn: 0,
        new: { separate: true, delays: [1, 10], ints: [1, 4, 7], initialFactor: 2500, bury: true, perDay: 20, order: 1 },
      },
    }

    db.run(
      "INSERT INTO col (id, crt, mod, scm, ver, vtm, usn, ls, conf, models, decks, dconf, tags) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [
        1,
        crt,
        nowSec,
        nowSec,
        11,
        0,
        0,
        0,
        JSON.stringify(confJson),
        JSON.stringify(modelJson),
        JSON.stringify(deckJson),
        JSON.stringify(dconfJson),
        "",
      ],
    )

    // ——— one note + one card per occluder card, all new ———
    const insertNote =
      "INSERT INTO notes (id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
    const insertCard =
      "INSERT INTO cards (id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
    let id = 1
    for (const card of cards) {
      const key = `${crc32(card.imageBytes)}:${card.imageBytes.length}:${card.imageExt}`
      const mediaName = mediaNames[mediaIndexOf.get(key) ?? 0]!
      const fields = occlusionFields(card, mediaName)
      const sfld = card.answer
      db.run(insertNote, [
        id,
        guidOf(`occlusion:${card.id}`),
        OCCLUSION_MODEL_ID,
        nowSec,
        0,
        card.tags.join(" ").replace(/\s+/g, " "),
        fields.image + "\u001f" + fields.test + "\u001f" + fields.header,
        sfld,
        fieldChecksum(sfld),
        0,
        "",
      ])
      db.run(insertCard, [id, id, 2, 0, nowSec, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ""])
      id++
    }

    // ——— wrap: the collection, the manifest and the media files themselves ———
    const sqliteBytes = db.export()
    const entries: { name: string; data: Uint8Array }[] = [
      { name: "collection.anki2", data: sqliteBytes },
      { name: "media", data: encodeUtf8(BuildMediaManifest(mediaNames)) },
    ]
    // the media payload rides as numbered entries (the manifest's keys)
    const seenMedia = new Map<string, number>()
    for (const card of cards) {
      const key = `${crc32(card.imageBytes)}:${card.imageBytes.length}:${card.imageExt}`
      if (seenMedia.has(key)) continue
      seenMedia.set(key, 1)
      entries.push({ name: String(mediaIndexOf.get(key) ?? 0), data: card.imageBytes })
    }
    return buildZip(entries)
  } finally {
    db.close()
  }
}

/** Export the WHOLE library (every system, all three deck kinds). */
export async function exportAllSrsDecksApkg(): Promise<{ count: number }> {
  const rows: SrsRow[] = []
  for (const s of SYSTEMS) {
    rows.push(...(await buildSrsRows(s, ["structure", "fact", "lab"] as const satisfies readonly SrsKind[])))
  }
  if (rows.length === 0) return { count: 0 }
  const bytes = await buildApkg(rows)
  const stamp = new Date().toISOString().slice(0, 10)
  downloadBinaryFile(`anatolab-srs-all-${stamp}.apkg`, bytes)
  return { count: rows.length }
}
