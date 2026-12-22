/**
 * dicom.ts — an honest DICOM Part-10 reader for the slice viewer (DICOM-01).
 * Scope, stated openly: it reads UNCOMPRESSED datasets in the classic
 * encodings (explicit / implicit little-endian, explicit big-endian),
 * ENCAPSULATED RLE Lossless (hand-decoded PackBits segments) and JPEG
 * Baseline / Extended (decoded through the browser's own ImageBitmap +
 * canvas rasterizer) — including MULTI-FRAME files, expanded one slice per
 * frame. JPEG-LS and JPEG 2000 have no built-in browser codec and are
 * refused with a readable, honest message instead of rendered garbage.
 * The rescale slope/intercept is applied so CT values read in Hounsfield
 * units. Files never leave the caller — this module is pure parsing.
 *
 * Two entries: parseDicom (synchronous, uncompressed single-frame — kept for
 * the classic fast path) and parseDicomFile (async, the general reader that
 * also handles every compressed and multi-frame case). Off the main thread,
 * the same parseDicomFile also runs inside the DICOM worker
 * (src/workers/dicom.worker.ts) — clients reach it through
 * ParseDicomAsync in lib/dicomWorkerClient.ts, which falls back to the
 * main-thread reader whenever no worker can start.
 */

/** One parsed slice — the normalized frame the viewer renders. */
export interface DicomSlice {
  instanceNumber: number
  rows: number
  cols: number
  /** rescaled pixel values (Hounsfield units for CT), row-major */
  pixels: Float32Array
  /** the stored rescale pair (slope, intercept) — provenance readout */
  slope: number
  intercept: number
  /** the file's own suggested window (center, width) when present */
  wc: number | null
  ww: number | null
  patientName: string
  seriesDescription: string
  studyDescription: string
  modality: string
  bitsAllocated: number
  signed: boolean
  numberOfFrames: number
  /** which frame of the source file this slice is (0-based; always set by
   *  this reader, optional for external producers of DicomSlice). */
  frameIndex?: number
  /** the ImagePositionPatient triple (x, y, z in mm) when present — stack ordering. */
  imagePositionPatient: number[] | null
  /** SliceThickness (0018,0050) in mm when present. */
  sliceThickness: number | null
  /** PixelSpacing (row, column) in mm when present. */
  pixelSpacing: number[] | null
  /** SpacingBetweenSlices (0018,0088) in mm when present. */
  spacingBetweenSlices: number | null
}

/** A readable parse failure (surfaced per-file in the viewer). */
export class DicomError extends Error {}

// ——— the wanted tags (group, element) ————————————————————————————————
const TAG_TRANSFER_SYNTAX = [0x0002, 0x0010] as const
const TAG_NUMBER_OF_FRAMES = [0x0028, 0x0008] as const
const TAG_ROWS = [0x0028, 0x0010] as const
const TAG_COLS = [0x0028, 0x0011] as const
const TAG_SLOPE = [0x0028, 0x1053] as const
const TAG_INTERCEPT = [0x0028, 0x1052] as const
const TAG_WC = [0x0028, 0x1050] as const
const TAG_WW = [0x0028, 0x1051] as const
const TAG_PIXEL_REP = [0x0028, 0x0103] as const
const TAG_BITS_ALLOC = [0x0028, 0x0100] as const
const TAG_SAMPLES = [0x0028, 0x0002] as const
const TAG_PIXEL_DATA = [0x7fe0, 0x0010] as const
const TAG_INSTANCE = [0x0020, 0x0013] as const
const TAG_PATIENT = [0x0010, 0x0010] as const
const TAG_SERIES_DESC = [0x0008, 0x103e] as const
const TAG_STUDY_DESC = [0x0008, 0x1030] as const
const TAG_MODALITY = [0x0008, 0x0060] as const
const TAG_IMAGE_POSITION = [0x0020, 0x0032] as const
const TAG_SLICE_THICKNESS = [0x0018, 0x0050] as const
const TAG_SLICE_SPACING = [0x0018, 0x0088] as const
const TAG_PIXEL_SPACING = [0x0028, 0x0030] as const

