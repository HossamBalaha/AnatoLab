import * as THREE from "three"
import { canonicalLayerOf } from '../layers'
import { blobMesh, nub, tube } from "../toolkit"
import type { Part } from "../toolkit"

/**
 * MaleSupplement.ts — the procedural completion of the male reproductive
 * assembly for real-mesh scenes. The BodyParts3D bundles carry only five
 * male meshes (testes, epididymis, penis, prostate, seminal vesicles); the
 * connecting anatomy — the ductus (vasa) deferentia, ejaculatory ducts,
 * bulbourethral glands and the scrotum — has no real geometry, so the
 * real-mesh upgrade dropped them and the male model read as a few floating
 * organs instead of a connected tract.
 *
 * The builder receives the anchor bounding boxes of the REAL meshes and
 * constructs the missing organs in world space directly against them:
 *
 * - ductus deferens: paired tubes from each epididymis/testis upper pole,
 *   ascending lateral to the pelvic wall, curving medially over the
 *   ampulla region behind the seminal vesicles, and descending into the
 *   prostate base — the classic "around the bladder" course;
 * - ejaculatory ducts: short paired tubes confluence-to-prostatic urethra;
 * - bulbourethral glands: pea-sized glands posterolateral to the urethral
 *   bulb below the prostate;
 * - scrotum: a skin-tone sac around the testes pair (superficial layer),
 *   with a subtle median raphe ridge.
 *
 * Every organ is registered under its own structure id from
 * public/data/anatomy/reproductive.json and hides under the female body
 * model through sex.ts.
 */

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** Anchor boxes the supplement is fitted against (real-mesh bounds). */
export interface MaleAnchors {
  testes: THREE.Box3
  prostate: THREE.Box3
  seminal: THREE.Box3
  /** the front z of the body skin over the genital band (the mons/crotch
   *  plane) — the scrotum hangs OUTSIDE this plane at the body surface.
   *  Absent on fragment scenes that carry no skin (the sac then keeps its
   *  in-situ fit around the testes). */
  genitalSkinZ?: number
}

/** Build the missing male organs in world space against the real anchors.
 *  `skipSids` names structures whose REAL geometry already rides the scene
 *  (e.g. the BodyParts3D deferent duct) — their procedural stand-ins are
 *  never built, so the two never stack. */
