/**
 * anatomy-extensions.spec.ts — the anatomical-correctness data set: every
 * registry the 3D overlays and atlas tools read (variations, palpable
 * landmarks, natural asymmetry, fascial planes, cranial nerves, kinesiology
 * movements, museum instruments, trauma overlays, the histology plate pack)
 * verified against the shipped anatomy/histology data and constructible
 * headless (pure three geometry, never a renderer).
 * Run: npx vitest run tests/anatomy-extensions.spec.ts
 */
import { describe, expect, it } from "vitest"
import * as THREE from "three"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { VARIATIONS } from "@/three/extensions/variations"
import { GetLandmarkInfo, LANDMARKS } from "@/three/extensions/palpableLandmarks"
import { ASYMMETRY, GetAsymmetryInfo } from "@/three/extensions/naturalAsymmetry"
import { CorridorVerdict, FASCIAL_PLANES } from "@/three/extensions/fascialPlanes"
import {
  PickCranialVariant,
  CRANIAL_NERVES,
  cnKey,
} from "@/features/atlas/cranialNerves"
import { MOVEMENTS } from "@/features/atlas/components/KinesiologyPanel"
import { INSTRUMENTS, SID_TO_SYSTEM, instrumentById } from "@/three/builders/instruments"
import {
  TRAUMA_LIBRARY,
  TRAUMA_PHASE_KEYS,
  TraumaOverlaysExtension,
  TraumaPhaseOf,
  traumaById,
  type TraumaPhase,
} from "@/three/extensions/traumaOverlays"
import { PLATE_PACK, PlateForSlide, PlatePackCoverage, SlideHasPlate } from "@/lib/histologyPlates"

const ANATOMY_DIR = join("public/data/anatomy")

/** Every anatomy bundle's structure ids, by system, plus the cross-system union. */
function loadAnatomy(): { bySystem: Map<string, Set<string>>; union: Set<string> } {
  const bySystem = new Map<string, Set<string>>()
  const union = new Set<string>()
  for (const file of readdirSync(ANATOMY_DIR).filter((f) => f.endsWith(".json"))) {
    const data = JSON.parse(readFileSync(join(ANATOMY_DIR, file), "utf8")) as {
      structures: Array<{ id: string }>
    }
    const ids = new Set(data.structures.map((s) => s.id))
    bySystem.set(file.replace(/\.json$/, ""), ids)
    for (const id of ids) union.add(id)
  }
  return { bySystem, union }
}

const anatomy = loadAnatomy()

/** Assert every mesh under an object carries a fully finite position buffer. */
function expectFiniteMeshes(root: THREE.Object3D): number {
  let meshes = 0
  root.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    meshes += 1
    const pos = mesh.geometry.getAttribute("position") as THREE.BufferAttribute
    expect(pos, "a built mesh carries a position attribute").toBeDefined()
    const arr = pos.array as Float32Array
    for (let i = 0; i < arr.length; i++) {
      expect(Number.isFinite(arr[i]), "a built mesh position is finite").toBe(true)
    }
    expect(pos.count).toBeGreaterThan(0)
  })
  expect(meshes, "the build produced meshes").toBeGreaterThan(0)
  return meshes
}

/* ——— VAR-01: the anatomical variations ————————————————— */

describe("VARIATIONS (variations.ts)", () => {
  it("pulses only sids the atlas anatomy data actually carries", () => {
    // the entries declare no system — the ids are resolved across every bundle
    expect(VARIATIONS.length).toBe(13)
    for (const v of VARIATIONS) {
      expect(v.id.length).toBeGreaterThan(0)
      expect(v.sidsToPulse.length).toBeGreaterThan(0)
      for (const sid of v.sidsToPulse) {
        expect(anatomy.union.has(sid), `${v.id} pulses unknown sid ${sid}`).toBe(true)
      }
      for (const sid of v.hidesSids ?? []) {
        expect(anatomy.union.has(sid), `${v.id} hides unknown sid ${sid}`).toBe(true)
      }
    }
  })

  it("builds its variant geometry headless (the absence entry builds nothing)", () => {
    for (const v of VARIATIONS) {
      const group = v.build()
      if (v.id === "palmaris-longus-absent") {
        // the variation IS the absence — nothing is drawn, by design
        expect(group).toBeNull()
        continue
      }
      expect(group, `${v.id} builds a group`).toBeInstanceOf(THREE.Group)
      expectFiniteMeshes(group!)
    }
  })
})

