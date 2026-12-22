import * as THREE from "three"
import { registerClipMaterial } from "../materials"
import { detachFromScene, disposeGeometries, type AtlasExtension } from "./atlasExtensions"
import type { SceneManager } from "../scene/SceneManager"

/**
 * palpableLandmarks.ts — PALP-3D, the palpable-landmark overlay.
 *
 * Fourteen clinically palpable surface landmarks, each anchored to the atlas
 * structure it names and offset by authored body-space millimetres (the same
 * measured-millimetre convention the atlas caliper reports): McBurney's
 * point, the sternal angle, the thyroid notch, the costal margin, the iliac
 * crest, the greater trochanter, the patella, the radial pulse, the ASIS,
 * the umbilicus, the pubic symphysis, the vertebra prominens (C7), the
 * fibular head and the deltoid tuberosity. Every marker is a small ring +
 * dot pair placed at the anchor's world position (mgr.worldPositionOfSid)
 * plus the authored offset — anchors that are missing from the live scene
 * are skipped honestly instead of guessing a seat.
 */

/** The marker ring material — the study teal, bright enough over skin. */
let ringMat: THREE.MeshBasicMaterial | null = null
function landmarkRingMaterial(): THREE.MeshBasicMaterial {
  if (ringMat) return ringMat
  ringMat = new THREE.MeshBasicMaterial({ color: 0x14b8a6, transparent: true, opacity: 0.85, depthTest: false })
  registerClipMaterial(ringMat)
  return ringMat
}

/** The brightened ring material of the selected landmark. */
let ringActiveMat: THREE.MeshBasicMaterial | null = null
function landmarkRingActiveMaterial(): THREE.MeshBasicMaterial {
  if (ringActiveMat) return ringActiveMat
  ringActiveMat = new THREE.MeshBasicMaterial({ color: 0xf0fdfa, transparent: true, opacity: 0.95, depthTest: false })
  registerClipMaterial(ringActiveMat)
  return ringActiveMat
}

/** The marker dot material. */
let dotMat: THREE.MeshBasicMaterial | null = null
function landmarkDotMaterial(): THREE.MeshBasicMaterial {
  if (dotMat) return dotMat
  dotMat = new THREE.MeshBasicMaterial({ color: 0x14b8a6, transparent: true, opacity: 0.9, depthTest: false })
  registerClipMaterial(dotMat)
  return dotMat
}

/** Which way a landmark's ring faces — the surface a hand reads it from. */
export type LandmarkFacing = "front" | "back" | "left" | "right"

/** One clinically palpable surface landmark. */
export interface LandmarkEntry {
  id: string
  /** the display-name i18n key (atlas.palpable.<id>.name) */
  nameKey: string
  /** the short what-it-is i18n key (atlas.palpable.<id>.note) */
  noteKey: string
  /** the full clinical-fact i18n key (atlas.palpable.<id>.clinical) — the
   *  honest standard surface-anatomy fact the tooltip shows */
  clinicalNote: string
  /** the atlas structure the landmark names — verified against the anatomy
   *  data; its world anchor is the marker's base */
  anchorSid: string
  /** the authored body-space offset from the anchor's world position, in
   *  the atlas's measured millimetres (+x patient left, +y up, +z front) */
  offsetMm: [number, number, number]
  /** the ring's facing — where the palpating hand reads the landmark from */
  facing: LandmarkFacing
}

/** The fourteen curated landmarks — every anchor sid verified against the
 *  anatomy data (paired structures' anchors sit on the shared family bbox,
 *  so the offsets carry the lateral distance to the named side). */
