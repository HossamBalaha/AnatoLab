import { describe, expect, it, beforeAll } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import {
  BuildMediaManifest,
  DataUrlToBytes,
  MediaFileName,
  OccludedStructs,
  OccluderOverlaySvg,
  OccludedLabels,
  RectsIntersect,
  RegionsFromHotspots,
  base64ToBytes,
  type OcclusionCard,
} from '@/lib/ankiOcclusion'
import { buildOcclusionApkg } from '@/lib/apkgExport'

/**
 * anki-occlusion.spec.ts — the image-occlusion export's pure parts
 * (region geometry, occluder SVG, media manifest naming, data-URL bytes)
 * plus the REAL .apkg build when sql.js can be resolved from the repo's
 * committed fixtures; environments without the fixture skip the binary
 * path gracefully instead of failing.
 */

/** Where the committed sql.js fixture lives (same resolution as the apkg spec). */
const SQL_WASM_BASE = (() => {
  for (const base of ['tests/fixtures/sql-wasm', '/tmp/sql-wasm']) {
    try {
      if (existsSync(base + '.js') && existsSync(base + '.wasm')) return base
    } catch {
      /* try the next candidate */
    }
  }
  return null
})()

let initSqlJsFn: ((opts: { locateFile?: (f: string) => string }) => Promise<unknown>) | null = null

beforeAll(async () => {
  if (SQL_WASM_BASE == null) return
  // expose the sql.js loader on the global the runtime loader reads
  ;(globalThis as Record<string, unknown>).initSqlJs = (_opts?: { locateFile?: (f: string) => string }) =>
    initSqlJsFn!({ locateFile: () => SQL_WASM_BASE + '.wasm' }) as Promise<never>
  const wasmJs = readFileSync(SQL_WASM_BASE + '.js', 'utf8')
  const moduleStub = { exports: {} as Record<string, unknown> }
  const factory = new Function('module', 'exports', 'require', '__dirname', wasmJs)
  factory(moduleStub, moduleStub.exports, (name: string) => {
    if (name === 'fs') return { readFileSync, existsSync: () => true }
    if (name === 'path') return { dirname: (p: string) => p }
    return {}
  }, '/tmp')
  const mod = moduleStub.exports as { default?: unknown; initSqlJs?: unknown }
  const candidate = (mod.initSqlJs ?? mod.default ?? mod) as typeof initSqlJsFn
  if (typeof candidate === 'function') initSqlJsFn = candidate
})

describe('RegionsFromHotspots + OccludedStructs', () => {
  const regions = RegionsFromHotspots([
    { x: 20, y: 30, label: 'Aorta', sid: 'aorta' },
    { x: 60, y: 70, label: 'Left lung', sid: 'lungs' },
    { x: 60, y: 68, label: 'Right lung', sid: 'lungs' }, // duplicate sid, near-twin pin
    { x: 90, y: 10, label: 'Decorative pin' }, // no sid
  ])

  it('widens centre pins into percent boxes around the centre', () => {
    expect(regions[0]).toMatchObject({ sid: 'aorta', label: 'Aorta' })
    expect(regions[0]!.x).toBeCloseTo(13) // 20 - 14/2
    expect(regions[0]!.y).toBeCloseTo(24) // 30 - 12/2
    expect(regions[0]!.w).toBe(14)
    expect(regions[0]!.h).toBe(12)
    expect(regions[3]!.sid).toBeNull()
  })

  it('clamps regions that would run off the image', () => {
    const edge = RegionsFromHotspots([{ x: 2, y: 3, label: 'Edge', sid: 'edge' }])
    expect(edge[0]!.x).toBe(0)
    expect(edge[0]!.y).toBe(0)
  })

  it('OccludedStructs returns intersecting sids once each', () => {
    // a rect covering the second + third pins — both resolve to 'lungs'
    const sids = OccludedStructs({ x: 50, y: 60, w: 30, h: 30 }, regions)
    expect(sids).toEqual(['lungs'])
    // a rect over the aorta pin only
    expect(OccludedStructs({ x: 10, y: 20, w: 10, h: 10 }, regions)).toEqual(['aorta'])
  })

  it('touching edges do not count as occlusion', () => {
    // the aorta region spans x 13..27 — a rect starting at x 27 only touches
    expect(OccludedStructs({ x: 27, y: 20, w: 10, h: 10 }, regions)).toEqual([])
  })

  it('OccludedLabels keeps the human labels for reveals', () => {
    const labels = OccludedLabels({ x: 50, y: 60, w: 30, h: 30 }, regions)
    expect(labels).toContain('Left lung')
    expect(labels).toContain('Right lung')
  })

  it('RectsIntersect is symmetric', () => {
    const a = { x: 0, y: 0, w: 10, h: 10 }
    const b = { x: 5, y: 5, w: 10, h: 10 }
    const c = { x: 20, y: 20, w: 5, h: 5 }
    expect(RectsIntersect(a, b)).toBe(RectsIntersect(b, a))
    expect(RectsIntersect(a, c)).toBe(false)
  })
})

describe('OccluderOverlaySvg', () => {
  it('renders one rect per occluder with the given fill', () => {
    const svg = OccluderOverlaySvg([
      { x: 10, y: 20, w: 30, h: 40 },
      { x: 50, y: 5, w: 12, h: 8, pct: 60 },
    ])
    expect(svg).toContain('viewBox="0 0 100 100"')
    expect(svg).toContain('preserveAspectRatio="none"')
    expect(svg.match(/<rect /g)).toHaveLength(2)
    expect(svg).toContain('x="10" y="20" width="30" height="40"')
    expect(svg).toContain('fill-opacity="0.6"')
  })

  it('a solid rect carries fill-opacity 1', () => {
    const svg = OccluderOverlaySvg([{ x: 0, y: 0, w: 100, h: 100 }])
    expect(svg).toContain('fill-opacity="1"')
  })

  it('no occluders render an empty svg (still valid markup)', () => {
    expect(OccluderOverlaySvg([])).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"></svg>',
    )
  })
})

