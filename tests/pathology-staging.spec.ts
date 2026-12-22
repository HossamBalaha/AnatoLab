/**
 * pathology-staging.spec.ts — PATHOLOGY-01/02: the staged disease overlays —
 * the pure severity profiles (atheroma plaque field, hypertrophy hold), and
 * the live manager through the headless harness: lesion counts/radius riding
 * the stage deterministically, never-pickable blobs, cleared state restoring
 * the captured resting scale and material. Run:
 *   npx vitest run tests/pathology-staging.spec.ts
 */
import { describe, expect, it } from "vitest"
import * as THREE from "three"
// the harness import installs the window/document shims before anything else
import { MakeSceneManager } from "./helpers/sceneManagerHarness"
import {
  AtheromaStageProfile,
  HypertrophyStageProfile,
  type SceneManager as SceneManagerType,
} from "@/three/scene/SceneManager"
import { buildCardiovascular } from "@/three/builders/cardiovascular"
import type { BuiltScene } from "@/three/builders/base"

/** Every lesion mesh under the staged atheroma field. */
function lesionBlobs(root: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = []
  root.traverse((child) => {
    if ((child.userData as Record<string, unknown>).pathology === "atheroma") out.push(child)
  })
  return out
}

/* ——— the pure atheroma severity profile ——— */

describe("AtheromaStageProfile (0..1, clamped)", () => {
  it("opens at the minimal-plaque stage and tops out at the mature profile", () => {
    expect(AtheromaStageProfile(0)).toEqual({ radiusScale: 0.35, opacity: 0.35, emissive: 0, countFactor: 0.6 })
    const top = AtheromaStageProfile(1)
    expect(top.radiusScale).toBeCloseTo(1.35, 10)
    expect(top.opacity).toBeCloseTo(1, 10)
    expect(top.emissive).toBeCloseTo(0.9, 10)
    expect(top.countFactor).toBeCloseTo(1.4, 10)
  })

  it("crosses the classic mid-stage exactly — the 2–3 plaques-per-wall reproduction", () => {
    expect(AtheromaStageProfile(0.5).countFactor).toBeCloseTo(1, 10)
    expect(AtheromaStageProfile(0.5).radiusScale).toBeCloseTo(0.85, 10)
    expect(AtheromaStageProfile(0.5).opacity).toBeCloseTo(0.675, 10)
  })

  it("keeps the lipid glow asleep below the mature-plaque band (0.66)", () => {
    expect(AtheromaStageProfile(0.5).emissive).toBe(0)
    expect(AtheromaStageProfile(0.66).emissive).toBeCloseTo(0, 10)
    expect(AtheromaStageProfile(0.67).emissive).toBeGreaterThan(0)
    expect(AtheromaStageProfile(1).emissive).toBeCloseTo(0.9, 10)
  })

  it("interpolates monotonically and clamps outside the bracket", () => {
    let last = AtheromaStageProfile(0)
    for (const stage of [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1]) {
      const profile = AtheromaStageProfile(stage)
      expect(profile.radiusScale).toBeGreaterThan(last.radiusScale)
      expect(profile.opacity).toBeGreaterThan(last.opacity)
      expect(profile.countFactor).toBeGreaterThan(last.countFactor)
      last = profile
    }
    expect(AtheromaStageProfile(2)).toEqual(AtheromaStageProfile(1))
    expect(AtheromaStageProfile(-3)).toEqual(AtheromaStageProfile(0))
    // fully determined by (kind, stage): the same stage answers identically
    expect(AtheromaStageProfile(0.37)).toEqual(AtheromaStageProfile(0.37))
  })
})

/* ——— the pure hypertrophy severity profile ——— */

describe("HypertrophyStageProfile (0..1, clamped)", () => {
  it("brackets the pressure-overload enlargement — ×1.0 at stage 0 to ×1.28 at stage 1", () => {
    expect(HypertrophyStageProfile(0)).toEqual({ ventricleScale: 1, wallTint: 0 })
    expect(HypertrophyStageProfile(1)).toEqual({ ventricleScale: 1.28, wallTint: 1 })
    expect(HypertrophyStageProfile(0.5).ventricleScale).toBeCloseTo(1.14, 10)
  })

  it("interpolates monotonically and clamps outside the bracket", () => {
    let last = HypertrophyStageProfile(0)
    for (const stage of [0.2, 0.4, 0.6, 0.8, 1]) {
      const profile = HypertrophyStageProfile(stage)
      expect(profile.ventricleScale).toBeGreaterThan(last.ventricleScale)
      expect(profile.wallTint).toBeGreaterThan(last.wallTint)
      last = profile
    }
    expect(HypertrophyStageProfile(5)).toEqual(HypertrophyStageProfile(1))
    expect(HypertrophyStageProfile(-1)).toEqual(HypertrophyStageProfile(0))
  })
})

/* ——— the live manager: the staged atheroma field ——— */

