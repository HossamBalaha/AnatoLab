import { describe, it } from 'vitest'
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { loadRealBody, type RealSystem } from '@/three/loaders/bodyparts'
import type { Part } from '@/three/toolkit'

if (typeof (globalThis as { document?: unknown }).document === 'undefined') {
  const ctxStub = new Proxy({}, { get: (_t, prop) => (prop === 'createRadialGradient' || prop === 'createLinearGradient' ? () => ({ addColorStop: () => {} }) : () => {}), set: () => true })
  const canvasStub = () => ({ width: 0, height: 0, getContext: () => ctxStub, addEventListener: () => {} })
  ;(globalThis as { document?: unknown }).document = { createElement: (tag: string) => (tag === 'canvas' ? canvasStub() : { style: {}, appendChild: () => {} }), createElementNS: () => canvasStub(), addEventListener: () => {} }
  ;(globalThis as { window?: unknown }).window = { requestAnimationFrame: (cb: () => void) => setTimeout(cb, 0), addEventListener: () => {}, devicePixelRatio: 1 }
}
if (typeof (globalThis as { ProgressEvent?: unknown }).ProgressEvent === 'undefined') {
  ;(globalThis as { ProgressEvent: unknown }).ProgressEvent = class ProgressEvent extends Event {
    public readonly lengthComputable: boolean; public readonly loaded: number; public readonly total: number
    constructor(type: string, init: { lengthComputable?: boolean; loaded?: number; total?: number } = {}) { super(type); this.lengthComputable = Boolean(init.lengthComputable); this.loaded = init.loaded ?? 0; this.total = init.total ?? 0 }
  }
}
const realFetch = globalThis.fetch
const OrigRequest = globalThis.Request
;(globalThis as { Request: typeof Request }).Request = class extends OrigRequest {
  constructor(url: string | URL | Request, init?: RequestInit) { const u = String(url); try { super(u, init) } catch { super(`http://localhost/${u.replace(/^\/+/, '')}`, init) } }
}
;(globalThis as { fetch: typeof fetch }).fetch = async (input: URL | RequestInfo, init?: RequestInit) => {
  const url = String(input instanceof OrigRequest ? input.url : input)
  if (url.startsWith('/') || url.includes('data/models.json') || url.includes('localhost/')) {
    const path = url.replace(/^https?:\/\/[^/]+\//, '').replace(/^\/+/, ''); const clean = path.split('?')[0]
    try { const buf = readFileSync(clean.startsWith('public/') ? clean : `public/${clean}`); return new Response(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { status: 200, headers: { 'content-type': 'application/octet-stream' } }) } catch { return new Response('not found', { status: 404 }) }
  }
  return realFetch(input, init)
}
const SYSTEMS = ['cardiovascular', 'digestive', 'endocrine', 'integumentary', 'lymphatic', 'muscular', 'nervous', 'reproductive', 'respiratory', 'skeletal', 'urinary']

function worldVerts(mesh: THREE.Object3D): number[] {
  mesh.updateWorldMatrix(true, true)
  const out: number[] = []
  mesh.traverse((c) => {
    const m = c as THREE.Mesh
    if (!m.isMesh) return
    const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
    if (!pos) return
    const e = m.matrixWorld.elements
    for (let i = 0; i < pos.count; i++) {
      out.push(
        e[0] * pos.getX(i) + e[4] * pos.getY(i) + e[8] * pos.getZ(i) + e[12],
        e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13],
        e[2] * pos.getX(i) + e[6] * pos.getY(i) + e[10] * pos.getZ(i) + e[14],
      )
    }
  })
  return out
}