// the transfer syntaxes this reader handles
const TS_IMPLICIT_LE = '1.2.840.10008.1.2'
const TS_EXPLICIT_LE = '1.2.840.10008.1.2.1'
const TS_EXPLICIT_BE = '1.2.840.10008.1.2.2'
const TS_RLE = '1.2.840.10008.1.2.5'
const TS_JPEG_BASELINE = '1.2.840.10008.1.2.4.50'
const TS_JPEG_EXTENDED = '1.2.840.10008.1.2.4.51'
const TS_JPEG_LS_LOSSLESS = '1.2.840.10008.1.2.4.80'
const TS_JPEG_LS = '1.2.840.10008.1.2.4.81'
const TS_J2K_LOSSLESS = '1.2.840.10008.1.2.4.90'
const TS_J2K = '1.2.840.10008.1.2.4.91'

// the codecs decoded here: native + RLE + JPEG Baseline/Extended
const UNCOMPRESSED_TS = new Set([TS_IMPLICIT_LE, TS_EXPLICIT_LE, TS_EXPLICIT_BE])
// the codecs browsers ship no decoder for — refused honestly, never guessed
const NO_BROWSER_CODEC_TS = new Set([TS_JPEG_LS_LOSSLESS, TS_JPEG_LS, TS_J2K_LOSSLESS, TS_J2K])
const NO_CODEC_LABEL: Record<string, string> = {
  [TS_JPEG_LS_LOSSLESS]: 'JPEG-LS Lossless',
  [TS_JPEG_LS]: 'JPEG-LS Near-Lossless',
  [TS_J2K_LOSSLESS]: 'JPEG 2000 Lossless',
  [TS_J2K]: 'JPEG 2000',
}
const KNOWN_TS = new Set([...UNCOMPRESSED_TS, TS_RLE, TS_JPEG_BASELINE, TS_JPEG_EXTENDED, ...NO_BROWSER_CODEC_TS])

/** The long-length VRs (2 reserved bytes + 4-byte length when explicit). */
const LONG_VRS = new Set(['OB', 'OW', 'OF', 'OD', 'SQ', 'UT', 'UN'])

/** The undefined length marker used by encapsulated PixelData and items. */
const UNDEFINED_LENGTH = 0xffffffff

/** One data element as the stream walker sees it. */
interface Element {
  group: number
  element: number
  vr: string
  length: number
  /** byte offset of the VALUE immediately after the header */
  dataOffset: number
}

/** A read cursor with VR-encoding knowledge. */
class Cursor {
  readonly view: DataView
  pos: number
  readonly littleEndian: boolean
  readonly explicitVr: boolean

  constructor(view: DataView, start: number, littleEndian: boolean, explicitVr: boolean) {
    this.view = view
    this.pos = start
    this.littleEndian = littleEndian
    this.explicitVr = explicitVr
  }

  /** Read the next element header (throws past EOF). */
  next(): Element | null {
    if (this.pos + 8 > this.view.byteLength) return null
    const group = this.u16()
    const element = this.u16()
    if (group === 0xfffe) {
      // item / delimiters: (FFFE,E000) item, (FFFE,E00D) item end,
      // (FFFE,E0DD) sequence end — always implicit-style 4-byte length
      const length = this.u32()
      return { group, element, vr: 'ITEM', length, dataOffset: this.pos }
    }
    if (!this.explicitVr) {
      const length = this.u32()
      return { group, element, vr: '', length, dataOffset: this.pos }
    }
    const vr = this.ascii(this.pos, 2)
    this.pos += 2
    let length: number
    if (LONG_VRS.has(vr)) {
      this.pos += 2 // reserved
      length = this.u32()
    } else {
      length = this.u16()
    }
    return { group, element, vr, length, dataOffset: this.pos }
  }

  /** Skip an element's value (handles undefined-length sequences by
   *  walking their items — sequences are skipped, never interpreted).
   *  DICOM pads every element to an EVEN length, so an odd-length value is
   *  followed by one pad byte the cursor must clear. */
  skip(el: Element): void {
    if (el.length !== UNDEFINED_LENGTH) {
      let end = el.dataOffset + el.length
      if (el.length % 2 === 1) end += 1 // the even-padding byte
      this.pos = end
      return
    }
    // undefined-length: walk items until the sequence delimiter
    let guard = 0
    for (;;) {
      const before = this.pos
      const inner = this.next()
      if (inner == null) throw new DicomError('truncated sequence')
      if (inner.group === 0xfffe && inner.element === 0xe0dd) return
      if (inner.length === UNDEFINED_LENGTH) {
        // nested undefined-length item — recurse into its children
        continue
      }
      this.pos = inner.dataOffset + inner.length
      if (this.pos <= before) throw new DicomError('sequence walk stalled')
      guard++
      if (guard > 2_000_000) throw new DicomError('sequence too large')
    }
  }