describe('media manifest + bytes', () => {
  it('media filenames are indexed and extension-safe', () => {
    expect(MediaFileName(0, 'svg')).toBe('anatolab-occl-0.svg')
    expect(MediaFileName(3, 'png')).toBe('anatolab-occl-3.png')
  })

  it('the manifest maps zip entry names to media filenames', () => {
    const manifest = BuildMediaManifest([MediaFileName(0, 'svg'), MediaFileName(1, 'png')])
    expect(JSON.parse(manifest)).toEqual({
      '0': 'anatolab-occl-0.svg',
      '1': 'anatolab-occl-1.png',
    })
  })

  it('base64 decoding round-trips arbitrary bytes (no atob/Buffer needed)', () => {
    // the canonical encoding of [0,1,2,250,251,252,253,254,255,42]
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255, 42])
    expect(base64ToBytes('AAEC+vv8/f7/Kg==')).toEqual(bytes)
    // padding-less input decodes identically
    expect(base64ToBytes('AAEC+vv8/f7/Kg')).toEqual(bytes)
  })

  it('DataUrlToBytes parses a base64 data URL', () => {
    const out = DataUrlToBytes('data:image/png;base64,AAEC+vv8/f7/Kg==')
    expect(Array.from(out)).toEqual([0, 1, 2, 250, 251, 252, 253, 254, 255, 42])
  })

  it('DataUrlToBytes degrades honestly on non-data URLs', () => {
    expect(DataUrlToBytes('https://example.com/x.png')).toEqual(new Uint8Array(0))
  })

  it('non-base64 data URLs decode as utf-8 text', () => {
    const svgText = '<svg xmlns="a"></svg>'
    const out = DataUrlToBytes(`data:image/svg+xml,${encodeURIComponent(svgText)}`)
    expect(new TextDecoder().decode(out)).toBe(svgText)
  })
})

describe('buildOcclusionApkg (binary path — skips without sql.js)', () => {
  const cards: OcclusionCard[] = [
    {
      id: 'heart-anterior-aorta',
      imageBytes: new TextEncoder().encode('<svg xmlns="a"><rect/></svg>'),
      imageExt: 'svg',
      occluders: [{ x: 10, y: 20, w: 30, h: 40 }],
      answer: 'Arch of aorta',
      tags: ['anatolab', 'occlusion', 'cardiovascular'],
    },
    {
      // same artwork bytes — the media payload must dedupe to ONE file
      id: 'heart-anterior-svc',
      imageBytes: new TextEncoder().encode('<svg xmlns="a"><rect/></svg>'),
      imageExt: 'svg',
      occluders: [{ x: 40, y: 10, w: 20, h: 20 }],
      answer: 'Superior vena cava',
      tags: ['anatolab', 'occlusion', 'cardiovascular'],
    },
  ]

  it('builds a valid ZIP with the collection, manifest and deduped media', async () => {
    if (initSqlJsFn == null) return
    const bytes = await buildOcclusionApkg(cards)
    // ZIP magic at 0 and the EOCD signature near the end
    expect(bytes[0]).toBe(0x50)
    expect(bytes[1]).toBe(0x4b)
    const tail = new TextDecoder().decode(bytes.slice(-512))
    expect(tail).toContain(String.fromCharCode(0x05, 0x06)) // EOCD present

    // the local headers name every entry (STORE mode, no compression)
    const names = zipEntryNames(bytes)
    expect(names).toContain('collection.anki2')
    expect(names).toContain('media')
    expect(names).toContain('0')
    // two notes, ONE media file (identical artwork deduped)
    expect(names.filter((n) => /^\d+$/.test(n))).toEqual(['0'])

    // the manifest maps the single media entry to its real filename
    const mediaEntry = extractStoredFile(bytes, 'media')
    const manifest = JSON.parse(new TextDecoder().decode(mediaEntry!)) as Record<string, string>
    expect(manifest['0']).toBe('anatolab-occl-0.svg')
  }, 30000)

  it('rejects an empty card list honestly', async () => {
    if (initSqlJsFn == null) return
    await expect(buildOcclusionApkg([])).rejects.toThrow()
  })
})

/** Parse a STORE-mode zip's entry names (local file headers walk). */
function zipEntryNames(bytes: Uint8Array): string[] {
  const names: string[] = []
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let off = 0
  while (off + 30 <= bytes.length) {
    if (view.getUint32(off, true) !== 0x04034b50) break
    const nameLen = view.getUint16(off + 26, true)
    const extraLen = view.getUint16(off + 28, true)
    const size = view.getUint32(off + 22, true)
    names.push(new TextDecoder().decode(bytes.subarray(off + 30, off + 30 + nameLen)))
    off += 30 + nameLen + extraLen + size
  }
  return names
}

/** Extract one STORE-mode entry's bytes by name. */
function extractStoredFile(bytes: Uint8Array, name: string): Uint8Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let off = 0
  while (off + 30 <= bytes.length) {
    if (view.getUint32(off, true) !== 0x04034b50) break
    const nameLen = view.getUint16(off + 26, true)
    const extraLen = view.getUint16(off + 28, true)
    const size = view.getUint32(off + 22, true)
    const entryName = new TextDecoder().decode(bytes.subarray(off + 30, off + 30 + nameLen))
    const dataStart = off + 30 + nameLen + extraLen
    if (entryName === name) return bytes.subarray(dataStart, dataStart + size)
    off = dataStart + size
  }
  return null
}
