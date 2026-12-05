import { describe, expect, it, vi, afterEach } from 'vitest'
import { parseDicom, parseDicomFile, sliceRange, DicomError } from '@/lib/dicom'

/**
 * dicom.spec.ts — verifies the Part-10 reader (DICOM-01 + Task 7) against
 * synthetic files assembled byte-for-byte in the DICOM wire format: the
 * classic explicit little-endian encoding, an implicit-LE file, rescale
 * (CT Hounsfield mapping), the file's own window, per-file metadata, the
 * honest refusals (codec-less transfer syntaxes, invalid mixes) — plus
 * the Task 7 additions: multi-frame parsing (native and encapsulated),
 * the hand-written RLE Lossless codec, the encapsulated fragment walker
 * (BOT-based splitting, empty-BOT concatenation) and the JPEG decode path
 * through a stubbed browser rasterizer.
 */

/** Build a DICOM Part-10 buffer with the given elements. */
function buildDicom(opts: {
  transferSyntax: string
  explicitVr: boolean
  littleEndian?: boolean
  rows: number
  cols: number
  pixels: Int16Array | Uint8Array
  bits?: number
  signed?: boolean
  slope?: number
  intercept?: number
  wc?: number
  ww?: number
  patient?: string
  modality?: string
  instance?: number
  seriesDesc?: string
  encapsulated?: boolean
  encapsulatedItems?: { bot: number[]; fragments: number[][] }
  frames?: number
  position?: [number, number, number]
  thickness?: number
  spacingBetween?: number
  pixelSpacing?: [number, number]
}): Uint8Array {
  const le = opts.littleEndian ?? true
  const bytes: number[] = []
  const push = (...b: number[]) => bytes.push(...b)
  const u16 = (v: number) => (le ? [v & 0xff, (v >> 8) & 0xff] : [(v >> 8) & 0xff, v & 0xff])
  const u32 = (v: number) =>
    le
      ? [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff]
      : [(v >>> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff]
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))

  const element = (group: number, tag: number, vr: string, payload: number[], explicit: boolean) => {
    push(...u16(group), ...u16(tag))
    if (explicit) {
      push(...ascii(vr))
      const long = ['OB', 'OW', 'OF', 'SQ', 'UT', 'UN'].includes(vr)
      if (long) {
        push(0, 0)
        push(...u32(payload.length))
      } else {
        push(...u16(payload.length))
      }
    } else {
      push(...u32(payload.length))
    }
    push(...payload)
    if ((payload.length & 1) === 1) push(0) // even-length padding
  }
  const us = (v: number) => u16(v)
  const ds = (v: number) => ascii(String(v))

  // preamble + DICM
  push(...new Array(128).fill(0))
  push(...ascii('DICM'))

  // meta group — ALWAYS explicit little-endian
  const tsBytes = ascii(opts.transferSyntax)
  element(0x0002, 0x0010, 'UI', [...tsBytes, 0], true)
  // meta group length (group length element first in real files; readers tolerate absence)

  // dataset
  const explicit = opts.explicitVr
  if (opts.modality) element(0x0008, 0x0060, 'CS', ascii(opts.modality), explicit)
  if (opts.seriesDesc) element(0x0008, 0x103e, 'LO', ascii(opts.seriesDesc), explicit)
  if (opts.patient) element(0x0010, 0x0010, 'PN', ascii(opts.patient), explicit)
  if (opts.instance != null) element(0x0020, 0x0013, 'IS', ascii(String(opts.instance)), explicit)
  if (opts.position) element(0x0020, 0x0032, 'DS', ascii(opts.position.join('\\')), explicit)
  if (opts.frames != null && opts.frames > 1) element(0x0028, 0x0008, 'IS', ascii(String(opts.frames)), explicit)
  if (opts.thickness != null) element(0x0018, 0x0050, 'DS', ds(opts.thickness), explicit)
  if (opts.spacingBetween != null) element(0x0018, 0x0088, 'DS', ds(opts.spacingBetween), explicit)
  if (opts.pixelSpacing) element(0x0028, 0x0030, 'DS', ascii(opts.pixelSpacing.join('\\')), explicit)
  element(0x0028, 0x0002, 'US', us(1), explicit) // SamplesPerPixel
  element(0x0028, 0x0010, 'US', us(opts.rows), explicit)
  element(0x0028, 0x0011, 'US', us(opts.cols), explicit)
  element(0x0028, 0x0100, 'US', us(opts.bits ?? 16), explicit)
  element(0x0028, 0x0103, 'US', us((opts.signed ?? true) ? 1 : 0), explicit)
  if (opts.slope != null) element(0x0028, 0x1053, 'DS', ds(opts.slope), explicit)
  if (opts.intercept != null) element(0x0028, 0x1052, 'DS', ds(opts.intercept), explicit)
  if (opts.wc != null) element(0x0028, 0x1050, 'DS', ds(opts.wc), explicit)
  if (opts.ww != null) element(0x0028, 0x1051, 'DS', ds(opts.ww), explicit)

  // pixel data — the int16 pixels as raw little-endian bytes
  const pix: number[] = []
  const pixBytes = new Uint8Array((opts.pixels as Int16Array).buffer)
  for (let i = 0; i < pixBytes.length; i++) pix.push(pixBytes[i]!)
  if (opts.encapsulatedItems) {
    // undefined-length pixel data: BOT item + fragment items + delimiter
    push(...u16(0x7fe0), ...u16(0x0010))
    push(...ascii('OW'), 0, 0)
    push(...u32(0xffffffff))
    const botBytes: number[] = []
    for (const v of opts.encapsulatedItems.bot) botBytes.push(...u32(v))
    push(...u16(0xfffe), ...u16(0xe000))
    push(...u32(botBytes.length))
    push(...botBytes)
    for (const frag of opts.encapsulatedItems.fragments) {
      push(...u16(0xfffe), ...u16(0xe000))
      push(...u32(frag.length))
      push(...frag)
      if (frag.length % 2 === 1) push(0) // items are even-padded too
    }
    push(...u16(0xfffe), ...u16(0xe0dd))
    push(...u32(0))
  } else if (opts.encapsulated) {
    // an undefined-length OW element with a basic offset table item
    push(...u16(0x7fe0), ...u16(0x0010))
    push(...ascii('OW'), 0, 0)
    push(...u32(0xffffffff))
    push(...u16(0xfffe), ...u16(0xe000))
    push(...u32(0))
    push(...u16(0xfffe), ...u16(0xe0dd))
    push(...u32(0))
  } else {
    element(0x7fe0, 0x0010, (opts.bits ?? 16) === 8 ? 'OB' : 'OW', pix, explicit)
  }
  // build into a plain ArrayBuffer so parseDicom's type contract holds
  const out = new Uint8Array(new ArrayBuffer(bytes.length))
  out.set(bytes)
  return out
}