  /** 16-bit read honoring the endianness. */
  u16(): number {
    const v = this.view.getUint16(this.pos, this.littleEndian)
    this.pos += 2
    return v
  }

  /** 32-bit read honoring the endianness. */
  u32(): number {
    const v = this.view.getUint32(this.pos, this.littleEndian)
    this.pos += 4
    return v
  }

  /** ASCII bytes at an offset (no cursor motion). */
  ascii(offset: number, len: number): string {
    let out = ''
    for (let i = 0; i < len; i++) out += String.fromCharCode(this.view.getUint8(offset + i))
    return out
  }

  /** The element value as trimmed text. */
  text(el: Element): string {
    const len = Math.max(0, Math.min(el.length, 512))
    const out = this.ascii(el.dataOffset, len)
    // multi-value window strings split on '\'
    return out.replace(/\0/g, ' ').trim()
  }

  /** The element value as a number list (US/DS). */
  numbers(el: Element): number[] {
    const raw = this.text(el)
    return raw
      .split('\\')
      .map((part) => Number(part.trim()))
      .filter((n) => Number.isFinite(n))
  }
}

// ——— the shared scan: meta group, dataset walk, wanted tags ———————————
/** One scanned dataset: encoding facts plus the kept elements. */
interface Scan {
  view: DataView
  buffer: ArrayBuffer | ArrayBufferLike
  littleEndian: boolean
  explicitVr: boolean
  transferSyntax: string
  fields: Map<string, Element>
  /** the PixelData element (length is UNDEFINED_LENGTH when encapsulated) */
  pixelEl: Element | null
}

/** Scan a Part-10 file: meta group → dataset encoding → element walk.
 *  Throws readable DicomErrors for anything not a DICOM dataset. */
function scanDataset(buffer: ArrayBuffer | ArrayBufferLike): Scan {
  const view = new DataView(buffer)
  if (view.byteLength < 24) throw new DicomError('file too small to be DICOM')
  // the Part-10 preamble: 128 bytes then "DICM" (absent in some raw dumps —
  // those parse from offset 0 with implicit little-endian)
  let pos = 0
  let explicitVr = false
  if (view.byteLength > 132 && new Cursor(view, 128, true, true).ascii(128, 4) === 'DICM') {
    pos = 132
    explicitVr = true
  }

  // ——— the meta group (always explicit little-endian) ————————————————
  let transferSyntax = TS_IMPLICIT_LE
  const meta = new Cursor(view, pos, true, true)
  for (;;) {
    // the header read advances the cursor — remember the element's start so
    // the dataset walk can resume exactly at the first non-meta element
    const before = meta.pos
    const el = meta.next()
    if (el == null) break
    if (el.group !== 0x0002) {
      meta.pos = before
      break
    }
    if (el.group === TAG_TRANSFER_SYNTAX[0] && el.element === TAG_TRANSFER_SYNTAX[1]) {
      transferSyntax = meta.text(el)
    }
    meta.skip(el)
  }
  pos = meta.pos

  // ——— the dataset encoding from the transfer syntax ————————————————
  // encapsulated (compressed) datasets are always explicit little-endian
  if (!KNOWN_TS.has(transferSyntax)) {
    throw new DicomError(`unknown or unsupported transfer syntax (${transferSyntax})`)
  }
  let littleEndian = true
  if (transferSyntax === TS_EXPLICIT_LE || !UNCOMPRESSED_TS.has(transferSyntax)) {
    explicitVr = true
    littleEndian = true
  } else if (transferSyntax === TS_IMPLICIT_LE) {
    explicitVr = false
    littleEndian = true
  } else if (transferSyntax === TS_EXPLICIT_BE) {
    explicitVr = true
    littleEndian = false
  }
  const ds = new Cursor(view, pos, littleEndian, explicitVr)

  // ——— walk the dataset, keeping the wanted tags ————————————————————
  const fields = new Map<string, Element>()
  let pixelEl: Element | null = null
  for (;;) {
    const el = ds.next()
    if (el == null) break
    const key = `${el.group},${el.element}`
    if (el.group === TAG_PIXEL_DATA[0] && el.element === TAG_PIXEL_DATA[1]) {
      if (pixelEl == null) pixelEl = el
      // pixel data is the last top-level element — stop at the first one
      break
    }
    if (!fields.has(key)) fields.set(key, el)
    ds.skip(el)
  }
  return { view, buffer, littleEndian, explicitVr, transferSyntax, fields, pixelEl }
}

