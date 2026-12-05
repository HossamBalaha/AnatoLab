import * as THREE from "three"
import { canonicalLayerOf } from '../layers'
import { NIPPLE_LINE_STERNUM_FRACTION } from './FemaleBody'
import { blobMesh, nub, tube } from "../toolkit"
import { tissueMaterial } from "../materials"
import type { Part } from "../toolkit"

/**
 * FemaleSupplement.ts — the female reproductive assembly in anatomical
 * position, built at unit scale with the ORIGIN AT THE CERVIX. The uterine
 * body rises over the bladder dome (anteverted fundus), the ovaries sit
 * lateral at the pelvic brim as almond-shaped glands with visible surface
 * follicles, each tube ends in fanned fimbriae, and the vulva sub-group
 * (mons + vestibule hint) rides the canal's lower end so the external
 * genitalia sit at the true introitus instead of reading as a pasted-on
 * blob. The real-mesh bundles ship male geometry only; SceneManager scales
 * this supplement against the urinary-bladder mesh so the female body model
 * has real, pickable organs. The mammary glands live in their own `chest`
 * sub-group: they are placed by fitFemaleSupplement against the host scene's
 * sternum/rib-cage box when one exists (whole-body scenes) and hidden
 * otherwise.
 */

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

/**
 * Build the procedural vaginal canal + the external vulva sub-assembly
 * (EXP-17 redesign). The canal keeps the supplement contract (unit-length
 * along -y from the cervix origin, `femaleCanal` marker so the fit can
 * stretch/tilt it). The VULVA is now a SIBLING of the canal, not a child:
 * the canal fit scales non-uniformly (scale.y = canalLength) and the old
 * nested layout stretched the vulva with it — a squashed, floating cleft
 * that read as "not real skin". The redesign sculpts the vulva at its own
 * anatomical scale, designed in a unit frame where the full mons-to-
 * fourchette span is 1.0 and the group origin sits at the mid-cleft; the
 * fit parks that origin on the introitus target and scales it to the
 * measured introitus-to-symphysis distance.
 *
 * The surface set, top to bottom (local y): the mons pad (a soft fill that
 * rides UNDER the skin's own mons dome from the dimorphism warp), the
 * labia majora as full rounded skin-toned folds continuing the mons line
 * down around the cleft, the finer pigmented labia minora inside them,
 * the clitoral hood with a small glans hint beneath it, and the posterior
 * fourchette where the majora meet — plus the broad perineal patch that
 * plugs the male skin's genital aperture behind everything.
 */
