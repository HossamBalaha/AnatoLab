/**
 * apkgImport.ts — the REAL Anki .apkg binary import (SR-IMPORT-01), the
 * exact reverse of apkgExport.ts.
 *
 * A genuine Anki package is parsed with zero runtime dependencies: a
 * hand-rolled ZIP reader (End-of-Central-Directory scan, central-directory
 * walk, STORE and DEFLATE entries — the latter through the platform's
 * DecompressionStream("deflate-raw"), available in every current browser
 * and Node 18+) unwraps collection.anki2 (the schema-11 legacy SQLite that
 * "compatible" Anki exports write) or collection.anki21 (the newer
 * schema), and a minimal hand-rolled SQLite reader (file header, the
 * sqlite_master b-tree walk, table b-tree interior/leaf pages, varint
 * record cells and overflow-page chains) reads the col/notes/cards rows
 * directly.
 *
 * The mapping mirrors apkgExport.ts EXACTLY — fields split on \x1f with
 * the exporter's HTML escaping undone, tags split on spaces, ease read
 * back from the permille factor (factor/1000), day-number due values
 * re-anchored on the collection's crt — so an AnatoLab export → import
 * round-trip is lossless, and a real Anki export imports just as honestly.
 *
 * Honest scope: exports using Anki's zstd-compressed collection.anki21b
 * ("newest format") are detected and refused with a readable error asking
 * for a compatible re-export; Zip64 archives (over 4 GiB) are likewise
 * out of scope. A plain front<TAB>back .tsv/.csv list rides the same
 * entry point as the external-schedules bridge (imported as new cards).
 */

import { newCard } from "@/quiz-engine/sm2"
import { useProgressStore } from "@/stores/progress"
import { todayKey } from "@/lib/utils"

/** The app's SM-2 ease bounds, mirroring review() in quiz-engine/sm2.ts. */
const MIN_EASE = 1.3
const MAX_EASE = 3.2
/** The ease a card without a real factor (a new card) starts at. */
const DEFAULT_EASE = 2.5

// ——— errors ————————————————————————————————————————————————————————————

/** Why an import failed — the UI maps each code to a localized message. */
export type ApkgImportErrorCode =
  | "notZip"
  | "zip64"
  | "noInflate"
  | "noCollection"
  | "zstd"
  | "notSqlite"

/** A readable import failure (bad file, unsupported package variant). */
export class ApkgImportError extends Error {
  readonly code: ApkgImportErrorCode

  constructor(message: string, code: ApkgImportErrorCode) {
    super(message)
    this.name = "ApkgImportError"
    this.code = code
  }
}

// ——— the shared UTF-8 decoder ——————————————————————————————————————————

const DECODER = new TextDecoder()

// ——— the ZIP reader (the read side of apkgExport's STORE writer) ———————

/** One central-directory entry of the archive. */
interface ZipEntry {
  name: string
  method: number
  /** the compressed size from the central directory (authoritative even
   *  when the local header streams sizes behind a data descriptor). */
  compSize: number
  /** where the entry's data starts, right after its local header. */
  dataStart: number
}

/** Walk the central directory: EOCD scan (up to 64 KiB of trailing
 *  comment), then every central header with its local-header data start.
 *  Zip64 marker values are refused with a readable error. */
function readZipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < 22) {
    throw new ApkgImportError("the file is too small to be a ZIP archive", "notZip")
  }
  let eocd = -1
  const scanFrom = Math.max(0, bytes.length - 22 - 0xffff)
  for (let i = bytes.length - 22; i >= scanFrom; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) {
    throw new ApkgImportError("no ZIP end-of-central-directory found — not an .apkg", "notZip")
  }
  const count = view.getUint16(eocd + 10, true)
  const cdSize = view.getUint32(eocd + 12, true)
  const cdOffset = view.getUint32(eocd + 16, true)
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new ApkgImportError("Zip64 .apkg archives (over 4 GiB) are not supported", "zip64")
  }
  if (cdOffset + cdSize > bytes.length) {
    throw new ApkgImportError("the ZIP central directory is truncated", "notZip")
  }
  const entries: ZipEntry[] = []
  let ptr = cdOffset
  for (let i = 0; i < count; i++) {
    if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50) {
      throw new ApkgImportError("the ZIP central directory is corrupt", "notZip")
    }
    const method = view.getUint16(ptr + 10, true)
    const compSize = view.getUint32(ptr + 20, true)
    const nameLen = view.getUint16(ptr + 28, true)
    const extraLen = view.getUint16(ptr + 30, true)
    const commentLen = view.getUint16(ptr + 32, true)
    const localOffset = view.getUint32(ptr + 42, true)
    const name = DECODER.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen))
    // the local header's OWN name/extra lengths place the data start.
    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new ApkgImportError("a ZIP local file header is corrupt", "notZip")
    }
    const localNameLen = view.getUint16(localOffset + 26, true)
    const localExtraLen = view.getUint16(localOffset + 28, true)
    entries.push({
      name,
      method,
      compSize,
      dataStart: localOffset + 30 + localNameLen + localExtraLen,
    })
    ptr += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