// ——— the metadata extraction shared by every decode path —————————————
/** Every header fact the decoders and the viewer readout need. */
interface SliceFields {
  rows: number
  cols: number
  bits: number
  signed: boolean
  samples: number
  frames: number
  slope: number
  intercept: number
  wc: number | null
  ww: number | null
  instanceNumber: number
  patientName: string
  seriesDescription: string
  studyDescription: string
  modality: string
  imagePosition: number[] | null
  sliceThickness: number | null
  pixelSpacing: number[] | null
  spacingBetweenSlices: number | null
}

// the tags whose DICOM VR is US — BINARY 2-byte values, not ASCII text
// (needed when the dataset is implicit-VR, where no VR travels on the wire)
const BINARY_US_TAGS = new Set([
  '40,2', // SamplesPerPixel
  '40,16', // Rows
  '40,17', // Columns
  '40,256', // BitsAllocated
  '40,259', // PixelRepresentation
])

/** Read the wanted metadata off a scan, with the honest geometry guards. */
function readFields(scan: Scan): SliceFields {
  const { view, fields, littleEndian } = scan
  const get = (tag: readonly [number, number]): Element | undefined => fields.get(`${tag[0]},${tag[1]}`)
  // numeric reads honor the VR: US elements carry binary u16s, DS/IS carry
  // ASCII decimal strings (possibly multi-valued, split on '\')
  const ds = new Cursor(view, 0, littleEndian, false)
  const readNums = (tag: readonly [number, number]): number[] => {
    const el = get(tag)
    if (el == null) return []
    const isUs = el.vr === 'US' || (el.vr.length === 0 && BINARY_US_TAGS.has(`${tag[0]},${tag[1]}`))
    if (isUs) {
      const out: number[] = []
      for (let o = 0; o + 1 < el.length && o < 512; o += 2) {
        out.push(view.getUint16(el.dataOffset + o, littleEndian))
      }
      return out
    }
    return ds.numbers(el)
  }

  // ——— the required geometry ————————————————————————————————————————
  const rowsEl = get(TAG_ROWS)
  const colsEl = get(TAG_COLS)
  if (rowsEl == null || colsEl == null) throw new DicomError('missing Rows/Columns — not an image dataset')
  // rows/cols are US (2 bytes each)
  const rows = view.getUint16(rowsEl.dataOffset, littleEndian)
  const cols = view.getUint16(colsEl.dataOffset, littleEndian)
  if (rows <= 0 || cols <= 0) throw new DicomError('degenerate image geometry')
  if (scan.pixelEl == null) throw new DicomError('no PixelData element')

  // ——— the pixel semantics ———————————————————————————————————————————
  const samples = readNums(TAG_SAMPLES)[0] ?? 1
  if (samples !== 1) throw new DicomError('color (multi-sample) images are not supported')
  const bitsEl = get(TAG_BITS_ALLOC)
  const bits = bitsEl != null ? readNums(TAG_BITS_ALLOC)[0] ?? 16 : 16
  if (bits !== 8 && bits !== 16) throw new DicomError(`unsupported BitsAllocated (${bits})`)
  const signed = (readNums(TAG_PIXEL_REP)[0] ?? 0) === 1
  const framesEl = get(TAG_NUMBER_OF_FRAMES)
  const frames = framesEl != null ? Math.max(1, Math.round(readNums(TAG_NUMBER_OF_FRAMES)[0] ?? 1)) : 1

  // ——— the rescale + window ———————————————————————————————————————————
  const slope = readNums(TAG_SLOPE)[0] ?? 1
  const intercept = readNums(TAG_INTERCEPT)[0] ?? 0
  const wcList = readNums(TAG_WC)
  const wwList = readNums(TAG_WW)
  const wc = wcList.length > 0 ? wcList[0]! : null
  const ww = wwList.length > 0 ? wwList[0]! : null

  // ——— the stack geometry (MPR ordering + honest spacing) ————————————
  const position = readNums(TAG_IMAGE_POSITION)
  const imagePosition = position.length >= 3 ? [position[0]!, position[1]!, position[2]!] : null
  const sliceThickness = readNums(TAG_SLICE_THICKNESS)[0] ?? null
  const spacingNums = readNums(TAG_PIXEL_SPACING)
  const pixelSpacing = spacingNums.length >= 2 ? [spacingNums[0]!, spacingNums[1]!] : null
  const spacingBetweenSlices = readNums(TAG_SLICE_SPACING)[0] ?? null

  // ——— the descriptive metadata — ASCII reads never care about endianness —
  const reader = new Cursor(view, 0, littleEndian, false)
  const instanceEl = get(TAG_INSTANCE)
  const instance = instanceEl != null ? readNums(TAG_INSTANCE)[0] ?? 0 : 0
  return {
    rows,
    cols,
    bits,
    signed,
    samples,
    frames,
    slope,
    intercept,
    wc,
    ww,
    instanceNumber: Math.round(instance),
    patientName: get(TAG_PATIENT) != null ? reader.text(get(TAG_PATIENT)!) : '',
    seriesDescription: get(TAG_SERIES_DESC) != null ? reader.text(get(TAG_SERIES_DESC)!) : '',
    studyDescription: get(TAG_STUDY_DESC) != null ? reader.text(get(TAG_STUDY_DESC)!) : '',
    modality: get(TAG_MODALITY) != null ? reader.text(get(TAG_MODALITY)!) : '',
    imagePosition,
    sliceThickness,
    pixelSpacing,
    spacingBetweenSlices,
  }
}