/** PackBits-encode one RLE segment: literal runs (1..128) + repeat runs. */
function rleEncodeSegment(values: number[]): number[] {
  const out: number[] = []
  let i = 0
  while (i < values.length) {
    // a repeat run: 2..128 equal bytes → header (257 − n), one byte
    let run = 1
    while (i + run < values.length && values[i + run] === values[i] && run < 128) run++
    if (run >= 2) {
      out.push(257 - run, values[i]!)
      i += run
      continue
    }
    // a literal run: bytes until the next pair (or 128) → header (n − 1)
    let n = 1
    while (i + n < values.length && n < 128 && values[i + n] !== values[i + n - 1]) n++
    out.push(n - 1)
    for (let k = 0; k < n; k++) out.push(values[i + k]!)
    i += n
  }
  return out
}

/** Assemble one RLE frame: the 64-byte segment header + encoded segments. */
function rleFrame(segments: number[][]): number[] {
  const segs = segments.map(rleEncodeSegment)
  const u32le = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff]
  let at = 64
  const offsets: number[] = []
  for (const seg of segs) {
    offsets.push(at)
    at += seg.length
  }
  while (offsets.length < 15) offsets.push(0)
  const out: number[] = [...u32le(segs.length)]
  for (const o of offsets) out.push(...u32le(o))
  for (const seg of segs) out.push(...seg)
  return out
}