/** The decompressed bytes of one ZIP entry — STORE copied verbatim,
 *  DEFLATE inflated through the platform's DecompressionStream. */
async function zipEntryData(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  const end = entry.dataStart + entry.compSize
  if (end > bytes.length) {
    throw new ApkgImportError("a ZIP entry's data is truncated", "notZip")
  }
  const raw = new Uint8Array(bytes.subarray(entry.dataStart, end))
  if (entry.method === 0) return raw
  if (entry.method === 8) {
    if (typeof DecompressionStream === "undefined") {
      throw new ApkgImportError(
        "this environment cannot inflate DEFLATE ZIP entries (DecompressionStream missing)",
        "noInflate",
      )
    }
    const stream = new Blob([raw as unknown as BlobPart]).stream().pipeThrough(
      new DecompressionStream("deflate-raw"),
    )
    return new Uint8Array(await new Response(stream).arrayBuffer())
  }
  throw new ApkgImportError(`unsupported ZIP compression method ${entry.method}`, "notZip")
}

/** Extract the Anki collection database (anki21 preferred, then the legacy
 *  anki2; anki21b-only packages are refused with the compatible-export
 *  hint). */
async function extractCollectionDb(bytes: Uint8Array): Promise<Uint8Array> {
  const entries = readZipEntries(bytes)
  const dbEntry =
    entries.find((e) => e.name === "collection.anki21") ??
    entries.find((e) => e.name === "collection.anki2")
  if (dbEntry == null) {
    if (entries.some((e) => e.name === "collection.anki21b")) {
      throw new ApkgImportError(
        'this .apkg uses Anki\u2019s newer zstd-compressed collection (collection.anki21b); re-export it from Anki with "Support older Anki versions" (a compatible export) checked',
        "zstd",
      )
    }
    throw new ApkgImportError("no Anki collection (collection.anki2/anki21) inside this .apkg", "noCollection")
  }
  return zipEntryData(bytes, dbEntry)
}

// ——— the SQLite reader (read-only, just enough of the b-tree format) ——

/** The magic string at the start of every SQLite 3 database file. */
const SQLITE_MAGIC = "SQLite format 3\u0000"

/** An interior table b-tree page. */
const PAGE_INTERIOR_TABLE = 0x05
/** A leaf table b-tree page. */
const PAGE_LEAF_TABLE = 0x0d

/** Read a SQLite varint at the offset; returns [value, nextOffset]. Each
 *  of the first eight bytes carries seven bits (high bit = continuation);
 *  a ninth byte would contribute all eight of its bits. */
function readVarint(view: DataView, offset: number): [number, number] {
  let value = 0
  for (let i = 0; i < 8; i++) {
    const byte = view.getUint8(offset + i)
    value = value * 128 + (byte & 0x7f)
    if ((byte & 0x80) === 0) return [value, offset + i + 1]
  }
  return [value * 256 + view.getUint8(offset + 8), offset + 9]
}

/** Read a big-endian signed integer of the given byte size (1-6 bytes). */
function signedBE(view: DataView, offset: number, size: number): number {
  let value = view.getInt8(offset)
  for (let i = 1; i < size; i++) {
    value = value * 256 + view.getUint8(offset + i)
  }
  return value
}

/** Decode one SQLite record: a varint header of serial types followed by
 *  the values (int/float/text/blob) in order. */
