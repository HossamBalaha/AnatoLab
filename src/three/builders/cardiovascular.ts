import * as THREE from 'three'
import { belly, lobeSweep, nub, ring, tube } from '../toolkit'
import { finishScene, part, type BuiltScene } from './base'

/*
 * The cardiovascular system — the schematic teaching rig, authored against
 * the body-space landmarks (bodySpace.ts): +x = patient LEFT, +y up
 * (0 soles, 452 crown), +z = patient front. Every junction below is a
 * named anchor that BOTH connecting tubes are built through, so the chains
 * are continuous by construction — the connection audit measures them:
 *   arch → innominate → right carotid + subclavian · arch → left carotid ·
 *   arch → left subclavian · subclavian → axillary → brachial →
 *   radial + ulnar · aortic bifurcation → common iliac → external iliac →
 *   femoral → popliteal → tibial · IJV + subclavian vein → brachiocephalic
 *   → SVC → right atrium · femoral vein → common iliac vein → IVC →
 *   right atrium · pulmonary trunk → both hila → pulmonary veins → left
 *   atrium.
 *
 * The heart is sculpted, not blobbed: the ventricular mass is a lobeSweep
 * (a tapered swept solid with a directional RV bulge that fades before the
 * apex — see toolkit.ts), so it reads as the real asymmetric two-lobed cone
 * with the LV apex pointing patient-left, and the atria are ellipsoids
 * seated on the posterior base with their dog-ear appendages.
 */

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

/* ── the heart's own anchors (the landmark frame) ─────────────────────── */
const APEX = V3(14, 330, 18) // LM3.heartApex — the LV apex, patient-left
const RA_C = V3(-13, 362, 14) // right atrium center
const LA_C = V3(14, 363, 10) // left atrium center
const TV_RING = V3(-6, 357, 22) // tricuspid annulus
const MV_RING = V3(6, 356, 20) // mitral annulus
const AV_RING = V3(2, 361, 23) // aortic valve — the LVOT root
const PV_RING = V3(7, 363, 25) // pulmonary valve — the RVOT root
const SA_SEAT = V3(-11, 365, 15) // the SA node at the SVC–RA junction
const AV_SEAT = V3(-1, 355, 19) // the AV node in the AV septum

/* ── the great-vessel anchors ─────────────────────────────────────────── */
const BC_UNION = V3(-9, 388, 12) // the brachiocephalic union → SVC top
const ARCH_APEX = V3(1, 381, 4) // the aortic arch's top, just left of midline
const AORTA_BIFURC = V3(0, 246, -8) // the aorta's L4 bifurcation
const INN_BIFURC = V3(-3, 390, 12) // the innominate's carotid/subclavian split
const L_HILUM = V3(12, 352, 6) // LM3.lungHilum(+1) — the pulmonary circuit's ends
const R_HILUM = V3(-12, 352, 6) // LM3.lungHilum(-1)
const ELBOW = (s: number) => V3(s * 42, 318, 7)
const HUMERAL_HEAD = (s: number) => V3(s * 38, 372, 8)
const FIRST_RIB = (s: number) => V3(s * 22, 381, 11) // the subclavian's lateral end
const GROIN = (s: number) => V3(s * 14, 246, 18) // LM3.femoralGroin
const FEMORAL_VEIN_ORIGIN = (s: number) => V3(s * 15, 243, 15)