/** Assemble the normalized slice every decode path returns. */
function buildSlice(f: SliceFields, pixels: Float32Array, frameIndex: number): DicomSlice {
  return {
    instanceNumber: f.instanceNumber,
    rows: f.rows,
    cols: f.cols,
    pixels,
    slope: f.slope,
    intercept: f.intercept,
    wc: f.wc,
    ww: f.ww,
    patientName: f.patientName,
    seriesDescription: f.seriesDescription,
    studyDescription: f.studyDescription,
    modality: f.modality,
    bitsAllocated: f.bits,
    signed: f.signed,
    numberOfFrames: f.frames,
    frameIndex,
    imagePositionPatient: f.imagePosition,
    sliceThickness: f.sliceThickness,
    pixelSpacing: f.pixelSpacing,
    spacingBetweenSlices: f.spacingBetweenSlices,
  }
}

// ——— native (uncompressed) pixel decoding, one frame at a time ———————
/** Decode frame `frameIndex` of native PixelData into rescaled floats. */
function decodeNativeFrame(scan: Scan, f: SliceFields, frameIndex: number): Float32Array {
  const pixelEl = scan.pixelEl! // readFields already guaranteed presence
  const frameBytes = f.rows * f.cols * (f.bits / 8)
  if (pixelEl.length < frameBytes * f.frames) {
    throw new DicomError('PixelData is shorter than NumberOfFrames × Rows × Columns')
  }
  const pixels = new Float32Array(f.rows * f.cols)
  const base = pixelEl.dataOffset + frameIndex * frameBytes
  if (f.bits === 8) {
    const bytes = new Uint8Array(scan.buffer, base, f.rows * f.cols)
    for (let i = 0; i < bytes.length; i++) {
      pixels[i] = bytes[i]! * f.slope + f.intercept
    }
  } else {
    for (let i = 0; i < f.rows * f.cols; i++) {
      const offset = base + i * 2
      const raw = f.signed
        ? scan.view.getInt16(offset, scan.littleEndian)
        : scan.view.getUint16(offset, scan.littleEndian)
      pixels[i] = raw * f.slope + f.intercept
    }
  }
  return pixels
}

// ——— the encapsulated pixel data walker (PS3.5 §8) ———————————————————
/** The walked items of an encapsulated PixelData element. */
interface Encapsulated {
  /** the basic offset table (first item): per-frame fragment offsets */
  basicOffsetTable: number[]
  /** the compressed fragment payloads (every item after the offset table) */
  fragments: Uint8Array[]
  /** each fragment's item-tag offset relative to the first fragment tag */
  fragmentOffsets: number[]
}

/** Walk the undefined-length item sequence under PixelData: the first item
 *  is the basic offset table, the rest are compressed frame fragments. */