function parseRecord(payload: Uint8Array): unknown[] {
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength)
  const [headerLen, first] = readVarint(view, 0)
  if (headerLen < 1 || headerLen > payload.length) {
    throw new Error("record header longer than the payload")
  }
  const serialTypes: number[] = []
  let cursor = first
  while (cursor < headerLen) {
    const [serialType, next] = readVarint(view, cursor)
    serialTypes.push(serialType)
    cursor = next
  }
  const values: unknown[] = []
  let data = headerLen
  for (const serialType of serialTypes) {
    if (serialType === 0) {
      values.push(null)
    } else if (serialType === 1) {
      values.push(view.getInt8(data))
      data += 1
    } else if (serialType === 2) {
      values.push(view.getInt16(data, false))
      data += 2
    } else if (serialType === 3) {
      values.push(signedBE(view, data, 3))
      data += 3
    } else if (serialType === 4) {
      values.push(view.getInt32(data, false))
      data += 4
    } else if (serialType === 5) {
      values.push(signedBE(view, data, 6))
      data += 6
    } else if (serialType === 6) {
      values.push(Number(view.getBigInt64(data, false)))
      data += 8
    } else if (serialType === 7) {
      values.push(view.getFloat64(data, false))
      data += 8
    } else if (serialType === 8) {
      values.push(0)
    } else if (serialType === 9) {
      values.push(1)
    } else if (serialType >= 12 && serialType % 2 === 0) {
      const len = (serialType - 12) / 2
      values.push(payload.subarray(data, data + len))
      data += len
    } else if (serialType >= 13) {
      const len = (serialType - 13) / 2
      values.push(DECODER.decode(payload.subarray(data, data + len)))
      data += len
    } else {
      throw new Error(`reserved SQLite serial type ${serialType}`)
    }
  }
  return values
}

/** One decoded table row: the rowid (the value an INTEGER PRIMARY KEY
 *  column aliases) plus the record's column values. */
interface TableRow {
  rowid: number
  values: unknown[]
}

/** A minimal read-only SQLite file reader — enough of the b-tree format
 *  to walk one table's rows across interior pages, leaf cells and
 *  overflow-page chains. */
class SqliteReader {
  private readonly view: DataView
  private readonly pageSize: number
  private readonly usable: number
  private readonly pageCount: number

  constructor(private readonly bytes: Uint8Array) {
    if (bytes.length < 100) {
      throw new ApkgImportError("the collection is too small to be a SQLite database", "notSqlite")
    }
    const magic = DECODER.decode(bytes.subarray(0, 16))
    if (magic !== SQLITE_MAGIC) {
      throw new ApkgImportError("the collection is not a SQLite database", "notSqlite")
    }
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    let pageSize = this.view.getUint16(16, false)
    if (pageSize === 1) pageSize = 65536
    this.pageSize = pageSize
    this.usable = pageSize - bytes[20]
    if (this.usable < 480) {
      throw new ApkgImportError("the SQLite page size is unreadable", "notSqlite")
    }
    this.pageCount = Math.floor(bytes.length / pageSize)
  }

  /** The bytes of one page (1-based numbering). */
  private page(pageNo: number): Uint8Array {
    if (pageNo < 1 || pageNo > this.pageCount) {
      throw new ApkgImportError("a SQLite page reference is out of range", "notSqlite")
    }
    return this.bytes.subarray((pageNo - 1) * this.pageSize, pageNo * this.pageSize)
  }

  /** Every row of the table rooted at the page, in rowid order. */
  rows(rootPage: number): TableRow[] {
    const out: TableRow[] = []
    this.walk(rootPage, out, 0)
    return out
  }

  /** The sqlite_master rows (type/name/rootpage/sql of each schema object). */
  schemaRows(): Array<{ type: string; name: string; rootPage: number; sql: string }> {
    return this.rows(1)
      .map(({ values }) => ({
        type: typeof values[0] === "string" ? values[0] : "",
        name: typeof values[1] === "string" ? values[1] : "",
        rootPage: Number(values[3] ?? 0),
        sql: typeof values[4] === "string" ? values[4] : "",
      }))
      .filter((s) => s.type !== "" && s.rootPage > 0)
  }