export function buildCanalVulva(): { canal: THREE.Group; vulva: THREE.Group; parts: Part[] } {
  const canal = new THREE.Group()
  canal.userData.femaleCanal = true
  const parts: Part[] = []
  const register = (mesh: THREE.Object3D, sid: string, layer = 4) => {
    const canonical = canonicalLayerOf(sid, layer)
    mesh.userData = { ...mesh.userData, sid, layer: canonical, female: true }
    parts.push({ mesh: mesh as THREE.Mesh, sid, layer: canonical })
  }
  // The canal: a smooth muscular tube with the natural proximal-to-distal
  // profile — the vaginal vault flares under the cervix, the mid-portion
  // keeps a steady caliber, the introitus tightens at the vestibule. The
  // canal renders in the pink mucosal gland tone (the living vaginal
  // mucosa as seen at the introitus).
  const canalMesh = tube(
    [
      V3(0, 0.02, 0.05),
      V3(0, -0.16, 0.055),
      V3(0, -0.34, 0.06),
      V3(0, -0.52, 0.07),
      V3(0, -0.7, 0.085),
      V3(0, -0.86, 0.095),
      V3(0, -1, 0.1),
    ],
    [0.19, 0.165, 0.155, 0.15, 0.148, 0.158, 0.165],
    "gland",
    { tubular: 30, radial: 16 },
  )
  canal.add(canalMesh)
  register(canalMesh, "vagina")

  // ——— the vulva: the external genitalia as real surface anatomy ———
  // Designed in a unit frame (the full span ≈ 1.0 ≈ 95 mm at body scale)
  // whose origin plane IS the perineum skin plane (z+ = anterior): the
  // labial elements ride PROUD of the plane by their local z, the mons pad
  // and the plug sit BEHIND it — so once the fit parks the origin on the
  // perineum, the majora crest the surface, the minora peek between them
  // and the fill work never floats in front of the skin (the first EXP-17
  // cut put every element at a similar depth and the mons pad read as a
  // blob hovering off the body).
  const vulva = new THREE.Group()
  vulva.userData.femaleVulva = true
  // the perineal patch: the broad skin-tone pad that plugs the male source
  // skin's genital aperture — it rides BEHIND the plane (z −8), a deep
  // stopper the labia and the perineum skin both cover
  const patch = blobMesh(
    [
      V3(0, 0.28, -0.1),
      V3(0.42, 0.16, -0.06),
      V3(-0.42, 0.16, -0.06),
      V3(0.55, -0.14, -0.02),
      V3(-0.55, -0.14, -0.02),
      V3(0.4, -0.44, -0.06),
      V3(-0.4, -0.44, -0.06),
      V3(0, -0.6, -0.1),
      V3(0.18, -0.12, 0.02),
      V3(-0.18, -0.12, 0.02),
    ],
    "skin",
  )
  patch.scale.set(1.12, 0.92, 0.22)
  patch.position.set(0, -0.12, -0.08)
  vulva.add(patch)
  register(patch, "vulva", 1)
  // the mons pad: the soft fill that rides UNDER the skin's own mons dome
  // (the dimorphism warp raises the visible mound) — centered behind the
  // plane so it only guarantees the cleft's upper approach never gapes
  const mons = blobMesh(
    [
      V3(0, 0.46, -0.08),
      V3(0.3, 0.36, -0.05),
      V3(-0.3, 0.36, -0.05),
      V3(0.36, 0.22, -0.02),
      V3(-0.36, 0.22, -0.02),
      V3(0, 0.14, 0.02),
      V3(0.18, 0.32, 0.0),
      V3(-0.18, 0.32, 0.0),
      V3(0, 0.26, 0.03),
      V3(0, 0.14, -0.06),
    ],
    "skin",
  )
  mons.scale.set(1.0, 0.9, 0.5)
  vulva.add(mons)
  register(mons, "vulva", 1)
  // the labia majora: two full, soft, tapering skin folds framing the
  // cleft — from the mons line above, cresting the perineum plane at their
  // mid (z +16), tapering to the fourchette below. They are the front-most
  // broad element: the visible pudendal cleft the eye reads first
  for (const side of SIDES) {
    const lip = tube(
      [
        V3(side * 0.17, 0.34, 0.1),
        V3(side * 0.14, 0.14, 0.15),
        V3(side * 0.105, -0.16, 0.17),
        V3(side * 0.08, -0.4, 0.12),
        V3(side * 0.05, -0.58, 0.07),
      ],
      [0.105, 0.098, 0.084, 0.062, 0.038],
      "skin",
      { tubular: 28, radial: 12 },
    )
    vulva.add(lip)
    register(lip, "vulva", 1)
    // the labia minora: the finer inner folds, cresting just proud of the
    // majora at the vestibular lips (z +18 mid) — PIGMENTED SKIN, the
    // naturally darker cutaneous tone of the region, thin enough to read
    // as folds rather than the columns the first cut painted. Their upper
    // ends meet under the clitoral hood (local y 0 — the top of the
    // vestibule, no longer reaching up past the hood's rim)
    const inner = tube(
      [
        V3(side * 0.062, 0.02, 0.14),
        V3(side * 0.052, -0.12, 0.185),
        V3(side * 0.042, -0.32, 0.165),
        V3(side * 0.026, -0.48, 0.1),
      ],
      [0.048, 0.04, 0.028, 0.014],
      "skinDark",
      { tubular: 24, radial: 10 },
    )
    vulva.add(inner)
    register(inner, "vulva", 1)
  }
  // the clitoral hood: the small transverse fold crowning the vestibule's
  // upper rim — where the labia minora meet just below the pubic arch
  // (EXP-18 recalibration: the first cut parked it at local +0.24, riding ON
  // the mons pad ~45 mm above the pubic arch — the clitoris now sits at
  // local −0.25, the true top-of-vestibule position just under the arch)
  const hood = nub(V3(0, -0.25, 0.14), 0.062, "skin")
  hood.scale.set(1.05, 0.55, 0.5)
  vulva.add(hood)
  register(hood, "vulva", 1)
  // the glans hint: a tiny pigmented nub tucked just under the hood's rim
  const glans = nub(V3(0, -0.31, 0.155), 0.028, "skinDark")
  glans.scale.set(0.9, 0.7, 0.55)
  vulva.add(glans)
  register(glans, "vulva", 1)
  // the posterior fourchette: the small junction where the majora meet
  // below the vestibule — the detail that closes the cleft naturally
  const fourchette = nub(V3(0, -0.6, 0.05), 0.038, "skin")
  fourchette.scale.set(1.2, 0.5, 0.42)
  vulva.add(fourchette)
  register(fourchette, "vulva", 1)
  return { canal, vulva, parts }
}