function walkEncapsulated(scan: Scan): Encapsulated {
  const pixelEl = scan.pixelEl! // readFields already guaranteed presence
  if (pixelEl.length !== UNDEFINED_LENGTH) {
    throw new DicomError('compressed transfer syntax but PixelData is not encapsulated — invalid DICOM')
  }
  const view = scan.view
  const le = scan.littleEndian
  let pos = pixelEl.dataOffset
  const basicOffsetTable: number[] = []
  const fragments: Uint8Array[] = []
  const fragmentOffsets: number[] = []
  let firstFragmentTag = 0 // offsets are measured from here (PS3.5 §8)
  let sawBasicOffsetTable = false
  let guard = 0
  for (;;) {
    if (pos + 8 > view.byteLength) throw new DicomError('truncated encapsulated pixel data (no sequence delimiter)')
    const group = view.getUint16(pos, le)
    const element = view.getUint16(pos + 2, le)
    const length = view.getUint32(pos + 4, le)
    if (group === 0xfffe && element === 0xe0dd) break // the sequence delimiter ends the walk
    if (group !== 0xfffe || element !== 0xe000) {
      throw new DicomError('expected an item (FFFE,E000) inside the encapsulated pixel data')
    }
    if (length === UNDEFINED_LENGTH) {
      throw new DicomError('fragments with undefined length are invalid DICOM')
    }
    if (pos + 8 + length > view.byteLength) throw new DicomError('truncated encapsulated fragment')
    if (!sawBasicOffsetTable) {
      // the FIRST item is the basic offset table (it may legally be empty)
      sawBasicOffsetTable = true
      for (let o = 0; o + 3 < length; o += 4) basicOffsetTable.push(view.getUint32(pos + 8 + o, true))
    } else {
      // offsets are relative to the first byte of the first fragment's tag
      if (fragmentOffsets.length === 0) firstFragmentTag = pos
      fragmentOffsets.push(pos - firstFragmentTag)
      fragments.push(new Uint8Array(scan.buffer, pos + 8, length))
    }
    pos += 8 + length
    if (length % 2 === 1) pos += 1 // items are even-padded like elements
    guard++
    if (guard > 100_000) throw new DicomError('encapsulated pixel data has too many items')
  }
  return { basicOffsetTable, fragments, fragmentOffsets }
}

/** Concatenate a frame's fragments into one payload (a frame may span
 *  several fragment items — the codec sees the joined byte stream). */
function concatFragments(list: Uint8Array[]): Uint8Array {
  if (list.length === 1) return list[0]!
  let total = 0
  for (const f of list) total += f.byteLength
  const out = new Uint8Array(total)
  let at = 0
  for (const f of list) {
    out.set(f, at)
    at += f.byteLength
  }
  return out
}

/** Split the fragments into per-frame payloads using the basic offset
 *  table; a single frame spans every fragment regardless of the table. */
function framePayloads(scan: Scan, frameCount: number): Uint8Array[] {
  const enc = walkEncapsulated(scan)
  if (frameCount === 1) return [concatFragments(enc.fragments)]
  if (enc.basicOffsetTable.length < frameCount) {
    throw new DicomError('multi-frame pixel data with an empty or short basic offset table — frame boundaries cannot be recovered (re-export with a filled offset table)')
  }
  const groups: Uint8Array[][] = []
  for (let frame = 0; frame < frameCount; frame++) {
    const lo = enc.basicOffsetTable[frame]!
    const hi = frame + 1 < frameCount ? enc.basicOffsetTable[frame + 1]! : Number.MAX_SAFE_INTEGER
    const group: Uint8Array[] = []
    for (let i = 0; i < enc.fragments.length; i++) {
      const off = enc.fragmentOffsets[i]!
      if (off >= lo && off < hi) group.push(enc.fragments[i]!)
    }
    if (group.length === 0) {
      throw new DicomError(`basic offset table entry ${frame} (offset ${lo}) matches no fragment — invalid DICOM`)
    }
    groups.push(group)
  }
  return groups.map(concatFragments)
}

// ——— the RLE Lossless codec (PS3.5 Annex G), decoded by hand —————————
/** Unpack one PackBits-encoded RLE segment into `count` bytes. */
function unpackRleSegment(frame: Uint8Array, start: number, count: number): Uint8Array {
  const out = new Uint8Array(count)
  let o = 0
  let p = start
  while (o < count) {
    if (p >= frame.byteLength) throw new DicomError('truncated RLE segment (ran out of packets)')
    const header = frame[p++]!
    if (header <= 127) {
      // literal run: the next (header + 1) bytes, i.e. 1..128 literals
      const n = header + 1
      if (p + n > frame.byteLength) throw new DicomError('truncated RLE literal run')
      for (let i = 0; i < n && o < count; i++) out[o++] = frame[p + i]!
      p += n
    } else if (header >= 129) {
      // repeat run: the next byte repeated (257 − header) times, i.e. 2..128
      const n = 257 - header
      if (p >= frame.byteLength) throw new DicomError('truncated RLE repeat run')
      const byte = frame[p++]!
      for (let i = 0; i < n && o < count; i++) out[o++] = byte
    }
    // header 128 (0x80) is the no-op padding packet — skip it
  }
  return out
}