  /** Recursively walk a table b-tree page (interior pages fan out, leaf
   *  pages emit their cells' decoded rows). */
  private walk(pageNo: number, out: TableRow[], depth: number): void {
    if (depth > 64) {
      throw new ApkgImportError("the table b-tree is corrupt (too deep)", "notSqlite")
    }
    const page = this.page(pageNo)
    const pv = new DataView(page.buffer, page.byteOffset, page.byteLength)
    // page 1 carries the 100-byte database header before its b-tree header
    // (type, freeblock u16, cell count u16, content start u16, frag byte).
    const headerOff = pageNo === 1 ? 100 : 0
    const type = page[headerOff]
    const cellCount = pv.getUint16(headerOff + 3, false)
    if (type === PAGE_INTERIOR_TABLE) {
      const rightmost = pv.getUint32(headerOff + 8, false)
      for (let i = 0; i < cellCount; i++) {
        const cellPtr = pv.getUint16(headerOff + 12 + i * 2, false)
        this.walk(pv.getUint32(cellPtr, false), out, depth + 1)
      }
      if (rightmost > 0) this.walk(rightmost, out, depth + 1)
      return
    }
    if (type !== PAGE_LEAF_TABLE) {
      throw new ApkgImportError("unexpected SQLite page type in a table b-tree", "notSqlite")
    }
    for (let i = 0; i < cellCount; i++) {
      const cellPtr = pv.getUint16(headerOff + 8 + i * 2, false)
      out.push(this.readLeafCell(page, pv, cellPtr))
    }
  }

  /** Decode one table-leaf cell: payload-length varint, rowid varint, the
   *  local payload slice and (when the payload spills) the overflow chain. */
  private readLeafCell(page: Uint8Array, pv: DataView, cellPtr: number): TableRow {
    const [payloadLen, afterLen] = readVarint(pv, cellPtr)
    const [rowid, payloadStart] = readVarint(pv, afterLen)
    const localLen = this.localPayloadLen(payloadLen)
    let payload = page.subarray(payloadStart, payloadStart + localLen)
    if (payloadLen > localLen) {
      const overflowPage = pv.getUint32(payloadStart + localLen, false)
      payload = concatBytes([payload, this.readOverflow(overflowPage, payloadLen - localLen)])
    }
    return { rowid, values: parseRecord(payload) }
  }

  /** The maximum payload bytes stored locally in a table-leaf cell (the
   *  SQLite overflow threshold formulas). */
  private localPayloadLen(payloadLen: number): number {
    const usable = this.usable
    const maxLocal = usable - 35
    if (payloadLen <= maxLocal) return payloadLen
    const minLocal = Math.floor(((usable - 12) * 32) / 255) - 23
    const k = minLocal + ((payloadLen - minLocal) % (usable - 4))
    return k <= maxLocal ? k : minLocal
  }

  /** Follow an overflow-page chain, collecting `remaining` payload bytes. */
  private readOverflow(pageNo: number, remaining: number): Uint8Array {
    const chunks: Uint8Array[] = []
    let left = remaining
    let guard = 0
    while (left > 0) {
      if (pageNo < 1 || pageNo > this.pageCount || guard > 100000) {
        throw new ApkgImportError("a broken overflow chain in the SQLite file", "notSqlite")
      }
      const page = this.page(pageNo)
      const pv = new DataView(page.buffer, page.byteOffset, page.byteLength)
      const next = pv.getUint32(0, false)
      const take = Math.min(this.usable - 4, left)
      chunks.push(page.subarray(4, 4 + take))
      left -= take
      pageNo = next
      guard += 1
    }
    return concatBytes(chunks)
  }
}

/** Concatenate byte chunks into one buffer. */
function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0
  for (const chunk of chunks) total += chunk.length
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

// ——— schema column indexing ——————————————————————————————————————————

/** Column names of a CREATE TABLE statement in declared order (top-level
 *  commas split the list, table constraints skipped, quoting stripped). */
