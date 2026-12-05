/**
 * pngDpi — stamp a real pHYs (physical pixel dimensions) chunk into a PNG
 * data URL, so exported images carry the configured DPI as FILE metadata
 * (the "export must be with a specific DPI" contract), not just extra
 * pixels. Image editors, print pipelines and office suites read the pHYs
 * chunk and size the image correctly at the authored density.
 *
 * The pHYs chunk stores pixels-per-metre with unit=1 (metre); DPI converts
 * as ppm = dpi / 0.0254. The chunk is inserted right after the IHDR (the
 * only legal position for a PNG encoder to emit it), so every reader finds
 * it before the pixel data. A payload that is not a PNG data URL passes
 * through untouched.
 */

/** The classic PNG CRC-32 (IEEE 802.3 polynomial, as the PNG spec requires). */
const CRC_TABLE = (() => {
  // Precompute the 256-entry table once — the per-byte closure is slow.
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

/** CRC-32 over a byte range (PNG chunks are CRC'd from the type field on). */
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

/** Build the 21-byte pHYs chunk (length + type + 9 data bytes + CRC). */
function buildPhysChunk(dpi: number): Uint8Array {
  const chunk = new Uint8Array(21)
  const view = new DataView(chunk.buffer)
  // data length is fixed at 9 bytes
  view.setUint32(0, 9)
  // chunk type: "pHYs"
  chunk.set([0x70, 0x48, 0x59, 0x73], 4)
  // pixels per metre, x and y axes (square pixels)
  const ppm = Math.max(1, Math.round(dpi / 0.0254))
  view.setUint32(8, ppm)
  view.setUint32(12, ppm)
  // unit specifier: 1 = metre (the only value that means "density")
  chunk[16] = 1
  // CRC covers type + data
  view.setUint32(17, crc32(chunk.subarray(4, 17)))
  return chunk
}

/** Return the PNG bytes with a pHYs chunk inserted after the IHDR. */
function insertPhys(png: Uint8Array, dpi: number): Uint8Array {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  // the 8-byte signature precedes the first chunk; the IHDR chunk spans
  // 4 (length) + 4 (type) + data + 4 (CRC)
  const ihdrLen = view.getUint32(8)
  const insertAt = 8 + 12 + ihdrLen
  const chunk = buildPhysChunk(dpi)
  const out = new Uint8Array(png.length + chunk.length)
  out.set(png.subarray(0, insertAt), 0)
  out.set(chunk, insertAt)
  out.set(png.subarray(insertAt), insertAt + chunk.length)
  return out
}

/** Decode a data URL's base64 payload into raw bytes. */
function dataUrlBytes(dataUrl: string): Uint8Array | null {
  const comma = dataUrl.indexOf(",")
  if (comma < 0) {
    return null
  }
  const bin = atob(dataUrl.slice(comma + 1))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i)
  }
  return bytes
}

/** Re-encode raw bytes as a base64 data URL (chunked for the string build). */
function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = ""
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step))
  }
  return `data:${mime};base64,${btoa(binary)}`
}

/** The PNG signature (checked before any surgery). */
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/**
 * Stamp a DPI into a PNG data URL. Non-PNG inputs (other mime types, empty
 * payloads, malformed base64) return the input unchanged — the helper is
 * safe to wrap around every export path.
 */
export function pngDataUrlWithDpi(dataUrl: string, dpi: number): string {
  // only a sane density is worth stamping
  if (!Number.isFinite(dpi) || dpi <= 0 || dpi > 2400) {
    return dataUrl
  }
  if (!dataUrl.startsWith("data:image/png")) {
    return dataUrl
  }
  try {
    const bytes = dataUrlBytes(dataUrl)
    if (bytes == null || bytes.length < 8 + 12 + 13 + 12) {
      return dataUrl
    }
    // verify the PNG signature before touching the byte stream
    for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
      if (bytes[i] !== PNG_SIGNATURE[i]) {
        return dataUrl
      }
    }
    return bytesToDataUrl(insertPhys(bytes, dpi), "image/png")
  } catch {
    // any decode/encode surprise keeps the original artifact
    return dataUrl
  }
}
