import * as THREE from 'three'
import { belly, blobMesh, latheAt, nub, noisyBlob, tube } from '../toolkit'
import { finishScene, part, type BuiltScene } from './base'

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

/** The torso lathe's own silhouette profile — the single source shared by
 *  the shell's lathe and the surface-riding gland dots below, so the two can
 *  never drift apart again. Each pair is [radius, profileY] (latheAt's own
 *  order); world y = 232 + profileY. */
const TORSO_PROFILE: [number, number][] = [
  [10, 0], [26, 6], [36, 12], [42, 20], [45, 28], [46, 40], [47, 54],
  [46, 72], [44, 88], [43, 100], [43, 116], [45, 130], [48, 146], [47, 158],
  [36, 164], [16, 170],
]

/** A point ON the torso shell's own surface at height yy and azimuth φ
 *  (0° = patient front, 180° = back) — used by the gland dots so every
 *  marker rides the skin instead of hovering in air or burying deep. */
function torsoSurface(yy: number, phiDeg: number): THREE.Vector3 {
  const t = Math.max(0, Math.min(170, yy - 232))
  let r = TORSO_PROFILE[TORSO_PROFILE.length - 1]![0]
  for (let i = 0; i < TORSO_PROFILE.length - 1; i++) {
    const [r0, y0] = TORSO_PROFILE[i]!
    const [r1, y1] = TORSO_PROFILE[i + 1]!
    if (t >= y0 && t <= y1) {
      const k = (t - y0) / Math.max(1e-6, y1 - y0)
      r = r0 + (r1 - r0) * k
      break
    }
  }
  const phi = (phiDeg * Math.PI) / 180
  return V3(r * Math.sin(phi), yy, 4 + 0.78 * r * Math.cos(phi))
}

/**
 * Integumentary: the body shell ("phantom" in 3D, matching the 2D brand
 * silhouette) plus hair, nails, and gland dots on the surface.
 */