function createTableColumns(sql: string): string[] {
  const open = sql.indexOf("(")
  const close = sql.lastIndexOf(")")
  if (open < 0 || close <= open) return []
  const parts: string[] = []
  let depth = 0
  let current = ""
  for (const ch of sql.slice(open + 1, close)) {
    if (ch === "(") {
      depth += 1
      current += ch
    } else if (ch === ")") {
      depth -= 1
      current += ch
    } else if (ch === "," && depth === 0) {
      parts.push(current)
      current = ""
    } else {
      current += ch
    }
  }
  if (current.trim() !== "") parts.push(current)
  const names: string[] = []
  for (const part of parts) {
    const name = (part.trim().split(/\s+/)[0] ?? "").replace(/^["'`[]+/, "").replace(/["'`]+$/, "")
    if (name === "") continue
    const keyword = name.toUpperCase()
    if (keyword === "PRIMARY" || keyword === "UNIQUE" || keyword === "CHECK" || keyword === "FOREIGN" || keyword === "CONSTRAINT") {
      continue
    }
    names.push(name.toLowerCase())
  }
  return names
}

/** Map column name → record index for one table. */
function columnIndexMap(columns: string[]): Map<string, number> {
  const map = new Map<string, number>()
  columns.forEach((name, index) => {
    if (!map.has(name)) map.set(name, index)
  })
  return map
}

/** Read one column of a row as a string (empty when absent or NULL). */
function cellString(row: TableRow, columns: Map<string, number>, name: string): string {
  const index = columns.get(name)
  const value = index == null ? undefined : row.values[index]
  if (value == null) return ""
  if (typeof value === "string") return value
  if (value instanceof Uint8Array) return DECODER.decode(value)
  return String(value)
}

/** Read one column of a row as a number (0 when absent or non-numeric). */
function cellNumber(row: TableRow, columns: Map<string, number>, name: string): number {
  const n = Number(cellString(row, columns, name))
  return Number.isFinite(n) ? n : 0
}

/** Read a table's id column, which an INTEGER PRIMARY KEY aliases to the
 *  cell's rowid (stored as NULL in the record itself). */
function cellRowId(row: TableRow, columns: Map<string, number>): number {
  const index = columns.get("id")
  const value = index == null ? undefined : row.values[index]
  return typeof value === "number" && value > 0 ? value : row.rowid
}

// ——— the Anki collection mapping (mirrors apkgExport's exact schema) ——

/** One note of the collection. */
interface AnkiNote {
  id: number
  guid: string
  mid: number
  tags: string[]
  fields: string[]
}

/** One card of the collection. */
interface AnkiCard {
  nid: number
  ord: number
  queue: number
  due: number
  ivl: number
  factor: number
  reps: number
  lapses: number
}

/** The decoded collection: model info, the crt day anchor, notes + cards. */
interface AnkiCollection {
  modelName: string
  fieldNames: string[]
  crt: number
  notes: AnkiNote[]
  notesById: Map<number, AnkiNote>
  cards: AnkiCard[]
}

/** Undo the exporter's field escaping: <br> back to newlines, tags
 *  stripped, the basic named entities decoded once (&amp; last so a
 *  double-escaped sequence stays single-escaped). */
function stripAnkiHtml(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, "&")
    .trim()
}

/** Split an Anki tags column into tags (' ' separated, underscores as
 *  spaces) — the reverse of the exporter's tags.join(" "). */
function ankiTags(raw: string): string[] {
  return raw
    .split(/\s+/)
    .filter((tag) => tag !== "")
    .map((tag) => tag.replace(/_/g, " "))
}

/** The model name + field names from the col row's models JSON (the note
 *  type of the first note when identifiable, else the first model). */
function modelInfoOf(modelsText: string, firstMid: number): { modelName: string; fieldNames: string[] } {
  try {
    const models = JSON.parse(modelsText) as Record<
      string,
      { name?: unknown; flds?: Array<{ name?: unknown; ord?: unknown }> }
    >
    const keys = Object.keys(models)
    if (keys.length === 0) return { modelName: "Anki", fieldNames: ["Front", "Back"] }
    const key = models[String(firstMid)] != null ? String(firstMid) : keys[0]
    const model = models[key]
    const modelName = typeof model.name === "string" && model.name !== "" ? model.name : "Anki"
    const flds = Array.isArray(model.flds) ? model.flds : []
    const fieldNames = flds
      .map((f, i) => ({ name: typeof f?.name === "string" ? f.name : "", ord: Number(f?.ord ?? i) }))
      .sort((a, b) => a.ord - b.ord)
      .map((f) => f.name)
      .filter((name) => name !== "")
    return fieldNames.length > 0 ? { modelName, fieldNames } : { modelName, fieldNames: ["Front", "Back"] }
  } catch {
    return { modelName: "Anki", fieldNames: ["Front", "Back"] }
  }
}

/** Read the whole Anki collection out of the SQLite bytes (any unexpected
 *  parse error is rethrown as a readable ApkgImportError). */
function readAnkiCollection(dbBytes: Uint8Array): AnkiCollection {
  try {
    const db = new SqliteReader(dbBytes)
    const schema = db.schemaRows()
    const tableOf = (wanted: string) =>
      schema.find((s) => s.type === "table" && s.name.toLowerCase() === wanted)
    const notesTable = tableOf("notes")
    const cardsTable = tableOf("cards")
    const colTable = tableOf("col")
    if (notesTable == null || cardsTable == null || colTable == null) {
      throw new ApkgImportError("the database carries no Anki col/notes/cards tables", "notSqlite")
    }
    const noteCols = columnIndexMap(createTableColumns(notesTable.sql))
    const cardCols = columnIndexMap(createTableColumns(cardsTable.sql))
    const colCols = columnIndexMap(createTableColumns(colTable.sql))

    const notes = db.rows(notesTable.rootPage).map((row) => ({
      id: cellRowId(row, noteCols),
      guid: cellString(row, noteCols, "guid"),
      mid: cellNumber(row, noteCols, "mid"),
      tags: ankiTags(cellString(row, noteCols, "tags")),
      fields: cellString(row, noteCols, "flds")
        .split("\u001f")
        .map(stripAnkiHtml),
    }))
    const cards = db.rows(cardsTable.rootPage).map((row) => ({
      nid: cellNumber(row, cardCols, "nid"),
      ord: cellNumber(row, cardCols, "ord"),
      queue: cellNumber(row, cardCols, "queue"),
      due: cellNumber(row, cardCols, "due"),
      ivl: cellNumber(row, cardCols, "ivl"),
      factor: cellNumber(row, cardCols, "factor"),
      reps: cellNumber(row, cardCols, "reps"),
      lapses: cellNumber(row, cardCols, "lapses"),
    }))
    const colRow = db.rows(colTable.rootPage)[0]
    const crt = colRow != null ? cellNumber(colRow, colCols, "crt") : 0
    const modelInfo = modelInfoOf(
      colRow != null ? cellString(colRow, colCols, "models") : "",
      notes.length > 0 ? notes[0].mid : 0,
    )
    const notesById = new Map<number, AnkiNote>()
    for (const note of notes) notesById.set(note.id, note)
    return { ...modelInfo, crt, notes, notesById, cards }
  } catch (err) {
    if (err instanceof ApkgImportError) throw err
    throw new ApkgImportError(
      `the SQLite collection is unreadable (${err instanceof Error ? err.message : String(err)})`,
      "notSqlite",
    )
  }
}

// ——— the public API ————————————————————————————————————————————————————

/** One imported card with its live schedule (ease as factor/1000). */
export interface ApkgCard {
  fields: string[]
  due: number
  interval: number
  ease: number
  reps: number
  lapses: number
  tags: string[]
}

/** A parsed .apkg deck: the note type shape plus every card. */
export interface ApkgDeck {
  modelName: string
  fieldNames: string[]
  cards: ApkgCard[]
}

/** The outcome of syncing a deck into the SM-2 store. */
export interface ApkgImportResult {
  imported: number
  skipped: number
  model: string
}

/** Parse a real .apkg binary into its deck shape (fields, tags and the
 *  schedule columns; due stays the raw Anki value — a day number for
 *  review/day-learn queues, epoch seconds while learning). */
export async function parseApkg(bytes: Uint8Array): Promise<ApkgDeck> {
  const dbBytes = await extractCollectionDb(bytes)
  const collection = readAnkiCollection(dbBytes)
  return {
    modelName: collection.modelName,
    fieldNames: collection.fieldNames,
    cards: collection.cards.map((card) => {
      const note = collection.notesById.get(card.nid)
      return {
        fields: note != null ? note.fields.slice() : [],
        due: card.due,
        interval: card.ivl,
        ease: card.factor > 0 ? card.factor / 1000 : 0,
        reps: card.reps,
        lapses: card.lapses,
        tags: note != null ? note.tags.slice() : [],
      }
    }),
  }
}

/** Clamp an imported ease into the app's SM-2 bounds. */
function clampEase(ease: number): number {
  return Math.min(MAX_EASE, Math.max(MIN_EASE, ease))
}

/** The ISO day key of a timestamp (null when it is not a real date). */
function isoDay(ms: number): string | null {
  if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) return null
  const key = new Date(ms).toISOString().slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null
}