export function buildCardiovascular(): BuiltScene {
  const group = new THREE.Group()
  const parts: ReturnType<typeof part>[] = []
  const add = (o: THREE.Object3D, sid: string, layer = 4) => {
    group.add(o)
    parts.push(part(o, sid, layer))
  }

  /* ────────────── the heart ──────────────
   * The ventricular mass: the LV cone (a lobeSweep from the fibrous base
   * down the curved long axis to the apex) plus the RV as a flatter,
   * crescent-shaped second sweep leaning on the LV's patient-right,
   * anterior flank — thick at the base, fading before the apex so the
   * anatomical apex reads pure LV. The seam where the RV presses onto the
   * LV cone is the interventricular groove the coronaries ride. */
  {
    // the LEFT ventricle — the dominant cone: widest at the base ring,
    // tapering along the curved axis to the apex
    const lv = lobeSweep(
      [V3(1, 362, 21), V3(6, 348, 20), APEX],
      { radius: 9.5, squash: [1.08, 0.85], tubular: 44, radial: 30 },
      'myocardium',
    )
    add(lv, 'left-ventricle')

    // the RIGHT ventricle — the crescent: a flatter sweep whose axis runs
    // down the anterior septum (from the RV base right-anterior, curving
    // patient-left toward — but stopping short of — the apex), with a lobe
    // bulge toward the patient-right anterior wall so the wrap reads.
    const rv = lobeSweep(
      [V3(-8, 359, 22), V3(-3, 349, 24), V3(3, 340, 23), V3(9, 333, 21)],
      {
        radius: 6.6,
        squash: [0.95, 1.05],
        lobes: [{ dir: V3(-0.62, 0, 0.79), gain: 0.3, fade: 1.1 }],
        tubular: 36,
        radial: 26,
      },
      'myocardium',
    )
    add(rv, 'right-ventricle')

    // the septum — the divider, riding inside the mass (selectable, and
    // revealed by the cut plane)
    const sept = belly(V3(-1, 358, 21), V3(8, 335, 19), 5, 'myocardium')
    sept.scale.set(0.5, 1, 1.4)
    add(sept, 'interventricular-septum')

    // the atria — ellipsoids seated on the posterior base rim, each with
    // its dog-ear appendage
    const ra = nub(RA_C, 6.8, 'organ')
    ra.scale.set(1.05, 0.82, 0.95)
    const raGroup = new THREE.Group()
    raGroup.add(ra)
    raGroup.add(nub(V3(-19, 366, 18), 2.8, 'organ'))
    add(raGroup, 'right-atrium')

    const la = nub(LA_C, 6.2, 'organ')
    la.scale.set(1.0, 0.82, 0.95)
    const laGroup = new THREE.Group()
    laGroup.add(la)
    laGroup.add(nub(V3(20, 366, 14), 2.4, 'organ'))
    // the four pulmonary veins return into the LA's posterolateral walls —
    // they end INSIDE the atrium so the pulmonary circuit reads closed
    for (const s of SIDES) {
      laGroup.add(
        tube([V3(s * 4, 356, 9), V3(s * 10, 358, 10), V3(s * 13, 360, 10)], [2.6, 2.5, 2.4], 'vein', { tubular: 16 }),
      )
      laGroup.add(
        tube([V3(s * 3, 352, 9), V3(s * 9, 354, 9), V3(s * 12, 356, 9)], [2.4, 2.3, 2.2], 'vein', { tubular: 16 }),
      )
    }
    add(laGroup, 'left-atrium')

    // the valve annuli — tori in the fibrous base plane: the atrioventricular
    // pair tilts to face the atria, the outflow pair tilts toward their
    // vessels' rising course
    const tv = ring(TV_RING, 5, 1.7, 'tendon')
    tv.rotation.x = 0.75
    add(tv, 'tricuspid-valve')
    const mv = ring(MV_RING, 4.6, 1.6, 'tendon')
    mv.rotation.x = 0.75
    add(mv, 'mitral-valve')
    const av = ring(AV_RING, 3.7, 1.5, 'tendon')
    av.rotation.x = -0.5
    add(av, 'aortic-valve')
    const pv = ring(PV_RING, 3.5, 1.5, 'tendon')
    pv.rotation.x = -0.5
    add(pv, 'pulmonary-valve')

    // the conduction nodes — the SA node at the SVC–RA junction, the AV
    // node in the AV septum by the coronary-sinus ostium
    add(nub(SA_SEAT, 2.4, 'nerve'), 'sa-node')
    add(nub(AV_SEAT, 2, 'nerve'), 'av-node')

    // the coronaries: the LAD down the ANTERIOR interventricular groove to
    // the apex, the circumflex around the patient-LEFT AV groove, the RCA
    // around the patient-right AV groove
    const cor = new THREE.Group()
    cor.add(
      tube(
        [V3(1, 360, 25), V3(2, 352, 26), V3(6, 344, 25), V3(10, 336, 23), V3(13, 330, 20)],
        [2, 1.9, 1.8, 1.7, 1.5],
        'artery',
        { tubular: 48 },
      ),
    )
    cor.add(
      tube(
        [V3(1, 360, 24), V3(7, 356, 21), V3(13, 353, 15), V3(15, 350, 10)],
        [2, 1.9, 1.8, 1.6],
        'artery',
        { tubular: 40 },
      ),
    )
    cor.add(
      tube(
        [V3(-3, 359, 23), V3(-8, 355, 20), V3(-13, 350, 15), V3(-11, 345, 10)],
        [2, 1.9, 1.8, 1.6],
        'artery',
        { tubular: 40 },
      ),
    )
    add(cor, 'coronary-arteries')

    // the pericardium — a translucent ellipsoid wrapping the whole heart
    // and the great-vessel roots, inside the rib cage's own depth
    const peri = nub(V3(2, 348, 17), 19, 'soft')
    peri.scale.set(1.2, 1.5, 0.85)
    const mat = (peri.material as THREE.MeshStandardMaterial).clone()
    mat.transparent = true
    mat.opacity = 0.16
    peri.material = mat
    // the translucent sac must KEEP its look: the selection/restore pass
    // rebuilds materials from the shared tissue cache (opaque!), so the
    // authored material registers as the mesh's own — the eye assembly's
    // customMat contract (without this, the first highlight pass turns the
    // pericardium into an opaque cream egg that hides the whole heart)
    peri.userData.customMat = mat
    add(peri, 'pericardium')
  }

  /* ────────────── the aorta + its arch's true branches ──────────────
   * The ascending aorta rises from the aortic annulus, arcs posteriorly
   * and to the patient's LEFT over the arch apex, and descends just left
   * of the vertebral column to the L4 bifurcation. The arch carries its
   * REAL asymmetric branch pattern (right → left): the brachiocephalic
   * (innominate) trunk first — splitting into the RIGHT carotid and the
   * RIGHT subclavian — then the LEFT common carotid, then the LEFT
   * subclavian. */
  {
    const aorta = tube(
      [
        AV_RING, V3(2, 372, 14), ARCH_APEX, V3(3, 372, -5), V3(4, 340, -7),
        V3(4, 300, -8), V3(3, 262, -8), AORTA_BIFURC,
      ],
      [4.6, 5, 5.2, 4.8, 4.4, 4, 3.7, 3.4],
      'artery',
      { tubular: 96, radial: 14 },
    )
    add(aorta, 'aorta')

    // the innominate (brachiocephalic) trunk — the RIGHT side's root: it
    // rides the subclavian-artery part because it IS the right subclavian's
    // first segment, and it splits at INN_BIFURC into the right carotid and
    // the right subclavian
    const rightRoot = new THREE.Group()
    rightRoot.add(tube([V3(-1, 381, 9), V3(-2, 386, 11), INN_BIFURC], [3.3, 3.2, 3.1], 'artery', { tubular: 12 }))
    rightRoot.add(
      tube(
        [V3(-4, 389, 12), V3(-12, 384, 11), V3(-18, 382, 12), FIRST_RIB(-1)],
        [3.3, 3.1, 3.0, 2.9],
        'artery',
        { tubular: 24 },
      ),
    )
    add(rightRoot, 'subclavian-artery')

    // the left subclavian — straight off the arch's left side
    add(
      tube(
        [V3(6, 382, 8), V3(13, 383, 10), V3(18, 382, 12), FIRST_RIB(1)],
        [3.3, 3.1, 3.0, 2.9],
        'artery',
        { tubular: 24 },
      ),
      'subclavian-artery',
    )

    // the common carotids — the RIGHT one rises off the innominate's
    // split, the LEFT one directly off the arch (the real asymmetry)
    for (const s of SIDES) {
      const from = s === -1 ? INN_BIFURC : V3(2, 383, 9)
      add(
        tube(
          [from, V3(s * 8, 398, 16), V3(s * 8, 410, 15)],
          [3.4, 3.2, 2.6],
          'artery',
          { tubular: 24 },
        ),
        'common-carotid-artery',
      )
    }
  }

  /* ────────────── the pulmonary circuit ──────────────
   * The trunk rises from the pulmonary annulus, crossing ANTERIOR to the
   * ascending aorta, and bifurcates under the arch into the left/right
   * pulmonary arteries running out to the lung hila (LM3.lungHilum); the
   * pulmonary veins (riding the left-atrium part above) return from the
   * hila into the LA — the circuit reads closed both ways. */
  {
    const trunk = new THREE.Group()
    trunk.add(tube([PV_RING, V3(5, 371, 19), V3(2, 376, 12)], [4.4, 4.2, 4], 'artery', { tubular: 30, radial: 14 }))
    trunk.add(
      tube(
        [V3(2, 376, 12), V3(7, 373, 8), V3(10, 362, 7), L_HILUM],
        [3.6, 3.4, 3.2, 3],
        'artery',
        { tubular: 24 },
      ),
    )
    trunk.add(
      tube(
        [V3(2, 376, 12), V3(-4, 373, 8), V3(-9, 362, 6), R_HILUM],
        [3.6, 3.4, 3.2, 3],
        'artery',
        { tubular: 24 },
      ),
    )
    add(trunk, 'pulmonary-trunk')
  }

  /* ────────────── the venous great vessels ────────────── */
  {
    // the SVC — from the brachiocephalic union down into the RA's top
    add(
      tube([BC_UNION, V3(-10, 377, 13), V3(-12, 367, 14)], [4.8, 4.6, 4.4], 'vein', { tubular: 24, radial: 14 }),
      'superior-vena-cava',
    )

    // the IVC — ascending to the patient-RIGHT of the vertebral column,
    // through the diaphragm, into the RA's posteroinferior wall
    add(
      tube(
        [V3(-8, 244, -6), V3(-8, 300, -8), V3(-8, 330, -6), V3(-10, 346, 2), V3(-11, 357, 11)],
        [4.4, 4.6, 4.8, 5, 5],
        'vein',
        { tubular: 48, radial: 14 },
      ),
      'inferior-vena-cava',
    )

    // the brachiocephalic (innominate) veins — the IJV/subclavian unions
    // behind the sternoclavicular joints, the LEFT vein crossing the
    // midline to reach the union; both end at the shared BC_UNION anchor
    const bc = new THREE.Group()
    for (const s of SIDES) {
      const jct = V3(s * 8, 381, 14) // the IJV × subclavian-vein junction
      const course = s === 1 ? [jct, V3(4, 386, 16), V3(-2, 388, 14), BC_UNION] : [jct, V3(-9, 385, 13), BC_UNION]
      bc.add(tube(course, [2.8, 2.7, 2.6, 2.6], 'vein', { tubular: 20 }))
    }
    add(bc, 'brachiocephalic-veins')
  }

  /* ────────────── the head, neck & arms ────────────── */
  for (const s of SIDES) {
    // the internal jugular vein — down the carotid sheath to the junction
    add(
      tube(
        [V3(s * 9, 408, 15), V3(s * 9, 398, 16), V3(s * 10, 386, 16), V3(s * 8, 381, 14)],
        [3.0, 2.8, 2.7, 2.7],
        'vein',
        { tubular: 20 },
      ),
      'internal-jugular-vein',
    )
    // the subclavian vein — under the clavicle to the same junction
    add(
      tube(
        [V3(s * 38, 374, 9), V3(s * 30, 379, 13), V3(s * 18, 381, 15), V3(s * 8, 381, 14)],
        [3.2, 3.1, 3.1, 3.1],
        'vein',
        { tubular: 20 },
      ),
      'subclavian-vein',
    )

    // the brachial artery — humeral head to the elbow, then the radial and
    // ulnar diverge from the SAME elbow anchor
    add(
      tube(
        [HUMERAL_HEAD(s), V3(s * 40, 350, 8), V3(s * 41, 330, 8), ELBOW(s)],
        [2.4, 2.3, 2.2, 2.2],
        'artery',
        { tubular: 28 },
      ),
      'brachial-artery',
    )
    add(
      tube(
        [ELBOW(s), V3(s * 43, 290, 10), V3(s * 44, 270, 11), V3(s * 43, 254, 13)],
        [2.0, 1.9, 1.8, 1.9],
        'artery',
        { tubular: 24 },
      ),
      'radial-artery',
    )
    add(
      tube(
        [ELBOW(s), V3(s * 40, 290, 9), V3(s * 41, 270, 10), V3(s * 41, 254, 12)],
        [2.0, 1.9, 1.8, 1.9],
        'artery',
        { tubular: 24 },
      ),
      'ulnar-artery',
    )

    // the superficial arm veins — cephalic (lateral), basilic (medial) and
    // the median cubital bridge
    {
      const g = new THREE.Group()
      g.add(
        tube(
          [V3(s * 48, 376, 8), V3(s * 48, 350, 10), V3(s * 47, 322, 11), V3(s * 46, 300, 11), V3(s * 46, 272, 12), V3(s * 46, 252, 13)],
          [2.5, 2.3, 2.3, 2.3, 2.1, 2.3],
          'vein',
          { tubular: 36 },
        ),
      )
      g.add(
        tube(
          [V3(s * 40, 312, 8), V3(s * 41, 330, 9), V3(s * 41, 350, 10), V3(s * 40, 368, 12), V3(s * 36, 382, 14)],
          [2, 2, 2, 2.2, 2.4],
          'vein',
          { tubular: 24 },
        ),
      )
      g.add(belly(V3(s * 48, 318, 12), V3(s * 42, 316, 9), 2, 'vein'))
      add(g, 'superficial-arm-veins', 1)
    }
  }

  // the axillary artery — BOTH sides in ONE group (a real-frame seat maps
  // this part box-to-box, so the pair must share one part): first rib to
  // the humeral head
  {
    const axillary = new THREE.Group()
    for (const s of SIDES) {
      axillary.add(
        tube(
          [FIRST_RIB(s), V3(s * 28, 372, 7), V3(s * 33, 370, 6), HUMERAL_HEAD(s)],
          [2.6, 2.5, 2.4, 2.4],
          'artery',
          { tubular: 20 },
        ),
      )
    }
    add(axillary, 'axillary-artery')
  }

  /* ────────── the legs ──────────
   * The iliac chain, the popliteal and the common iliac vein are BOTH SIDES
   * IN ONE PART each — the real-frame seats map these parts box-to-box, so
   * each pair must share one group whose local box spans both sides. */
  {
    const commonIliac = new THREE.Group()
    const externalIliac = new THREE.Group()
    const iliacVeins = new THREE.Group()
    for (const s of SIDES) {
      // the aortic bifurcation → common iliac → external iliac → femoral
      commonIliac.add(
        tube(
          [AORTA_BIFURC, V3(s * 5, 236, -2), V3(s * 10, 228, 3), V3(s * 14.5, 221, 6)],
          [2.4, 2.3, 2.2, 2.1],
          'artery',
          { tubular: 20 },
        ),
      )
      externalIliac.add(
        tube(
          [V3(s * 14.5, 221, 6), V3(s * 15, 227, 11), V3(s * 15, 235, 15), GROIN(s)],
          [2.1, 2.1, 2.1, 2.1],
          'artery',
          { tubular: 20 },
        ),
      )
      // the common iliac vein — the venous twin ascending to the IVC
      iliacVeins.add(
        tube(
          [FEMORAL_VEIN_ORIGIN(s), V3(s * 7, 250, 6), V3(s * 1, 254, -2), V3(-8, 252, -6)],
          [2.9, 3.0, 3.1, 3.2],
          'vein',
          { tubular: 18 },
        ),
      )
    }
    add(commonIliac, 'common-iliac-artery')
    add(externalIliac, 'external-iliac-artery')
    add(iliacVeins, 'common-iliac-vein')
  }
  {
    // the popliteal — BOTH sides in one seated group: the adductor-hiatus
    // course behind the knee, from a point ON the femoral's own tube to the
    // tibial's origin
    const popliteal = new THREE.Group()
    for (const s of SIDES) {
      popliteal.add(
        tube(
          [V3(s * 16, 162, 11), V3(s * 15.5, 148, 7), V3(s * 14.5, 137, 2), V3(s * 14, 130, -5), V3(s * 14, 124, 1)],
          [2.0, 1.9, 1.8, 1.7, 1.6],
          'artery',
          { tubular: 24 },
        ),
      )
    }
    add(popliteal, 'popliteal-artery')
  }
  for (const s of SIDES) {
    add(
      tube(
        [GROIN(s), V3(s * 17, 226, 16), V3(s * 19, 200, 14), V3(s * 18, 160, 12), V3(s * 18, 138, 8)],
        [2.4, 2.3, 2.2, 2.1, 2.0],
        'artery',
        { tubular: 30 },
      ),
      'femoral-artery',
    )
    add(
      tube(
        [V3(s * 14, 124, 1), V3(s * 14, 104, -2), V3(s * 13, 78, -5), V3(s * 13, 52, -3)],
        [1.6, 1.5, 1.4, 1.4],
        'artery',
        { tubular: 28 },
      ),
      'tibial-artery',
    )

    // the great saphenous vein — the MEDIAL leg course, ending on the
    // femoral vein's own tube
    add(
      tube(
        [
          V3(s * 13.5, 50, 9), V3(s * 14, 90, 10), V3(s * 15.5, 130, 10),
          V3(s * 16, 165, 7), V3(s * 17, 205, 14), V3(s * 16, 230, 15),
        ],
        [2.2, 2.3, 2.3, 2.4, 2.6, 2.9],
        'vein',
        { tubular: 40 },
      ),
      'great-saphenous-vein',
      1,
    )
    // the femoral vein — the groin sheath up to the iliac vein's origin
    add(
      tube(
        [FEMORAL_VEIN_ORIGIN(s), V3(s * 16.5, 230, 15), V3(s * 18, 195, 14), V3(s * 18, 165, 12), V3(s * 18, 140, 10)],
        [2.6, 2.5, 2.4, 2.3, 2.2],
        'vein',
        { tubular: 24 },
      ),
      'femoral-vein',
      3,
    )
  }

  /* ────────────── the abdomen ────────────── */
  for (const s of SIDES) {
    // the renal pair — off the aorta's flank at L1–L2 to the kidneys
    add(
      tube([V3(1, 300, -8), V3(s * 10, 292, -10), V3(s * 13, 284, -12)], [3, 2.8, 2.6], 'artery', { tubular: 12 }),
      'renal-artery',
    )
    // the renal veins — draining into the patient-RIGHT IVC
    add(
      tube([V3(s * 13, 280, -12), V3(s * 10, 290, -10), V3(-8, 296, -8)], [3, 3, 3.2], 'vein', { tubular: 12 }),
      'renal-vein',
    )
  }

  {
    // the celiac trunk — the foregut fan: left gastric, common hepatic,
    // splenic
    const celiac = new THREE.Group()
    celiac.add(tube([V3(4, 297, -6), V3(4, 295, -2), V3(3, 293, 3)], [2.8, 2.4, 2.2], 'artery', { tubular: 16 }))
    celiac.add(tube([V3(3, 293, 3), V3(2, 306, 14), V3(1, 318, 19)], [1.7, 1.6, 1.5], 'artery', { tubular: 20 }))
    celiac.add(tube([V3(3, 293, 3), V3(-4, 296, 8), V3(-12, 303, 11), V3(-17, 310, 12)], [1.9, 1.8, 1.7, 1.6], 'artery', { tubular: 20 }))
    celiac.add(tube([V3(3, 293, 3), V3(10, 300, 8), V3(17, 308, 10), V3(22, 314, 11)], [1.9, 1.8, 1.7, 1.6], 'artery', { tubular: 20 }))
    add(celiac, 'celiac-trunk')
  }
  {
    // the superior mesenteric artery — down the mesentery's root
    add(
      tube(
        [V3(4, 291, -6), V3(2, 288, 2), V3(0, 281, 10), V3(0, 268, 15), V3(1, 255, 16)],
        [2.9, 2.6, 2.3, 2.1, 1.9],
        'artery',
        { tubular: 32 },
      ),
      'superior-mesenteric-artery',
    )
  }
  {
    // the inferior mesenteric artery — the hindgut's artery at L3
    add(
      tube(
        [V3(3, 268, -7), V3(0, 263, -2), V3(-6, 254, 4), V3(-13, 247, 8)],
        [2.2, 2, 1.8, 1.6],
        'artery',
        { tubular: 24 },
      ),
      'inferior-mesenteric-artery',
    )
  }

  {
    // the azygos vein — the right para-spinal ascent into the SVC's
    // posterior wall
    add(
      tube(
        [
          V3(-4, 228, -12), V3(-7, 260, -16), V3(-8, 300, -16), V3(-8, 340, -15),
          V3(-8, 366, -13), V3(-9, 376, -8), V3(-10, 384, 6), BC_UNION,
        ],
        [1.8, 1.8, 1.8, 1.8, 1.8, 1.7, 1.6, 1.5],
        'vein',
        { tubular: 36 },
      ),
      'azygos-vein',
    )
  }

  // the hepatic portal vein — toward the liver's hilum
  add(
    tube([V3(-6, 300, 18), V3(-12, 306, 18), V3(-18, 310, 18), V3(-24, 320, 18)], [4, 4.2, 4.2, 4], 'vein', { tubular: 16 }),
    'hepatic-portal-vein',
  )

  return finishScene(group, parts)
}
