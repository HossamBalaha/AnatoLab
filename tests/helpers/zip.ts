/**
 * zip.ts — a minimal test-only ZIP reader: walks the end-of-central-
 * directory record back to the central directory and returns every member
 * keyed by name (STORE mode only, which is all the app's writer emits).
 * Pure byte math on DataViews — no spawn, no dependency.
 */

export interface ReadZipEntry {
  name: string
  data: Uint8Array
  crc: number
  /** byte offset of the member's local file header */
  localOffset: number
}

/** Read a STORE-mode ZIP archive into its members. */
export function readZip(bytes: Uint8Array): ReadZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.byteLength < 22) throw new Error("not a ZIP (shorter than an EOCD)")
  // the EOCD sits at the tail — its signature is PK\x05\x06
  const eocd = bytes.byteLength - 22
  if (view.getUint32(eocd, true) !== 0x06054b50) {
    throw new Error("no end-of-central-directory signature at the tail")
  }
  const count = view.getUint16(eocd + 10, true)
  const centralOffset = view.getUint32(eocd + 16, true)
  const out: ReadZipEntry[] = []
  let pos = centralOffset
  for (let i = 0; i < count; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) {
      throw new Error(`central directory entry ${i} has no signature`)
    }
    const crc = view.getUint32(pos + 16, true)
    const size = view.getUint32(pos + 24, true)
    const nameLen = view.getUint16(pos + 28, true)
    const localOffset = view.getUint32(pos + 42, true)
    const name = new TextDecoder().decode(bytes.subarray(pos + 46, pos + 46 + nameLen))
    // verify the local header agrees, then slice the data (STORE mode)
    if (view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error(`local header missing for ${name}`)
    }
    const localNameLen = view.getUint16(localOffset + 26, true)
    const dataStart = localOffset + 30 + localNameLen
    out.push({ name, data: bytes.subarray(dataStart, dataStart + size), crc, localOffset })
    pos += 46 + nameLen
  }
  return out
}