/** Map a card's Anki due onto the app's ISO day key: review and day-learn
 *  queues carry day numbers anchored at the collection's crt (exactly how
 *  apkgExport writes them), learning steps carry epoch seconds, and
 *  suspended/buried/new cards fall back to today. */
function dueKeyOf(card: AnkiCard, crt: number, today: string): string {
  if (card.queue === 1 && card.due > 0) {
    return isoDay(card.due * 1000) ?? today
  }
  if (card.queue === 0 || card.queue < 0) return today
  if (!(crt > 0)) return today
  const day = Math.max(0, Math.round(card.due))
  return isoDay((crt + day * 86400) * 1000) ?? today
}

/** Sync a real .apkg's cards into the SM-2 deck store. Each card lands
 *  under `<deckPrefix>:<guid or ntid>` (multi-card notes gain a #ord
 *  suffix) with its due/interval/ease/reps/lapses preserved — ease is
 *  clamped into the app's [1.3, 3.2] bounds and unreviewed cards start
 *  as newCard(); the interval is kept verbatim (the next review re-caps
 *  it at the app's 180-day ceiling). */
export async function importApkgIntoDeck(
  bytes: Uint8Array,
  opts: { deckPrefix?: string } = {},
): Promise<ApkgImportResult> {
  const prefix = opts.deckPrefix ?? "anki"
  const dbBytes = await extractCollectionDb(bytes)
  const collection = readAnkiCollection(dbBytes)
  const { setFlashcard } = useProgressStore.getState()
  const today = todayKey()
  let imported = 0
  let skipped = 0
  for (const card of collection.cards) {
    const note = collection.notesById.get(card.nid)
    if (note == null || note.fields.length === 0 || note.fields[0] === "") {
      skipped += 1
      continue
    }
    const identity = note.guid !== "" ? note.guid : `n${note.id}`
    const id = card.ord > 0 ? `${prefix}:${identity}#${card.ord}` : `${prefix}:${identity}`
    const state = newCard()
    state.reps = Math.max(0, Math.round(card.reps))
    state.lapses = Math.max(0, Math.round(card.lapses))
    // a card with reviews carries its live schedule; a new card keeps the
    // newCard() defaults (ease 2.5, interval 0, due today).
    if (card.reps > 0) {
      state.ease = clampEase(card.factor > 0 ? card.factor / 1000 : DEFAULT_EASE)
      state.interval = Math.max(0, Math.round(card.ivl))
      state.due = dueKeyOf(card, collection.crt, today)
    }
    setFlashcard(id, state)
    imported += 1
  }
  return { imported, skipped, model: collection.modelName }
}