/** Decode one RLE-compressed frame (64-byte segment header + PackBits
 *  segments, big-endian segment order) into rescaled floats. */
function decodeRleFrame(frame: Uint8Array, f: SliceFields): Float32Array {
  if (frame.byteLength < 64) throw new DicomError('RLE frame is shorter than its 64-byte segment header')
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength)
  const numSegments = view.getUint32(0, true)
  const expectedSegments = f.bits === 8 ? 1 : f.bits === 16 ? 2 : 0
  if (expectedSegments === 0) {
    throw new DicomError(`RLE decoding supports 8- or 16-bit data (BitsAllocated is ${f.bits})`)
  }
  if (numSegments !== expectedSegments) {
    throw new DicomError(`RLE segment count ${numSegments} does not match ${f.bits}-bit pixels (expected ${expectedSegments})`)
  }
  const count = f.rows * f.cols
  const segments: Uint8Array[] = []
  for (let s = 0; s < numSegments; s++) {
    const offset = view.getUint32(4 + 4 * s, true)
    if (offset < 64 || offset >= frame.byteLength) {
      throw new DicomError(`RLE segment ${s} offset ${offset} is out of range`)
    }
    segments.push(unpackRleSegment(frame, offset, count))
  }
  const pixels = new Float32Array(count)
  if (f.bits === 8) {
    for (let i = 0; i < count; i++) {
      let v = segments[0]![i]!
      if (f.signed && v > 127) v -= 256 // 8-bit sign extension
      pixels[i] = v * f.slope + f.intercept
    }
  } else {
    for (let i = 0; i < count; i++) {
      // big-endian segment order: segment 0 carries the most significant byte
      const v = (segments[0]![i]! << 8) | segments[1]![i]!
      const signed16 = f.signed ? ((v << 16) >> 16) : v // 16-bit sign extension
      pixels[i] = signed16 * f.slope + f.intercept
    }
  }
  return pixels
}

// ——— JPEG Baseline / Extended, decoded by the browser's own codec ————
/** A 2D raster context: OffscreenCanvas when available, canvas otherwise. */
function rasterContext(cols: number, rows: number): OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D {
  if (typeof OffscreenCanvas !== 'undefined') {
    const ctx = new OffscreenCanvas(cols, rows).getContext('2d')
    if (ctx != null) return ctx
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = cols
    canvas.height = rows
    const ctx = canvas.getContext('2d')
    if (ctx != null) return ctx
  }
  throw new DicomError('no 2D raster context is available to decode the JPEG frame')
}

/** Decode one JPEG frame via createImageBitmap + canvas, reading the RGBA
 *  raster back as grayscale floats with the rescale applied after. */
async function decodeJpegFrame(frame: Uint8Array, f: SliceFields): Promise<Float32Array> {
  if (typeof createImageBitmap === 'undefined') {
    throw new DicomError('JPEG frames need the browser ImageBitmap decoder, unavailable here — open this file in a browser or re-export it uncompressed')
  }
  const blob = new Blob([frame.slice()], { type: 'image/jpeg' })
  let bitmap: ImageBitmap
  try {
    // exact pixel values: no premultiplication, no color management
    bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  } catch {
    // engines that reject the options still decode the plain blob
    bitmap = await createImageBitmap(blob)
  }
  try {
    if (bitmap.width !== f.cols || bitmap.height !== f.rows) {
      throw new DicomError(`JPEG frame decoded to ${bitmap.width}×${bitmap.height} but the DICOM header declares ${f.cols}×${f.rows}`)
    }
    const ctx = rasterContext(f.cols, f.rows)
    ctx.drawImage(bitmap, 0, 0)
    const rgba = ctx.getImageData(0, 0, f.cols, f.rows).data
    const pixels = new Float32Array(f.rows * f.cols)
    for (let i = 0; i < pixels.length; i++) {
      const o = i * 4
      // grayscale: the average of the three channels of the RGBA raster
      const gray = (rgba[o]! + rgba[o + 1]! + rgba[o + 2]!) / 3
      pixels[i] = gray * f.slope + f.intercept
    }
    return pixels
  } finally {
    try {
      bitmap.close() // release the decoded raster immediately
    } catch {
      // close is best-effort — some environments lack it
    }
  }
}