export const LANDMARKS: LandmarkEntry[] = [
  {
    // McBurney's point — one third of the line from the right ASIS to the
    // umbilicus, the appendix base's surface projection
    id: "mcburney-point",
    nameKey: "atlas.palpable.mcburney-point.name",
    noteKey: "atlas.palpable.mcburney-point.note",
    clinicalNote: "atlas.palpable.mcburney-point.clinical",
    anchorSid: "appendix",
    offsetMm: [21, -38, 7],
    facing: "front",
  },
  {
    // the sternal angle (the angle of Louis) — the manubriosternal joint at
    // the second costal cartilages, the counting ridge for every rib exam
    id: "sternal-angle",
    nameKey: "atlas.palpable.sternal-angle.name",
    noteKey: "atlas.palpable.sternal-angle.note",
    clinicalNote: "atlas.palpable.sternal-angle.clinical",
    anchorSid: "manubrium",
    offsetMm: [0, -4, 4],
    facing: "front",
  },
  {
    // the thyroid cartilage notch — the Adam's apple; the atlas carries the
    // larynx as one mesh, so the notch rides the larynx's upper front
    id: "thyroid-notch",
    nameKey: "atlas.palpable.thyroid-notch.name",
    noteKey: "atlas.palpable.thyroid-notch.note",
    clinicalNote: "atlas.palpable.thyroid-notch.clinical",
    anchorSid: "larynx",
    offsetMm: [0, 4, 4],
    facing: "front",
  },
  {
    // the costal margin — the seventh-to-tenth cartilage rim, the liver's
    // palpation rail on the patient right
    id: "costal-margin",
    nameKey: "atlas.palpable.costal-margin.name",
    noteKey: "atlas.palpable.costal-margin.note",
    clinicalNote: "atlas.palpable.costal-margin.clinical",
    anchorSid: "costal-cartilages",
    offsetMm: [-26, -26, -2],
    facing: "front",
  },
  {
    // the iliac crest — the hip-hands resting rail, the lumbar puncture's
    // Tuffier line reference at its highest point
    id: "iliac-crest",
    nameKey: "atlas.palpable.iliac-crest.name",
    noteKey: "atlas.palpable.iliac-crest.note",
    clinicalNote: "atlas.palpable.iliac-crest.clinical",
    anchorSid: "hip-bone",
    offsetMm: [-34, 18, 10],
    facing: "right",
  },
  {
    // the greater trochanter — the hip-hands lateral post, the leg-length
    // exam's reference
    id: "greater-trochanter",
    nameKey: "atlas.palpable.greater-trochanter.name",
    noteKey: "atlas.palpable.greater-trochanter.note",
    clinicalNote: "atlas.palpable.greater-trochanter.clinical",
    anchorSid: "femur",
    offsetMm: [-29, 50, -3],
    facing: "right",
  },
  {
    // the patella — the knee's floating shield, the patellar reflex's target
    id: "patella",
    nameKey: "atlas.palpable.patella.name",
    noteKey: "atlas.palpable.patella.note",
    clinicalNote: "atlas.palpable.patella.clinical",
    anchorSid: "patella",
    offsetMm: [-18, 0, 4],
    facing: "right",
  },
  {
    // the radial pulse point — the distal radius's flexor gutter, the wrist
    // exam's first touch
    id: "radial-pulse",
    nameKey: "atlas.palpable.radial-pulse.name",
    noteKey: "atlas.palpable.radial-pulse.note",
    clinicalNote: "atlas.palpable.radial-pulse.clinical",
    anchorSid: "radius",
    offsetMm: [-45, -32, 3],
    facing: "right",
  },
  {
    // the anterior superior iliac spine — the groin fold's corner, the
    // appendectomy incision's landmark
    id: "asis",
    nameKey: "atlas.palpable.asis.name",
    noteKey: "atlas.palpable.asis.note",
    clinicalNote: "atlas.palpable.asis.clinical",
    anchorSid: "hip-bone",
    offsetMm: [-20, 6, 18],
    facing: "front",
  },
  {
    // the umbilicus — the navel, the L3-L4 disc level on the surface
    id: "umbilicus",
    nameKey: "atlas.palpable.umbilicus.name",
    noteKey: "atlas.palpable.umbilicus.note",
    clinicalNote: "atlas.palpable.umbilicus.clinical",
    anchorSid: "lumbar-vertebrae",
    offsetMm: [0, 47, 50],
    facing: "front",
  },
  {
    // the pubic symphysis — the pelvic brim's front midline, the bladder
    // exam's upper border
    id: "pubic-symphysis",
    nameKey: "atlas.palpable.pubic-symphysis.name",
    noteKey: "atlas.palpable.pubic-symphysis.note",
    clinicalNote: "atlas.palpable.pubic-symphysis.clinical",
    anchorSid: "hip-bone",
    offsetMm: [0, -14, 20],
    facing: "front",
  },
  {
    // the vertebra prominens (the C7 spinous process) — the first prominent
    // spinous tip of the neck, the spine-counting start
    id: "c7-spinous",
    nameKey: "atlas.palpable.c7-spinous.name",
    noteKey: "atlas.palpable.c7-spinous.note",
    clinicalNote: "atlas.palpable.c7-spinous.clinical",
    anchorSid: "cervical-vertebrae",
    offsetMm: [0, -4, -6],
    facing: "back",
  },
  {
    // the head of fibula — the lateral knee's knob, the common peroneal
    // nerve's pillow
    id: "fibular-head",
    nameKey: "atlas.palpable.fibular-head.name",
    noteKey: "atlas.palpable.fibular-head.note",
    clinicalNote: "atlas.palpable.fibular-head.clinical",
    anchorSid: "fibula",
    offsetMm: [-24, 35, 2],
    facing: "right",
  },
  {
    // the deltoid tuberosity — the humerus's lateral mid-shaft ridge, the
    // intramuscular injection's arm target
    id: "deltoid-tuberosity",
    nameKey: "atlas.palpable.deltoid-tuberosity.name",
    noteKey: "atlas.palpable.deltoid-tuberosity.note",
    clinicalNote: "atlas.palpable.deltoid-tuberosity.clinical",
    anchorSid: "humerus",
    offsetMm: [-47, 0, 3],
    facing: "right",
  },
]

