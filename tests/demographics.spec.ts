/**
 * demographics.spec.ts — DEMO-3D: the pediatric proportion spec table (the
 * authored illustrative numbers), the head-region classifier (the sid
 * vocabulary plus the part-of graph), and the live manager rescale through
 * the headless harness — the uniform body pass, the head-region pass about
 * the head anchor, and the verbatim restore on 'adult'. Run:
 *   npx vitest run tests/demographics.spec.ts
 */
import { describe, expect, it } from "vitest"
import * as THREE from "three"
// the harness import installs the window/document shims before anything else
import { MakeSceneManager } from "./helpers/sceneManagerHarness"
import { DemographicSpecOf, IsHeadRegionSid } from "@/three/demographics"
import { buildUrinary } from "@/three/builders/urinary"
import { buildSkeletal } from "@/three/builders/skeletal"
import type { BuiltScene } from "@/three/builders/base"

/* ——— the authored spec table ——— */

describe("DemographicSpecOf (the illustrative teaching proportions)", () => {
  it("stages the adult identity", () => {
    expect(DemographicSpecOf("adult")).toEqual({
      bodyScale: 1,
      headScale: 1,
      limbScale: 1,
      chestRatio: 1,
      fontanelle: false,
      label: "Adult proportions",
    })
  })

  it("stages the school-age child: ~72% stature, ~22% larger head, closed fontanelle", () => {
    const spec = DemographicSpecOf("child")
    expect(spec).toEqual({
      bodyScale: 0.72,
      headScale: 1.22,
      limbScale: 0.95,
      chestRatio: 0.92,
      fontanelle: false,
      label: "Child (~7 years) proportions",
    })
  })

  it("stages the infant: ~52% stature, ~60% larger head, open fontanelles", () => {
    const spec = DemographicSpecOf("infant")
    expect(spec).toEqual({
      bodyScale: 0.52,
      headScale: 1.6,
      limbScale: 0.85,
      chestRatio: 0.86,
      fontanelle: true,
      label: "Infant proportions",
    })
  })

  it("keeps every pediatric profile inside the sensible teaching bounds", () => {
    for (const profile of ["child", "infant"] as const) {
      const spec = DemographicSpecOf(profile)
      // the head never shrinks and never doubles; the body stays a plausible fraction
      expect(spec.bodyScale).toBeGreaterThan(0.3)
      expect(spec.bodyScale).toBeLessThan(1)
      expect(spec.headScale).toBeGreaterThan(1)
      expect(spec.headScale).toBeLessThan(2)
      // only the infant keeps the cranial fontanelles open
      expect(spec.fontanelle).toBe(profile === "infant")
    }
  })
})

/* ——— the head-region classifier ——— */

describe("IsHeadRegionSid", () => {
  it("matches the canonical head vocabulary by whole token", () => {
    for (const sid of ["skull", "cranium", "brain", "brainstem", "face", "mandible", "cerebellum", "cerebrum"]) {
      expect(IsHeadRegionSid(sid)).toBe(true)
    }
    // the closely-bound neighbors: nasal structures, glands, olfactory, pituitary
    for (const sid of ["nasal", "nose", "olfactory-bulb", "pituitary", "hypothalamus", "thalamus", "parotid"]) {
      expect(IsHeadRegionSid(sid)).toBe(true)
    }
  })

  it("carries the individual skull bones the real-mesh body and skeletal page ship", () => {
    for (const sid of ["frontal", "parietal", "temporal", "occipital", "zygomatic", "maxilla", "sphenoid", "ethmoid", "vomer", "palatine", "lacrimal", "hyoid"]) {
      expect(IsHeadRegionSid(sid)).toBe(true)
    }
  })

  it("resolves head structures through the part-of graph", () => {
    // the eye's own parts, the teeth's parts, the brain's lobes
    expect(IsHeadRegionSid("cornea")).toBe(true)
    expect(IsHeadRegionSid("tooth-enamel")).toBe(true)
    expect(IsHeadRegionSid("frontal-lobe")).toBe(true)
    expect(IsHeadRegionSid("medulla-oblongata")).toBe(true)
    expect(IsHeadRegionSid("parotid-duct")).toBe(true)
  })

  it("keeps look-alike substrings and body-region structures out", () => {
    // whole-token matching: 'surface' is not 'face', 'femoral' carries no head token
    expect(IsHeadRegionSid("body-surface")).toBe(false)
    expect(IsHeadRegionSid("femoral-artery")).toBe(false)
    // plain body structures and kidney parts
    expect(IsHeadRegionSid("femur")).toBe(false)
    expect(IsHeadRegionSid("kidney")).toBe(false)
    expect(IsHeadRegionSid("renal-cortex")).toBe(false)
    // the parietal token trap: the pleura and the gastric cells stay body-region
    expect(IsHeadRegionSid("parietal-pleura")).toBe(false)
    expect(IsHeadRegionSid("parietal-cells")).toBe(false)
  })
})