/**
 * Build the breast SURFACE detail pair (EXP-17): the areola + nipple of
 * each breast as pigmented skin riding ON the sculpted skin domes. These
 * are the only breast meshes meant to be SEEN with the skin layer on — the
 * gland pair stays tucked behind the surface, so the chest reads as one
 * continuous skin surface with natural surface finish. The group rides the
 * supplement at WORLD scale (the fit cancels the supplement's own
 * transform), so the detail's local units are millimetres and the surfacing
 * pass seats each breast unit directly on the measured skin. Per-breast
 * sub-groups carry userData.detailSide = ±1 so the pass can find them.
 */
export function buildSurfaceDetail(): { detail: THREE.Group; parts: Part[] } {
  const detail = new THREE.Group()
  detail.userData.femaleSurfaceDetail = true
  const parts: Part[] = []
  for (const side of SIDES) {
    const breast = new THREE.Group()
    breast.userData.detailSide = side
    // the areola: the pigmented, gently DOMED disc — a real areola is a
    // raised skin region (~30 mm across with a soft tubercle), so the
    // z-scale lifts its centre ~3 mm off the dome instead of painting a
    // flat decal edge on it
    const areola = new THREE.Mesh(new THREE.SphereGeometry(14.5, 22, 16), tissueMaterial("skinDark"))
    areola.scale.set(1.0, 0.94, 0.22)
    breast.add(areola)
    // the nipple: the small erect projection at the areola's centre,
    // pointing forward with a slight outward cant
    const nipple = new THREE.Mesh(new THREE.CapsuleGeometry(4.2, 4.5, 8, 14), tissueMaterial("skinDark"))
    nipple.rotation.x = Math.PI / 2
    nipple.rotation.y = side * 0.16
    nipple.position.set(side * 2.0, -1.0, 5.6)
    breast.add(nipple)
    detail.add(breast)
    const register = (mesh: THREE.Object3D, sid: string, layer: number) => {
      const canonical = canonicalLayerOf(sid, layer)
      mesh.userData = { ...mesh.userData, sid, layer: canonical, female: true }
      parts.push({ mesh: mesh as THREE.Mesh, sid, layer: canonical })
    }
    register(areola, "mammary-glands", 0)
    register(nipple, "mammary-glands", 0)
  }
  return { detail, parts }
}

/**
 * Build the female pelvic assembly at unit scale (origin = cervix, uterus
 * ~1.8 units tall above it, unit-length vaginal canal below) plus the chest
 * sub-group carrying the mammary glands. SceneManager fits all parts of the
 * group.
 */