describe("SceneManager.setPathology — atheroma", () => {
  function setup(): { mgr: SceneManagerType; built: BuiltScene } {
    const { mgr } = MakeSceneManager()
    const built = buildCardiovascular()
    mgr.setScene(built)
    return { mgr, built }
  }

  it("seeds plaque blobs on the arterial walls at every stage, riding the stage's profile", () => {
    const { mgr, built } = setup()
    mgr.setPathology("atheroma", 0.2)
    expect(mgr.getPathology()).toBe("atheroma")
    expect(mgr.getPathologyStage()).toBeCloseTo(0.2, 5)
    const blobs = lesionBlobs(built.group)
    expect(blobs.length).toBeGreaterThan(0)
    // every blob rides a wall: its parent is a real mesh with geometry
    for (const blob of blobs) {
      expect(blob.parent).not.toBeNull()
      const wall = blob.parent as THREE.Mesh
      expect(wall.isMesh).toBe(true)
      expect((wall.geometry as THREE.BufferGeometry).getAttribute("position")).toBeDefined()
    }
    mgr.dispose()
  })

  it("densifies and matures the field as the stage rises — count and radius both grow", () => {
    const { mgr, built } = setup()
    mgr.setPathology("atheroma", 0.2)
    const lowCount = lesionBlobs(built.group).length
    const lowScale = lesionBlobs(built.group).reduce((a, b) => a + b.scale.x, 0) / lowCount
    mgr.setPathology("atheroma", 0.9)
    const highCount = lesionBlobs(built.group).length
    const highScale = lesionBlobs(built.group).reduce((a, b) => a + b.scale.x, 0) / highCount
    expect(highCount).toBeGreaterThan(lowCount)
    expect(highScale).toBeGreaterThan(lowScale)
    mgr.dispose()
  })

  it("regrows the SAME field for the same (kind, stage) — the seeded-RNG contract", () => {
    const { mgr, built } = setup()
    mgr.setPathology("atheroma", 0.6)
    const firstCount = lesionBlobs(built.group).length
    const firstScales = lesionBlobs(built.group).map((b) => b.scale.x)
    // a clear-and-restage reproduces the exact count and per-blob sizes
    mgr.setPathology(null)
    mgr.setPathology("atheroma", 0.6)
    const blobs = lesionBlobs(built.group)
    expect(blobs.length).toBe(firstCount)
    expect(blobs.map((b) => b.scale.x)).toEqual(firstScales)
    // and a SECOND manager over a fresh build answers identically
    const other = MakeSceneManager()
    const otherBuilt = buildCardiovascular()
    other.mgr.setScene(otherBuilt)
    other.mgr.setPathology("atheroma", 0.6)
    expect(lesionBlobs(otherBuilt.group).length).toBe(firstCount)
    other.mgr.dispose()
    mgr.dispose()
  })

  it("lesions never pick — their raycast is a no-op stub", () => {
    const { mgr, built } = setup()
    mgr.setPathology("atheroma", 0.4)
    const blob = lesionBlobs(built.group)[0] as THREE.Mesh
    const raycaster = new THREE.Raycaster()
    expect(() => blob.raycast(raycaster, [])).not.toThrow()
    mgr.dispose()
  })

  it("keeps the staged severity when the kind re-stages without a stage argument", () => {
    const { mgr, built } = setup()
    mgr.setPathology("atheroma", 0.9)
    mgr.setPathology(null)
    // clearing the state never resets the severity slider's position
    expect(mgr.getPathologyStage()).toBeCloseTo(0.9, 5)
    mgr.setPathology("atheroma")
    expect(mgr.getPathologyStage()).toBeCloseTo(0.9, 5)
    expect(lesionBlobs(built.group).length).toBeGreaterThan(0)
    mgr.dispose()
  })

  it("clears the field on null — no lesion survives, the stage read-backs keep", () => {
    const { mgr, built } = setup()
    mgr.setPathology("atheroma", 0.3)
    expect(lesionBlobs(built.group).length).toBeGreaterThan(0)
    mgr.setPathology(null)
    expect(mgr.getPathology()).toBeNull()
    expect(lesionBlobs(built.group)).toEqual([])
    mgr.dispose()
  })
})

/* ——— the live manager: the staged hypertrophy hold ——— */

describe("SceneManager.setPathology — hypertrophy", () => {
  function setup(): { mgr: SceneManagerType; built: BuiltScene } {
    const { mgr } = MakeSceneManager()
    const built = buildCardiovascular()
    mgr.setScene(built)
    return { mgr, built }
  }

  it("holds the left ventricle and septum at the staged scale", () => {
    const { mgr, built } = setup()
    const lv = built.parts.find((p) => p.sid === "left-ventricle")!
    const septum = built.parts.find((p) => p.sid === "interventricular-septum")!
    const lvBase = lv.mesh.scale.clone()
    const septumBase = septum.mesh.scale.clone()
    mgr.setPathology("hypertrophy", 0.5)
    expect(lv.mesh.scale.y).toBeCloseTo(lvBase.y * 1.14, 5)
    expect(septum.mesh.scale.y).toBeCloseTo(septumBase.y * 1.14, 5)
    mgr.setPathology("hypertrophy", 1)
    expect(lv.mesh.scale.y).toBeCloseTo(lvBase.y * 1.28, 5)
    // staging below the bracket clamps to the healthy wall
    mgr.setPathology("hypertrophy", -2)
    expect(lv.mesh.scale.y).toBeCloseTo(lvBase.y, 5)
    mgr.dispose()
  })

  it("restores the captured resting scale AND the authored material on clear", () => {
    const { mgr, built } = setup()
    const lv = built.parts.find((p) => p.sid === "left-ventricle")!
    const mesh = lv.mesh as THREE.Mesh
    const baseScale = mesh.scale.clone()
    const baseMat = mesh.material
    mgr.setPathology("hypertrophy", 0.7)
    expect(mesh.material).not.toBe(baseMat)
    mgr.setPathology(null)
    expect(mesh.scale.y).toBeCloseTo(baseScale.y, 6)
    expect(mesh.material).toBe(baseMat)
    mgr.dispose()
  })
})
