import { describe, expect, it } from "vitest"
import * as THREE from "three"
import { readFileSync } from "node:fs"
import { isSystemId, SYSTEMS } from "@/lib/utils"
import { loadRealBody, loadModelManifest, type RealSystem } from "@/three/loaders/bodyparts"
import { PART_CHILDREN, PART_PARENTS } from "@/three/partGroups"
import { LAYER_BY_SID } from "@/three/layerMap"
import { TISSUE } from "@/three/materials"
import type { Part } from "@/three/toolkit"

/**
 * mesh-final-audit.spec.ts — audit L, the final mesh coordinate / connection
 * / placement net. The previous session's audits A–K measure the assembled
 * body against its skin envelope, its region bands and its hard anatomical
 * relations; this spec closes the gaps those audits leave open on the
 * registry itself and on every part's own transform:
 *
 *   L1. the manifest is numerically sound — no NaN / Infinity anywhere, every
 *       declared system is a real app system, every meta entry carries a
 *       finite integer layer of the five depth classes and a real tissue key,
 *       meta covers the real list exactly, and every declared layer agrees
 *       with the app's own layer taxonomy,
 *   L2. every loaded part sits on a sound transform — finite positions, strictly
 *       positive scales, Euler rotations inside [-2π, 2π], no non-finite world
 *       matrix element,
 *   L3. no two parts share one placement — two parts riding the SAME geometry
 *       object at EXACTLY the same world transform render as one coincident
 *       z-fighting surface wearing two names, which is a data bug (the
 *       pharynx once shipped as a byte-identical twin of the epiglottis),
 *   L4. the paired structures mirror across the midline — every structure the
 *       content marks `paired` must carry geometry balanced over x=0 within a
 *       clinical tolerance, so one limb of a pair can never silently vanish
 *       or slide to the wrong side,
 *   L5. the registry's connections resolve — every focus-proxy entry points
 *       at an existing part id, no chain cycles, no part proxies while it
 *       still owns geometry, and the auto-generated part-of table is
 *       two-way consistent with every id known to the content.
 *
 * Everything prints its measurements so a regression reads as a diff.
 */

/** Polyfill a minimal DOM (canvas 2D) for Node so the detailed eye assembly
 *  (whose painted iris texture needs a canvas) builds outside a browser —
 *  without it the whole nervous system silently fails to merge and its
 *  structures read as "missing". The stub never renders; three only stores
 *  the canvas reference on the texture. */