export function buildMaleSupplement(
  anchors: MaleAnchors,
  skipSids: ReadonlySet<string> = new Set(),
): { group: THREE.Group; parts: Part[] } {
  const group = new THREE.Group()
  const parts: Part[] = []

  // register a mesh as a pickable supplement part.
  const add = (mesh: THREE.Object3D, sid: string, layer = 4) => {
    const canonical = canonicalLayerOf(sid, layer)
    mesh.userData = { ...mesh.userData, sid, layer: canonical, male: true }
    group.add(mesh)
    parts.push({ mesh: mesh as THREE.Mesh, sid, layer: canonical })
  }

  // anchor reference points: the prostate center, the testes-pair box and
  // the seminal vesicles box define the course of every duct.
  const pro = anchors.prostate.getCenter(new THREE.Vector3())
  const proSize = anchors.prostate.getSize(new THREE.Vector3())
  const tSize = anchors.testes.getSize(new THREE.Vector3())
  const sSize = anchors.seminal.getSize(new THREE.Vector3())
  // the vertical extent of the duct ride: testis top → above the vesicles.
  const rideTop = anchors.seminal.max.y + sSize.y * 0.35
  // the duct scale follows the prostate width so the tubes stay in
  // proportion with the real glands at any body size.
  const ductR = Math.max(2.2, proSize.x * 0.045)

  /* ——— ductus (vas) deferens: epididymis → around the bladder → prostate ——— */
  for (const side of [-1, 1] as const) {
    if (skipSids.has("vas-deferens")) break
    // the testis pole of this side (the pair may ship as one merged mesh —
    // the side offset is derived from the box half width).
    const testisX = side * Math.max(tSize.x * 0.34, ductR * 2)
    const startX = anchors.testes.min.x + tSize.x / 2 + testisX
    const start = V3(startX, anchors.testes.max.y - tSize.y * 0.12, anchors.testes.min.z + tSize.z * 0.3)
    // the ampulla park: behind and above the seminal vesicles of this side.
    const ampX = pro.x + side * Math.max(sSize.x * 0.34, ductR * 2.2)
    const amp = V3(ampX, anchors.seminal.max.y + sSize.y * 0.12, anchors.seminal.min.z - sSize.z * 0.1)
    // the pelvic-wall climb and the medial hook into the prostate base.
    const climb = V3(startX + side * tSize.x * 0.18, (start.y + rideTop) / 2, amp.z - sSize.z * 0.25)
    const hookTop = V3(ampX, rideTop, amp.z)
    add(
      tube(
        [start, climb, hookTop, amp, V3(ampX * 0.72, pro.y + proSize.y * 0.55, amp.z + sSize.z * 0.18), V3(pro.x + side * proSize.x * 0.22, pro.y + proSize.y * 0.3, pro.z)],
        [ductR * 0.85, ductR * 0.8, ductR * 0.75, ductR * 0.95, ductR * 0.85, ductR * 0.8],
        "soft",
        { tubular: 60, radial: 9 },
      ),
      "vas-deferens",
    )

    /* ——— ejaculatory duct: ampulla confluence → prostatic urethra ——— */
    add(
      tube(
        [
          V3(ampX * 0.86, pro.y + proSize.y * 0.62, amp.z + sSize.z * 0.22),
          V3(pro.x + side * proSize.x * 0.16, pro.y + proSize.y * 0.18, pro.z + proSize.z * 0.1),
          V3(pro.x + side * ductR * 0.35, pro.y - proSize.y * 0.1, pro.z),
        ],
        [ductR * 0.55, ductR * 0.45, ductR * 0.35],
        "soft",
        { tubular: 16, radial: 8 },
      ),
      "ejaculatory-duct",
    )

    /* ——— bulbourethral gland: beside the urethral bulb below the prostate ——— */
    add(
      nub(
        V3(pro.x + side * (proSize.x * 0.5 + ductR * 1.4), pro.y - proSize.y * 1.05, pro.z - proSize.z * 0.15),
        Math.max(2.1, proSize.x * 0.055),
        "gland",
      ),
      "bulbourethral-glands",
    )
    // its little duct hooking toward the urethra.
    add(
      tube(
        [
          V3(pro.x + side * (proSize.x * 0.5 + ductR * 0.6), pro.y - proSize.y * 1.0, pro.z - proSize.z * 0.1),
          V3(pro.x + side * ductR * 0.6, pro.y - proSize.y * 1.25, pro.z),
        ],
        [ductR * 0.22, ductR * 0.16],
        "soft",
        { tubular: 8, radial: 6 },
      ),
      "bulbourethral-glands",
    )
  }

  /* ——— scrotum: the skin sac around the testes pair (superficial layer) ——— */
  {
    const center = anchors.testes.getCenter(new THREE.Vector3())
    // the sac hugs the testes with a little room and a natural downward taper.
    const sac = blobMesh(
      [
        V3(center.x, anchors.testes.max.y + tSize.y * 0.08, center.z),
        V3(center.x + tSize.x * 0.62, center.y + tSize.y * 0.1, center.z + tSize.z * 0.1),
        V3(center.x - tSize.x * 0.62, center.y + tSize.y * 0.1, center.z + tSize.z * 0.1),
        V3(center.x, anchors.testes.min.y - tSize.y * 0.1, center.z + tSize.z * 0.35),
        V3(center.x + tSize.x * 0.4, anchors.testes.min.y - tSize.y * 0.02, center.z - tSize.z * 0.3),
        V3(center.x - tSize.x * 0.4, anchors.testes.min.y - tSize.y * 0.02, center.z - tSize.z * 0.3),
      ],
      "skin",
    )
    sac.scale.set(1, 1.12, 1.02)
    // the median raphe: the subtle anterior ridge line where the sac fused.
    const raphe = tube(
      [
        V3(center.x, anchors.testes.max.y + tSize.y * 0.02, anchors.testes.max.z + tSize.z * 0.32),
        V3(center.x, center.y, anchors.testes.max.z + tSize.z * 0.42),
        V3(center.x, anchors.testes.min.y - tSize.y * 0.02, anchors.testes.min.z + tSize.z * 0.5),
      ],
      [0.9, 1.1, 0.9],
      "skin",
      { tubular: 18, radial: 6 },
    )
    // the surface seat: the real testes anchor sits INSIDE the pelvic skin,
    // so the in-situ sac rendered fully buried beneath the crotch (the
    // scrotum was invisible in every surface view — the final mesh revision
    // caught it ~30 mm behind the skin plane). The sac + raphe ride their
    // own sub-group translated to the genital skin plane: hanging ~14 mm
    // proud of the crotch and ~14 mm lower, the natural external pouch. The
    // internal testes stay in situ (the study view's ducts keep their
    // anchors) — the sac is the surface-layer anatomy the outside view shows.
    const scrotumGroup = new THREE.Group()
    scrotumGroup.add(sac)
    scrotumGroup.add(raphe)
    if (anchors.genitalSkinZ != null && Number.isFinite(anchors.genitalSkinZ)) {
      // the sac's own front extent in the in-situ placement
      sac.updateMatrixWorld(true)
      const sacBox = new THREE.Box3().setFromObject(sac)
      const dz = anchors.genitalSkinZ + 14 - sacBox.max.z
      scrotumGroup.position.set(0, -14, dz)
    }
    group.add(scrotumGroup)
    // register the sac and the raphe as the scrotum's pickable parts
    const registerSac = (mesh: THREE.Object3D) => {
      const canonical = canonicalLayerOf("scrotum", 1)
      mesh.userData = { ...mesh.userData, sid: "scrotum", layer: canonical, male: true }
      parts.push({ mesh: mesh as THREE.Mesh, sid: "scrotum", layer: canonical })
    }
    registerSac(sac)
    registerSac(raphe)
  }

  /* ——— the genital-aperture plug (the final mesh revision) ————————————
   * The male source skin carries an OPEN genital aperture around the penis
   * root, and at study distance its ragged rim read as a dark torn void at
   * the pubic base (the female side plugs hers with the vulva's perineal
   * patch — the male had nothing). A broad, thin skin-tone pad now seats
   * ~8 mm BEHIND the genital skin plane, spanning the aperture from inside:
   * the rim and the body's dark interior disappear behind it, the penis
   * rides proud of it through the opening, and the whole base reads as one
   * continuous skin surface. Surface-layer anatomy (layer 1) — it hides
   * with the skin in the study views exactly like the female patch. */
  if (anchors.genitalSkinZ != null && Number.isFinite(anchors.genitalSkinZ)) {
    const center = anchors.testes.getCenter(new THREE.Vector3())
    // the aperture's vertical extent: from below the testes to the prostate
    // base — the whole open region of the source skin
    const plugY0 = anchors.testes.min.y - 28
    const plugY1 = anchors.prostate.max.y + 6
    // the pad rides FLUSH with the genital skin plane: a plug seated behind
    // the plane rendered in the aperture's own shadow (dark, olive, read as
    // a torn void — the first cut's −6 mm seat). Flush with the surface it
    // catches the studio light like the surrounding skin and the jagged rim
    // walls disappear behind its front face.
    const plugZ = anchors.genitalSkinZ
    const plug = blobMesh(
      [
        // the outer ring rides a touch deeper so the pad's edge tucks under
        // the surrounding skin instead of cresting past it
        V3(center.x, plugY1 - 8, plugZ - 2),
        V3(center.x + 30, plugY1 - 18, plugZ - 2),
        V3(center.x - 30, plugY1 - 18, plugZ - 2),
        V3(center.x + 46, (plugY0 + plugY1) / 2, plugZ - 2),
        V3(center.x - 46, (plugY0 + plugY1) / 2, plugZ - 2),
        V3(center.x + 34, plugY0 + 16, plugZ - 2),
        V3(center.x - 34, plugY0 + 16, plugZ - 2),
        V3(center.x, plugY0, plugZ - 2),
        // the front face crowns a hair proud at the centre (the final
        // revision: the first cut's +3 crown control point left the blob's
        // own bulge standing 4.2 mm off the plane — a visible disc ledge;
        // +1.5 lands the surface ~2.5 mm proud, the pubic mound's natural
        // forward flow over the penis root and the seal the penis emerges
        // through)
        V3(center.x, (plugY0 + plugY1) / 2, plugZ + 1.5),
      ],
      "skin",
    )
    add(plug, "penis", 1)
  }

  return { group, parts }
}

/** Sids the male supplement provides — guards against procedural duplicates
 *  in hybrid scenes and feeds the sex-visibility rules. */
export const MALE_SUPPLEMENT_SIDS: readonly string[] = [
  "vas-deferens",
  "ejaculatory-duct",
  "bulbourethral-glands",
  "scrotum",
]

/** True when the scene carries every anchor the male supplement needs. */
export function maleAnchorsFrom(
  bySid: Map<string, { mesh: THREE.Object3D }[]>,
): MaleAnchors | null {
  const boxOf = (sid: string): THREE.Box3 | null => {
    const parts = bySid.get(sid)
    if (!parts || parts.length === 0) return null
    const box = new THREE.Box3()
    for (const p of parts) box.expandByObject(p.mesh)
    return box.isEmpty() ? null : box
  }
  const testes = boxOf("testes")
  const prostate = boxOf("prostate")
  const seminal = boxOf("seminal-vesicles")
  if (!testes || !prostate || !seminal) return null
  return { testes, prostate, seminal }
}
