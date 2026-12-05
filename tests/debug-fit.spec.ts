import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { loadRealSystem } from '../src/three/loaders/bodyparts'
import { readFileSync } from 'node:fs'

/** Polyfill ProgressEvent for Node because three.js FileLoader emits it on progress ticks. */
if (typeof (globalThis as { ProgressEvent?: unknown }).ProgressEvent === 'undefined') {
  ;(globalThis as { ProgressEvent: unknown }).ProgressEvent = class ProgressEvent extends Event {
    public readonly lengthComputable: boolean
    public readonly loaded: number
    public readonly total: number
    constructor(type: string, init: { lengthComputable?: boolean; loaded?: number; total?: number } = {}) {
      super(type)
      this.lengthComputable = Boolean(init.lengthComputable)
      this.loaded = init.loaded ?? 0
      this.total = init.total ?? 0
    }
  }
}

/** Polyfill fetch for Node so GLTFLoader can read public/models from disk. */
const realFetch = globalThis.fetch
const OrigRequest = globalThis.Request
;(globalThis as { Request: typeof Request }).Request = class extends OrigRequest {
  constructor(url: string | URL | Request, init?: RequestInit) {
    const u = String(url)
    try {
      super(u, init)
    } catch {
      super(`http://localhost/${u.replace(/^\/+/, '')}`, init)
    }
  }
}
;(globalThis as { fetch: typeof fetch }).fetch = async (input: URL | RequestInfo, init?: RequestInit) => {
  const url = String(input instanceof OrigRequest ? input.url : input)
  if (url.startsWith('/') || url.includes('data/models.json') || url.includes('localhost/')) {
    const path = url.replace(/^https?:\/\/[^/]+\//, '').replace(/^\/+/, '')
    const clean = path.split('?')[0]
    try {
      const buf = readFileSync(clean.startsWith('public/') ? clean : `public/${clean}`)
      return new Response(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { status: 200, headers: { 'content-type': 'application/octet-stream' } })
    } catch {
      return new Response('not found', { status: 404 })
    }
  }
  return realFetch(input, init)
}

/**
 * Debug diagnostic: replicate loadRealBody and print every part's world
 * bounding box so misfitted supplement parts can be identified precisely.
 * Run: npx vitest run tests/debug-fit.spec.ts
 */

const SYSTEMS = [
  'cardiovascular', 'digestive', 'endocrine', 'integumentary', 'lymphatic',
  'muscular', 'nervous', 'reproductive', 'respiratory', 'skeletal', 'urinary',
]

describe('debug whole-body fit', () => {
  it('prints per-part world bounds', async () => {
    const allParts: { system: string; sid: string; box: THREE.Box3 }[] = []
    for (const system of SYSTEMS) {
      let real: Awaited<ReturnType<typeof loadRealSystem>>
      try {
        real = await loadRealSystem(system)
      } catch (e) {
        console.log(`LOAD FAIL ${system}: ${e}`)
        continue
      }
      real.built.group.updateMatrixWorld(true)
      for (const p of real.built.parts) {
        const box = new THREE.Box3().setFromObject(p.mesh)
        if (box.isEmpty()) continue
        allParts.push({ system, sid: p.sid, box })
      }
    }
    // body reference: skin bounds from integumentary real mesh
    const skinBox = allParts.find((a) => a.sid === 'skin' && a.system === 'integumentary')?.box
    const yMin = skinBox ? skinBox.min.y : 0
    const yMax = skinBox ? skinBox.max.y : 1700
    console.log(`BODY: y ${yMin.toFixed(0)}..${yMax.toFixed(0)} x ${skinBox?.min.x.toFixed(0)}..${skinBox?.max.x.toFixed(0)}`)
    const problems: string[] = []
    for (const a of allParts) {
      const c = a.box.getCenter(new THREE.Vector3())
      const s = a.box.getSize(new THREE.Vector3())
      const flags: string[] = []
      if (c.y < yMin + 60) flags.push('BELOW-BODY')
      if (c.y > yMax + 60) flags.push('ABOVE-BODY')
      if (Math.abs(c.x) > 340) flags.push('X-OUT')
      if (c.z > 280 || c.z < -80) flags.push('Z-OUT')
      if (s.y > 1400) flags.push('TALL')
      if (flags.length > 0) {
        problems.push(`${flags.join(',')} ${a.system}/${a.sid} c=(${c.x.toFixed(0)},${c.y.toFixed(0)},${c.z.toFixed(0)}) s=(${s.x.toFixed(0)},${s.y.toFixed(0)},${s.z.toFixed(0)})`)
      }
    }
    console.log('--- MISFIT PARTS ---')
    for (const p of problems) console.log(p)
    // also print the platysma + facial muscles exact boxes
    for (const a of allParts) {
      if (['platysma', 'masseter', 'temporalis', 'buccinator', 'orbicularis-oculi', 'orbicularis-oris', 'sternocleidomastoid', 'occipitofrontalis'].includes(a.sid)) {
        const c = a.box.getCenter(new THREE.Vector3())
        const s = a.box.getSize(new THREE.Vector3())
        console.log(`HEAD-PART ${a.system}/${a.sid} c=(${c.x.toFixed(0)},${c.y.toFixed(0)},${c.z.toFixed(0)}) s=(${s.x.toFixed(0)},${s.y.toFixed(0)},${s.z.toFixed(0)})`)
      }
    }
    expect(allParts.length).toBeGreaterThan(50)
  }, 240000)
})
