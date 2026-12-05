import * as THREE from "three"
import { tube } from "../toolkit"
import { tissueMaterial } from "../materials"
import { finishScene, part, type BuiltScene } from "./base"
import { buildDetailedEye, registerEyeParts } from "./EyeModel"
import type { Part } from "../toolkit"

/**
 * EyesScene.ts — the dedicated eye study scene behind the atlas' "Eyes"
 * tab (/atlas/eyes). The nervous bundle buries the globes inside a full
 * head; this scene lifts the two detailed eye assemblies (cornea, sclera,
 * iris, lens, ciliary body, retina, choroid, humors, macula, fovea, optic
 * disc, nerve, extraocular muscles) into their true relative positions —
 * interpupillary spacing, anterior facing +z — with both optic nerves
 * converging medially to the optic chiasm, so the visual pathway reads as
 * one connected structure instead of two specks inside a skull.
 *
 * Part layers follow the nervous manifest (globe parts = 3 deep, nerve
 * pathway = 4 visceral); the structure ids are the nervous bundle's own,
 * so the tree, quizzes and clinical cards all keep working.
 */

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** The structure ids the Eyes study view carries — the nervous bundle's own
 *  eye anatomy, filtered into the focused tree. */
export const EYE_STUDY_SIDS: readonly string[] = [
  "eye",
  "cornea",
  "sclera",
  "iris",
  "lens",
  "retina",
  "choroid",
  "ciliary-body",
  "vitreous-body",
  "macula",
  "fovea",
  "optic-disc",
  "optic-nerve",
  "optic-chiasm",
]

/** Layer assignment for the standalone scene — mirrors models.json. */
const LAYERS: Record<string, number> = {
  eye: 3,
  cornea: 3,
  sclera: 3,
  iris: 3,
  lens: 3,
  retina: 3,
  choroid: 3,
  "ciliary-body": 3,
  "vitreous-body": 3,
  macula: 3,
  fovea: 3,
  "optic-disc": 3,
  "anterior-chamber": 3,
  "posterior-chamber": 3,
  "optic-nerve": 4,
  "optic-chiasm": 4,
}

/** Build the two-globe eye study scene. */
export function buildEyesScene(): BuiltScene {
  const group = new THREE.Group()
  const parts: Part[] = []

  // the adult interpupillary distance (≈63 mm) with 24 mm globes
  const IPD = 63
  const globe = 24

  for (const side of [-1, 1] as const) {
    const eye = buildDetailedEye()
    // the eye at -x mirrors its scale so the nerve's medial curve stays
    // symmetrical — the same convention the real-mesh eye swap follows
    eye.group.scale.setScalar(globe)
    if (side < 0) eye.group.scale.x = -globe
    eye.group.position.set((side * IPD) / 2, 0, 0)
    group.add(eye.group)
    registerEyeParts(eye, (sid) => LAYERS[sid] ?? 3, parts)
  }

  // the optic chiasm: the decussation plate where both nerves meet —
  // placed on the midline behind the globes at the nerve curve's end.
  const chiasmZ = -globe * 1.9
  const chiasmY = globe * 0.62
  const chiasm = new THREE.Mesh(
    new THREE.SphereGeometry(globe * 0.22, 18, 14),
    tissueMaterial("nerve"),
  )
  chiasm.position.set(0, chiasmY, chiasmZ)
  chiasm.scale.set(1.5, 0.85, 0.9)
  chiasm.userData = { sid: "optic-chiasm", layer: 4 }
  group.add(chiasm)
  parts.push(part(chiasm, "optic-chiasm", 4))

  // the optic tracts sweeping back from the chiasm toward the brain.
  for (const side of [-1, 1] as const) {
    const tract = tube(
      [
        V3(0, chiasmY, chiasmZ),
        V3(side * globe * 0.34, chiasmY + globe * 0.1, chiasmZ - globe * 0.5),
        V3(side * globe * 0.6, chiasmY + globe * 0.3, chiasmZ - globe * 1.1),
      ],
      [globe * 0.085, globe * 0.075, globe * 0.06],
      "nerve",
      { tubular: 22, radial: 8 },
    )
    group.add(tract)
    parts.push(part(tract, "optic-chiasm", 4))
  }

  return finishScene(group, parts)
}