describe('connection + seat measurement', () => {
  it('measures the real-frame anchors and the vessel connection gaps', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    real.built.group.updateMatrixWorld(true)
    const bySid = new Map<string, Part[]>()
    for (const p of real.built.parts) { const arr = bySid.get(p.sid) ?? []; arr.push(p); bySid.set(p.sid, arr) }
    const partsOf = (sid: string) => bySid.get(sid) ?? []
    const boxOf = (sid: string) => {
      const box = new THREE.Box3()
      for (const p of partsOf(sid)) box.expandByObject(p.mesh)
      return box
    }
    // nearest-vertex distance between two sids
    const nearest = (a: string, b: string): number => {
      const A = partsOf(a).flatMap((p) => worldVerts(p.mesh))
      const B = partsOf(b).flatMap((p) => worldVerts(p.mesh))
      if (A.length === 0 || B.length === 0) return NaN
      // build a coarse grid over B for speed
      const cell = 12
      const grid = new Map<string, number[]>()
      for (let i = 0; i < B.length / 3; i++) {
        const k = `${Math.floor(B[i * 3] / cell)},${Math.floor(B[i * 3 + 1] / cell)},${Math.floor(B[i * 3 + 2] / cell)}`
        const arr = grid.get(k) ?? []
        arr.push(i)
        grid.set(k, arr)
      }
      let best = Infinity
      for (let i = 0; i < A.length / 3; i++) {
        const gx = Math.floor(A[i * 3] / cell), gy = Math.floor(A[i * 3 + 1] / cell), gz = Math.floor(A[i * 3 + 2] / cell)
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
          const arr = grid.get(`${gx + dx},${gy + dy},${gz + dz}`)
          if (!arr) continue
          for (const j of arr) {
            const d = Math.hypot(A[i * 3] - B[j * 3], A[i * 3 + 1] - B[j * 3 + 1], A[i * 3 + 2] - B[j * 3 + 2])
            if (d < best) best = d
          }
        }
      }
      return best
    }
    const fmt = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : 'n/a')
    // ——— vessel connection gaps ———
    for (const [a, b] of [
      ['aorta', 'femoral-artery'],
      ['subclavian-artery', 'brachial-artery'],
      ['brachial-artery', 'radial-artery'],
      ['brachial-artery', 'ulnar-artery'],
      ['femoral-artery', 'tibial-artery'],
      ['aorta', 'renal-artery'],
      ['renal-artery', 'kidney'],
      ['renal-vein', 'inferior-vena-cava'],
      ['internal-jugular-vein', 'subclavian-vein'],
      ['subclavian-vein', 'brachial-artery'],
      ['superior-vena-cava', 'internal-jugular-vein'],
      ['common-carotid-artery', 'aorta'],
      ['internal-jugular-vein', 'common-carotid-artery'],
      ['trachea', 'bronchi'],
      ['bronchi', 'lungs'],
      ['esophagus', 'stomach'],
      ['stomach', 'duodenum'],
      ['duodenum', 'small-intestine'],
      ['small-intestine', 'large-intestine'],
      ['ureter', 'kidney'],
      ['ureter', 'urinary-bladder'],
      ['urinary-bladder', 'urethra'],
      ['urethra', 'prostate'],
      ['testes', 'epididymis'],
      ['epididymis', 'vas-deferens'],
      ['vas-deferens', 'seminal-vesicles'],
      ['seminal-vesicles', 'prostate'],
      ['bile-duct', 'gallbladder'],
      ['bile-duct', 'duodenum'],
      ['hepatic-portal-vein', 'liver'],
      ['great-saphenous-vein', 'femoral-vein'],
      ['pulmonary-trunk', 'lungs'],
      ['pulmonary-trunk', 'right-ventricle'],
      ['aorta', 'left-ventricle'],
      ['inferior-vena-cava', 'right-atrium'],
      ['superior-vena-cava', 'right-atrium'],
      ['lymphatic-thoracic', 'internal-jugular-vein'],
      // ——— the new bridge chain pairs (the circuit pass) ———
      ['aorta', 'common-iliac-artery'],
      ['common-iliac-artery', 'external-iliac-artery'],
      ['external-iliac-artery', 'femoral-artery'],
      ['subclavian-artery', 'axillary-artery'],
      ['axillary-artery', 'brachial-artery'],
      ['femoral-artery', 'popliteal-artery'],
      ['popliteal-artery', 'tibial-artery'],
      ['internal-jugular-vein', 'brachiocephalic-veins'],
      ['subclavian-vein', 'brachiocephalic-veins'],
      ['brachiocephalic-veins', 'superior-vena-cava'],
      ['azygos-vein', 'superior-vena-cava'],
      ['common-carotid-artery', 'superior-thyroid-arteries'],
      ['superior-thyroid-arteries', 'thyroid'],
      ['subclavian-artery', 'inferior-thyroid-arteries'],
      ['inferior-thyroid-arteries', 'thyroid'],
      ['thoracic-duct', 'cisterna-chyli'],
      ['cisterna-chyli', 'aorta'],
      ['thoracic-duct', 'azygos-vein'],
      ['pituitary', 'infundibulum'],
      ['infundibulum', 'hypothalamic-nuclei'],
      ['lymph-nodes', 'internal-jugular-vein'],
      ['lymph-nodes', 'femoral-vein'],
      ['sympathetic-chain', 'thoracic-vertebrae'],
      ['sympathetic-chain', 'spinal-cord'],
    ] as [string, string][]) {
      console.log(`GAP ${a} <-> ${b}: nearest ${fmt(nearest(a, b))} mm`)
    }
    // ——— the neck + duct seat anchors ———
    const trachea = boxOf('trachea')
    console.log(`trachea box: ${trachea.min.x.toFixed(0)},${trachea.min.y.toFixed(0)},${trachea.min.z.toFixed(0)} .. ${trachea.max.x.toFixed(0)},${trachea.max.y.toFixed(0)},${trachea.max.z.toFixed(0)}`)
    const cricoid = boxOf('cricoid-cartilage')
    console.log(`cricoid box: ${cricoid.min.x.toFixed(0)},${cricoid.min.y.toFixed(0)},${cricoid.min.z.toFixed(0)} .. ${cricoid.max.x.toFixed(0)},${cricoid.max.y.toFixed(0)},${cricoid.max.z.toFixed(0)}`)
    const cart = boxOf('thyroid-cartilage')
    console.log(`thyroid cartilage box: ${cart.min.x.toFixed(0)},${cart.min.y.toFixed(0)},${cart.min.z.toFixed(0)} .. ${cart.max.x.toFixed(0)},${cart.max.y.toFixed(0)},${cart.max.z.toFixed(0)}`)
    const pharynx = boxOf('pharynx')
    console.log(`pharynx box: ${pharynx.min.x.toFixed(0)},${pharynx.min.y.toFixed(0)},${pharynx.min.z.toFixed(0)} .. ${pharynx.max.x.toFixed(0)},${pharynx.max.y.toFixed(0)},${pharynx.max.z.toFixed(0)}`)
    const tongue = boxOf('tongue')
    console.log(`tongue box: ${tongue.min.x.toFixed(0)},${tongue.min.y.toFixed(0)},${tongue.min.z.toFixed(0)} .. ${tongue.max.x.toFixed(0)},${tongue.max.y.toFixed(0)},${tongue.max.z.toFixed(0)}`)
    const pan = boxOf('pancreas')
    console.log(`pancreas box: ${pan.min.x.toFixed(0)},${pan.min.y.toFixed(0)},${pan.min.z.toFixed(0)} .. ${pan.max.x.toFixed(0)},${pan.max.y.toFixed(0)},${pan.max.z.toFixed(0)}`)
    const ijv = partsOf('internal-jugular-vein').flatMap((p) => worldVerts(p.mesh))
    // left IJV (x > 0) top-most cluster
    const leftIjv = ijv.filter((_, i) => (i % 3 === 0) && ijv[i] > 0)
    console.log(`left IJV x range: ${Math.min(...leftIjv).toFixed(0)}..${Math.max(...leftIjv).toFixed(0)}`)
    const scv = partsOf('subclavian-vein').flatMap((p) => worldVerts(p.mesh))
    const leftScvX = scv.filter((v, i) => i % 3 === 0 && v > 0)
    console.log(`left subclavian vein x range: ${Math.min(...leftScvX).toFixed(0)}..${Math.max(...leftScvX).toFixed(0)}`)
    const aortaB = boxOf('aorta')
    console.log(`aorta box: ${aortaB.min.x.toFixed(0)},${aortaB.min.y.toFixed(0)},${aortaB.min.z.toFixed(0)} .. ${aortaB.max.x.toFixed(0)},${aortaB.max.y.toFixed(0)},${aortaB.max.z.toFixed(0)}`)
    const femA = boxOf('femoral-artery')
    console.log(`femoral-artery box: ${femA.min.x.toFixed(0)},${femA.min.y.toFixed(0)},${femA.min.z.toFixed(0)} .. ${femA.max.x.toFixed(0)},${femA.max.y.toFixed(0)},${femA.max.z.toFixed(0)}`)
    const subA = boxOf('subclavian-artery')
    console.log(`subclavian-artery box: ${subA.min.x.toFixed(0)},${subA.min.y.toFixed(0)},${subA.min.z.toFixed(0)} .. ${subA.max.x.toFixed(0)},${subA.max.y.toFixed(0)},${subA.max.z.toFixed(0)}`)
    const braA = boxOf('brachial-artery')
    console.log(`brachial-artery box: ${braA.min.x.toFixed(0)},${braA.min.y.toFixed(0)},${braA.min.z.toFixed(0)} .. ${braA.max.x.toFixed(0)},${braA.max.y.toFixed(0)},${braA.max.z.toFixed(0)}`)

    // ——— the seated-supplement authoring anchors (the 2026-12 circuit pass) ———
    // every box the new REAL_SEATS entries must be measured against: the
    // venous junctions, the knee/pellic anchors, the pituitary seat, the
    // vertebrae the sympathetic trunk rides, and the per-side slice extents
    // where the new vessels must dock.
    const vertsOf = (sid: string) => partsOf(sid).flatMap((p) => worldVerts(p.mesh))
    const printBox = (label: string, sid: string) => {
      const b = boxOf(sid)
      console.log(
        `${label} box: ${b.min.x.toFixed(0)},${b.min.y.toFixed(0)},${b.min.z.toFixed(0)} .. ${b.max.x.toFixed(0)},${b.max.y.toFixed(0)},${b.max.z.toFixed(0)}`,
      )
    }
    for (const sid of [
      'tibial-artery', 'superior-vena-cava', 'internal-jugular-vein', 'subclavian-vein',
      'common-carotid-artery', 'pituitary', 'spinal-cord', 'thoracic-vertebrae',
      'cervical-vertebrae', 'lumbar-vertebrae', 'femoral-vein', 'trachea', 'larynx',
    ]) printBox(`[${sid}]`, sid)
    // per-side vertical-band slices: the docking extents of the vessel ends.
    const slice = (sid: string, lo: number, hi: number, side: 1 | -1) => {
      const v = vertsOf(sid)
      let n = 0
      let xMin = Infinity
      let xMax = -Infinity
      let yMin = Infinity
      let yMax = -Infinity
      let zMin = Infinity
      let zMax = -Infinity
      for (let i = 0; i < v.length / 3; i++) {
        if (v[i * 3] * side < 5) continue
        const y = v[i * 3 + 1]
        if (y < lo || y > hi) continue
        n++
        xMin = Math.min(xMin, v[i * 3]); xMax = Math.max(xMax, v[i * 3])
        yMin = Math.min(yMin, y); yMax = Math.max(yMax, y)
        zMin = Math.min(zMin, v[i * 3 + 2]); zMax = Math.max(zMax, v[i * 3 + 2])
      }
      const tag = side === 1 ? 'LEFT' : 'RIGHT'
      console.log(`slice ${sid} ${tag} y ${lo}..${hi}: n=${n} x ${Number.isFinite(xMin) ? xMin.toFixed(0) : '-'}..${Number.isFinite(xMax) ? xMax.toFixed(0) : '-'} y ${Number.isFinite(yMin) ? yMin.toFixed(0) : '-'}..${Number.isFinite(yMax) ? yMax.toFixed(0) : '-'} z ${Number.isFinite(zMin) ? zMin.toFixed(0) : '-'}..${Number.isFinite(zMax) ? zMax.toFixed(0) : '-'}`)
    }
    // the aortic bifurcation band (bottom of the real aorta)
    slice('aorta', 940, 990, 1)
    slice('aorta', 940, 990, -1)
    // the femoral artery's groin origin band
    slice('femoral-artery', 800, 860, 1)
    slice('femoral-artery', 800, 860, -1)
    // the tibial artery's knee-side origin band
    slice('tibial-artery', 240, 330, 1)
    slice('tibial-artery', 240, 330, -1)
    // the femoral artery's distal end band (adductor hiatus)
    slice('femoral-artery', 440, 520, 1)
    slice('femoral-artery', 440, 520, -1)
    // the subclavian artery's lateral end band
    slice('subclavian-artery', 1300, 1330, 1)
    slice('subclavian-artery', 1300, 1330, -1)
    // the brachial artery's shoulder-side origin band
    slice('brachial-artery', 1240, 1285, 1)
    slice('brachial-artery', 1240, 1285, -1)
    // the IJV's sternal-end band
    slice('internal-jugular-vein', 1290, 1340, 1)
    slice('internal-jugular-vein', 1290, 1340, -1)
    // the subclavian vein's medial end band
    slice('subclavian-vein', 1290, 1340, 1)
    slice('subclavian-vein', 1290, 1340, -1)
    // the SVC's top band (the brachiocephalic confluence)
    slice('superior-vena-cava', 1330, 1400, 1)
    slice('superior-vena-cava', 1330, 1400, -1)
    // the carotid bifurcation band (the thyroid arteries' origin)
    slice('common-carotid-artery', 1390, 1440, 1)
    slice('common-carotid-artery', 1390, 1440, -1)
    // the pituitary seat band (the hypothalamic mini-assembly above it)
    printBox('[pituitary-precise]', 'pituitary')
    // the vertebral body band the sympathetic trunk rides beside
    slice('thoracic-vertebrae', 900, 1400, 1)
    slice('thoracic-vertebrae', 900, 1400, -1)
    // the groin band for the inguinal node stations
    slice('femoral-vein', 770, 850, 1)
    slice('femoral-vein', 770, 850, -1)
    // ——— the exact docking pairs for the new bridge vessels ———
    // the nearest-vertex PAIR between two sids (the endpoints the new tubes
    // must visually weld to), plus the x-band slice for the subclavian's
    // lateral end and the carotid's upper reach (the thyroid arteries).
    const nearestPair = (a: string, b: string) => {
      const A = vertsOf(a)
      const B = vertsOf(b)
      if (A.length === 0 || B.length === 0) return
      let best = Infinity
      let pa = [0, 0, 0]
      let pb = [0, 0, 0]
      for (let i = 0; i < A.length / 3; i++) {
        for (let j = 0; j < B.length / 3; j++) {
          const d = Math.hypot(A[i * 3] - B[j * 3], A[i * 3 + 1] - B[j * 3 + 1], A[i * 3 + 2] - B[j * 3 + 2])
          if (d < best) {
            best = d
            pa = [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]]
            pb = [B[j * 3], B[j * 3 + 1], B[j * 3 + 2]]
          }
        }
      }
      console.log(`pair ${a} <-> ${b}: d=${best.toFixed(1)} at A(${pa.map((n) => n.toFixed(0)).join(',')}) B(${pb.map((n) => n.toFixed(0)).join(',')})`)
    }
    nearestPair('subclavian-artery', 'brachial-artery')
    nearestPair('aorta', 'femoral-artery')
    nearestPair('femoral-artery', 'tibial-artery')
    nearestPair('superior-vena-cava', 'internal-jugular-vein')
    nearestPair('superior-vena-cava', 'subclavian-vein')
    nearestPair('common-carotid-artery', 'trachea')
    // the subclavian's lateral end band (x > 60 per side)
    const sliceX = (sid: string, xBand: (x: number) => boolean) => {
      const v = vertsOf(sid)
      let n = 0
      let xMin = Infinity
      let xMax = -Infinity
      let yMin = Infinity
      let yMax = -Infinity
      let zMin = Infinity
      let zMax = -Infinity
      for (let i = 0; i < v.length / 3; i++) {
        if (!xBand(v[i * 3])) continue
        n++
        xMin = Math.min(xMin, v[i * 3]); xMax = Math.max(xMax, v[i * 3])
        yMin = Math.min(yMin, v[i * 3 + 1]); yMax = Math.max(yMax, v[i * 3 + 1])
        zMin = Math.min(zMin, v[i * 3 + 2]); zMax = Math.max(zMax, v[i * 3 + 2])
      }
      console.log(`sliceX ${sid} n=${n} x ${xMin.toFixed(0)}..${xMax.toFixed(0)} y ${yMin.toFixed(0)}..${yMax.toFixed(0)} z ${zMin.toFixed(0)}..${zMax.toFixed(0)}`)
    }
    sliceX('subclavian-artery', (x) => x > 60)
    sliceX('subclavian-artery', (x) => x < -60)
    sliceX('common-carotid-artery', (x) => x > 0)
    sliceX('common-carotid-artery', (x) => x < 0)
  }, 600000)
})