/** A stable id for one text-list card (an FNV-1a of front + separator +
 *  back, the same family apkgExport's checksums use). */
function textId(front: string, back: string): string {
  const s = front + "\u001f" + back
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return (h >>> 0).toString(16)
}

/** Import a plain front<TAB>back text list (.tsv, or comma-separated when
 *  a line carries no tab) as NEW SM-2 cards under
 *  `<deckPrefix>:<hash>` — the external-schedules bridge. Comment/header
 *  lines (#) and blanks are ignored; lines without two columns are
 *  counted as skipped. */
export function importTsvIntoDeck(
  text: string,
  opts: { deckPrefix?: string } = {},
): ApkgImportResult {
  const prefix = opts.deckPrefix ?? "anki"
  const { setFlashcard } = useProgressStore.getState()
  let imported = 0
  let skipped = 0
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    // Anki text-export directives and blank lines are ignored silently.
    if (line === "" || line.startsWith("#")) continue
    const columns = line.includes("\t") ? line.split("\t") : line.split(",")
    const front = (columns[0] ?? "").trim()
    const back = columns.length > 1 ? (columns[1] ?? "").trim() : ""
    if (front === "" || columns.length < 2) {
      skipped += 1
      continue
    }
    setFlashcard(`${prefix}:${textId(front, back)}`, newCard())
    imported += 1
  }
  return { imported, skipped, model: "Text" }
}