export function buildIntegumentary(): BuiltScene {
  const group = new THREE.Group()
  const parts: ReturnType<typeof part>[] = []
  const add = (o: THREE.Object3D, sid: string, layer = 0) => {
    group.add(o)
    parts.push(part(o, sid, layer))
  }

  /* skin shell */
  {
    const g = new THREE.Group()
    const mat = (nub(V3(0, 0, 0), 1, 'skin').material as THREE.MeshStandardMaterial).clone()
    mat.transparent = true
    mat.opacity = 0.94
    mat.roughness = 0.75
    // head — a full anatomical head blob (skull dome + temples + face + jaw),
    // built from a control ring that follows every facial landmark: the
    // crown reaches y≈452, the temples flare to ±24, the occiput drops to
    // z≈-25, the brow and orbits ride z 27-29, the lips reach z≈32 and the
    // chin closes at y≈391. The old 21-unit sphere ended at y=402 and z=23,
    // so the masseter, temporalis, buccinator, orbicularis rings, tongue and
    // both eye globes all rendered OUTSIDE the face — the head now contains
    // every facial structure the other systems place at these landmarks.
    // SKULL-ROOM: the crown-back ring gained control mass at the occipital
    // poles (±14..16 at y 446-448, z -20..-26) — the old weighted-average
    // surface sagged there and the parietal/occipital bones poked through
    // the scalp at the back of the head.
    const head = blobMesh(
      [
        // crown + upper skull ring
        V3(0, 452, 2), V3(10, 449, 14), V3(-10, 449, 14),
        V3(20, 445, 2), V3(-20, 445, 2), V3(16, 448, -18), V3(-16, 448, -18), V3(0, 447, -28),
        // the occipital poles — added skull room behind the crown
        V3(14, 448, -20), V3(-14, 448, -20), V3(18, 444, -16), V3(-18, 444, -16), V3(0, 449, -20),
        // the parietal shelf — extra crown-room over the temple corners
        V3(22, 446, -8), V3(-22, 446, -8), V3(24, 442, -2), V3(-24, 442, -2),
        // mid skull: forehead, temples, occiput (extended back so the
        // cerebellum and occipital lobe stay inside the skull)
        V3(0, 444, 23), V3(16, 440, 18), V3(-16, 440, 18),
        V3(24, 434, 0), V3(-24, 434, 0), V3(20, 436, -23), V3(-20, 436, -23), V3(0, 438, -32),
        // face: brow ridge, orbit rim, cheekbone, mid-face
        V3(12, 427, 28), V3(-12, 427, 28), V3(9, 421, 29), V3(-9, 421, 29),
        V3(20, 414, 18), V3(-20, 414, 18), V3(0, 417, 31),
        // jaw: lateral ramus, angle, mouth corners, lips, chin — with
        // cheek + underside-back fill so the jaw hinge and the foramen
        // magnum's rim stay inside the head's own lower shell
        V3(24, 405, 6), V3(-24, 405, 6), V3(19, 397, 16), V3(-19, 397, 16),
        V3(17, 404, 18), V3(-17, 404, 18), V3(13, 402, -13), V3(-13, 402, -13),
        V3(0, 399, -14),
        V3(16, 403, 24), V3(-16, 403, 24), V3(0, 409, 32), V3(0, 395, 31),
        V3(10, 394, 26), V3(-10, 394, 26), V3(0, 391, 23),
      ],
      'skin',
    )
    head.material = mat
    head.userData.customMat = mat
    g.add(head)
    // neck — an ELLIPTICAL lathe (NECK-OVAL): the old circular capsule
    // reached only z≈-2.5 at the back, so the whole cervical spine, the
    // trapezius floor and the cerebellum's tail rendered through an open
    // back of the neck. The lathe runs y 372-412 as an x-narrow, z-deep
    // oval centred at z≈4: the base opens against the shoulders and the
    // top tucks inside the jaw (the head blob swallows it from y≈404).
    const neck = latheAt(
      [
        [13, 0], [14, 8], [14, 18], [13, 26], [10.5, 34], [8, 40],
      ],
      V3(0, 372, 0),
      'skin',
      30,
    )
    neck.scale.set(0.88, 1, 1.55)
    neck.position.set(0, 372, 4)
    neck.material = mat
    neck.userData.customMat = mat
    g.add(neck)
    // torso — a LATHED silhouette (TORSO-LATHE): the old blob's
    // weighted-average surface collapsed at both ends (the actual geometry
    // spanned only y 255-376 while its own control points reached 228-396),
    // leaving the whole shoulder girdle and the pelvis hanging OUTSIDE the
    // shell — the clavicle, scapula, humeral head, upper trapezius,
    // supraspinatus, the lumbar spine, sacrum, hip bones and every
    // gluteal/levator part poked through open skin. The lathe is revolved
    // from the landmark table's own silhouette and squashed to an oval
    // (z×0.78, centred z=4) so the chest reads deeper than the back:
    // crotch y 232 → hips y 292 (r≈46) → waist y 332-348 → chest y 362 →
    // shoulders y 378-390 (r≈47-48) → the trapezius slope y 396-400.
    const torso = latheAt(
      TORSO_PROFILE,
      V3(0, 232, 0),
      'skin',
      40,
    )
    torso.scale.set(1, 1, 0.78)
    torso.position.set(0, 232, 4)
    torso.material = mat
    torso.userData.customMat = mat
    g.add(torso)
    // perineum + gluteal floor — the closed crotch wedge (PERINEUM-FLOOR):
    // below the torso's pelvic outlet (y<232) the old shell had NOTHING
    // between the legs, so the sacrum, coccyx, levator ani, rectum and
    // urethra hung in open air. One deep soft-tissue ellipsoid spans the
    // saddle from the tailbone (y≈155) up into the torso's own outlet,
    // with two gluteal cheeks closing the seat behind it.
    const perineum = nub(V3(0, 205, -2), 28, 'skin')
    perineum.scale.set(0.9, 1.8, 1.05)
    perineum.material = mat
    perineum.userData.customMat = mat
    g.add(perineum)
    for (const s of SIDES) {
      const cheek = nub(V3(s * 15, 233, -11), 15, 'skin')
      cheek.scale.set(1, 1.5, 1.3)
      cheek.material = mat
      cheek.userData.customMat = mat
      g.add(cheek)
    }
    // the upper-back wedges (BACK-WEDGES): the trunk lathe's elliptical
    // cross-section thins too fast at the back corners, leaving the
    // scapular blades (and the rotator cuff + rhomboid + erector mass
    // over them) outside the shell at the shoulder-blade corners. Two
    // soft-tissue wedges close the upper back's own true profile.
    for (const s of SIDES) {
      const backWedge = nub(V3(s * 27, 352, -16), 20, 'skin')
      backWedge.scale.set(1.15, 1.75, 0.65)
      backWedge.material = mat
      backWedge.userData.customMat = mat
      g.add(backWedge)
    }
    // limbs
    for (const s of SIDES) {
      // the arm tube — extended UP over the deltoid cap (the old top ring
      // at y=386 left the humeral head and the whole shoulder girdle open
      // between the neck, the torso and the arm) and pulled onto the arm
      // column's OWN axis (ARM-SEAT: the old z 6-13 centers trailed the
      // triceps belly 5+ units behind the wall; the tube now centres z 3-9
      // so the biceps/triceps compartments both sit inside it)
      const arm = tube(
        [
          V3(s * 47.5, 396, 2), V3(s * 50.5, 386, 3), V3(s * 48.5, 360, 5), V3(s * 45.5, 330, 5),
          V3(s * 44.5, 300, 6), V3(s * 44, 268, 8), V3(s * 44, 236, 9.5),
        ],
        [10.5, 10.4, 9.6, 8.8, 8.2, 7.6, 9.4],
        'skin',
        { tubular: 44 },
      )
      arm.material = mat
      arm.userData.customMat = mat
      g.add(arm)
      // the palm — widened to carry the finger fan (the old x half-span
      // of 8.8 let the thumb and pinky metacarpals poke out the sides)
      const palm = nub(V3(s * 46, 230, 14), 8, 'skin')
      palm.scale.set(1.4, 1.3, 0.6)
      palm.material = mat
      palm.userData.customMat = mat
      g.add(palm)
      // the fingers — FINGER-SKIN: five capsules from the palm's distal
      // edge to the fingertips, matching the skeletal fan exactly (the
      // old shell was a mitten: every finger bone below y≈219 rendered
      // outside the skin). The thumb rides the palm's medial edge,
      // forward of the finger row.
      for (let f = 0; f < 5; f++) {
        if (f === 0) {
          const thumb = belly(
            V3(s * (46 - 8.8), 228, 13),
            V3(s * (46 - 8.8), 213, 15),
            3,
            'skin',
          )
          thumb.material = mat
          thumb.userData.customMat = mat
          g.add(thumb)
          continue
        }
        const fx = s * (46 + (f - 2) * 4.4)
        const finger = belly(V3(fx, 226, 11), V3(fx, 210 + Math.abs(f - 2) * 1.5, 11), 2.8, 'skin')
        finger.material = mat
        finger.userData.customMat = mat
        g.add(finger)
      }
      // the leg tube — extended DOWN to the ankle (the old bottom ring at
      // y=60 left the gastrocnemius-soleus/Achilles insertions and the
      // tibial/fibular malleoli open above the foot)
      const leg = tube(
        [
          V3(s * 20, 240, 8), V3(s * 19, 210, 8), V3(s * 18, 180, 6),
          V3(s * 18, 150, 6), V3(s * 17, 120, 4), V3(s * 17, 90, 2), V3(s * 17, 64, 2),
          V3(s * 17, 52, 3),
        ],
        [17, 15, 13.5, 12, 10.5, 9.5, 9, 9.4],
        'skin',
        { tubular: 46 },
      )
      leg.material = mat
      leg.userData.customMat = mat
      g.add(leg)
      // the calf bulge (CALF-SEAT): the gastrocnemius-soleus mass rides
      // POSTERIOR to the shin axis — the plain tube's back wall (z≈-7) sat
      // 3-5 units in front of the muscle bellies and the Achilles; the
      // bulge closes the calf's true profile behind the shin.
      const calf = nub(V3(s * 17, 100, -2), 10.5, 'skin')
      calf.scale.set(0.72, 3.0, 1.25)
      calf.material = mat
      calf.userData.customMat = mat
      g.add(calf)
      // the foot — grown to the heel/toe landmarks (the old z half-span
      // 17.1 stopped the shell at z≈-7 while the heel landmark sits at
      // z≈-12, and the widened x span now carries all five toes)
      const foot = nub(V3(s * 17, 44, 9), 9.5, 'skin')
      foot.scale.set(1.25, 0.8, 2.15)
      foot.material = mat
      foot.userData.customMat = mat
      g.add(foot)
    }
    add(g, 'skin', 0)
  }

  /* hair: scalp cap */
  {
    const g = new THREE.Group()
    // scalp cap sized to the strengthened head blob (SKULL-ROOM): it drapes
    // the skull dome from the occiput (z≈-29) forward to the hairline
    // (z≈+16) and flares to the temples (±24), sitting ~3 % proud of the
    // scalp surface everywhere instead of sinking into the new occipital
    // poles.
    const cap = noisyBlob(V3(0, 437.5, -6), 22.5, 'hair', 0.16, 6, 41)
    cap.scale.set(1.08, 0.72, 1.02)
    g.add(cap)
    // the strand ring follows the cap's OWN dome surface: each strand runs
    // along the ellipsoid from the upper crown latitude (38° down from the
    // crown) to the side latitude (62° down), so the tufts drape the scalp
    // like a close crop instead of flaring off the head — the strand ends
    // are computed FROM the cap's own half-extents (x 24.3, y 16.2, z 22.95)
    // so they can never drift off the dome again.
    const capX = 22.5 * 1.08
    const capY = 22.5 * 0.72
    const capZ = 22.5 * 1.02
    const domePoint = (theta: number, a: number, proud: number) =>
      V3(
        0 + capX * Math.sin(theta) * Math.cos(a) * proud,
        437.5 + capY * Math.cos(theta) * proud,
        -6 + capZ * Math.sin(theta) * Math.sin(a) * proud,
      )
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2
      g.add(belly(domePoint(0.66, a, 1.03), domePoint(1.08, a, 1.03), 1.2, 'hair'))
    }
    add(g, 'hair', 0)
  }

  /* nails */
  {
    const g = new THREE.Group()
    for (const s of SIDES) {
      // fingernails ride the FINGERTIPS now (FINGER-SKIN): each nail sits
      // on the front face of its own finger capsule (z 11+2.8 ≈ 14), at
      // the tip's own height — the old row hovered at the palm's distal
      // edge while the fingertips themselves ran 10+ units further down,
      // naked. The thumb's nail rides its own forward-angled tip (z≈19).
      for (let f = 0; f < 5; f++) {
        if (f === 0) {
          const nail = nub(V3(s * (46 - 8.8), 214.5, 17.5), 2.1, 'tendon')
          nail.scale.set(1, 1, 0.35)
          g.add(nail)
          continue
        }
        const fx = s * (46 + (f - 2) * 4.4)
        const tipY = 211 + Math.abs(f - 2) * 1.5
        const nail = nub(V3(fx, tipY, 13.6), 2.1, 'tendon')
        nail.scale.set(1, 1, 0.35)
        g.add(nail)
      }
      // toenails ride the toe face of the grown foot: the five toes fan
      // from x ±6 of the foot's centre (spread ±3 per toe, matching the
      // skeletal fan, big toe MEDIAL on both feet), each nail on the
      // top-front of its own toe.
      for (let f = 0; f < 5; f++) {
        const tx = s * (17 + (f - 2) * 3)
        const nail = nub(V3(tx, 46.5, 24 - Math.abs(f - 2) * 0.8), 2, 'tendon')
        nail.scale.set(1, 0.8, 0.35)
        g.add(nail)
      }
    }
    add(g, 'nails', 0)
  }

  /* sweat glands: dot field on the shell */
  {
    const g = new THREE.Group()
    // the surface audit: every dot rides the shell's TRUE surface — the
    // torso dots are computed FROM the lathe's own profile (torsoSurface:
    // y + azimuth pairs, 0° = front), the head dots sit on the facial plane
    // and the limb dots on the tube radii, so no marker floats in air or
    // buries inside the phantom.
    const torsoDots: [number, number][] = [
      [378, 0], [340, 0], [300, 0], [262, 0],
      [380, 28], [380, -28], [330, 34], [330, -34], [290, 42], [290, -42],
      [258, 48], [258, -48], [372, 180], [300, 180], [250, 180],
      [366, 62], [366, -62], [300, 74], [300, -74], [252, 78], [252, -78],
      [392, 52], [392, -52],
    ]
    for (const [yy, phi] of torsoDots) g.add(nub(torsoSurface(yy, phi), 1.7, 'gland'))
    const spots: [number, number, number][] = [
      // head — the facial plane (z 25-32 at the brow/mouth latitudes)
      [0, 432, 27], [13, 430, 25], [-13, 430, 25], [0, 412, 32], [11, 410, 25], [-11, 410, 25],
      // arms — the tube's front radius at its own stations
      [44, 380, 14], [-44, 380, 14], [46, 300, 17], [-46, 300, 17],
      // legs — the tube's front radius (y 200 on the thigh, y 70 on the shin)
      [18.6, 200, 21], [-18.6, 200, 21], [17.5, 140, 19], [-17.5, 140, 19],
      [17, 70, 11], [-17, 70, 11],
    ]
    for (const p of spots) g.add(nub(V3(p[0], p[1], p[2]), 1.7, 'gland'))
    add(g, 'sweat-glands', 0)
  }

  /* sebaceous glands: dots along the scalp hairline + face */
  {
    const g = new THREE.Group()
    // the hairline row rides the crown/forehead surface of the new head
    // blob — at y≈446-448 the dome's front stands at z≈12-16, so the old
    // z≈24-25 row hovered in mid-air well proud of the forehead; the face
    // row follows the brow, orbit rim and cheek curve, and the jaw row
    // closes at the mandibular angle (z≈11).
    const spots: [number, number, number][] = [
      [0, 448, 12], [10, 446, 15], [-10, 446, 15], [18, 443, 12], [-18, 443, 12],
      [9, 433, 26], [-9, 433, 26], [0, 422, 31], [15, 420, 24], [-15, 420, 24],
      [0, 404, 31], [13, 402, 25], [-13, 402, 25], [25, 400, 11], [-25, 400, 11],
    ]
    for (const p of spots) g.add(nub(V3(p[0], p[1], p[2]), 1.4, 'gland'))
    add(g, 'sebaceous-glands', 0)
  }

  return finishScene(group, parts)
}
