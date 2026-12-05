import * as THREE from "three"
import { nub, tube } from "../toolkit"
import { tissueMaterial } from "../materials"
import type { Part } from "../toolkit"

/**
 * NephronModel.ts — the macro nephron teaching overlay for the real-mesh
 * urinary scene. The BodyParts3D bundles carry only whole-organ geometry
 * (kidney, ureter, bladder, urethra): microscopic structures — the nephron
 * and its loop of Henle — have no real mesh, so the real-mesh upgrade used
 * to silently DROP the procedural macro nephron the atlas promised.
 *
 * This builder restores it as a full supplement: a juxtamedullary nephron
 * drawn at teaching scale (a few kidney-heights tall) with every segment
 * pickable under its own structure id — afferent/efferent arterioles,
 * glomerulus, Bowman's capsule, proximal tubule, the loop of Henle
 * (thick descending → thin hairpin → thick ascending limb), distal tubule,
 * collecting duct, plus the peritubular capillary net and the vasa recta
 * counter-current bundles.
 *
 * The model is built at UNIT scale with the renal corpuscle at
 * (0, 0.86, 0) and the collecting-duct exit at (0.06, -0.15, 0);
 * fitNephronModel() scales and positions it beside the host scene's
 * left kidney.
 */

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** Build the macro nephron at unit scale. */
export function buildNephronModel(): { group: THREE.Group; parts: Part[] } {
  const group = new THREE.Group()
  const parts: Part[] = []

  // register a mesh as a pickable part — supplement organs are layer 4
  // (visceral) and cast shadows like every other body mesh.
  const add = (mesh: THREE.Object3D, sid: string) => {
    mesh.userData = { ...mesh.userData, sid, layer: 4 }
    group.add(mesh)
    parts.push({ mesh: mesh as THREE.Mesh, sid, layer: 4 })
  }

  /* ——— renal corpuscle: glomerulus inside Bowman's capsule ——— */
  const corpuscle = V3(0, 0.86, 0)
  // the glomerular coil: three interwoven loops packed inside the capsule —
  // a real capillary ball, not a bare sphere.
  for (let loop = 0; loop < 3; loop++) {
    const phase = loop * (Math.PI * 2) / 3
    const coil = tube(
      [
        V3(corpuscle.x + 0.030 * Math.cos(phase), corpuscle.y - 0.020, corpuscle.z + 0.030 * Math.sin(phase)),
        V3(corpuscle.x + 0.026 * Math.cos(phase + 2.2), corpuscle.y + 0.012, corpuscle.z + 0.026 * Math.sin(phase + 2.2)),
        V3(corpuscle.x + 0.020 * Math.cos(phase + 4.4), corpuscle.y - 0.016, corpuscle.z + 0.020 * Math.sin(phase + 4.4)),
        V3(corpuscle.x - 0.018 * Math.cos(phase), corpuscle.y + 0.016, corpuscle.z - 0.018 * Math.sin(phase)),
        V3(corpuscle.x + 0.014 * Math.cos(phase + 1.1), corpuscle.y - 0.008, corpuscle.z + 0.014 * Math.sin(phase + 1.1)),
      ],
      [0.0143, 0.0156, 0.0143, 0.0156, 0.0143],
      "artery",
      { tubular: 60, radial: 8 },
    )
    add(coil, "glomerulus")
  }

  // Bowman's capsule: a translucent double-dome cup around the coil, open at
  // the vascular pole — the urinary space reads as a shell around the ball.
  const capsule = new THREE.Mesh(new THREE.SphereGeometry(0.058, 26, 18), tissueMaterial("soft"))
  capsule.position.copy(corpuscle)
  capsule.scale.set(1, 1, 0.92)
  // the capsule shell is translucent so the glomerulus shows through it.
  const capsuleMat = capsule.material as THREE.MeshStandardMaterial
  capsuleMat.transparent = true
  capsuleMat.opacity = 0.34
  capsuleMat.depthWrite = false
  add(capsule, "bowman-capsule")

  // afferent arteriole: the feeding vessel rising into the vascular pole.
  add(
    tube(
      [V3(0.115, 0.66, 0.02), V3(0.075, 0.75, 0.01), V3(0.045, 0.82, 0), V3(0.028, 0.86, 0)],
      [0.0208, 0.0182, 0.0156, 0.013],
      "artery",
      { tubular: 26, radial: 8 },
    ),
    "afferent-arteriole",
  )

  // efferent arteriole: leaves the corpuscle and fans into the peritubular
  // net — slightly thinner than the afferent, as in the real glomerulus.
  add(
    tube(
      [V3(-0.028, 0.86, 0), V3(-0.055, 0.80, 0.01), V3(-0.08, 0.73, 0.02)],
      [0.0117, 0.0104, 0.0104],
      "artery",
      { tubular: 20, radial: 8 },
    ),
    "efferent-arteriole",
  )

  /* ——— proximal convoluted tubule: a coiled descent from the capsule ——— */
  add(
    tube(
      [
        V3(-0.03, 0.83, 0.02),
        V3(0.01, 0.79, 0.05),
        V3(0.05, 0.76, 0.02),
        V3(0.02, 0.73, -0.02),
        V3(0.07, 0.70, -0.03),
        V3(0.11, 0.66, 0.0),
        V3(0.08, 0.63, 0.04),
        V3(0.12, 0.60, 0.03),
      ],
      [0.0221, 0.0234, 0.0221, 0.0234, 0.0221, 0.0221, 0.0208, 0.0195],
      "soft",
      { tubular: 90, radial: 9 },
    ),
    "proximal-tubule",
  )

  // the nephron spine: the short connecting segment that carries the whole
  // organ's own id — clicking it selects the nephron itself.
  add(
    tube(
      [V3(-0.02, 0.845, 0.028), V3(-0.026, 0.838, 0.026)],
      [0.0156, 0.0156],
      "soft",
      { tubular: 8, radial: 8 },
    ),
    "nephron",
  )

  /* ——— the loop of Henle: thick → thin hairpin → thick ascending ——— */
  // descending limb: thick start (proximal straight), thinning deep into the
  // medulla; ascending limb mirrors it on the right with the thick segment
  // back at the cortical level.
  add(
    tube(
      [
        V3(0.12, 0.60, 0.03),
        V3(0.135, 0.50, 0.02),
        V3(0.14, 0.38, 0.01),
        V3(0.138, 0.26, 0.0),
        V3(0.132, 0.16, 0.0),
        V3(0.128, 0.08, 0.0),
        V3(0.13, 0.045, 0.0),
        V3(0.142, 0.08, 0.0),
        V3(0.148, 0.18, 0.01),
        V3(0.152, 0.28, 0.01),
        V3(0.158, 0.38, 0.02),
        V3(0.168, 0.48, 0.02),
        V3(0.185, 0.57, 0.03),
      ],
      [0.0195, 0.0182, 0.0143, 0.0117, 0.0104, 0.0104, 0.0111, 0.0117, 0.013, 0.0156, 0.0169, 0.0195, 0.0208],
      "soft",
      { tubular: 120, radial: 9 },
    ),
    "loop-of-henle",
  )
  // the hairpin tip marker: a subtle bulge where the thin limbs turn.
  add(nub(V3(0.13, 0.045, 0.0), 0.012, "soft"), "loop-of-henle")

  /* ——— distal convoluted tubule: short coil back at cortex level ——— */
  add(
    tube(
      [
        V3(0.185, 0.57, 0.03),
        V3(0.16, 0.60, 0.06),
        V3(0.12, 0.63, 0.05),
        V3(0.13, 0.67, 0.02),
        V3(0.09, 0.70, 0.0),
        V3(0.07, 0.74, 0.02),
      ],
      [0.0169, 0.0169, 0.0156, 0.0156, 0.0156, 0.0156],
      "soft",
      { tubular: 60, radial: 9 },
    ),
    "distal-tubule",
  )

  /* ——— collecting duct: the wide drainage to the papilla ——— */
  add(
    tube(
      [
        V3(0.07, 0.74, 0.02),
        V3(0.062, 0.62, 0.03),
        V3(0.058, 0.45, 0.03),
        V3(0.056, 0.28, 0.02),
        V3(0.052, 0.10, 0.01),
        V3(0.05, -0.02, 0.0),
        V3(0.05, -0.10, 0.0),
      ],
      [0.0182, 0.0221, 0.026, 0.0312, 0.0364, 0.0416, 0.052],
      "lymph",
      { tubular: 56, radial: 10 },
    ),
    "collecting-duct",
  )

  /* ——— peritubular capillaries: the venous web around the cortex coils ——— */
  for (let web = 0; web < 2; web++) {
    const side = web === 0 ? 1 : -1
    add(
      tube(
        [
          V3(-0.08, 0.73, 0.02),
          V3(-0.02 + side * 0.10, 0.70, 0.06),
          V3(0.10 + side * 0.03, 0.64, 0.05),
          V3(0.02, 0.60, 0.07),
          V3(0.10, 0.56, 0.04),
          V3(0.16, 0.62, 0.04),
        ],
        [0.0091, 0.0104, 0.0104, 0.0104, 0.0104, 0.0104],
        "vein",
        { tubular: 60, radial: 7 },
      ),
      "peritubular-capillaries",
    )
  }

  /* ——— vasa recta: the straight counter-current vessel pairs beside the loop ——— */
  for (const dx of [-0.022, 0.036]) {
    add(
      tube(
        [
          V3(0.13 + dx, 0.52, -0.02),
          V3(0.132 + dx, 0.38, -0.025),
          V3(0.134 + dx, 0.22, -0.03),
          V3(0.136 + dx, 0.10, -0.03),
          V3(0.138 + dx, 0.22, -0.035),
          V3(0.14 + dx, 0.38, -0.04),
          V3(0.145 + dx, 0.53, -0.04),
        ],
        [0.0091, 0.0078, 0.0078, 0.0072, 0.0078, 0.0078, 0.0091],
        "vein",
        { tubular: 50, radial: 7 },
      ),
      "vasa-recta",
    )
  }

  return { group, parts }
}

