/**
 * collision.spec.ts — 3D-INT: the pure interpenetration detector (bounding-
 * sphere broadphase + oriented-AABB SAT narrowphase) over fabricated parts,
 * the part-of relation filter, and the SceneManager's collision report
 * surface through the headless harness (visible-parts sweep, sid filter,
 * hidden structures, the debug overlay's markers). Run:
 *   npx vitest run tests/collision.spec.ts
 */
import { describe, expect, it } from "vitest"
import * as THREE from "three"
// the harness import installs the window/document shims before anything else
import { MakeSceneManager } from "./helpers/sceneManagerHarness"
import {
  AreRelatedSids,
  DetectInterpenetrations,
  type PartLike,
} from "@/three/collision"
import { buildUrinary } from "@/three/builders/urinary"
import type { BuiltScene } from "@/three/builders/base"

/** One fabricated collidable structure: a box mesh positioned in world space. */
function boxPart(sid: string, x: number, y = 0, z = 0, size = 1): PartLike {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size))
  mesh.position.set(x, y, z)
  return { sid, mesh }
}

/* ——— the pure detector ——— */

describe("DetectInterpenetrations", () => {
  it("reports one hit with the minimal-axis depth and the centers' midpoint", () => {
    const a = boxPart("a", 0)
    const b = boxPart("b", 0.5)
    const hits = DetectInterpenetrations([a, b])
    expect(hits.length).toBe(1)
    expect(hits[0]!.aSid).toBe("a")
    expect(hits[0]!.bSid).toBe("b")
    // unit boxes half a unit apart along x overlap by exactly 0.5
    expect(hits[0]!.depth).toBeCloseTo(0.5, 5)
    // the debug overlay's marker spot: the midpoint of the collider centers
    expect(hits[0]!.point.x).toBeCloseTo(0.25, 5)
    expect(hits[0]!.point.y).toBeCloseTo(0, 5)
    expect(hits[0]!.point.z).toBeCloseTo(0, 5)
  })

  it("reports no hits for separated structures", () => {
    const hits = DetectInterpenetrations([boxPart("a", 0), boxPart("b", 5)])
    expect(hits).toEqual([])
  })

  it("hits nested / identical placements with the full box depth", () => {
    const hits = DetectInterpenetrations([boxPart("a", 0), boxPart("b", 0)])
    expect(hits.length).toBe(1)
    // coincident unit boxes overlap a whole box-width along every face axis
    expect(hits[0]!.depth).toBeCloseTo(1, 5)
    expect(hits[0]!.point.length()).toBeCloseTo(0, 5)
  })

  it("runs the oriented SAT on rotated boxes", () => {
    const a = boxPart("a", 0)
    const b = boxPart("b", 0.35)
    b.mesh.rotation.y = Math.PI / 4
    const hits = DetectInterpenetrations([a, b])
    expect(hits.length).toBe(1)
    expect(hits[0]!.depth).toBeGreaterThan(0)
    // far away, rotation or not, the SAT still separates honestly
    const far = boxPart("b", 5)
    far.mesh.rotation.y = Math.PI / 4
    expect(DetectInterpenetrations([a, far])).toEqual([])
  })

  it("handles spheres and group-rooted parts with nested child meshes", () => {
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8))
    sphere.position.set(0.3, 0, 0)
    const group = new THREE.Group()
    const child = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1))
    child.position.set(0.4, 0, 0)
    group.add(child)
    const hits = DetectInterpenetrations([{ sid: "s", mesh: sphere }, { sid: "g", mesh: group }])
    expect(hits.length).toBe(1)
    expect(hits[0]!.depth).toBeGreaterThan(0)
  })

  it("never collides invisible meshes or pathology-marked blobs", () => {
    const hidden = boxPart("hidden", 0)
    hidden.mesh.visible = false
    expect(DetectInterpenetrations([hidden, boxPart("b", 0)])).toEqual([])
    // lesions ride surfaces by design — a pathology-tagged child opts out
    const host = boxPart("host", 100)
    const blob = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8))
    blob.userData.pathology = "atheroma"
    blob.position.set(0, 0, 0)
    host.mesh.add(blob)
    expect(DetectInterpenetrations([host, boxPart("b", 0)])).toEqual([])
    // untagged, the same blob collides again
    blob.userData.pathology = null
    const hits = DetectInterpenetrations([host, boxPart("b", 0)])
    expect(hits.length).toBe(1)
  })

  it("caps the report at maxPairs", () => {
    // three coincident boxes make three colliding pairs
    const parts = [boxPart("a", 0), boxPart("b", 0), boxPart("c", 0)]
    expect(DetectInterpenetrations(parts, 200).length).toBe(3)
    expect(DetectInterpenetrations(parts, 2).length).toBe(2)
    expect(DetectInterpenetrations(parts, 1).length).toBe(1)
  })

  it("narrows the sweep to filterSids candidates — a lone candidate has no pairs", () => {
    const a = boxPart("a", 0)
    const b = boxPart("b", 0)
    const c = boxPart("c", 6)
    expect(DetectInterpenetrations([a, b, c], 200, { filterSids: new Set(["a", "b"]) }).length).toBe(1)
    expect(DetectInterpenetrations([a, b, c], 200, { filterSids: new Set(["a"]) })).toEqual([])
    expect(DetectInterpenetrations([a, b, c], 200, { filterSids: new Set(["a", "c"]) })).toEqual([])
  })

  it("skips part-of relatives when skipSameFamily is on, and same-sid pairs always", () => {
    // the heart and its own chamber interpenetrate by design — noise to the report
    const heart = boxPart("heart", 0)
    const ventricle = boxPart("left-ventricle", 0)
    expect(DetectInterpenetrations([heart, ventricle]).length).toBe(1)
    expect(DetectInterpenetrations([heart, ventricle], 200, { skipSameFamily: true })).toEqual([])
    // unrelated neighbors stay reportable under the same filter
    const kidney = boxPart("kidney", 0)
    const ureter = boxPart("ureter", 0)
    expect(DetectInterpenetrations([kidney, ureter], 200, { skipSameFamily: true }).length).toBe(1)
    // two parts registered under ONE sid never report against each other
    const sameA = boxPart("shared", 0)
    const sameB = boxPart("shared", 0)
    expect(DetectInterpenetrations([sameA, sameB])).toEqual([])
  })

  it("is deterministic across repeated passes (the per-geometry bounds cache)", () => {
    const parts = [boxPart("a", 0), boxPart("b", 0.5)]
    const first = DetectInterpenetrations(parts)
    const second = DetectInterpenetrations(parts)
    expect(second.length).toBe(first.length)
    expect(second[0]!.depth).toBeCloseTo(first[0]!.depth, 8)
    expect(second[0]!.point.distanceTo(first[0]!.point)).toBeCloseTo(0, 8)
  })
})