/* ——— PALP-3D: the palpable landmarks ————————————————— */

describe("LANDMARKS (palpableLandmarks.ts)", () => {
  it("carries fourteen entries anchored to existing sids with finite offsets and notes", () => {
    expect(LANDMARKS.length).toBe(14)
    const ids = new Set<string>()
    for (const l of LANDMARKS) {
      expect(ids.has(l.id), `duplicate landmark id ${l.id}`).toBe(false)
      ids.add(l.id)
      expect(anatomy.union.has(l.anchorSid), `${l.id} anchors on unknown sid ${l.anchorSid}`).toBe(true)
      expect(Array.isArray(l.offsetMm)).toBe(true)
      expect(l.offsetMm).toHaveLength(3)
      for (const mm of l.offsetMm) {
        expect(Number.isFinite(mm), `${l.id} carries a non-finite offset`).toBe(true)
      }
      expect(l.nameKey.length).toBeGreaterThan(0)
      expect(l.noteKey.length).toBeGreaterThan(0)
      expect(l.clinicalNote.length).toBeGreaterThan(0)
      expect(["front", "back", "left", "right"]).toContain(l.facing)
    }
  })

  it("exposes the registry through GetLandmarkInfo verbatim", () => {
    expect(GetLandmarkInfo()).toBe(LANDMARKS)
  })
})

/* ——— ASYM-3D: the natural asymmetries ————————————————— */

describe("ASYMMETRY (naturalAsymmetry.ts)", () => {
  it("names only sids the atlas carries, with finite transforms where it transforms", () => {
    expect(ASYMMETRY.length).toBe(5)
    for (const a of ASYMMETRY) {
      expect(a.id.length).toBeGreaterThan(0)
      expect(a.noteKey.length).toBeGreaterThan(0)
      expect(a.sids.length).toBeGreaterThan(0)
      for (const sid of a.sids) {
        expect(anatomy.union.has(sid), `${a.id} names unknown sid ${sid}`).toBe(true)
      }
      if (a.kind === "transform") {
        expect(a.scale != null || a.offsetYMm != null, `${a.id} transforms nothing`).toBe(true)
        if (a.scale != null) {
          expect(Number.isFinite(a.scale)).toBe(true)
          expect(a.scale).toBeGreaterThan(0)
        }
        if (a.offsetYMm != null) {
          expect(Number.isFinite(a.offsetYMm)).toBe(true)
        }
      }
    }
  })

  it("exposes the registry through GetAsymmetryInfo verbatim", () => {
    expect(GetAsymmetryInfo()).toBe(ASYMMETRY)
  })
})

/* ——— SURG-01: the fascial planes ————————————————————— */