/** The BOT entries for per-frame fragment grouping (item-tag offsets). */
function itemOffsets(fragments: number[][]): number[] {
  const out: number[] = []
  let rel = 0
  for (const frag of fragments) {
    out.push(rel)
    rel += 8 + frag.length + (frag.length % 2)
  }
  return out
}

/** Stub the browser rasterizer: createImageBitmap + OffscreenCanvas. */
function stubBrowserRaster(frames: { marker: number; width: number; height: number; gray: number }[]) {
  vi.stubGlobal(
    'createImageBitmap',
    async (blob: Blob) => {
      // the fake "JPEG" payload carries its frame marker in byte 0
      const bytes = new Uint8Array(await blob.arrayBuffer())
      const frame = frames.find((f) => f.marker === bytes[0])
      if (frame == null) throw new Error('unknown fake jpeg frame')
      const rgba = new Uint8ClampedArray(frame.width * frame.height * 4)
      for (let i = 0; i < frame.width * frame.height; i++) {
        rgba[i * 4] = frame.gray
        rgba[i * 4 + 1] = frame.gray
        rgba[i * 4 + 2] = frame.gray
        rgba[i * 4 + 3] = 255
      }
      return { width: frame.width, height: frame.height, rgba, close() {} }
    },
  )
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      rgba: Uint8ClampedArray | null = null
      constructor(
        public width: number,
        public height: number,
      ) {}
      getContext(_kind: string) {
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        const self = this
        return {
          drawImage(bmp: { rgba: Uint8ClampedArray }) {
            self.rgba = bmp.rgba
          },
          getImageData() {
            return { data: self.rgba ?? new Uint8ClampedArray(), width: self.width, height: self.height }
          },
        }
      }
    },
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('dicom parser', () => {
  it('parses an explicit little-endian CT slice with rescale and window', () => {
    // a 4x3 CT patch: water (0), soft tissue (~40), bone (~1000) after rescale
    const raw = new Int16Array([0, -1024, 40, 960, 1000, 60, 20, 12, -100, 30, 30, 40])
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.1',
      explicitVr: true,
      rows: 3,
      cols: 4,
      pixels: raw,
      slope: 1,
      intercept: -1024,
      wc: 40,
      ww: 400,
      patient: 'ANONYMOUS^TEST',
      modality: 'CT',
      instance: 7,
      seriesDesc: 'HEAD 5MM',
    })
    const slice = parseDicom(bytes.buffer)
    expect(slice.rows).toBe(3)
    expect(slice.cols).toBe(4)
    expect(slice.instanceNumber).toBe(7)
    expect(slice.modality).toBe('CT')
    expect(slice.patientName).toBe('ANONYMOUS^TEST')
    expect(slice.seriesDescription).toBe('HEAD 5MM')
    expect(slice.slope).toBe(1)
    expect(slice.intercept).toBe(-1024)
    expect(slice.wc).toBe(40)
    expect(slice.ww).toBe(400)
    // the rescale lands in Hounsfield units: raw 0 → −1024, raw 960 → −64…
    expect(slice.pixels[0]).toBe(0 * 1 - 1024)
    expect(slice.pixels[1]).toBe(-1024 - 1024)
    expect(slice.pixels[3]).toBe(960 - 1024)
    expect(slice.pixels.length).toBe(12)
    // the value range feeds the window bounds
    const range = sliceRange(slice)
    expect(range.min).toBe(-2048)
    expect(range.max).toBe(-24)
  })

  it('parses an implicit little-endian file', () => {
    const raw = new Int16Array([10, 20, 30, 40, 50, 60])
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2',
      explicitVr: false,
      rows: 2,
      cols: 3,
      pixels: raw,
      slope: 2,
      intercept: 5,
    })
    const slice = parseDicom(bytes.buffer)
    expect(slice.rows).toBe(2)
    expect(slice.cols).toBe(3)
    expect(slice.pixels[0]).toBe(10 * 2 + 5)
    expect(slice.pixels[5]).toBe(60 * 2 + 5)
    expect(slice.slope).toBe(2)
  })

  it('parses 8-bit unsigned data', () => {
    const raw = new Uint8Array([0, 64, 128, 255])
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.1',
      explicitVr: true,
      rows: 1,
      cols: 4,
      pixels: raw as unknown as Int16Array,
      bits: 8,
      signed: false,
      slope: 1,
      intercept: 0,
    })
    const slice = parseDicom(bytes.buffer)
    expect(slice.pixels[0]).toBe(0)
    expect(slice.pixels[3]).toBe(255)
    expect(slice.bitsAllocated).toBe(8)
    expect(slice.signed).toBe(false)
  })

  it('refuses compressed transfer syntaxes with a readable error', () => {
    const raw = new Int16Array([1, 2, 3, 4])
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.4.50', // JPEG baseline
      explicitVr: true,
      rows: 2,
      cols: 2,
      pixels: raw,
    })
    expect(() => parseDicom(bytes.buffer)).toThrow(DicomError)
    expect(() => parseDicom(bytes.buffer)).toThrow(/compressed|unsupported/i)
  })

  it('refuses encapsulated pixel data', () => {
    const raw = new Int16Array([1, 2, 3, 4])
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.1',
      explicitVr: true,
      rows: 2,
      cols: 2,
      pixels: raw,
      encapsulated: true,
    })
    expect(() => parseDicom(bytes.buffer)).toThrow(/encapsulated/i)
  })

  it('refuses multi-frame files honestly', () => {
    const raw = new Int16Array([1, 2, 3, 4])
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.1',
      explicitVr: true,
      rows: 2,
      cols: 2,
      pixels: raw,
      frames: 3,
    })
    expect(() => parseDicom(bytes.buffer)).toThrow(/multi-frame/i)
  })

  it('refuses color (multi-sample) images', () => {
    const raw = new Int16Array([1, 2, 3, 4])
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.1',
      explicitVr: true,
      rows: 2,
      cols: 2,
      pixels: raw,
    })
    // patch SamplesPerPixel to 3 inside the built buffer (find the tag)
    const view = new DataView(bytes.buffer)
    for (let i = 132; i < bytes.length - 12; i++) {
      if (view.getUint16(i, true) === 0x0028 && view.getUint16(i + 2, true) === 0x0002) {
        view.setUint16(i + 8, 3, true)
        break
      }
    }
    expect(() => parseDicom(bytes.buffer)).toThrow(/color|multi-sample/i)
  })

  it('parses ImagePositionPatient, thickness and spacing tags', () => {
    const raw = new Int16Array([1, 2, 3, 4])
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.1',
      explicitVr: true,
      rows: 2,
      cols: 2,
      pixels: raw,
      position: [-125.7, -104.2, 33.75],
      thickness: 2.5,
      spacingBetween: 3,
      pixelSpacing: [0.48, 0.48],
    })
    const slice = parseDicom(bytes.buffer)
    expect(slice.imagePositionPatient).toEqual([-125.7, -104.2, 33.75])
    expect(slice.sliceThickness).toBe(2.5)
    expect(slice.spacingBetweenSlices).toBe(3)
    expect(slice.pixelSpacing).toEqual([0.48, 0.48])
  })
})

