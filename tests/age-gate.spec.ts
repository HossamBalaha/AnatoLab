import { describe, expect, it } from "vitest"
import * as THREE from "three"
import {
  ACCESS_MIN_AGE,
  AGE_SENSITIVE_DIAGRAMS,
  AGE_SENSITIVE_SIDS,
  SENSITIVE_MIN_AGE,
  ageAllowsAccess,
  ageAllowsSensitive,
  isAgeSensitiveDiagram,
  isAgeSensitiveSystem,
  labAllowedByAge,
  systemAllowedByAge,
} from "@/stores/ageGate"
import { buildMuscular } from "@/three/builders/muscular"
import { buildEndocrine } from "@/three/builders/endocrine"
import { dropAgeSensitiveSids } from "@/three/sensitiveFilter"

describe("the two-threshold age gate", () => {
  it("enforces the access threshold (13+ = the door)", () => {
    expect(ACCESS_MIN_AGE).toBe(13)
    expect(ageAllowsAccess(1)).toBe(false)
    expect(ageAllowsAccess(12)).toBe(false)
    expect(ageAllowsAccess(13)).toBe(true)
    expect(ageAllowsAccess(17)).toBe(true)
    expect(ageAllowsAccess(18)).toBe(true)
    expect(ageAllowsAccess(null)).toBe(false)
  })

  it("enforces the content threshold (18+ = the sensitive regions)", () => {
    expect(SENSITIVE_MIN_AGE).toBe(18)
    expect(ageAllowsSensitive(13)).toBe(false)
    expect(ageAllowsSensitive(17)).toBe(false)
    expect(ageAllowsSensitive(18)).toBe(true)
    expect(ageAllowsSensitive(null)).toBe(false)
  })

  it("gates the reproductive system and labs but nothing else", () => {
    expect(isAgeSensitiveSystem("reproductive")).toBe(true)
    expect(isAgeSensitiveSystem("skeletal")).toBe(false)
    expect(systemAllowedByAge("reproductive", 15)).toBe(false)
    expect(systemAllowedByAge("reproductive", 18)).toBe(true)
    expect(systemAllowedByAge("skeletal", 15)).toBe(true)
    expect(labAllowedByAge("ovarian-cycle", 15)).toBe(false)
    expect(labAllowedByAge("ovarian-cycle", 19)).toBe(true)
    expect(labAllowedByAge("cardiac-cycle", 15)).toBe(true)
  })

  it("gates the breast plate and the reproductive 2D diagrams", () => {
    expect(AGE_SENSITIVE_DIAGRAMS).toContain("breast")
    expect(isAgeSensitiveDiagram("breast")).toBe(true)
    expect(isAgeSensitiveDiagram("repro-female")).toBe(true)
    expect(isAgeSensitiveDiagram("repro-male")).toBe(true)
    expect(isAgeSensitiveDiagram("muscles-anterior")).toBe(false)
    expect(isAgeSensitiveDiagram(null)).toBe(false)
  })

  it("covers the sensitive structure ids", () => {
    for (const sid of ["testes", "ovaries", "uterus", "mammary-glands", "vulva", "prostate"]) {
      expect(AGE_SENSITIVE_SIDS).toContain(sid)
    }
  })
})

describe("the shared sensitive-scene filter", () => {
  it("drops the age-sensitive meshes from a built scene", () => {
    const built = buildMuscular()
    const gated = dropAgeSensitiveSids(built)
    for (const p of gated.parts) {
      expect(AGE_SENSITIVE_SIDS).not.toContain(p.sid)
    }
  })
})

describe("the rebuilt muscular model", () => {
  it("keeps every head muscle inside the head shell", () => {
    // the integumentary head blob's control hull (the shared landmark table)
    const headMin = new THREE.Vector3(-24, 391, -32)
    const headMax = new THREE.Vector3(24, 452, 32)
    const built = buildMuscular()
    built.group.updateMatrixWorld(true)
    const headSids = [
      "occipitofrontalis",
      "orbicularis-oculi",
      "orbicularis-oris",
      "buccinator",
      "masseter",
      "temporalis",
      "sternocleidomastoid",
    ]
    for (const sid of headSids) {
      const part = built.parts.find((p) => p.sid === sid)
      expect(part, `${sid} has a 3D part`).toBeTruthy()
      const box = new THREE.Box3().setFromObject(part!.mesh)
      expect(box.min.x, `${sid} stays inside the head hull (min.x)`).toBeGreaterThanOrEqual(headMin.x)
      expect(box.max.x, `${sid} stays inside the head hull (max.x)`).toBeLessThanOrEqual(headMax.x)
      expect(box.min.y, `${sid} stays inside the head hull (min.y)`).toBeGreaterThanOrEqual(headMin.y)
      expect(box.max.y, `${sid} stays inside the head hull (max.y)`).toBeLessThanOrEqual(headMax.y)
      expect(box.min.z, `${sid} stays inside the head hull (min.z)`).toBeGreaterThanOrEqual(headMin.z)
      expect(box.max.z, `${sid} stays inside the head hull (max.z)`).toBeLessThanOrEqual(headMax.z)
    }
  })

  it("runs the arm muscles vertically inside the arm column", () => {
    // the arm column hangs at |x| 38–54 from the acromion (±46, 388) to the
    // wrist (±44, 258) — the old biceps crossed the chest diagonally
    const built = buildMuscular()
    built.group.updateMatrixWorld(true)
    const biceps = built.parts.find((p) => p.sid === "biceps-brachii")
    expect(biceps).toBeTruthy()
    const box = new THREE.Box3().setFromObject(biceps!.mesh)
    expect(Math.min(Math.abs(box.min.x), Math.abs(box.max.x)), "the biceps stays in the lateral arm column").toBeGreaterThan(30)
    expect(box.max.y, "the biceps spans the upper arm vertically").toBeGreaterThan(360)
  })

  it("builds every gross muscle of the data with valid sids", () => {
    const built = buildMuscular()
    expect(built.parts.length).toBeGreaterThanOrEqual(56)
    expect(new Set(built.parts.map((p) => p.sid)).size).toBe(built.parts.length)
  })
})

describe("the corrected endocrine model", () => {
  it("builds the hypothalamo-hypophyseal axis and the corrected glands", () => {
    const built = buildEndocrine()
    const sids = new Set(built.parts.map((p) => p.sid))
    for (const sid of ["pituitary", "pineal-gland", "thyroid", "thyroid-isthmus", "parathyroid-glands", "adrenal-glands", "pancreatic-islets", "hypothalamic-nuclei", "infundibulum"]) {
      expect(sids.has(sid), `${sid} is modelled`).toBe(true)
    }
  })
})