export function buildFemaleSupplement(): { group: THREE.Group; parts: Part[]; chest: THREE.Group; surfaceDetail: THREE.Group } {
  const group = new THREE.Group()
  const parts: Part[] = []
  const add = (mesh: THREE.Object3D, sid: string, layer = 4) => {
    const canonical = canonicalLayerOf(sid, layer)
    mesh.userData = { ...mesh.userData, sid, layer: canonical, female: true }
    group.add(mesh)
    parts.push({ mesh: mesh as THREE.Mesh, sid, layer: canonical })
  }
  // register a part WITHOUT joining the pelvic group — the mammary meshes
  // live in the chest sub-group and the canal mesh in the canal sub-group,
  // so the group-adding helper must be bypassed (Object3D.add re-parents,
  // which once pulled the breasts back out of the chest group).
  const register = (mesh: THREE.Object3D, sid: string, layer = 4) => {
    const canonical = canonicalLayerOf(sid, layer)
    mesh.userData = { ...mesh.userData, sid, layer: canonical, female: true }
    parts.push({ mesh: mesh as THREE.Mesh, sid, layer: canonical })
  }

  // Uterus: a pear-shaped body — fundus wide and tilted forward (anteverted
  // over the bladder dome), isthmus narrowing to the cervix at the origin.
  const uterus = blobMesh(
    [
      V3(0, 1.82, 0.34),
      V3(0.42, 1.62, 0.32),
      V3(0.52, 1.05, 0.24),
      V3(0.34, 0.5, 0.16),
      V3(0.15, 0.12, 0.1),
      V3(0, 0, 0.04),
      V3(-0.15, 0.12, 0.1),
      V3(-0.34, 0.5, 0.16),
      V3(-0.52, 1.05, 0.24),
      V3(-0.42, 1.62, 0.32),
    ],
    "organ",
  )
  uterus.scale.set(1, 1, 0.72)
  add(uterus, "uterus")

  // Cervix: the firm neck where the uterus meets the vaginal vault.
  const cervix = nub(V3(0, 0.05, 0.06), 0.17, "organ")
  cervix.scale.set(1, 0.9, 0.85)
  add(cervix, "uterus")

  // Fallopian tubes: from the fundus corners arcing out and curving down to
  // each ovary — the ampulla flares, the isthmus narrows toward the uterus,
  // and the fimbrial end fans open over the ovary's upper pole.
  for (const side of SIDES) {
    const tubeMesh = tube(
      [
        V3(side * 0.22, 1.5, 0.26),
        V3(side * 0.62, 1.52, 0.14),
        V3(side * 0.92, 1.36, 0.02),
        V3(side * 1.0, 1.12, -0.02),
      ],
      [0.045, 0.06, 0.055, 0.04],
      "soft",
      { tubular: 22 },
    )
    add(tubeMesh, "fallopian-tubes")
    // fimbriae: a fan of tiny fingers curling over the ovarian pole — the
    // infundibulum's picking-up hand, modeled as slender tapered tubes.
    for (let f = 0; f < 5; f++) {
      const angle = -0.5 + f * 0.25
      const finger = tube(
        [
          V3(side * 1.0, 1.14, -0.02),
          V3(side * (1.0 + 0.14 * Math.cos(angle)), 1.1 + 0.16 * Math.sin(angle), -0.06),
          V3(side * (1.0 + 0.26 * Math.cos(angle)), 1.02 + 0.3 * Math.sin(angle), -0.1),
        ],
        [0.028, 0.02, 0.012],
        "soft",
        { tubular: 8 },
      )
      add(finger, "fallopian-tubes")
    }
  }

  // Ovaries: almond-shaped glands (blobMesh control points, not bare
  // spheres) lateral to the uterus at the pelvic brim, each carrying a few
  // surface follicle nubs so the gland reads as an ovary at body scale.
  for (const side of SIDES) {
    const ovary = blobMesh(
      [
        V3(0, 0.5, 0),
        V3(0.28, 0.28, 0.1),
        V3(0.34, 0, 0.08),
        V3(0.28, -0.28, 0),
        V3(0, -0.5, -0.04),
        V3(-0.28, -0.28, 0),
        V3(-0.34, 0, 0.04),
        V3(-0.28, 0.28, 0.06),
        V3(0, 0.22, 0.16),
        V3(0, -0.22, 0.12),
      ],
      "gland",
    )
    ovary.scale.set(0.8, 1, 0.55)
    ovary.position.set(side * 1.04, 1.0, -0.04)
    ovary.rotation.z = side * 0.45
    add(ovary, "ovaries")
    // developing follicles: small surficial blisters over the free border —
    // the classic "cluster of grapes" surface of an active ovary
    for (let k = 0; k < 4; k++) {
      const fy = -0.22 + k * 0.15
      const follicle = nub(V3(side * 1.04 + side * 0.16 * (k % 2 === 0 ? 1 : -1), 1.0 + fy, -0.04 + 0.14), 0.06, "gland")
      add(follicle, "ovaries")
    }
  }

  // The vaginal canal + external vulva: the shared procedural sub-assembly
  // (unit-length canal along -y from the cervix origin; the vulva is a
  // SIBLING at the supplement root so the canal's non-uniform stretch never
  // distorts it) — extracted so the REAL-mesh (HRA) loader reuses the exact
  // same organs.
  const { canal, vulva, parts: canalParts } = buildCanalVulva()
  group.add(canal)
  group.add(vulva)
  parts.push(...canalParts)

  // Ligament hints (broad ligament wings) keep the assembly readable.
  for (const side of SIDES) {
    const wing = tube(
      [V3(side * 0.1, 0.35, 0.06), V3(side * 0.5, 0.6, 0.06), V3(side * 0.9, 1.0, 0.02)],
      [0.024, 0.02, 0.016],
      "soft",
      { tubular: 12 },
    )
    wing.visible = false
    add(wing, "uterus")
  }

  // Breasts — the GLAND pair only (EXP-17): a teardrop-shaped pair
  // pointing anteriorly, laid out around the chest sub-group's own origin
  // (y = 0 at the pair's centre, x ±0.55 spacing, protruding to +z). The
  // pair is the breast's inner volume — the fat and glandular tissue the
  // study view (skin layer hidden / X-ray) shows INSIDE the sculpted skin
  // domes; the visible surface finish (areola + nipple) lives in the
  // separate surface-detail group so the two never fight over the same
  // placement. fitFemaleSupplement tucks the pair against the chest wall
  // at the shared nipple line.
  const chest = new THREE.Group()
  // marker so fitFemaleSupplement can find the chest sub-group on every refit
  chest.userData.femaleChest = true
  for (const side of SIDES) {
    const breast = blobMesh(
      [
        V3(0, 0.36, 0.18),
        V3(0, 0.24, 0.5),
        V3(0, -0.02, 0.58),
        V3(0, -0.26, 0.5),
        V3(0, -0.38, 0.16),
        V3(0.44, 0, 0.24),
        V3(-0.44, 0, 0.24),
        V3(0, 0, -0.1),
      ],
      "gland",
    )
    breast.position.set(side * 0.55, 0, 0.35)
    breast.scale.set(1, 0.85, 1)
    // per-breast marker: the surfacing pass seats EACH breast under its own
    // sculpted dome (EXP-19 — the same contract the split HRA halves carry)
    breast.userData.breastSide = side
    chest.add(breast)
    register(breast, "mammary-glands", 1)
  }
  group.add(chest)

  // the breast surface detail (areola + nipple pair) — the pigmented-skin
  // finish that rides ON the skin domes at the shared nipple line
  const { detail, parts: detailParts } = buildSurfaceDetail()
  group.add(detail)
  parts.push(...detailParts)

  return { group, parts, chest, surfaceDetail: detail }
}