describe('dicom compressed + multi-frame parser (Task 7)', () => {
  it('returns the classic single-frame result from the async entry', async () => {
    const raw = new Int16Array([0, -1024, 40, 960, 1000, 60, 20, 12, -100, 30, 30, 40])
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.1',
      explicitVr: true,
      rows: 3,
      cols: 4,
      pixels: raw,
      slope: 1,
      intercept: -1024,
      wc: 40,
      ww: 400,
      patient: 'ANONYMOUS^TEST',
    })
    const slices = await parseDicomFile(bytes.buffer)
    expect(slices).toHaveLength(1)
    const sync = parseDicom(bytes.buffer)
    expect(slices[0]!.pixels).toEqual(sync.pixels)
    expect(slices[0]!.wc).toBe(sync.wc)
    expect(slices[0]!.patientName).toBe(sync.patientName)
    expect(slices[0]!.frameIndex).toBe(0)
    expect(slices[0]!.numberOfFrames).toBe(1)
  })

  it('parses a native multi-frame file into one slice per frame', async () => {
    // three 2x2 frames with distinct values
    const raw = new Int16Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.1',
      explicitVr: true,
      rows: 2,
      cols: 2,
      pixels: raw,
      frames: 3,
      slope: 2,
      intercept: 5,
      patient: 'MULTI^FRAME',
    })
    const slices = await parseDicomFile(bytes.buffer)
    expect(slices).toHaveLength(3)
    expect(slices.map((s) => s.frameIndex)).toEqual([0, 1, 2])
    expect(slices.every((s) => s.numberOfFrames === 3)).toBe(true)
    expect(slices.every((s) => s.patientName === 'MULTI^FRAME')).toBe(true)
    expect(Array.from(slices[0]!.pixels)).toEqual([1 * 2 + 5, 2 * 2 + 5, 3 * 2 + 5, 4 * 2 + 5])
    expect(Array.from(slices[1]!.pixels)).toEqual([5 * 2 + 5, 6 * 2 + 5, 7 * 2 + 5, 8 * 2 + 5])
    expect(Array.from(slices[2]!.pixels)).toEqual([9 * 2 + 5, 10 * 2 + 5, 11 * 2 + 5, 12 * 2 + 5])
  })

  it('decodes a 2-frame 16-bit signed RLE file (BOT split, sign extension)', async () => {
    const frame0 = [1000, 1000, 1000, -2, 7, 42]
    const frame1 = [-1024, 512, 3, 3, 3, 9]
    // 16-bit RLE: two segments, MSB first (big-endian segment order)
    const segs = (vals: number[]) => [vals.map((v) => (v >> 8) & 0xff), vals.map((v) => v & 0xff)]
    const f0 = rleFrame(segs(frame0))
    const f1 = rleFrame(segs(frame1))
    // frame 0 deliberately spans TWO fragments — the walker must concatenate
    const half = Math.floor(f0.length / 2)
    const fragments = [f0.slice(0, half), f0.slice(half), f1]
    const offs = itemOffsets(fragments)
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.5',
      explicitVr: true,
      rows: 2,
      cols: 3,
      pixels: new Int16Array(6),
      bits: 16,
      signed: true,
      frames: 2,
      slope: 1,
      intercept: -1024,
      encapsulatedItems: { bot: [offs[0]!, offs[2]!], fragments },
    })
    const slices = await parseDicomFile(bytes.buffer)
    expect(slices).toHaveLength(2)
    expect(slices[0]!.numberOfFrames).toBe(2)
    expect(slices[0]!.frameIndex).toBe(0)
    expect(slices[1]!.frameIndex).toBe(1)
    // the rescale lands after decode: raw − 1024; −2 sign-extends to −1026
    expect(Array.from(slices[0]!.pixels)).toEqual(frame0.map((v) => v - 1024))
    expect(Array.from(slices[1]!.pixels)).toEqual(frame1.map((v) => v - 1024))
  })

  it('decodes an 8-bit RLE file whose empty BOT spans multiple fragments', async () => {
    const vals = [10, 10, 10, 10, 200, 200, 255, 0, 77, 5, 5, 5]
    const frame = rleFrame([vals])
    // the empty basic offset table is legal for single-frame data — the
    // fragments must concatenate into one frame stream
    const fragments = [frame.slice(0, 40), frame.slice(40)]
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.5',
      explicitVr: true,
      rows: 3,
      cols: 4,
      pixels: new Int16Array(12),
      bits: 8,
      signed: false,
      slope: 1,
      intercept: 0,
      encapsulatedItems: { bot: [], fragments },
    })
    const slices = await parseDicomFile(bytes.buffer)
    expect(slices).toHaveLength(1)
    expect(slices[0]!.numberOfFrames).toBe(1)
    expect(slices[0]!.bitsAllocated).toBe(8)
    expect(Array.from(slices[0]!.pixels)).toEqual(vals)
  })

  it('refuses multi-frame encapsulated data with an empty basic offset table honestly', async () => {
    const f0 = rleFrame([[1, 2], [3, 4]])
    const f1 = rleFrame([[5, 6], [7, 8]])
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.5',
      explicitVr: true,
      rows: 1,
      cols: 2,
      pixels: new Int16Array(2),
      bits: 16,
      frames: 2,
      encapsulatedItems: { bot: [], fragments: [f0, f1] },
    })
    await expect(parseDicomFile(bytes.buffer)).rejects.toThrow(/basic offset table/i)
  })

  it('decodes a multi-frame JPEG Baseline file through the rasterized frames', async () => {
    stubBrowserRaster([
      { marker: 1, width: 3, height: 2, gray: 40 },
      { marker: 2, width: 3, height: 2, gray: 200 },
    ])
    // fake "JPEG" payloads: byte 0 is the frame marker the stub keys on
    const fakeJpeg = (marker: number) => [marker, 0xff, 0xd8, 0xff, 0xd9, 0]
    const fragments = [fakeJpeg(1), fakeJpeg(2)]
    const offs = itemOffsets(fragments)
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.4.50',
      explicitVr: true,
      rows: 2,
      cols: 3,
      pixels: new Int16Array(6),
      bits: 8,
      signed: false,
      frames: 2,
      slope: 1,
      intercept: -1024,
      encapsulatedItems: { bot: offs, fragments },
    })
    const slices = await parseDicomFile(bytes.buffer)
    expect(slices).toHaveLength(2)
    expect(slices[0]!.numberOfFrames).toBe(2)
    expect(slices.map((s) => s.frameIndex)).toEqual([0, 1])
    // the gray raster is rescaled after decode: 40 − 1024 and 200 − 1024
    expect(Array.from(slices[0]!.pixels)).toEqual(new Array(6).fill(40 - 1024))
    expect(Array.from(slices[1]!.pixels)).toEqual(new Array(6).fill(200 - 1024))
  })

  it('refuses JPEG frames honestly when no ImageBitmap codec exists', async () => {
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.4.50',
      explicitVr: true,
      rows: 2,
      cols: 2,
      pixels: new Int16Array(4),
      bits: 8,
      encapsulatedItems: { bot: [0], fragments: [[1, 0xff, 0xd8, 0xff, 0xd9, 0]] },
    })
    await expect(parseDicomFile(bytes.buffer)).rejects.toThrow(DicomError)
    await expect(parseDicomFile(bytes.buffer)).rejects.toThrow(/ImageBitmap|browser/i)
  })

  it('refuses JPEG-LS and JPEG 2000 with an honest re-export hint', async () => {
    const refused = [
      '1.2.840.10008.1.2.4.80',
      '1.2.840.10008.1.2.4.81',
      '1.2.840.10008.1.2.4.90',
      '1.2.840.10008.1.2.4.91',
    ]
    for (const ts of refused) {
      const bytes = buildDicom({
        transferSyntax: ts,
        explicitVr: true,
        rows: 2,
        cols: 2,
        pixels: new Int16Array(4),
        encapsulatedItems: { bot: [0], fragments: [[0xff, 0xd8]] },
      })
      await expect(parseDicomFile(bytes.buffer)).rejects.toThrow(/no built-in browser codec/)
      await expect(parseDicomFile(bytes.buffer)).rejects.toThrow(/uncompressed or JPEG Baseline/)
    }
  })

  it('refuses encapsulated pixel data under an uncompressed transfer syntax', async () => {
    const bytes = buildDicom({
      transferSyntax: '1.2.840.10008.1.2.1',
      explicitVr: true,
      rows: 2,
      cols: 2,
      pixels: new Int16Array(4),
      encapsulatedItems: { bot: [0], fragments: [[1, 2, 3, 4]] },
    })
    await expect(parseDicomFile(bytes.buffer)).rejects.toThrow(/encapsulated/i)
  })
})