/** The tooltip data the UI reads — the registry verbatim (the components
 *  translate the keys; no mesh or manager is needed). */
export function GetLandmarkInfo(): LandmarkEntry[] {
  return LANDMARKS
}

/* ── the landmark selection bus —————————————————————————————————
 * The toolbar's landmark picker and the mounted overlay live in different
 * components; this tiny module store carries the selection between them
 * with useSyncExternalStore-compatible hooks (the fascial bus pattern). */
interface LandmarkBusState {
  landmark: string | null
}

let landmarkBus: LandmarkBusState = { landmark: null }
const landmarkListeners = new Set<() => void>()

/** Select one landmark (or null) from anywhere in the UI. */
export function selectExtensionLandmark(id: string | null): void {
  if (landmarkBus.landmark === id) return
  landmarkBus = { landmark: id }
  for (const fn of landmarkListeners) fn()
}

/** The landmark bus snapshot — stable between changes. */
export function getLandmarkBusSnapshot(): LandmarkBusState {
  return landmarkBus
}

/** Subscribe to landmark bus changes — returns the unsubscribe function. */
export function subscribeLandmarkBus(fn: () => void): () => void {
  landmarkListeners.add(fn)
  return () => {
    landmarkListeners.delete(fn)
  }
}

/** One landmark marker: a ring + dot pair, oriented by the entry's facing. */
function buildMarker(): { ring: THREE.Mesh; dot: THREE.Mesh; group: THREE.Group } {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.55, 10, 26), landmarkRingMaterial())
  ring.renderOrder = 6
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), landmarkDotMaterial())
  dot.renderOrder = 6
  const group = new THREE.Group()
  group.add(ring, dot)
  return { ring, dot, group }
}

/** Orient a marker group by the entry's facing. */
function orientByFacing(group: THREE.Group, facing: LandmarkFacing): void {
  // the torus's hole axis is +z by default; rotate it toward the surface
  // the palpating hand reads the landmark from
  if (facing === "back") group.rotation.y = Math.PI
  else if (facing === "left") group.rotation.y = Math.PI / 2
  else if (facing === "right") group.rotation.y = -Math.PI / 2
}

/** The palpable-landmark overlay extension: one ring + dot per landmark at
 *  the anchor's world position plus the authored offset. Anchors missing
 *  from the live scene hide their marker (a real-mesh swap re-runs rearm,
 *  so markers return the moment their anchor does). Selecting a landmark
 *  brightens its ring and pulses its anchor. */
export class PalpableLandmarksExtension implements AtlasExtension {
  readonly object3d = new THREE.Group()
  private readonly markers = new Map<string, { ring: THREE.Mesh; dot: THREE.Mesh; group: THREE.Group }>()
  private selectedId: string | null = null
  private manager: SceneManager | null = null

  constructor() {
    this.object3d.name = "al-palpable-landmarks"
    for (const entry of LANDMARKS) {
      const marker = buildMarker()
      orientByFacing(marker.group, entry.facing)
      marker.group.visible = false
      this.object3d.add(marker.group)
      this.markers.set(entry.id, marker)
    }
  }

  /** Highlight one landmark (its ring brightens, its anchor pulses) — null
   *  returns every ring to the resting teal. */
  selectLandmark(id: string | null): void {
    this.selectedId = id
    for (const [lid, marker] of this.markers) {
      marker.ring.material = lid === id ? landmarkRingActiveMaterial() : landmarkRingMaterial()
    }
    if (id == null) return
    const entry = LANDMARKS.find((l) => l.id === id)
    if (entry) this.manager?.pulse(entry.anchorSid, 900)
  }

  /** The live selected landmark id (the picker reads it for pressed states). */
  get selected(): string | null {
    return this.selectedId
  }

  rearm(mgr: SceneManager | null): void {
    this.manager = mgr
    // place (or hide) every marker from the live scene's own anchors —
    // worldPositionOfSid answers null when the anchor is off stage
    for (const entry of LANDMARKS) {
      const marker = this.markers.get(entry.id)
      if (!marker) continue
      const anchor = mgr?.worldPositionOfSid(entry.anchorSid) ?? null
      if (!anchor) {
        marker.group.visible = false
        continue
      }
      marker.group.position.copy(anchor).add(new THREE.Vector3(entry.offsetMm[0], entry.offsetMm[1], entry.offsetMm[2]))
      marker.group.visible = true
    }
    // re-assert the selection's brightened ring (the pulse repeats too)
    this.selectLandmark(this.selectedId)
  }

  dispose(): void {
    detachFromScene(this.object3d)
    disposeGeometries(this.object3d)
  }
}