/** Sids the female supplement provides — hybrid real-mesh scenes must never
 *  add procedural duplicates of them on top of the fitted assembly. */
export const FEMALE_SUPPLEMENT_SIDS: readonly string[] = [
  "uterus",
  "fallopian-tubes",
  "ovaries",
  "vagina",
  "vulva",
  "mammary-glands",
]

/** Optional pelvic landmarks the fit can key the external genitalia
 *  against — when the host scene carries them the vulva and the canal land
 *  on the TRUE perineum instead of a bladder-derived estimate: the rectum's
 *  lower end (the anus) anchors the introitus height, the urethra's front
 *  face anchors the vestibule plane. */
export interface FemalePelvicRefs {
  /** the rectum's world box — its lower end is the anal orifice */
  rectumBox?: THREE.Box3 | null
  /** the urethra's world box — its front face rides the vestibule plane */
  urethraBox?: THREE.Box3 | null
}

/**
 * Fit a supplement group against an anchor bounding box (the urinary bladder
 * in whole-body scenes, the prostate / seminal vesicles elsewhere):
 *
 * - the group ORIGIN is the cervix, parked mid-anchor height and slightly
 *   posterior — the anteverted uterine body then rises over the anchor's
 *   dome exactly like the uterus rides the bladder (a 0.15 rad forward
 *   tilt leans the fundus onto the dome's anterior face);
 * - the INTROITUS (the vaginal opening — the vestibule's plane): when the
 *   pelvic refs are present, ~22 mm above the anus (the true perineal
 *   body) on the urethra's front plane — the old estimate (0.95
 *   anchor-heights below the bladder floor) landed the whole cleft BELOW
 *   the anal level, the vulva hanging under the perineum (EXP-18);
 * - the vaginal canal sub-group is stretched (scale.y) and tilted
 *   (rotation.x) so its lower end lands on that introitus target;
 * - the VULVA sub-group parks its mid-cleft origin ~55% of the measured
 *   mons-to-fourchette span above the introitus, scaled to that anatomy
 *   (the canal's stretch never touches it — it is a sibling, not a child);
 * - the mammary GLAND chest sub-group tucks against the chest wall at the
 *   shared nipple line (NIPPLE_LINE_STERNUM_FRACTION of the sternum, the
 *   same line the dimorphism warp sculpts its domes around);
 * - the breast SURFACE detail sub-group rides at WORLD scale — the
 *   manager's surfacing pass seats each unit on the measured skin domes;
 * - with no `chestBox` (fragment scenes carry no chest context) the chest
 *   pair and the surface detail both stay hidden.
 */