/**
 * Fit the macro nephron beside the host scene's LEFT kidney (the more
 * negative-x of the kidney pair): the corpuscle rides just above the
 * kidney's upper pole (cortex level), the loop of Henle descends beside
 * the kidney's full height like a juxtamedullary nephron hanging into the
 * medulla, and the whole overlay stands one clear gap off the kidney so
 * both stay independently readable at every camera distance.
 */
export function fitNephronModel(group: THREE.Group, kidneyBox: THREE.Box3): void {
  const size = kidneyBox.getSize(new THREE.Vector3())
  const kidneyHeight = Math.max(size.y, size.x, size.z)
  // the model spans ~1.06 kidney-heights top to bottom at unit scale
  // (corpuscle 0.86 → duct exit -0.15, plus tubule spread) — scale it so
  // the macro model reads as a teaching magnification of one nephron.
  const scale = kidneyHeight * 1.28
  group.scale.setScalar(scale)
  // lateral clearance: the kidney's half-width plus the model's own spread
  // (the loop column reaches x ≈ 0.19 local) keeps the two from touching.
  const lateral = Math.min(size.x, size.z) * 0.5 + scale * 0.30
  // place the corpuscle at the upper pole, the duct exit just below the
  // lower pole — a juxtamedullary hang beside the kidney's lateral edge.
  const centerX = kidneyBox.min.x - lateral - size.x * 0.15
  const topY = kidneyBox.max.y - kidneyHeight * 0.10
  group.position.set(centerX, topY - scale * 0.86, kidneyBox.min.z + size.z * 0.35)
  group.updateMatrixWorld(true)
}
