import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { loadRealBody } from '@/three/loaders/bodyparts'
import type { Part } from '@/three/toolkit'

/**
 * mesh-region-audit.spec.ts — the final-revision placement net (audit K,
 * the companion of skin-mesh-audit A–J). Every structure that carries REAL
 * geometry is checked against the anatomical region its own content card
 * declares: a structure tagged head-neck must actually sit in the head/neck
 * band of the measured body frame, a pelvis-tagged structure in the pelvic
 * band, a limb-tagged structure in its limb corridor. The bands are pinned
 * to the measured real frame (skin y −81..1644, sternum 1164..1325, hip
 * 752..958, arms hanging to the hands at ~660–804) with generous clinical
 * margins, so a failure reads as a genuine gross misplacement — exactly the
 * class of error a "final revision on coordinates and placements" must
 * catch before a student ever sees the part float in the wrong cavity.
 */

if (typeof (globalThis as { document?: unknown }).document === 'undefined') {
  const ctxStub = new Proxy({}, {
    get: (_t, prop) => {
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
        return () => ({ addColorStop: () => {} })
      }
      return () => {}
    },
    set: () => true,
  })
  const canvasStub = () => ({
    width: 0,
    height: 0,
    getContext: () => ctxStub,
    addEventListener: () => {},
  })
  ;(globalThis as { document?: unknown }).document = {
    createElement: (tag: string) => (tag === 'canvas' ? canvasStub() : { style: {}, appendChild: () => {} }),
    createElementNS: () => canvasStub(),
    addEventListener: () => {},
  }
  ;(globalThis as { window?: unknown }).window = {
    requestAnimationFrame: (cb: () => void) => setTimeout(cb, 0),
    addEventListener: () => {},
    devicePixelRatio: 1,
  }
}
if (typeof (globalThis as { ProgressEvent?: unknown }).ProgressEvent === 'undefined') {
  ;(globalThis as { ProgressEvent: unknown }).ProgressEvent = class extends Event {} as unknown as typeof ProgressEvent
}
const realFetch = globalThis.fetch
const OrigRequest = globalThis.Request
;(globalThis as { Request: typeof Request }).Request = class extends OrigRequest {
  constructor(url: string | URL | Request, init?: RequestInit) {
    const u = String(url)
    try { super(u, init) } catch { super(`http://localhost/${u.replace(/^\/+/, '')}`, init) }
  }
} as unknown as typeof Request
;(globalThis as { fetch: typeof fetch }).fetch = async (input: URL | RequestInfo, init?: RequestInit) => {
  const url = String(input instanceof OrigRequest ? input.url : input)
  if (url.startsWith('/') || url.includes('data/models.json') || url.includes('localhost/')) {
    const path = url.replace(/^https?:\/\/[^/]+\//, '').replace(/^\/+/, '').split('?')[0]
    try {
      const buf = readFileSync(path.startsWith('public/') ? path : `public/${path}`)
      return new Response(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { status: 200 })
    } catch { return new Response('not found', { status: 404 }) }
  }
  return realFetch(input, init)
}

const SYSTEMS = [
  'cardiovascular', 'digestive', 'endocrine', 'integumentary', 'lymphatic',
  'muscular', 'nervous', 'reproductive', 'respiratory', 'skeletal', 'urinary',
]

/** The region tag folded to its band rule. Each rule receives the structure's
 *  merged world box (min/max/center) and answers "is this placement sane?" */
type Box = { min: THREE.Vector3; max: THREE.Vector3; c: THREE.Vector3 }
const BANDS: Record<string, (b: Box) => boolean> = {
  // the neck's floor is the clavicle band (~1309) — everything head-tagged
  // sits above it; intracranial structures ride 1380+
  'head': (b) => b.c.y > 1290,
  'head-neck': (b) => b.c.y > 1290,
  'neck': (b) => b.c.y > 1290 && b.c.y < 1500,
  // the thoracic cavity: from the diaphragm dome (~1000) to the inlet (~1360)
  'thorax': (b) => b.c.y > 940 && b.c.y < 1390,
  'chest': (b) => b.c.y > 940 && b.c.y < 1390,
  // the abdomen: diaphragm to the pelvic brim (~960)
  'abdomen': (b) => b.c.y > 660 && b.c.y < 1180,
  'abdomen-pelvis': (b) => b.c.y > 660 && b.c.y < 1180,
  // the true pelvis: the hip-bone band (752..958) with clinical margins
  'pelvis': (b) => b.c.y > 600 && b.c.y < 1010,
  // the back/trunk wall spans the whole vertebral column
  'back': (b) => b.c.y > 850 && b.c.y < 1560,
  'trunk': (b) => b.c.y > 850 && b.c.y < 1560,
  // the arm corridor: lateral of the trunk wall AND in the hanging-arm band
  'upper-limb': (b) => b.max.x > 40 || b.min.x < -40,
  'shoulder': (b) => (b.max.x > 40 || b.min.x < -40) && b.c.y > 1100,
  'upper-arm': (b) => (b.max.x > 40 || b.min.x < -40) && b.c.y > 950,
  'forearm': (b) => (b.max.x > 40 || b.min.x < -40) && b.c.y > 750 && b.c.y < 1120,
  'hand': (b) => (b.max.x > 40 || b.min.x < -40) && b.c.y > 560 && b.c.y < 900,
  'fingertips': (b) => (b.max.x > 40 || b.min.x < -40) && b.c.y > 560 && b.c.y < 900,
  // the leg corridor: below the pelvic outlet
  'lower-limb': (b) => b.c.y < 900,
  'hip': (b) => b.c.y > 600 && b.c.y < 1010,
  'thigh': (b) => b.c.y < 760 && b.c.y > 380,
  'knee': (b) => b.c.y > 250 && b.c.y < 520,
  'leg': (b) => b.c.y < 430,
  'foot': (b) => b.c.y < 150,
  // whole-body spanners (skin, hair, marrow) ride the full frame
  'whole-body': () => true,
  'hands-feet': () => true,
  'axilla-groin': () => true,
}

/** Structures whose real meshes legitimately leave their tag band — surface
 *  furniture and seated supplements whose geometry is measured against other
 *  audits (skin-mesh-audit J covers their exact welds). */
const BAND_EXEMPT = new Set([
  // the surface furniture rides the skin itself
  'skin', 'hair', 'nails',
  // the seated circuit furniture spans bands BY DESIGN (the vessel chains
  // climb neck → groin); skin-mesh-audit J pins their exact junctions
  'aorta', 'aortic-arch', 'common-iliac-artery', 'external-iliac-artery',
  'femoral-artery', 'popliteal-artery', 'tibial-artery', 'brachial-artery',
  'axillary-artery', 'subclavian-artery', 'radial-artery', 'ulnar-artery',
  'superior-vena-cava', 'inferior-vena-cava', 'brachiocephalic-veins',
  'azygos-vein', 'internal-jugular-vein', 'external-jugular-vein',
  'subclavian-vein', 'femoral-vein', 'great-saphenous-vein', 'cephalic-vein',
  'basilic-vein', 'common-carotid-artery', 'internal-carotid-artery',
  'external-carotid-artery', 'vertebral-artery', 'brachiocephalic-artery',
  'pulmonary-artery', 'pulmonary-trunk', 'pulmonary-veins',
  'superior-thyroid-arteries', 'inferior-thyroid-arteries',
  'thoracic-duct', 'cisterna-chyli', 'lymph-nodes', 'sympathetic-chain',
  'spinal-cord', 'cauda-equina', 'esophagus', 'trachea', 'bronchi',
  'ureter', 'urethra', 'vas-deferens', 'vagina', 'pharynx',
  'extraocular-muscles', 'optic-nerve', 'optic-chiasm', 'vagus-nerve',
  'sciatic-nerve', 'femoral-nerve', 'brachial-plexus', 'median-nerve',
  'radial-nerve', 'ulnar-nerve', 'saphenous-nerve',
])

describe('mesh region-placement audit (final revision K)', () => {
  it('every real-mesh structure sits in its declared region band', async () => {
    const real = await loadRealBody(SYSTEMS)
    real.built.group.updateMatrixWorld(true)

    // the region tag each structure's own content card declares
    const regionBySid = new Map<string, string>()
    for (const sys of SYSTEMS) {
      const raw = JSON.parse(readFileSync(`public/data/anatomy/${sys}.json`, 'utf8')) as {
        structures?: { id: string; region?: string }[]
      }
      for (const s of raw.structures ?? []) {
        if (typeof s.region === 'string' && s.region.length > 0) regionBySid.set(s.id, s.region)
      }
    }

    const bySid = new Map<string, Part[]>()
    for (const p of real.built.parts) {
      const arr = bySid.get(p.sid) ?? []
      arr.push(p)
      bySid.set(p.sid, arr)
    }

    const offenders: string[] = []
    let checked = 0
    for (const [sid, parts] of bySid) {
      if (BAND_EXEMPT.has(sid)) continue
      const region = regionBySid.get(sid)
      if (region == null) continue
      const rule = BANDS[region]
      if (rule == null) continue
      const box = new THREE.Box3()
      for (const p of parts) box.expandByObject(p.mesh)
      if (box.isEmpty()) continue
      const b: Box = { min: box.min, max: box.max, c: box.getCenter(new THREE.Vector3()) }
      checked++
      if (!rule(b)) offenders.push(`${sid} [${region}] c=(${b.c.x.toFixed(0)},${b.c.y.toFixed(0)},${b.c.z.toFixed(0)}) box.y ${box.min.y.toFixed(0)}..${box.max.y.toFixed(0)} box.x ${box.min.x.toFixed(0)}..${box.max.x.toFixed(0)}`)
    }
    console.log(`[K] region-band placement: ${checked} structures checked; offenders: ${offenders.length}`)
    for (const o of offenders) console.log(`[K] OUT-OF-BAND ${o}`)
    expect(offenders).toEqual([])
  }, 300000)

  it('the atlas frame landmarks hold (the bands the placement audit reads)', async () => {
    const real = await loadRealBody(SYSTEMS)
    real.built.group.updateMatrixWorld(true)
    const boxOf = (sid: string): THREE.Box3 | null => {
      const box = new THREE.Box3()
      for (const p of real.built.parts) { if (p.sid === sid) box.expandByObject(p.mesh) }
      return box.isEmpty() ? null : box
    }
    const skin = boxOf('skin')
    const sternum = boxOf('sternum')
    const hips = boxOf('hip-bone')
    const frontal = boxOf('frontal')
    const tibia = boxOf('tibia')
    expect(skin).not.toBeNull()
    expect(sternum).not.toBeNull()
    expect(hips).not.toBeNull()
    expect(frontal).not.toBeNull()
    expect(tibia).not.toBeNull()
    // the frame reads: soles ~0, crown ~1650, head above 1500, chest 1160-1330,
    // pelvis 750-960, legs below — the whole body in one consistent space
    console.log(`[K-frame] skin y ${skin!.min.y.toFixed(0)}..${skin!.max.y.toFixed(0)} | sternum y ${sternum!.min.y.toFixed(0)}..${sternum!.max.y.toFixed(0)} | hips y ${hips!.min.y.toFixed(0)}..${hips!.max.y.toFixed(0)} | frontal y ${frontal!.min.y.toFixed(0)}..${frontal!.max.y.toFixed(0)} | tibia y ${tibia!.min.y.toFixed(0)}..${tibia!.max.y.toFixed(0)}`)
    expect(skin!.max.y).toBeGreaterThan(1550)
    expect(skin!.max.y).toBeLessThan(1750)
    expect(frontal!.min.y).toBeGreaterThan(1450)
    expect(sternum!.min.y).toBeGreaterThan(1100)
    expect(sternum!.max.y).toBeLessThan(1400)
    expect(hips!.min.y).toBeGreaterThan(650)
    expect(hips!.max.y).toBeLessThan(1050)
    expect(tibia!.min.y).toBeLessThan(50)
  }, 300000)
})