export function fitFemaleSupplement(
  group: THREE.Group,
  anchorBox: THREE.Box3,
  chestBox?: THREE.Box3 | null,
  sternumBox?: THREE.Box3 | null,
  pelvic?: FemalePelvicRefs,
): void {
  const size = anchorBox.getSize(new THREE.Vector3())
  const center = anchorBox.getCenter(new THREE.Vector3())
  const scale = Math.max(size.y, size.x) * 0.62
  group.scale.setScalar(scale)
  // the anteversion tilt: the fundus leans forward over the anchor dome —
  // negative rotation.x swings the +y growth toward the body's anterior.
  group.rotation.x = -0.15
  // the cervix target: mid-anchor height, slightly posterior — the uterus
  // rises from it over the anchor's dome, the canal descends from it toward
  // the introitus between the urethral meatus and the anus.
  const cervix = new THREE.Vector3(
    center.x,
    anchorBox.min.y + size.y * 0.45,
    anchorBox.min.z + size.z * 0.25,
  )
  group.position.copy(cervix)
  // the introitus target: the vaginal opening on the perineum. With the
  // pelvic refs (whole-body scenes) it rides ~22 mm above the anus — the
  // true perineal-body length — on the vestibule plane at the urethra's
  // front face. The bladder-only fallback keeps the old shape but HALF the
  // drop: the old 0.95-anchor-heights estimate hung the whole cleft below
  // the anal level (EXP-18, the "genital not on the correct place" defect)
  const introitus = new THREE.Vector3(
    center.x,
    pelvic?.rectumBox
      ? pelvic.rectumBox.min.y + 22
      : anchorBox.min.y - size.y * 0.4,
    pelvic?.urethraBox
      ? pelvic.urethraBox.max.z - 6
      : anchorBox.max.z + size.z * 2.4,
  )
  // the canal is unit-length along -y: stretch it to the cervix→introitus
  // distance (in group-local units) and tilt it so the lower end swings
  // forward onto the introitus target.
  const canal = group.children.find((child) => child.userData?.femaleCanal === true)
  if (canal) {
    const delta = introitus.clone().sub(cervix).divideScalar(scale)
    const canalLength = Math.max(0.5, delta.length())
    // atan2(forward drop, downward run) — negative rotation.x swings the
    // -y tip toward +z (the body's anterior).
    const tilt = Math.atan2(Math.max(0, delta.z), Math.max(1e-3, -delta.y))
    // the canal's own tilt composes with the group anteversion — the
    // rotation is set in the group's local frame, so subtract the group's
    // forward lean to keep the tip on the introitus target.
    canal.scale.set(1, canalLength, 1)
    canal.rotation.x = -tilt - group.rotation.x
  }
  group.updateMatrixWorld(true)
  // the vulva: park its mid-cleft origin on the introitus and scale it to
  // the measured introitus-to-anchor-top anatomy (the local design spans
  // 1.0 from the mons crown to the fourchette base — see buildCanalVulva)
  const vulva = group.children.find((child) => child.userData?.femaleVulva === true)
  if (vulva) {
    // the cleft's own anatomy scale: the adult mons-to-fourchette span runs
    // ~85–100 mm. The floor sits at 88 (the old 70 floor let a
    // bladder-derived estimate shrink the whole cleft to a 64 mm slit whose
    // labia read as a faint crease — the "genitals not in the correct place"
    // defect); the ceiling keeps oversized anchors from bloating it.
    const spanMm = THREE.MathUtils.clamp(anchorBox.max.y + 18 - introitus.y, 88, 120)
    // the mid-cleft origin rides ~55% up the span from the introitus (the
    // vestibule is the LOWER third of the cleft) — world target first
    const vulvaOrigin = introitus.clone()
    vulvaOrigin.y += spanMm * 0.55
    vulvaOrigin.z += spanMm * 0.06
    // group-local placement through the inverse world matrix (the group
    // carries the anteversion tilt, so world deltas must rotate back)
    const inv = new THREE.Matrix4().copy(group.matrixWorld).invert()
    const local = vulvaOrigin.clone().applyMatrix4(inv)
    vulva.position.copy(local)
    vulva.scale.setScalar(spanMm / scale)
    vulva.rotation.set(0, 0, 0)
    vulva.updateMatrixWorld(true)
  }
  // the surface detail: cancel the group's transform so the detail's local
  // frame IS the world frame (local units = millimetres) — the surfacing
  // pass then seats each areola unit directly on the measured skin
  const detail = group.children.find((child) => child.userData?.femaleSurfaceDetail === true)
  if (detail) {
    const inv2 = new THREE.Matrix4().copy(group.matrixWorld).invert()
    const pos = new THREE.Vector3()
    const quat = new THREE.Quaternion()
    const scl = new THREE.Vector3()
    inv2.decompose(pos, quat, scl)
    detail.position.copy(pos)
    detail.quaternion.copy(quat)
    detail.scale.copy(scl)
    detail.updateMatrixWorld(true)
  }
  // ——— the chest: the gland pair against the chest wall at the shared
  // nipple line ———
  const chest = group.children.find((child) => child.userData?.femaleChest === true)
  if (!chest) return
  if (!chestBox) {
    // No chest context in the host scene — the pair and its surface detail
    // would only ever float in empty space, so both stay hidden (the
    // pelvic assembly still shows).
    chest.visible = false
    if (detail) detail.visible = false
    return
  }
  chest.visible = true
  if (detail) detail.visible = true
  // the shared nipple line: the SAME fraction of the sternum the warp
  // sculpts its domes around (EXP-17) — one line, never two breast
  // positions again. Without a sternum box (fragment hosts) fall back to
  // 62% of the chest box height, which measured within ~8 mm of the
  // sternal line on the real mesh.
  const sternum = sternumBox ?? chestBox
  const sternumH = sternum.max.y - sternum.min.y
  const nippleY = sternum.max.y - sternumH * NIPPLE_LINE_STERNUM_FRACTION
  // the pair spans ≈1.98 local units edge-to-edge; the gland volume fills
  // the dome interior, so the pair's width targets ≈ 1.55× the intended
  // nipple spacing (the mound skirts are wider than the areolae)
  const chestWidth = chestBox.max.x - chestBox.min.x
  const spacing = THREE.MathUtils.clamp(chestWidth * 0.33, 92, 118)
  const breastScale = (spacing * 1.55) / 1.98
  // the pair's vertical centre rides ~12 mm above the line (the teardrop
  // hangs: the nipple sits below the pair's mid-height)
  const chestZ = chestBox.max.z - breastScale * 0.5
  chest.scale.setScalar(breastScale / scale)
  chest.position.set(
    ((chestBox.min.x + chestBox.max.x) / 2 - group.position.x) / scale,
    (nippleY + 12 - group.position.y) / scale,
    (chestZ - group.position.z) / scale,
  )
  chest.rotation.set(0, 0, 0)
  chest.updateMatrixWorld(true)
}