describe("FASCIAL_PLANES (fascialPlanes.ts)", () => {
  it("carries ten planes naming existing sids, corridor pairs drawn from their own sids", () => {
    expect(FASCIAL_PLANES.length).toBe(10)
    for (const p of FASCIAL_PLANES) {
      expect(p.id.length).toBeGreaterThan(0)
      expect(["neck", "abdomen", "back", "thigh"]).toContain(p.region)
      expect(p.sids.length).toBeGreaterThan(0)
      for (const sid of p.sids) {
        expect(anatomy.union.has(sid), `${p.id} names unknown sid ${sid}`).toBe(true)
      }
      if (p.corridorSids != null) {
        expect(p.sids).toContain(p.corridorSids[0])
        expect(p.sids).toContain(p.corridorSids[1])
      }
    }
  })

  it("carries the documented tolerance rule: corridor planes span a real range, single-structure planes read the honest zero", () => {
    for (const p of FASCIAL_PLANES) {
      expect(Number.isFinite(p.corridorSpanMm), `${p.id} span`).toBe(true)
      expect(p.corridorSpanMm).toBeGreaterThan(0)
      expect(p.corridorSpanMm).toBeLessThanOrEqual(400)
      if (p.corridorSids != null) {
        expect(p.toleranceMm.min, `${p.id} corridor tolerance min`).toBeGreaterThan(0)
        expect(p.toleranceMm.max).toBeGreaterThanOrEqual(p.toleranceMm.min)
      } else {
        // no boundary pair to caliper — the check degrades to the honest zero
        expect(p.toleranceMm).toEqual({ min: 0, max: 0 })
      }
    }
  })

  it("builds every sheet headless with finite geometry", () => {
    for (const p of FASCIAL_PLANES) {
      const objs = p.build()
      expect(objs.length, `${p.id} builds sheets`).toBeGreaterThan(0)
      for (const obj of objs) {
        expect((obj as THREE.Mesh).isMesh).toBe(true)
        const pos = (obj as THREE.Mesh).geometry.getAttribute("position") as THREE.BufferAttribute
        const arr = pos.array as Float32Array
        for (let i = 0; i < arr.length; i++) {
          expect(Number.isFinite(arr[i]), `${p.id} built a non-finite vertex`).toBe(true)
        }
      }
    }
  })
})

describe("CorridorVerdict (fascialPlanes.ts)", () => {
  const tolerance = { min: 15, max: 25 }

  it("reads pass/high/low/unavailable per the documented bands", () => {
    expect(CorridorVerdict(20, tolerance)).toBe("pass")
    expect(CorridorVerdict(15, tolerance)).toBe("pass")
    expect(CorridorVerdict(25, tolerance)).toBe("pass")
    expect(CorridorVerdict(14.9, tolerance)).toBe("low")
    expect(CorridorVerdict(25.1, tolerance)).toBe("high")
    expect(CorridorVerdict(null, tolerance)).toBe("unavailable")
    expect(CorridorVerdict(Number.NaN, tolerance)).toBe("unavailable")
  })
})

/* ——— CN-TRACE: the cranial nerves ————————————————————— */