if (typeof (globalThis as { document?: unknown }).document === "undefined") {
  const ctxStub = new Proxy({}, {
    get: (_t, prop) => {
      if (prop === "createRadialGradient" || prop === "createLinearGradient") {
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
    createElement: (tag: string) => (tag === "canvas" ? canvasStub() : { style: {}, appendChild: () => {} }),
    createElementNS: () => canvasStub(),
    addEventListener: () => {},
  }
  ;(globalThis as { window?: unknown }).window = {
    requestAnimationFrame: (cb: () => void) => setTimeout(cb, 0),
    addEventListener: () => {},
    devicePixelRatio: 1,
  }
}

/** Polyfill ProgressEvent for Node because three.js FileLoader emits it on progress ticks. */
if (typeof (globalThis as { ProgressEvent?: unknown }).ProgressEvent === "undefined") {
  ;(globalThis as { ProgressEvent: unknown }).ProgressEvent = class extends Event {} as unknown as typeof ProgressEvent
}

/** Polyfill fetch for Node so GLTFLoader can read public/models from disk. */
const realFetch = globalThis.fetch
const OrigRequest = globalThis.Request
;(globalThis as { Request: typeof Request }).Request = class extends OrigRequest {
  constructor(url: string | URL | Request, init?: RequestInit) {
    const u = String(url)
    try { super(u, init) } catch { super(`http://localhost/${u.replace(/^\/+/, "")}`, init) }
  }
} as unknown as typeof Request
;(globalThis as { fetch: typeof fetch }).fetch = async (input: URL | RequestInfo, init?: RequestInit) => {
  const url = String(input instanceof OrigRequest ? input.url : input)
  if (url.startsWith("/") || url.includes("data/models.json") || url.includes("localhost/")) {
    const path = url.replace(/^https?:\/\/[^/]+\//, "").replace(/^\/+/, "").split("?")[0]
    try {
      const buf = readFileSync(path.startsWith("public/") ? path : `public/${path}`)
      return new Response(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { status: 200 })
    } catch { return new Response("not found", { status: 404 }) }
  }
  return realFetch(input, init)
}

/** Paired structures legitimately asymmetric BY ANATOMY (measured live): the
 *  merged coronary tree rides the heart's own left-skewed surface (the heart
 *  centre sits +17 mm into the patient-left half, apex pointing left, and the
 *  source mesh carries the left coronary territory — the LAD hugs the
 *  anterior interventricular groove just past the midline at x ≈ −14). The
 *  exemption is conditional: L4 re-verifies that the coronary box still rides
 *  the heart's own box, so the day it drifts OFF the heart the exemption
 *  itself fails the audit. */
const LATERALITY_EXEMPT = new Set(["coronary-arteries"])

/** The midline-mirror tolerance: a paired structure's left and right extents
 *  must balance within 25 mm and its centroid stay within 25 mm of the
 *  midline — everything measured rides under 19 mm (vas-deferens 18.5 mm,
 *  adrenals 13 mm, lungs 9 mm), so a failure reads as a whole limb missing
 *  or seated on the wrong side, not as fine anatomical asymmetry. */
const MIRROR_TOLERANCE = 25

/** The full eleven-system sweep, spread into a mutable array for the loader's signature. */
const ALL_SYSTEMS = [...SYSTEMS]

describe("mesh final audit — the registry and transform net (L)", () => {
  it("L1 — the manifest is numerically sound: finite fields, real systems, valid layers and tissues, meta covers real", async () => {
    // the raw text first: JSON.parse rejects NaN and Infinity outright, but a
    // hand-edit could smuggle them in as strings — the text scan closes that.
    const raw = readFileSync("public/data/models.json", "utf8")
    for (const token of ["NaN", "Infinity", "-Infinity"]) {
      expect(raw.includes(token), `models.json text carries the token ${token}`).toBe(false)
    }
    const manifest = await loadModelManifest()
    const systemKeys = Object.keys(manifest.systems)
    // every declared system is one of the app's eleven ids, and every one of
    // them is present — a typo'd or missing key would drop a whole system's
    // registry from the atlas.
    for (const key of systemKeys) {
      expect(isSystemId(key), `system key "${key}" is not an app system id`).toBe(true)
    }
    for (const sys of SYSTEMS) {
      expect(systemKeys.includes(sys), `system "${sys}" has no registry entry`).toBe(true)
    }
    // the anatomy content is the id universe: 706 structures across 11 files.
    const knownSids = new Set<string>()
    for (const sys of ALL_SYSTEMS) {
      const content = JSON.parse(readFileSync(`public/data/anatomy/${sys}.json`, "utf8")) as { structures: { id: string }[] }
      for (const s of content.structures) knownSids.add(s.id)
    }
    expect(knownSids.size).toBeGreaterThan(600)
    const ownerSystem = new Map<string, string>()
    let declared = 0
    const offenders: string[] = []
    for (const [system, entry] of Object.entries(manifest.systems)) {
      // duplicate declarations inside one system, or a sid claimed by two
      // systems, would double-register the part and split its ownership.
      const seen = new Set<string>()
      for (const sid of entry.real) {
        declared++
        if (seen.has(sid)) offenders.push(`${system}/${sid} declared twice in real`)
        seen.add(sid)
        if (ownerSystem.has(sid)) offenders.push(`${sid} claimed by ${ownerSystem.get(sid)} AND ${system}`)
        ownerSystem.set(sid, system)
        if (!knownSids.has(sid)) offenders.push(`${system}/${sid} is not a known structure id`)
      }
      // meta must cover real exactly — a real sid without meta renders
      // unpickable (toBuiltScene drops it), a meta sid without real is dead
      // data the loader silently ignores.
      const metaKeys = new Set(Object.keys(entry.meta))
      for (const sid of entry.real) {
        if (!metaKeys.has(sid)) offenders.push(`${system}/${sid} has real geometry but no meta entry`)
      }
      for (const sid of metaKeys) {
        if (!(entry.real as readonly string[]).includes(sid)) offenders.push(`${system}/${sid} has meta but is not in real`)
        const m = entry.meta[sid]
        // the only numeric field the registry carries: the depth class.
        if (typeof m.layer !== "number" || !Number.isFinite(m.layer) || !Number.isInteger(m.layer)) {
          offenders.push(`${system}/${sid} layer ${String(m.layer)} is not a finite integer`)
        } else if (m.layer < 0 || m.layer > 4) {
          offenders.push(`${system}/${sid} layer ${m.layer} outside the five depth classes 0..4`)
        }
        if (!(m.tissue in TISSUE)) offenders.push(`${system}/${sid} tissue "${m.tissue}" is not a TISSUE key`)
        // the registry's layer must agree with the app's own layer taxonomy —
        // a part two depths deep in one table and three in the other peels
        // at the wrong moment on the layer ladder.
        if (LAYER_BY_SID[sid] !== m.layer) {
          offenders.push(`${system}/${sid} layer ${m.layer} disagrees with layerMap ${LAYER_BY_SID[sid]}`)
        }
      }
    }
    console.log(`[L1] ${systemKeys.length} systems, ${declared} declared real parts, ${knownSids.size} known structure ids`)
    expect(offenders, offenders.join("; ")).toEqual([])
  }, 60000)

  it("L2 — every loaded part sits on a sound transform: finite positions, positive scales, rotations inside [-2π, 2π]", async () => {
    const real: RealSystem = await loadRealBody(ALL_SYSTEMS)
    real.built.group.updateMatrixWorld(true)
    const offenders: string[] = []
    const twoPi = Math.PI * 2
    let nodes = 0
    for (const p of real.built.parts) {
      // the part root AND every nested node carry transforms — a child with a
      // broken scale poisons the parent's world matrix just the same.
      p.mesh.updateWorldMatrix(true, true)
      p.mesh.traverse((o) => {
        const t = o as THREE.Object3D
        nodes++
        const values = [t.position.x, t.position.y, t.position.z, t.scale.x, t.scale.y, t.scale.z, t.rotation.x, t.rotation.y, t.rotation.z]
        if (!values.every(Number.isFinite)) {
          offenders.push(`${p.sid}: non-finite local transform`)
          return
        }
        if (t.scale.x <= 0 || t.scale.y <= 0 || t.scale.z <= 0) {
          offenders.push(`${p.sid}: scale (${t.scale.x},${t.scale.y},${t.scale.z}) is not strictly positive`)
        }
        for (const axis of [t.rotation.x, t.rotation.y, t.rotation.z]) {
          if (Math.abs(axis) > twoPi) offenders.push(`${p.sid}: rotation ${axis.toFixed(3)} outside [-2π, 2π]`)
        }
        for (const e of t.matrixWorld.elements) {
          if (!Number.isFinite(e)) offenders.push(`${p.sid}: non-finite world matrix element`)
        }
      })
    }
    console.log(`[L2] ${real.built.parts.length} parts / ${nodes} transforms checked`)
    expect(offenders, offenders.join("; ")).toEqual([])
  }, 300000)

  it("L3 — no two parts share one placement: identical geometry at an identical world transform is a duplicate, not anatomy", async () => {
    const real: RealSystem = await loadRealBody(ALL_SYSTEMS)
    real.built.group.updateMatrixWorld(true)
    // group the loaded parts by the geometry object they render — a shared
    // geometry uuid means byte-identical vertex data (the GLB loader dedupes
    // primitives that reference the same accessors, exactly the case the
    // pharynx/epiglottis twin shipped as).
    const byGeometry = new Map<string, Part[]>()
    for (const p of real.built.parts) {
      const mesh = p.mesh as THREE.Mesh
      if (!mesh.geometry) continue
      const key = mesh.geometry.uuid
      const arr = byGeometry.get(key) ?? []
      arr.push(p)
      byGeometry.set(key, arr)
    }
    const offenders: string[] = []
    for (const [key, parts] of byGeometry) {
      if (parts.length < 2) continue
      for (let i = 0; i < parts.length; i++) {
        for (let j = i + 1; j < parts.length; j++) {
          const a = (parts[i].mesh as THREE.Mesh).matrixWorld.elements
          const b = (parts[j].mesh as THREE.Mesh).matrixWorld.elements
          let same = true
          for (let k = 0; k < 16; k++) {
            if (Math.abs(a[k] - b[k]) > 1e-9) { same = false; break }
          }
          if (same) {
            // concentric shells (the eye's coats) share a centre but never a
            // geometry object; a shared object at a shared matrix is a twin.
            offenders.push(`${parts[i].sid} + ${parts[j].sid} ride one geometry (${key.slice(0, 8)}) at the same world transform`)
          }
        }
      }
    }
    console.log(`[L3] ${real.built.parts.length} parts over ${byGeometry.size} distinct geometries; duplicate placements: ${offenders.length}`)
    for (const o of offenders) console.log(`[L3] DUPLICATE ${o}`)
    expect(offenders).toEqual([])
  }, 300000)

  it("L4 — the paired structures mirror across the midline within tolerance", async () => {
    const real: RealSystem = await loadRealBody(ALL_SYSTEMS)
    real.built.group.updateMatrixWorld(true)
    // the content is the data that marks paired parts — `paired: true` on the
    // structure card (295 of the 706 structures carry it).
    const pairedSids = new Set<string>()
    for (const sys of ALL_SYSTEMS) {
      const content = JSON.parse(readFileSync(`public/data/anatomy/${sys}.json`, "utf8")) as { structures: { id: string; paired?: boolean }[] }
      for (const s of content.structures) {
        if (s.paired === true) pairedSids.add(s.id)
      }
    }
    const bySid = new Map<string, Part[]>()
    for (const p of real.built.parts) {
      const arr = bySid.get(p.sid) ?? []
      arr.push(p)
      bySid.set(p.sid, arr)
    }
    const offenders: string[] = []
    const rows: string[] = []
    let checked = 0
    for (const [sid, parts] of bySid) {
      if (!pairedSids.has(sid)) continue
      const box = new THREE.Box3()
      for (const p of parts) box.expandByObject(p.mesh)
      if (box.isEmpty()) continue
      checked++
      const center = box.getCenter(new THREE.Vector3())
      const extentAsymmetry = Math.abs(Math.abs(box.min.x) - Math.abs(box.max.x))
      const centerSkew = Math.abs(center.x)
      if (LATERALITY_EXEMPT.has(sid)) {
        rows.push(`[L4] ${sid}: EXEMPT (extAsym ${extentAsymmetry.toFixed(1)} mm, cSkew ${centerSkew.toFixed(1)} mm) — re-checking its host seat`)
        continue
      }
      if (extentAsymmetry > MIRROR_TOLERANCE) {
        offenders.push(`${sid}: extents x ${box.min.x.toFixed(0)}..${box.max.x.toFixed(0)} do not mirror (asymmetry ${extentAsymmetry.toFixed(1)} mm)`)
      }
      if (centerSkew > MIRROR_TOLERANCE) {
        offenders.push(`${sid}: centroid x ${center.x.toFixed(1)} mm skews off the midline`)
      }
    }
    console.log(`[L4] ${checked} paired structures carry geometry (tolerance ${MIRROR_TOLERANCE} mm); offenders: ${offenders.length}`)
    console.log(rows.join("\n"))
    expect(offenders, offenders.join("; ")).toEqual([])
    // the conditional exemption: the merged coronary tree is exempt from the
    // midline mirror because it rides the heart's own left-skewed surface —
    // verify that premise LIVE so the exemption can never mask a real drift.
    // (the heart box is the union of its four chamber meshes.)
    const heartBox = new THREE.Box3()
    for (const sid of ["left-ventricle", "right-ventricle", "left-atrium", "right-atrium"]) {
      for (const p of bySid.get(sid) ?? []) heartBox.expandByObject(p.mesh)
    }
    const coronaryBox = new THREE.Box3()
    for (const p of bySid.get("coronary-arteries") ?? []) coronaryBox.expandByObject(p.mesh)
    expect(heartBox.isEmpty(), "the heart chambers must carry geometry").toBe(false)
    expect(coronaryBox.isEmpty(), "the coronary tree must carry geometry").toBe(false)
    const slack = 12
    let rides = true
    for (let k = 0; k < 3; k++) {
      if (coronaryBox.min.getComponent(k) < heartBox.min.getComponent(k) - slack) rides = false
      if (coronaryBox.max.getComponent(k) > heartBox.max.getComponent(k) + slack) rides = false
    }
    console.log(`[L4] coronary box x ${coronaryBox.min.x.toFixed(0)}..${coronaryBox.max.x.toFixed(0)} vs heart x ${heartBox.min.x.toFixed(0)}..${heartBox.max.x.toFixed(0)} — rides the heart: ${rides}`)
    expect(rides, "the exempted coronary tree must still ride the heart's own box (±12 mm)").toBe(true)
  }, 300000)

  it("L5 — the registry's connections resolve: focus proxies point at existing parts, chains terminate, the part-of table is two-way consistent", async () => {
    const manifest = await loadModelManifest()
    // the anatomy content is again the id universe for orphan checks.
    const knownSids = new Set<string>()
    for (const sys of ALL_SYSTEMS) {
      const content = JSON.parse(readFileSync(`public/data/anatomy/${sys}.json`, "utf8")) as { structures: { id: string }[] }
      for (const s of content.structures) knownSids.add(s.id)
    }
    const offenders: string[] = []
    // the manifest's own connection field is focusProxy — a structure without
    // real geometry focuses its target's mesh. Every source and every target
    // must be a known part id, no entry may map onto itself, and no part may
    // proxy while it still owns real geometry (dead data the loader prunes).
    for (const [system, entry] of Object.entries(manifest.systems)) {
      for (const [from, to] of Object.entries(entry.focusProxy)) {
        if (!knownSids.has(from)) offenders.push(`${system}: proxy source "${from}" is not a known structure id`)
        if (!knownSids.has(to)) offenders.push(`${system}: proxy target "${to}" is not a known structure id`)
        if (from === to) offenders.push(`${system}: "${from}" proxies onto itself`)
        if ((entry.real as readonly string[]).includes(from)) {
          offenders.push(`${system}: "${from}" still owns real geometry but also carries a focus proxy`)
        }
      }
    }
    // the merged whole-body map: walk every chain to its end — a cycle would
    // spin the scene manager's resolver until its hop budget runs out and the
    // structure then focuses nothing.
    const merged: Record<string, string> = {}
    for (const entry of Object.values(manifest.systems)) {
      Object.assign(merged, entry.focusProxy)
    }
    for (const start of Object.keys(merged)) {
      const visited = new Set<string>([start])
      let cur = start
      for (let hop = 0; hop < 8; hop++) {
        const next = merged[cur]
        if (next == null) break
        if (visited.has(next)) {
          offenders.push(`proxy chain cycles: ${[...visited].join(" -> ")} -> ${next}`)
          break
        }
        visited.add(next)
        cur = next
      }
    }
    // the fixed duplicate reads as data: the pharynx no longer declares its
    // byte-identical twin of the epiglottis — it stays focusable through its
    // larynx proxy (the laryngopharynx wraps directly behind the larynx, the
    // same throat band the twin used to render in).
    const respiratory = manifest.systems["respiratory"]
    expect((respiratory.real as readonly string[]).includes("pharynx"), "the pharynx must not declare real geometry (it was a byte-identical twin of the epiglottis)").toBe(false)
    expect(respiratory.focusProxy["pharynx"], "the pharynx must resolve through its larynx proxy").toBe("larynx")
    expect((respiratory.real as readonly string[]).includes("larynx"), "the pharynx proxy target must itself carry real geometry").toBe(true)
    // the app's parent/child connection layer (auto-generated from the
    // content's partOf fields): both directions must agree and every id must
    // exist in the content — an orphan child would highlight nothing, an
    // orphan parent a family that cannot render.
    for (const [parent, kids] of Object.entries(PART_CHILDREN)) {
      if (!knownSids.has(parent)) offenders.push(`PART_CHILDREN parent "${parent}" is not a known structure id`)
      for (const kid of kids) {
        if (!knownSids.has(kid)) offenders.push(`PART_CHILDREN "${parent}" -> "${kid}" points at an unknown id`)
        if (PART_PARENTS[kid] !== parent) {
          offenders.push(`PART_CHILDREN "${parent}" -> "${kid}" but PART_PARENTS says "${PART_PARENTS[kid] ?? "(none)"}"`)
        }
      }
    }
    for (const [kid, parent] of Object.entries(PART_PARENTS)) {
      if (!knownSids.has(kid)) offenders.push(`PART_PARENTS child "${kid}" is not a known structure id`)
      if (!knownSids.has(parent)) offenders.push(`PART_PARENTS "${kid}" -> "${parent}" points at an unknown id`)
      if (!(PART_CHILDREN[parent] ?? []).includes(kid)) {
        offenders.push(`PART_PARENTS "${kid}" -> "${parent}" but PART_CHILDREN misses the back edge`)
      }
    }
    console.log(`[L5] ${Object.values(manifest.systems).reduce((n, e) => n + Object.keys(e.focusProxy).length, 0)} focus proxies, ${Object.keys(PART_CHILDREN).length} part-of parents, ${Object.keys(PART_PARENTS).length} part-of children`)
    expect(offenders, offenders.join("; ")).toEqual([])
  }, 60000)
})