/** Parse a DICOM Part-10 file into one normalized slice. This is the
 *  SYNCHRONOUS classic path: uncompressed, single-frame. Compressed
 *  transfer syntaxes, encapsulated pixel data and multi-frame files are
 *  refused here with readable pointers to the async parseDicomFile. */
export function parseDicom(buffer: ArrayBuffer | ArrayBufferLike): DicomSlice {
  const scan = scanDataset(buffer)
  if (!UNCOMPRESSED_TS.has(scan.transferSyntax)) {
    throw new DicomError('compressed or unsupported transfer syntax — the async parseDicomFile decodes JPEG Baseline/Extended and RLE Lossless')
  }
  if (scan.pixelEl != null && scan.pixelEl.length === UNDEFINED_LENGTH) {
    throw new DicomError('encapsulated (compressed) pixel data — use the async parseDicomFile')
  }
  const f = readFields(scan)
  if (f.frames > 1) {
    throw new DicomError('multi-frame file — use the async parseDicomFile (this synchronous reader is single-frame by design)')
  }
  return buildSlice(f, decodeNativeFrame(scan, f, 0), 0)
}

/** Parse any supported DICOM Part-10 file into every frame as its own
 *  slice: uncompressed (any frame count), RLE Lossless and JPEG
 *  Baseline/Extended. Honest refusals for everything else. */
export async function parseDicomFile(buffer: ArrayBuffer | ArrayBufferLike): Promise<DicomSlice[]> {
  const scan = scanDataset(buffer)
  const ts = scan.transferSyntax

  // ——— native pixel data: one slice per frame, decoded synchronously ———
  if (UNCOMPRESSED_TS.has(ts)) {
    if (scan.pixelEl != null && scan.pixelEl.length === UNDEFINED_LENGTH) {
      throw new DicomError('encapsulated pixel data under an uncompressed transfer syntax — invalid DICOM (re-export the file)')
    }
    const f = readFields(scan)
    const slices: DicomSlice[] = []
    for (let frame = 0; frame < f.frames; frame++) {
      slices.push(buildSlice(f, decodeNativeFrame(scan, f, frame), frame))
    }
    return slices
  }

  // ——— RLE Lossless: the hand-decoded PackBits codec —————————————————
  if (ts === TS_RLE) {
    const f = readFields(scan)
    const payloads = framePayloads(scan, f.frames)
    if (payloads.length !== f.frames) {
      throw new DicomError(`RLE pixel data split into ${payloads.length} frame(s) but the header declares ${f.frames}`)
    }
    return payloads.map((payload, frame) => buildSlice(f, decodeRleFrame(payload, f), frame))
  }

  // ——— JPEG Baseline / Extended: the browser's own decoder ————————————
  if (ts === TS_JPEG_BASELINE || ts === TS_JPEG_EXTENDED) {
    const f = readFields(scan)
    const payloads = framePayloads(scan, f.frames)
    if (payloads.length !== f.frames) {
      throw new DicomError(`JPEG pixel data split into ${payloads.length} frame(s) but the header declares ${f.frames}`)
    }
    const slices: DicomSlice[] = []
    for (let frame = 0; frame < payloads.length; frame++) {
      // sequential decode keeps frames ordered and memory bounded
      slices.push(buildSlice(f, await decodeJpegFrame(payloads[frame]!, f), frame))
    }
    return slices
  }

  // ——— codecs no browser ships: refuse honestly, never guess —————————
  const label = NO_CODEC_LABEL[ts] ?? ts
  throw new DicomError(`${label} (${ts}) has no built-in browser codec — re-export the file as uncompressed or JPEG Baseline`)
}

/** The value range of a slice (the viewer's window bounds). */
export function sliceRange(slice: DicomSlice): { min: number; max: number } {
  let min = Infinity
  let max = -Infinity
  const stride = Math.max(1, Math.floor(slice.pixels.length / 20000))
  for (let i = 0; i < slice.pixels.length; i += stride) {
    const v = slice.pixels[i]!
    if (v < min) min = v
    if (v > max) max = v
  }
  return { min: Number.isFinite(min) ? min : 0, max: Number.isFinite(max) ? max : 1 }
}