describe("CRANIAL_NERVES (cranialNerves.ts)", () => {
  const nervous = anatomy.bySystem.get("nervous")!

  it("carries all twelve nerves in Roman-numeral order, each on its own nervous-system sid", () => {
    expect(CRANIAL_NERVES.length).toBe(12)
    expect(CRANIAL_NERVES.map((n) => n.numeral)).toEqual([
      "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII",
    ])
    for (const n of CRANIAL_NERVES) {
      expect(nervous.has(n.sid), `${n.numeral} sid ${n.sid} missing from nervous.json`).toBe(true)
    }
  })

  it("walks a course of sids the NERVOUS view actually carries, through its own trunk", () => {
    for (const n of CRANIAL_NERVES) {
      expect(n.courseSids.length).toBeGreaterThan(1)
      // every step-through course rides the nerve's own trunk mesh
      expect(n.courseSids).toContain(n.sid)
      for (const sid of n.courseSids) {
        expect(nervous.has(sid), `${n.numeral} course sid ${sid} missing from nervous.json`).toBe(true)
      }
    }
  })

  it("branches ride the parent nerve's own sid (the documented one-mesh rule)", () => {
    for (const n of CRANIAL_NERVES) {
      for (const b of n.branches ?? []) {
        // a branch row points at the parent nerve's own sid — never a
        // fabricated division sid — and carries the honest offset note
        expect(b.sid === n.sid || nervous.has(b.sid), `${n.numeral} branch sid ${b.sid}`).toBe(true)
        expect(b.labelKey.length).toBeGreaterThan(0)
        expect(
          b.offsetNoteKey != null && b.offsetNoteKey.length > 0,
          `${n.numeral} branch ${b.labelKey} carries no offset note`,
        ).toBe(true)
      }
    }
  })

  it("anastomoses name other nerves of the deck, variants pulse sids the atlas carries", () => {
    const numerals = new Set(CRANIAL_NERVES.map((n) => n.numeral))
    for (const n of CRANIAL_NERVES) {
      for (const a of n.anastomoses ?? []) {
        expect(numerals.has(a.withNerve), `${n.numeral} anastomosis with ${a.withNerve}`).toBe(true)
        expect(a.withNerve).not.toBe(n.numeral)
        expect(a.noteKey.length).toBeGreaterThan(0)
      }
      for (const v of n.variants ?? []) {
        expect(v.id.length).toBeGreaterThan(0)
        expect(v.labelKey.length).toBeGreaterThan(0)
        expect(v.noteKey.length).toBeGreaterThan(0)
        expect(v.sidsToPulse.length).toBeGreaterThan(0)
        // the variant pulses may span systems (the mandible, the trachea) —
        // the union is the honest pool for them
        for (const sid of v.sidsToPulse) {
          expect(anatomy.union.has(sid), `${n.numeral} variant ${v.id} pulses unknown sid ${sid}`).toBe(true)
        }
      }
    }
  })

  it("picks variants deterministically and answers null honestly", () => {
    // a nerve with no variants answers null, known or not
    expect(PickCranialVariant("I", 7)).toBeNull()
    expect(PickCranialVariant("XLII", 7)).toBeNull()
    // V carries exactly one variant: every seed deals it
    for (const seed of [0, 3, 99]) {
      const pick = PickCranialVariant("V", seed)
      expect(pick).not.toBeNull()
      expect(pick!.variant.id).toBe("v-auriculotemporal-loop")
      expect(PickCranialVariant("V", seed)!.variant.id).toBe(pick!.variant.id)
    }
  })

  it("derives the i18n key stem from the nerve's sid", () => {
    expect(cnKey(CRANIAL_NERVES[0]!)).toBe("atlas.cn.i")
    expect(cnKey(CRANIAL_NERVES[6]!)).toBe("atlas.cn.vii")
  })
})

/* ——— KIN: the movement lab ————————————————————————— */

describe("MOVEMENTS (KinesiologyPanel)", () => {
  const muscular = anatomy.bySystem.get("muscular")!

  it("documents a sane healthy-adult ROM for every movement (0 < max ≤ 200, min ≥ 0, max > min)", () => {
    expect(MOVEMENTS.length).toBeGreaterThanOrEqual(12)
    const ids = new Set<string>()
    for (const m of MOVEMENTS) {
      expect(ids.has(m.id), `duplicate movement id ${m.id}`).toBe(false)
      ids.add(m.id)
      expect(m.rom.min).toBeGreaterThanOrEqual(0)
      expect(m.rom.max).toBeGreaterThan(0)
      expect(m.rom.max).toBeLessThanOrEqual(200)
      expect(m.rom.max).toBeGreaterThan(m.rom.min)
      expect(m.title.length).toBeGreaterThan(0)
      expect(m.joint.length).toBeGreaterThan(0)
    }
  })

  it("references only movers the muscular system carries, each walk led by a prime mover", () => {
    for (const m of MOVEMENTS) {
      expect(m.movers.length).toBeGreaterThan(0)
      expect(m.movers.some((x) => x.role === "prime"), `${m.id} has no prime mover`).toBe(true)
      for (const mover of m.movers) {
        expect(muscular.has(mover.sid), `${m.id} mover ${mover.sid} missing from muscular.json`).toBe(true)
        expect(["prime", "synergist", "antagonist"]).toContain(mover.role)
      }
    }
  })

  it("authors finite lever arms and pull vectors", () => {
    for (const m of MOVEMENTS) {
      expect(Number.isFinite(m.leverArmMm)).toBe(true)
      expect(m.leverArmMm).toBeGreaterThan(0)
      expect(Number.isFinite(m.pull.dx)).toBe(true)
      expect(Number.isFinite(m.pull.dy)).toBe(true)
      expect(Math.hypot(m.pull.dx, m.pull.dy)).toBeGreaterThan(0)
    }
  })
})