/* ——— the part-of relation ——— */

describe("AreRelatedSids", () => {
  it("relates a sid to itself, its parent/child and its part-of siblings", () => {
    expect(AreRelatedSids("heart", "heart")).toBe(true)
    expect(AreRelatedSids("heart", "left-ventricle")).toBe(true)
    expect(AreRelatedSids("left-ventricle", "heart")).toBe(true)
    // the manubrium and the xiphoid process share the sternum parent
    expect(AreRelatedSids("manubrium", "xiphoid-process")).toBe(true)
    // the eye's parts share the eye ancestor
    expect(AreRelatedSids("cornea", "retina")).toBe(true)
  })

  it("leaves unrelated structures alone", () => {
    expect(AreRelatedSids("kidney", "ureter")).toBe(false)
    expect(AreRelatedSids("kidney", "femur")).toBe(false)
    expect(AreRelatedSids("unknown-a", "unknown-b")).toBe(false)
  })
})

/* ——— the manager surface (the headless harness) ——— */

describe("SceneManager.getCollisionReport / setCollisionOverlay", () => {
  function setup(): { mgr: ReturnType<typeof MakeSceneManager>["mgr"]; built: BuiltScene } {
    const { mgr } = MakeSceneManager()
    const built = buildUrinary()
    mgr.setScene(built)
    return { mgr, built }
  }

  it("sweeps the visible parts and returns honest positive depths (kidney↔ureter weld)", () => {
    const { mgr } = setup()
    const hits = mgr.getCollisionReport()
    expect(hits.length).toBeGreaterThanOrEqual(1)
    expect(hits.length).toBeLessThanOrEqual(200)
    for (const hit of hits) {
      expect(hit.depth).toBeGreaterThan(0)
      expect(Number.isFinite(hit.point.x)).toBe(true)
    }
    // the procedural urinary scene welds each ureter head into its kidney
    expect(hits.some((h) => h.aSid === "kidney" && h.bSid === "ureter")).toBe(true)
    mgr.dispose()
  })

  it("finds a forced overlap — a part parked on another part's anchor", () => {
    const { mgr, built } = setup()
    const bladder = built.parts.find((p) => p.sid === "urinary-bladder")!
    const anchor = mgr.worldPositionOfSid("kidney")!
    bladder.mesh.position.set(anchor.x, anchor.y, anchor.z)
    bladder.mesh.updateMatrixWorld(true)
    const hits = mgr.getCollisionReport()
    const pair = hits.find((h) => (h.aSid === "urinary-bladder" && h.bSid === "kidney") || (h.aSid === "kidney" && h.bSid === "urinary-bladder"))
    expect(pair).toBeDefined()
    expect(pair!.depth).toBeGreaterThan(0)
    mgr.dispose()
  })

  it("keeps only hits involving the filtered sids, still tested against everything on stage", () => {
    const { mgr, built } = setup()
    const bladder = built.parts.find((p) => p.sid === "urinary-bladder")!
    const anchor = mgr.worldPositionOfSid("kidney")!
    bladder.mesh.position.set(anchor.x, anchor.y, anchor.z)
    bladder.mesh.updateMatrixWorld(true)
    const all = mgr.getCollisionReport()
    const filtered = mgr.getCollisionReport(["kidney"])
    expect(filtered.length).toBeLessThanOrEqual(all.length)
    for (const hit of filtered) {
      expect(hit.aSid === "kidney" || hit.bSid === "kidney").toBe(true)
    }
    // the bladder's own hit rides the kidney filter
    expect(filtered.some((h) => h.aSid === "urinary-bladder" || h.bSid === "urinary-bladder")).toBe(true)
    mgr.dispose()
  })

  it("drops hidden structures from the sweep and brings them back on clear", () => {
    const { mgr, built } = setup()
    const bladder = built.parts.find((p) => p.sid === "urinary-bladder")!
    const anchor = mgr.worldPositionOfSid("kidney")!
    bladder.mesh.position.set(anchor.x, anchor.y, anchor.z)
    bladder.mesh.updateMatrixWorld(true)
    const hitsWithBladder = mgr.getCollisionReport()
    expect(hitsWithBladder.some((h) => h.aSid === "urinary-bladder" || h.bSid === "urinary-bladder")).toBe(true)
    // the explorer's Hide action removes the structure from the stage — and the report
    mgr.setHiddenSids(new Set(["urinary-bladder"]))
    const hidden = mgr.getCollisionReport()
    expect(hidden.some((h) => h.aSid === "urinary-bladder" || h.bSid === "urinary-bladder")).toBe(false)
    // null clears the set and restores the full sweep
    mgr.setHiddenSids(null)
    expect(mgr.getCollisionReport().some((h) => h.aSid === "urinary-bladder" || h.bSid === "urinary-bladder")).toBe(true)
    mgr.dispose()
  })

  it("toggles the debug overlay — one marker mesh per hit on stage, none when off", () => {
    const { mgr, built } = setup()
    const scene = built.group.parent!
    const before = scene.children.length
    expect(mgr.isCollisionOverlay()).toBe(false)
    mgr.setCollisionOverlay(true)
    expect(mgr.isCollisionOverlay()).toBe(true)
    const hits = mgr.getCollisionReport()
    // the overlay draws exactly one marker per report hit (up to the 40 cap)
    expect(scene.children.length).toBe(before + Math.min(hits.length, 40))
    mgr.setCollisionOverlay(false)
    expect(mgr.isCollisionOverlay()).toBe(false)
    expect(scene.children.length).toBe(before)
    mgr.dispose()
  })
})
