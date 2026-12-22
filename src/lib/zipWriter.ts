/**
 * zipWriter.ts — the shared in-house STORE-mode ZIP writer (EXPORT-CORE).
 *
 * One deterministic, dependency-free PKZIP builder for every binary export
 * the app produces (the Anki .apkg, the Obsidian-style Markdown vault and
 * the BIDS-style DICOM dataset): local file headers + verbatim file data +
 * central directory + end-of-central-directory, all little-endian, all with
 * the UTF-8 name flag set and a fixed 1996-01-01 date so archives are
 * byte-reproducible. STORE mode (method 0) keeps the payloads untouched —
 * DICOM files and SQLite collections must land byte-for-byte, and the
 * browser's own DecompressionStream handles the rare read path.
 */

/** One archive member: a path plus its bytes (or text, encoded UTF-8). */
export interface ZipEntryInput {
  name: string
  bytes: Uint8Array | string
}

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

/** CRC-32 of a byte buffer (the classic reflected 0x04C11DB7 polynomial). */
export function Crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

/** Encode text as UTF-8 bytes. */
function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

/** Write a little-endian 16-bit value into the buffer at an offset. */
function writeLe16(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value & 0xffff, true)
}

/** Write a little-endian 32-bit value into the buffer at an offset. */
function writeLe32(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value >>> 0, true)
}

/** One entry of the archive under construction. */
interface ZipEntry {
  nameBytes: Uint8Array
  data: Uint8Array
  crc: number
}

/** Build a STORE-mode ZIP from the named entries (PKZIP spec: local file
 *  headers + file data + central directory + end-of-central-directory).
 *  Text entries are encoded UTF-8; every name carries the UTF-8 flag. */
export function CreateZip(entries: ZipEntryInput[]): Uint8Array {
  const prepared: ZipEntry[] = entries.map((e) => {
    const data = typeof e.bytes === "string" ? encodeUtf8(e.bytes) : e.bytes
    const nameBytes = encodeUtf8(e.name)
    return { nameBytes, data, crc: Crc32(data) }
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
    const e = prepared[i]!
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
    writeLe32(view, offset + 42, centralStart[i]!)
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