/* ——— the live manager rescale (the headless harness) ——— */

describe("SceneManager.setDemographicProfile", () => {
  function setupUrinary(): { mgr: ReturnType<typeof MakeSceneManager>["mgr"]; built: BuiltScene } {
    const { mgr } = MakeSceneManager()
    const built = buildUrinary()
    mgr.setScene(built)
    return { mgr, built }
  }

  it("rescales the body uniformly — anchors and part positions shrink by the body scale", () => {
    const { mgr, built } = setupUrinary()
    const adultAnchor = mgr.worldPositionOfSid("kidney")!
    const bladder = built.parts.find((p) => p.sid === "urinary-bladder")!
    const bladderHome = bladder.mesh.position.clone()
    mgr.setDemographicProfile("child")
    expect(mgr.getDemographicProfile()).toBe("child")
    // the kidney family anchor carries the whole ×0.72 pass
    const childAnchor = mgr.worldPositionOfSid("kidney")!
    expect(childAnchor.x).toBeCloseTo(adultAnchor.x * 0.72, 5)
    expect(childAnchor.y).toBeCloseTo(adultAnchor.y * 0.72, 5)
    expect(childAnchor.z).toBeCloseTo(adultAnchor.z * 0.72, 5)
    // part positions shrink about the group origin (the stature axis)
    expect(bladder.mesh.position.x).toBeCloseTo(bladderHome.x * 0.72, 5)
    expect(bladder.mesh.position.y).toBeCloseTo(bladderHome.y * 0.72, 5)
    expect(bladder.mesh.position.z).toBeCloseTo(bladderHome.z * 0.72, 5)
    mgr.dispose()
  })

  it("scales the head region extra about the head anchor", () => {
    const { mgr } = MakeSceneManager()
    const built = buildSkeletal()
    mgr.setScene(built)
    const frontal = built.parts.find((p) => p.sid === "frontal")!
    const parietal = built.parts.find((p) => p.sid === "parietal")!
    const femur = built.parts.find((p) => p.sid === "femur")!
    const baseFrontal = frontal.mesh.scale.clone()
    const baseParietal = parietal.mesh.scale.clone()
    const baseFemur = femur.mesh.scale.clone()
    mgr.setDemographicProfile("infant")
    // the infant pass: ×0.52 body, then the head parts ride ×1.6 on top
    const headFactor = 0.52 * 1.6
    expect(frontal.mesh.scale.x).toBeCloseTo(baseFrontal.x * headFactor, 5)
    expect(parietal.mesh.scale.x).toBeCloseTo(baseParietal.x * headFactor, 5)
    // the femur is body-region: only the uniform pass touches it
    expect(femur.mesh.scale.x).toBeCloseTo(baseFemur.x * 0.52, 5)
    mgr.dispose()
  })

  it("restores the authored atlas verbatim on 'adult' and is idempotent per profile", () => {
    const { mgr, built } = setupUrinary()
    const adultAnchor = mgr.worldPositionOfSid("kidney")!
    const bladder = built.parts.find((p) => p.sid === "urinary-bladder")!
    const bladderHome = bladder.mesh.position.clone()
    mgr.setDemographicProfile("infant")
    // staging the SAME profile again never double-applies (the early return)
    mgr.setDemographicProfile("infant")
    const infantAnchor = mgr.worldPositionOfSid("kidney")!
    expect(infantAnchor.y).toBeCloseTo(adultAnchor.y * 0.52, 5)
    // and the round-trip back to adult restores the authored transforms exactly
    mgr.setDemographicProfile("adult")
    expect(mgr.getDemographicProfile()).toBe("adult")
    expect(mgr.worldPositionOfSid("kidney")!.y).toBeCloseTo(adultAnchor.y, 5)
    expect(bladder.mesh.position.y).toBeCloseTo(bladderHome.y, 5)
    mgr.dispose()
  })

  it("re-applies the live profile when a fresh scene attaches (scene-swap contract)", () => {
    const { mgr } = MakeSceneManager()
    // stage the profile BEFORE the scene lands (the segmented control's flow)
    mgr.setDemographicProfile("child")
    const adultBuilt = buildUrinary()
    const adultCenter = new THREE.Box3()
      .setFromObject(adultBuilt.parts.find((p) => p.sid === "kidney")!.mesh)
      .getCenter(new THREE.Vector3())
    mgr.setScene(adultBuilt)
    // the incoming parts were built at adult authored scale — the profile
    // must already have shaped them on attach (never waiting for a re-set)
    const anchor = mgr.worldPositionOfSid("kidney")!
    expect(anchor.x).toBeCloseTo(adultCenter.x * 0.72, 5)
    expect(anchor.y).toBeCloseTo(adultCenter.y * 0.72, 5)
    expect(anchor.z).toBeCloseTo(adultCenter.z * 0.72, 5)
    mgr.dispose()
  })
})