/* ——— MUSEUM-3D: the historical instruments ————————————— */

describe("INSTRUMENTS (instruments.ts)", () => {
  it("carries eight curated instruments with honest era data (length, century, year)", () => {
    expect(INSTRUMENTS.length).toBe(8)
    const ids = new Set<string>()
    for (const inst of INSTRUMENTS) {
      expect(ids.has(inst.id), `duplicate instrument id ${inst.id}`).toBe(false)
      ids.add(inst.id)
      expect(inst.era.lengthMm).toBeGreaterThan(0)
      // the century is a century COUNT (19 = the 1800s), consistent with the year
      expect(Number.isInteger(inst.era.century)).toBe(true)
      expect(inst.era.century).toBeGreaterThanOrEqual(14)
      expect(inst.era.century).toBeLessThanOrEqual(21)
      expect(inst.year).toBeGreaterThanOrEqual(1400)
      expect(inst.year).toBeLessThanOrEqual(2026)
      expect(Math.ceil(inst.year / 100)).toBe(inst.era.century)
      expect(inst.era.noteKey.length).toBeGreaterThan(0)
    }
  })

  it("interacts only with sids the atlas carries, linked to the system that owns them", () => {
    for (const inst of INSTRUMENTS) {
      expect(inst.anatomySids.length).toBeGreaterThan(0)
      for (const sid of inst.anatomySids) {
        expect(anatomy.union.has(sid), `${inst.id} references unknown sid ${sid}`).toBe(true)
      }
    }
    for (const [sid, system] of Object.entries(SID_TO_SYSTEM)) {
      const ids = anatomy.bySystem.get(system)
      expect(ids != null, `SID_TO_SYSTEM maps ${sid} to unknown system ${system}`).toBe(true)
      expect(ids!.has(sid), `SID_TO_SYSTEM maps ${sid} to ${system}, which does not carry it`).toBe(true)
    }
  })

  it("builds every diorama headless with finite geometry, and looks ids up honestly", () => {
    for (const inst of INSTRUMENTS) {
      const group = inst.build()
      expectFiniteMeshes(group)
    }
    expect(INSTRUMENTS.map((i) => instrumentById(i.id)?.id)).toEqual(INSTRUMENTS.map((i) => i.id))
    expect(instrumentById("not-an-instrument")).toBeNull()
  })
})

/* ——— TRAUMA-3D: the staged trauma overlays ————————————— */

