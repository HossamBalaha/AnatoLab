import * as THREE from 'three'
import { LM3, curveThrough } from '../bodySpace'
import { belly, nub, noisyBlob, ring, tube, latheAt } from '../toolkit'
import { finishScene, part, type BuiltScene } from './base'

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

export function buildSkeletal(): BuiltScene {
  const group = new THREE.Group()
  const parts: ReturnType<typeof part>[] = []
  const add = (o: THREE.Object3D, sid: string, layer = 3) => {
    group.add(o)
    parts.push(part(o, sid, layer))
  }

  /* ---------- skull ---------- */
  for (const s of SIDES) {
    // FRONTAL-SEAT: the forehead plate shrunk inside the brow's own curve
    const frontal = noisyBlob(V3(s * 5.5, 441, 12), 13.5, 'bone', 0.05, 4, 2)
    frontal.scale.set(1.15, 0.8, 0.95)
    add(frontal, 'frontal')

    // PARIETAL-SEAT: the bone pair shrunk inside the strengthened crown
    const parietal = noisyBlob(V3(s * 14, 442, -2), 10.5, 'bone', 0.05, 4, 3)
    parietal.scale.set(1, 0.88, 1.05)
    add(parietal, 'parietal')

    const temporal = noisyBlob(V3(s * 22, 429, -1), 9, 'bone', 0.06, 5, 4)
    temporal.scale.set(0.72, 1.15, 1.25)
    add(temporal, 'temporal')

    const zyg = noisyBlob(V3(s * 15, 424, 20), 6, 'bone', 0.04, 6, 5)
    zyg.scale.set(1.2, 0.8, 0.82)
    add(zyg, 'zygomatic')

    const maxilla = noisyBlob(V3(s * 8, 415, 21), 7, 'bone', 0.04, 6, 6)
    maxilla.scale.set(0.85, 1.05, 0.85)
    add(maxilla, 'maxilla')

    add(nub(V3(s * 3.5, 431, 28), 3, 'bone'), 'nasal')
    add(nub(V3(s * 7, 427, 26), 2.6, 'bone'), 'lacrimal')
    add(nub(V3(s * 5, 413, 22), 3.6, 'bone'), 'palatine')
    add(ring(V3(s * 4, 421, 27), 3.2, 1.4, 'cartilage'), 'inferior-nasal-concha')
  }
  // move hyoid to the neck (overwrite position)
  {
    const occipital = noisyBlob(V3(0, 432, -14), 13, 'bone', 0.05, 4, 7)
    occipital.scale.set(1.15, 0.95, 0.75)
    add(occipital, 'occipital')
    add(nub(V3(0, 421, 10), 7, 'bone'), 'sphenoid')
    add(nub(V3(0, 425, 21), 6, 'bone'), 'ethmoid')
    // vomer: thin plate
    const vomer = latheAt([[0.4, 0], [2.6, 6], [0.4, 12]], V3(0, 413, 22), 'bone', 8)
    vomer.rotation.x = Math.PI
    add(vomer, 'vomer')
    // mandible: U tube — JAW-TUCK: the old chin ran to z=30 at the lips'
    // latitude, poking through the face shell at the chin/lip plane; the
    // arc now closes at z≈26 under the lip landmark (z≈32).
    const jaw = tube(
      [V3(-16, 403, 7), V3(-11, 398, 17), V3(0, 397, 21), V3(11, 398, 17), V3(16, 403, 7)],
      [4.6, 5.4, 6.2, 5.4, 4.6],
      'bone',
      { tubular: 48 },
    )
    add(jaw, 'mandible')
    // hyoid: floating ring under the jaw, tucked INTO the neck's front
    // oval (the old z=26 sat outside the throat's surface)
    {
      const hy = ring(V3(0, 395, 23), 5.2, 1.8, 'bone')
      hy.rotation.x = Math.PI / 2.6
      add(hy, 'hyoid')
    }
  }

  /* ---------- vertebral column + discs ---------- */
  const spine = LM3.spine
  // atlas ring + axis peg (the pair rides the landmark table's own C1/C7,
  // so the NECK-OVAL z pull flows through automatically)
  const atlas = ring(spine[0]!.clone(), 6.5, 2.6, 'bone')
  atlas.rotation.x = Math.PI / 2
  add(atlas, 'atlas')
  {
    const axisG = new THREE.Group()
    const body = nub(V3(0, 388, -13), 5.5, 'bone')
    body.scale.set(1.25, 0.75, 0.9)
    const dens = nub(V3(0, 393, -13), 2.8, 'bone')
    axisG.add(body, dens)
    add(axisG, 'axis')
  }
  const vertebraAt = (p: THREE.Vector3, size: number, spinBack: number) => {
    const g = new THREE.Group()
    const body = nub(p, size, 'bone')
    body.scale.set(1.2, 0.75, 1.05)
    // the spinous process: sized from `spinBack` (the column's own
    // depth behind the body), NOT a fixed huge offset — the old fixed
    // (-9, ×2.2) stuck every cervical spinous process (and most thoracic
    // ones) OUT through the skin at the back of the neck/trunk.
    const spinous = nub(p.clone().add(V3(0, -1.5, -spinBack * 0.55)), size * 0.5, 'bone')
    spinous.scale.set(0.5, 0.4, spinBack * 0.22)
    g.add(body, spinous)
    return g
  }
  // cervical C3-C7 (5), thoracic (12), lumbar (5)
  const alongSpine = (from: number, to: number, count: number) => {
    const pts: THREE.Vector3[] = []
    for (let i = from; i <= to; i++) pts.push(spine[i])
    const curve = curveThrough(pts)
    const out: THREE.Vector3[] = []
    for (let i = 0; i < count; i++) out.push(curve.getPointAt(i / (count - 1)))
    return out
  }
  const cervicalPts = alongSpine(0, 1, 5)
  const thoracicPts = alongSpine(1, 4, 12)
  const lumbarPts = alongSpine(4, 6, 5)
  const layGroup = (sid: string, pts: THREE.Vector3[], size: number, spinBack: number) => {
    const g = new THREE.Group()
    for (const p of pts) g.add(vertebraAt(p, size, spinBack))
    add(g, sid)
    return pts
  }
  layGroup('cervical-vertebrae', cervicalPts, 5.4, 2.5)
  layGroup('thoracic-vertebrae', thoracicPts, 6.2, 6)
  layGroup('lumbar-vertebrae', lumbarPts, 7.2, 4)
  // discs between blocks
  {
    const discG = new THREE.Group()
    const all = [cervicalPts, thoracicPts, lumbarPts]
    for (let b = 0; b < all.length; b++) {
      const arr = all[b]
      for (let i = 0; i < arr.length - 1; i++) {
        const mid = arr[i].clone().add(arr[i + 1]).multiplyScalar(0.5)
        const d = nub(mid, 4.4, 'cartilage')
        d.scale.set(1.25, 0.45, 1.1)
        discG.add(d)
      }
      if (b + 1 < all.length) {
        const mid = arr[arr.length - 1].clone().add(all[b + 1][0]).multiplyScalar(0.5)
        const d = nub(mid, 4.8, 'cartilage')
        d.scale.set(1.25, 0.5, 1.1)
        discG.add(d)
      }
    }
    add(discG, 'intervertebral-discs')
  }
  // sacrum + coccyx — SACRUM-FLIP: the old wedge lathed UPWARD from the
  // sacrum's top into the lumbar region while its foramina hung BELOW it
  // into open air (the profile was never flipped), and the coccyx dangled
  // at y≈148. The wedge now descends (rotation.x = π) from sacrumTop to
  // y≈156, the foramina sit inside it, and the coccyx curls from the
  // wedge's tip to the landmark coccyxTip.
  {
    const sac = new THREE.Group()
    // the wedge descends sacrumTop (y 188) to y≈170, centred at z −12 so
    // its revolve never reaches past the perineal floor's own back wall
    const wedge = latheAt(
      [[0.5, 0], [9, 4], [10, 9], [9, 14], [1.5, 18]],
      V3(0, LM3.sacrumTop.y, -12),
      'bone',
      14,
    )
    wedge.rotation.x = Math.PI
    sac.add(wedge)
    for (let i = 0; i < 4; i++) {
      const hole = nub(V3(-6, LM3.sacrumTop.y - 4 - i * 4, -6), 2, 'bone')
      const hole2 = hole.clone()
      hole2.position.x = 6
      sac.add(hole, hole2)
    }
    add(sac, 'sacrum')
    const coc = belly(V3(0, 171, -13), LM3.coccyxTip, 2.6, 'bone')
    add(coc, 'coccyx')
  }

  /* ---------- thoracic cage ---------- */
  {
    const ribsG = new THREE.Group()
    for (let i = 0; i < 12; i++) {
      const y = 384 - i * 7.4
      const spread = 40 - Math.max(0, i - 8) * 3.2
      for (const s of SIDES) {
        const pts = [
          V3(s * 7, y, -22),
          V3(s * (spread * 0.6), y - 1, -14),
          V3(s * spread, y - 2, 8),
          V3(s * (spread * 0.55), y, 24),
          V3(s * 14, y + 2, 30),
        ]
        const r = Math.max(1.8, 2.6 - i * 0.06)
        ribsG.add(tube(pts, [r, r, r * 0.9, r, r * 0.8], 'bone', { tubular: 40 }))
      }
    }
    add(ribsG, 'ribs')
    const st = new THREE.Group()
    // STERNUM-FLIP: the old lathe rose UPWARD from the sternal notch into
    // the neck (y 390-440 — outside the skin, in front of the throat!)
    // instead of descending the chest to the xiphoid. Flipped, the wide
    // manubrium sits at the notch (y≈390) and the thin xiphoid at y≈340.
    const stern = latheAt([[6.5, 0], [5.5, 10], [5, 30], [3.2, 44], [1.6, 50]], V3(0, 390, 27), 'bone', 8)
    stern.rotation.x = Math.PI
    st.add(stern)
    add(st, 'sternum')
    const cartG = new THREE.Group()
    for (let i = 0; i < 10; i++) {
      const y = 380 - i * 7.4
      for (const s of SIDES) {
        const a = V3(s * 14, y + 2, 29)
        const b = V3(s * 6, 388 - i * 6.4, 29)
        cartG.add(belly(a, b, 1.9, 'cartilage', { flat: 1.6 }))
      }
    }
    add(cartG, 'costal-cartilages')
  }

  /* ---------- pectoral girdle + upper limb ---------- */
  for (const s of SIDES) {
    // clavicle
    add(
      tube(
        [V3(s * 8, 393, 27), V3(s * 26, 394, 18), V3(s * 40, 392, 8), V3(s * 47, 390, 2)],
        [3.6, 3.2, 3, 3.4],
        'bone',
        { tubular: 36 },
      ),
      'clavicle',
    )
    // scapula plate — SCAP-TUCK: the old blade reached z≈-38 at its rim
    // (past the trunk's back at z≈-30); the plate now sits inside the
    // thoracic wall, its rim reading subcutaneous at most.
    const sc = new THREE.Group()
    const plate = noisyBlob(V3(s * 39, 358, -14), 17, 'bone', 0.04, 3, 8)
    plate.scale.set(0.26, 1.15, 0.7)
    sc.add(plate)
    sc.add(nub(V3(s * 46, 388, 0), 4.2, 'bone')) // acromion
    const gl = nub(V3(s * 40, 379, -5), 4.8, 'cartilage')
    gl.scale.set(0.9, 1.2, 0.9)
    sc.add(gl)
    add(sc, 'scapula')
    // humerus
    {
      const g = new THREE.Group()
      g.add(
        tube(
          [V3(s * 41, 378, -2), V3(s * 44, 350, 2), V3(s * 45, 326, 4), V3(s * 44, 318, 5)],
          [8.5, 5.2, 4.6, 7.5],
          'bone',
          { tubular: 30 },
        ),
      )
      g.add(nub(V3(s * 38, 382, -2), 8.5, 'bone')) // head
      add(g, 'humerus')
    }
    // radius + ulna
    add(
      tube(
        [V3(s * 47, 316, 6), V3(s * 46, 290, 7), V3(s * 45, 260, 9), V3(s * 45, 252, 10)],
        [4.4, 3.2, 3, 4.4],
        'bone',
        { tubular: 26 },
      ),
      'radius',
    )
    add(
      tube(
        [V3(s * 41, 312, 5), V3(s * 42, 288, 7), V3(s * 43, 260, 8), V3(s * 42, 252, 9)],
        [4, 3, 2.8, 3.6],
        'bone',
        { tubular: 26 },
      ),
      'ulna',
    )
    // carpals cluster (8) — WRIST-SEAT: the cluster now rides the wrist's
    // own cross-section (the palm top + the arm tube's distal ring) instead
    // of hanging above the palm into the forearm gap
    {
      const g = new THREE.Group()
      const c = V3(s * 44, 242, 9)
      const offs: [number, number, number][] = [
        [-4.5, 1.8, 0], [-1.5, 2.2, 1], [2, 2.2, 1], [4.5, 1.8, 0],
        [-4.2, -1.8, 1], [-1.5, -2.2, 1], [2, -2.2, 1], [4.5, -1.8, 0],
      ]
      for (const o of offs) g.add(nub(c.clone().add(V3(o[0] * 0.9, o[1] * 0.9, o[2])), 2.9, 'bone'))
      add(g, 'carpal-bones')
    }
    // metacarpals + phalanges — SKEL-MIRROR: the finger fan mirrors with the
    // hand (the old dead ternary `(s < 0 ? 1 : 1)` never flipped it, so the
    // RIGHT hand's thumb rendered where the left hand's pinky sits — the
    // thumb must stay MEDIAL on both sides). FINGER-SEAT: the old fan ran
    // from the palm's top down to y≈199 — far BELOW both the palm and the
    // (then nonexistent) finger skin; the rays now stop inside the palm
    // (y≈224) and the phalange row follows the fingertip landmark (y≈208).
    {
      const g = new THREE.Group()
      // WRIST-GAP: the bases sit at y 236 INSIDE the palm's own widest
      // cross (the old y 240 landed in the open sliver between the palm's
      // top edge and the arm tube's end ring)
      const base = V3(s * 46, 236, 10)
      const mirror = s < 0 ? -1 : 1
      // HAND-FAN: the fan tightened to (f-2)*4.4 so the pinky's metacarpal
      // base stays inside the palm's own ellipsoid at its distal edge
      // the bases CONVERGE toward the wrist (x*0.35) so the palm's narrow
      // distal edge still covers them; the phalange row ends at the
      // fingertip capsules' own tips
      for (let f = 0; f < 5; f++) {
        const x = (f - 2) * 4.4 * mirror
        const len = 14 - Math.abs(f - 1.2) * 1.6
        g.add(
          belly(
            base.clone().add(V3(x * 0.35, 0, 0)),
            base.clone().add(V3(x, -len, f === 0 ? 4 : 2)),
            2,
            'bone',
          ),
        )
      }
      add(g, 'metacarpals')
      const ph = new THREE.Group()
      for (let f = 0; f < 5; f++) {
        const x = (f - 2) * 4.4 * mirror
        const n = f === 0 ? 2 : f === 4 ? 2 : 3
        for (let k = 0; k < n; k++) {
          ph.add(nub(V3(s * 46 + x, 216 - k * 3.4 - Math.abs(f - 2) * 0.8, 11.5), 1.8, 'bone'))
        }
      }
      add(ph, 'phalanges-hand')
    }
  }

  /* ---------- pelvis ---------- */
  for (const s of SIDES) {
    const g = new THREE.Group()
    // HIP-WING: the old blade (x half 7.7, z half 30) flared past the shell
    // at its back-lower rim — narrowed and pulled onto the trunk's own
    // lathe silhouette (z half 22 around z=0).
    const wing = noisyBlob(V3(s * 27, 254, 2), 24, 'bone', 0.03, 3, 9)
    wing.scale.set(0.3, 1.02, 0.85)
    g.add(wing)
    const pubic = belly(V3(s * 17, 246, 13), V3(s * 3, 228, 16), 5, 'bone', { flat: 1.5 })
    g.add(pubic)
    const ischium = nub(V3(s * 15, 221, -6), 9, 'bone')
    ischium.scale.set(1.2, 0.85, 1)
    g.add(ischium)
    // acetabulum cartilage
    g.add(nub(V3(s * 20, 238, 6), 6.5, 'cartilage'))
    add(g, 'hip-bone')
  }

  /* ---------- lower limb ---------- */
  for (const s of SIDES) {
    // femur
    {
      const g = new THREE.Group()
      g.add(
        tube(
          [V3(s * 20, 236, 0), V3(s * 20, 200, -2), V3(s * 19, 160, 0), V3(s * 19, 136, 6)],
          [10, 7, 5.6, 9],
          'bone',
          { tubular: 34 },
        ),
      )
      g.add(nub(V3(s * 24, 240, 2), 7.8, 'bone')) // head
      g.add(nub(V3(s * 29, 236, 1), 4.6, 'bone')) // greater trochanter
      g.add(nub(V3(s * 15, 228, 6), 4, 'bone')) // lesser trochanter
      add(g, 'femur')
    }
    add(nub(V3(s * 18, 130, 12), 4.6, 'bone'), 'patella')
    // tibia
    add(
      tube(
        [V3(s * 17, 128, 8), V3(s * 17, 96, 6), V3(s * 16.8, 64, 5), V3(s * 16.5, 52, 4)],
        [8.2, 5, 4.2, 5.6],
        'bone',
        { tubular: 30 },
      ),
      'tibia',
    )
    // fibula — the distal third pulled MEDIAL (FIBULA-ANKLE): the old
    // lateral malleolus at x=25-27 rode outside the shin tube's lower
    // rings (x ≤ 26); the leg still reads fibular-lateral, just inside.
    add(
      tube(
        [V3(s * 24.5, 120, 0), V3(s * 24, 96, -2), V3(s * 22, 64, -1), V3(s * 21.5, 50, -1)],
        [3.6, 2.6, 2.4, 4],
        'bone',
        { tubular: 24 },
      ),
      'fibula',
    )
    // tarsals (7) — the old lateral offset row put the cuboid (x+10)
    // outside the foot's own span; the offsets now fan within it
    {
      const g = new THREE.Group()
      const c = V3(s * 17, 42, 6)
      const offs: [number, number, number][] = [
        [-5, -4, -9], [0, -2, -12], [4.5, 0, -8], // calcaneus-ish row + tuber
        [-4, 2, 3], [0, 4, 7], [4, 2, 4], [5.5, 0, 1],
      ]
      for (const o of offs) g.add(nub(c.clone().add(V3(o[0], o[1], o[2])), 4.2, 'bone'))
      add(g, 'tarsal-bones')
    }
    // metatarsals + foot phalanges — SKEL-MIRROR: the toe fan mirrors with
    // the foot exactly like the hand's fingers (the big toe stays MEDIAL on
    // both feet; the unmirrored fan put the right big toe laterally).
    // FOOT-SEAT: the old fan dropped to y≈20-31 BELOW the foot's sole
    // (y≈37); the rays now run forward INSIDE the foot — from the tarsal
    // cluster (y≈43, z≈7) to the toe knuckles (y≈46, z≈21).
    {
      const g = new THREE.Group()
      const mirror = s < 0 ? -1 : 1
      for (let f = 0; f < 5; f++) {
        const x = (f - 2) * 3 * mirror
        g.add(belly(V3(s * 17 + x, 43, 8), V3(s * 17 + x, 45.5, 19), 2.1, 'bone'))
      }
      add(g, 'metatarsals')
      const ph = new THREE.Group()
      for (let f = 0; f < 5; f++) {
        const x = (f - 2) * 3 * mirror
        const n = f === 0 ? 2 : f === 4 ? 2 : 3
        for (let k = 0; k < n; k++) ph.add(nub(V3(s * 17 + x, 46 - k * 1.4, 21.5 - k * 1.3), 1.9, 'bone'))
      }
      add(ph, 'phalanges-foot')
    }
  }

  return finishScene(group, parts)
}