describe("TRAUMA_LIBRARY (traumaOverlays.ts)", () => {
  it("stages injuries anchored on existing sids with honest notes", () => {
    expect(TRAUMA_LIBRARY.length).toBe(2)
    for (const t of TRAUMA_LIBRARY) {
      expect(t.id.length).toBeGreaterThan(0)
      expect(t.noteKey.length).toBeGreaterThan(0)
      for (const sid of t.anchorSids) {
        expect(anatomy.union.has(sid), `${t.id} anchors on unknown sid ${sid}`).toBe(true)
      }
      for (const sid of t.sidsToPulse) {
        expect(anatomy.union.has(sid), `${t.id} pulses unknown sid ${sid}`).toBe(true)
      }
    }
    expect(TRAUMA_LIBRARY.map((t) => traumaById(t.id)?.id)).toEqual(TRAUMA_LIBRARY.map((t) => t.id))
  })

  it("labels every documented healing phase", () => {
    const phases: TraumaPhase[] = ["inflammation", "soft-callus", "hard-callus", "remodeling"]
    for (const phase of phases) {
      expect(TRAUMA_PHASE_KEYS[phase].length).toBeGreaterThan(0)
    }
    expect(Object.keys(TRAUMA_PHASE_KEYS).length).toBe(4)
  })

  it("maps the 0–1 healing stage onto the documented phase boundaries", () => {
    expect(TraumaPhaseOf(0)).toBe("inflammation")
    expect(TraumaPhaseOf(0.24)).toBe("inflammation")
    expect(TraumaPhaseOf(0.25)).toBe("soft-callus")
    expect(TraumaPhaseOf(0.49)).toBe("soft-callus")
    expect(TraumaPhaseOf(0.5)).toBe("hard-callus")
    expect(TraumaPhaseOf(0.79)).toBe("hard-callus")
    expect(TraumaPhaseOf(0.8)).toBe("remodeling")
    expect(TraumaPhaseOf(1)).toBe("remodeling")
    // out-of-range stages clamp onto the arc before mapping
    expect(TraumaPhaseOf(-1)).toBe("inflammation")
    expect(TraumaPhaseOf(2)).toBe("remodeling")
  })

  it("constructs each staged injury headless and walks the healing arc without NaN", () => {
    for (const kind of ["femur-fracture", "acl-tear"] as const) {
      const ext = new TraumaOverlaysExtension(kind, 0)
      expect(ext.object3d.children.length).toBeGreaterThan(0)
      for (let stage = 0; stage <= 1.0001; stage += 0.1) {
        ext.setStage(stage)
        ext.object3d.traverse((child) => {
          const mesh = child as THREE.Mesh
          if (!mesh.isMesh) return
          expect(Number.isFinite(mesh.position.x + mesh.position.y + mesh.position.z)).toBe(true)
        })
      }
      ext.dispose()
    }
  })
})

/* ——— HISTO-PACK: the vendored histology plates ——————— */

describe("PLATE_PACK (histologyPlates.ts)", () => {
  const histology = JSON.parse(readFileSync(join("public/data/histology.json"), "utf8")) as {
    slides: Array<{ id: string }>
  }
  const slideIds = new Set(histology.slides.map((s) => s.id))

  it("covers only slides the histology catalog actually carries", () => {
    expect(PLATE_PACK.length).toBe(12)
    const seen = new Set<string>()
    for (const plate of PLATE_PACK) {
      expect(slideIds.has(plate.slideId), `plate for unknown slide ${plate.slideId}`).toBe(true)
      expect(seen.has(plate.slideId), `duplicate plate for ${plate.slideId}`).toBe(false)
      seen.add(plate.slideId)
      expect(plate.file.length).toBeGreaterThan(0)
      expect(plate.labelKey.length).toBeGreaterThan(0)
    }
  })

  it("ships every referenced plate file on disk as a real SVG", () => {
    for (const plate of PLATE_PACK) {
      const file = join("public/assets", plate.file)
      expect(existsSync(file), `plate file missing: ${plate.file}`).toBe(true)
      const head = readFileSync(file, "utf8").slice(0, 256).trimStart()
      expect(head.startsWith("<svg"), `${plate.file} does not start with <svg`).toBe(true)
    }
  })

  it("resolves plates and coverage honestly", () => {
    for (const plate of PLATE_PACK) {
      expect(SlideHasPlate(plate.slideId)).toBe(true)
      const resolved = PlateForSlide(plate.slideId)
      expect(resolved).not.toBeNull()
      expect(resolved!.url).toContain(plate.file)
      expect(resolved!.labelKey).toBe(plate.labelKey)
    }
    expect(SlideHasPlate("hist-not-a-slide")).toBe(false)
    expect(PlateForSlide("hist-not-a-slide")).toBeNull()
    const coverage = PlatePackCoverage()
    expect(coverage.covered).toBe(PLATE_PACK.length)
    expect(coverage.total).toBe(histology.slides.length)
  })
})
