import * as THREE from 'three'
import { belly, blobMesh, nub, ring, tube } from '../toolkit'
import { finishScene, part, type BuiltScene } from './base'

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

export function buildCardiovascular(): BuiltScene {
  const group = new THREE.Group()
  const parts: ReturnType<typeof part>[] = []
  const add = (o: THREE.Object3D, sid: string, layer = 4) => {
    group.add(o)
    parts.push(part(o, sid, layer))
  }

  /* ---------- heart (chambers + valves + nodes + coronaries + pericardium) ---------- */
  {
    // pericardium envelope (translucent soft) — PERI-EXACT: the old
    // blobMesh read as a sphere ~27u around its centroid and ballooned to
    // z≈46, well past the chest wall; an exact ellipsoid now wraps the
    // chambers inside the rib cage's own depth
    const peri = nub(V3(5, 344, 16), 21, 'soft')
    peri.scale.set(1.25, 1.5, 0.85)
    const mat = (peri.material as THREE.MeshStandardMaterial).clone()
    mat.transparent = true
    mat.opacity = 0.16
    peri.material = mat
    add(peri, 'pericardium', 4)

    // right heart (viewer LEFT = patient right)
    const ra = blobMesh(
      [V3(-22, 364, 18), V3(-8, 370, 24), V3(-4, 356, 26), V3(-14, 344, 24), V3(-26, 352, 18)],
      'organ',
    )
    add(ra, 'right-atrium')
    const rv = blobMesh(
      [V3(-26, 352, 18), V3(-12, 346, 24), V3(-8, 330, 24), V3(-14, 318, 20), V3(-24, 324, 16)],
      'organ',
    )
    add(rv, 'right-ventricle')
    // the left heart
    {
      // the LA blob plus its four entering pulmonary veins — the pulmonary
      // circuit's venous half: two stubs per side return from the lung hila
      // into the atrium's posterolateral walls, so the circuit reads CLOSED
      // (the real-frame overlay in builders/pulmonaryOverlay.ts carries the
      // same completion for the real meshes)
      const laGroup = new THREE.Group()
      const la = blobMesh(
        [V3(8, 368, 22), V3(22, 362, 20), V3(26, 350, 20), V3(16, 342, 22), V3(6, 352, 24)],
        'organ',
      )
      laGroup.add(la)
      for (const s of SIDES) {
        laGroup.add(
          tube([V3(s * 14, 355, 4), V3(s * 20, 358, 8), V3(s * 23, 361, 11)], [2.6, 2.4, 2.2], 'vein', { tubular: 16 }),
        )
        laGroup.add(
          tube([V3(s * 12, 350, 5), V3(s * 18, 352, 9), V3(s * 21, 354, 11)], [2.6, 2.4, 2.2], 'vein', { tubular: 16 }),
        )
      }
      add(laGroup, 'left-atrium')
    }
    const lv = blobMesh(
      [V3(6, 352, 24), V3(16, 342, 22), V3(22, 330, 20), V3(14, 318, 20), V3(2, 326, 22), V3(-2, 340, 24)],
      'organ',
    )
    add(lv, 'left-ventricle')
    // septum
    const sept = belly(V3(0, 346, 24), V3(0, 322, 22), 5, 'organ')
    sept.scale.set(0.5, 1, 1.4)
    add(sept, 'interventricular-septum')
    // valves — the base's annular relations (patient left = +x, posterior
    // = smaller z): the AORTIC valve sits near-midline-left, POSTERIOR to
    // the pulmonary and RIGHT of the mitral; the PULMONARY valve sits
    // LEFT of the aortic, slightly superior and anterior, at the top of
    // the right ventricle's outflow (the infundibulum crosses leftward
    // over the LVOT — the schematic mirrors the real base layout)
    const tv = ring(V3(-12, 344, 26), 5.4, 1.7, 'tendon')
    tv.rotation.x = 0.7
    add(tv, 'tricuspid-valve')
    const mv = ring(V3(13, 343, 25), 5.2, 1.6, 'tendon')
    mv.rotation.x = 0.7
    add(mv, 'mitral-valve')
    const av = ring(V3(12, 360, 17), 4, 1.5, 'tendon')
    av.rotation.x = -0.5
    add(av, 'aortic-valve')
    const pv = ring(V3(16, 366, 21), 4, 1.5, 'tendon')
    pv.rotation.x = -0.5
    add(pv, 'pulmonary-valve')
    // conduction nodes
    add(nub(V3(-20, 364, 22), 2.6, 'nerve'), 'sa-node')
    add(nub(V3(-4, 344, 25), 2.2, 'nerve'), 'av-node')
    // coronaries: the LAD down the ANTERIOR interventricular groove toward
    // the apex, the circumflex wrapping the patient-LEFT side and the RCA
    // down the right AV groove — one per side plus the midline LAD
    {
      const g = new THREE.Group()
      // the LAD — the anterior interventricular sulcus artery, the apex's
      // own supply, running down the front of the septum toward the apex
      g.add(
        tube(
          [V3(3, 368, 26), V3(4, 356, 27), V3(6, 344, 26), V3(8, 334, 25), V3(11, 324, 24)],
          [1.7, 1.6, 1.5, 1.4, 1.3],
          'artery',
          { tubular: 40 },
        ),
      )
      for (const s of SIDES) {
        g.add(
          tube(
            [
              V3(2 + s * 2, 370, 22),
              V3(6 + s * 10, 362, 25),
              V3(8 + s * 16, 350, 25),
              V3(6 + s * 14, 336, 24),
              V3(2 + s * 10, 324, 22),
            ],
            [1.8, 1.6, 1.5, 1.5, 1.3],
            'artery',
            { tubular: 40 },
          ),
        )
      }
      add(g, 'coronary-arteries')
    }
  }

  /* ---------- great vessels ---------- */
  // aorta: root -> arch -> descending -> bifurcation into femorals.
  // the ascending aorta rises from the aortic annulus (near-midline-left)
  // and arcs posteriorly and to the patient's LEFT over the arch apex
  // (near the midline at T4); the descending aorta then runs just LEFT of
  // the vertebral column (patient left = +x in body space) from T4 down to
  // the L4 bifurcation at the midline.
  {
    const aorta = tube(
      [
        V3(12, 360, 17), V3(9, 371, 10), V3(4, 378, 4), V3(3, 371, -2),
        V3(4, 360, -4), V3(6, 330, -6), V3(6, 300, -8), V3(4, 262, -8), V3(0, 246, -8),
      ],
      [5, 5, 5.4, 5, 4.6, 4.4, 4, 3.8, 3.6],
      'artery',
      { tubular: 90 },
    )
    add(aorta, 'aorta')
    // the pulmonary trunk rises from the pulmonary annulus (LEFT of the
    // aortic root, anterior to the ascending aorta) and bifurcates under
    // the aortic arch into the left/right pulmonary arteries — the branches
    // run to each lung's hilum so the pulmonary circuit reads CLOSED (the
    // real-frame overlay in builders/pulmonaryOverlay.ts carries the same
    // completion for the real meshes)
    {
      const trunkGroup = new THREE.Group()
      trunkGroup.add(
        tube(
          [V3(16, 366, 21), V3(12, 374, 14), V3(6, 378, 10), V3(0, 375, 8)],
          [4.4, 4.2, 4, 4],
          'artery',
          { tubular: 30 },
        ),
      )
      for (const s of SIDES) {
        trunkGroup.add(
          tube(
            [
              V3(0, 375, 8), V3(s * 6, 373, 3), V3(s * 12, 369, 1),
              V3(s * 15, 363, 1), V3(s * 15, 357, 3),
            ],
            [3.6, 3.4, 3.2, 3, 2.8],
            'artery',
            { tubular: 24 },
          ),
        )
      }
      add(trunkGroup, 'pulmonary-trunk')
    }
    add(
      tube([V3(-22, 372, 16), V3(-14, 382, 14), V3(-8, 392, 14)], [4.6, 4.4, 4.2], 'vein', { tubular: 16 }),
      'superior-vena-cava',
    )
    // the inferior vena cava ascends on the patient's RIGHT of the vertebral
    // column (-x in body space) to enter the right atrium below.
    add(
      tube([V3(-8, 244, -6), V3(-8, 280, -8), V3(-8, 320, -10), V3(-10, 356, 16)], [4.4, 4.4, 4.6, 4.8], 'vein', { tubular: 40 }),
      'inferior-vena-cava',
    )
  }

  /* ---------- head & neck vessels ---------- */
  for (const s of SIDES) {
    // CAROTID-SEAT: the bifurcation tucks under the jaw (x 8, z 16)
    add(
      tube(
        [V3(s * 2, 376, 10), V3(s * 7, 386, 15), V3(s * 8, 398, 16), V3(s * 8, 410, 15)],
        [3.4, 3.2, 3, 2.6],
        'artery',
        { tubular: 24 },
      ),
      'common-carotid-artery',
    )
    // subclavian artery: ends at the first rib's lateral border — the
    // axillary artery takes over from there (the subclavian once ran on to
    // the acromion and left the axillary artery no course of its own)
    add(
      tube(
        [V3(s * 6, 376, 8), V3(s * 14, 380, 12), V3(s * 22, 380, 12), V3(s * 26, 380, 11)],
        [3.6, 3.4, 3.2, 3],
        'artery',
        { tubular: 24 },
      ),
      'subclavian-artery',
    )
    add(
      tube(
        [V3(s * 44, 372, 8), V3(s * 45, 350, 8), V3(s * 45, 330, 8), V3(s * 44, 318, 7)],
        [3, 2.8, 2.6, 2.8],
        'artery',
        { tubular: 24 },
      ),
      'brachial-artery',
    )
    add(
      tube(
        [V3(s * 47, 314, 8), V3(s * 46, 290, 10), V3(s * 46, 270, 12), V3(s * 46, 254, 14)],
        [2.4, 2.2, 2, 2.2],
        'artery',
        { tubular: 20 },
      ),
      'radial-artery',
    )
    add(
      tube(
        [V3(s * 42, 312, 7), V3(s * 43, 290, 9), V3(s * 43, 270, 10), V3(s * 43, 254, 12)],
        [2.4, 2.2, 2, 2.2],
        'artery',
        { tubular: 20 },
      ),
      'ulnar-artery',
    )
    add(
      tube(
        [V3(s * 14, 246, 18), V3(s * 17, 226, 16), V3(s * 19, 200, 14), V3(s * 18, 160, 12), V3(s * 18, 136, 10)],
        [4, 3.6, 3.2, 3, 3],
        'artery',
        { tubular: 30 },
      ),
      'femoral-artery',
    )
    add(
      tube(
        [V3(s * 18, 132, 8), V3(s * 17, 110, 0), V3(s * 16, 84, -6), V3(s * 16, 52, -4)],
        [2.8, 2.6, 2.4, 2.4],
        'artery',
        { tubular: 24 },
      ),
      'tibial-artery',
    )
    // IJV-SEAT: the jugular's top turns medially under the jaw's hinge
    // (the old x 11-12 at y 398-410 rode outside the neck's narrow top)
    add(
      tube(
        [V3(s * 9, 408, 15), V3(s * 9, 398, 16), V3(s * 10, 386, 16), V3(s * 8, 380, 14)],
        [3.2, 3, 2.9, 2.9],
        'vein',
        { tubular: 20 },
      ),
      'internal-jugular-vein',
    )
    // SUBCLAVIAN-SEAT: the venous arch rides under the clavicle line,
    // inside the shoulder's own skin (the old lateral end at x=46 sat in
    // the open shoulder gap the old shell left behind)
    add(
      tube(
        [V3(s * 44, 374, 9), V3(s * 32, 379, 13), V3(s * 18, 381, 15), V3(s * 9, 384, 15)],
        [3.6, 3.4, 3.4, 3.6],
        'vein',
        { tubular: 20 },
      ),
      'subclavian-vein',
    )
    // superficial arm veins: cephalic (lateral) + basilic (medial) + median cubital
    {
      const g = new THREE.Group()
      g.add(
        tube(
          [V3(s * 48, 376, 8), V3(s * 48, 350, 10), V3(s * 47, 322, 11), V3(s * 46, 300, 11), V3(s * 46, 272, 12), V3(s * 46, 252, 13)],
          [2.2, 2, 2, 2, 1.8, 2],
          'vein',
          { tubular: 30 },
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
    // GSV-SEAT: the great saphenous vein rides the MEDIAL leg — anterior
    // to the medial malleolus, up the medial calf behind the shin's edge,
    // posteromedial at the knee, then the medial thigh to the saphenous
    // opening. The old course ran the FRONT of the shin and thigh (z 12-18
    // along the anterior midline) and printed THROUGH the skin; every
    // station now sits inside the leg tube's own wall.
    add(
      tube(
        [
          V3(s * 13.5, 50, 9), V3(s * 14, 90, 10), V3(s * 15.5, 130, 10),
          V3(s * 16, 165, 7), V3(s * 18, 205, 10), V3(s * 17.5, 235, 14),
        ],
        [2.2, 2.3, 2.3, 2.4, 2.6, 2.9],
        'vein',
        { tubular: 40 },
      ),
      'great-saphenous-vein',
      1,
    )
    add(
      tube(
        [V3(s * 15, 246, 18), V3(s * 17, 220, 16), V3(s * 18, 190, 14), V3(s * 18, 160, 12), V3(s * 18, 140, 10)],
        [3.4, 3.2, 3, 3, 2.8],
        'vein',
        { tubular: 24 },
      ),
      'femoral-vein',
      3,
    )
    // renal pair: both arteries spring from the aorta's flank (x≈2 touches the
    // left-sided aortic tube at y 300), the right one crossing the midline to
    // its kidney as it does in reality.
    add(
      tube([V3(2, 300, -8), V3(s * 10, 292, -10), V3(s * 13, 284, -12)], [3, 2.8, 2.6], 'artery', { tubular: 12 }),
      'renal-artery',
    )
    // the renal veins drain into the right-sided IVC (x −8), the left vein
    // crossing the midline anterior to the aorta to reach it.
    add(
      tube([V3(s * 13, 280, -12), V3(s * 10, 290, -10), V3(-8, 296, -8)], [3, 3, 3.2], 'vein', { tubular: 12 }),
      'renal-vein',
    )
  }

  /* ---------- the measured vessel-chain bridges (the connection audit) ----------
     The whole-body connection audit measured the real-mesh arterial and venous
     trees breaking at five places: the aorta's L4 bifurcation ends at y 949
     while the femoral mesh only picks up at the groin (y 830 — a 124 mm
     hole), the subclavian's lateral end stops 85 mm short of the brachial's
     shoulder origin, the femoral's adductor-hiatus end floats 184 mm above the
     tibial origin behind the knee, the internal jugular / subclavian veins
     never bridge into the superior vena cava, and the thoracic duct's
     para-spinal neighbour — the azygos — was never authored. These five
     bridges close every measured gap so the vessel chains read continuous
     from the arch to the periphery and back to the right atrium. */
  {
    // the iliac chain — the aortic bifurcation to the femoral sheath: the
    // common iliac descends from the aorta's end to the pelvic brim, the
    // external iliac continues it forward to the femoral origin at the groin
    const commonIliac = new THREE.Group()
    const externalIliac = new THREE.Group()
    for (const s of SIDES) {
      commonIliac.add(
        tube(
          [V3(0, 246, -8), V3(s * 5, 236, -2), V3(s * 9, 226, 3), V3(s * 11, 222, 6)],
          [3.4, 3, 2.8, 2.6],
          'artery',
          { tubular: 20 },
        ),
      )
      externalIliac.add(
        tube(
          [V3(s * 11, 222, 6), V3(s * 13, 227, 11), V3(s * 14, 235, 15), V3(s * 14, 246, 18)],
          [2.6, 2.6, 2.6, 2.6],
          'artery',
          { tubular: 20 },
        ),
      )
    }
    add(commonIliac, 'common-iliac-artery')
    add(externalIliac, 'external-iliac-artery')
  }

  {
    // the axillary artery — the first rib to the teres major: the delto-
    // pectoral course through the axilla, from the subclavian's first-rib end
    // to the brachial's humeral origin
    const axillary = new THREE.Group()
    for (const s of SIDES) {
      axillary.add(
        tube(
          [V3(s * 26, 380, 11), V3(s * 32, 372, 7), V3(s * 38, 370, 6), V3(s * 44, 372, 8)],
          [2.8, 2.7, 2.6, 2.6],
          'artery',
          { tubular: 20 },
        ),
      )
    }
    add(axillary, 'axillary-artery')
  }

  {
    // the popliteal artery + the distal femoral continuation — the adductor
    // canal to the tibial bifurcation BEHIND the knee (the femoral's own tube
    // stops at the adductor hiatus and the posterior fossa course was missing)
    const popliteal = new THREE.Group()
    for (const s of SIDES) {
      popliteal.add(
        tube(
          [V3(s * 18, 168, 11), V3(s * 18, 150, 9), V3(s * 18, 138, 6), V3(s * 18, 132, -4), V3(s * 18, 128, 6)],
          [2.6, 2.5, 2.4, 2.3, 2.2],
          'artery',
          { tubular: 24 },
        ),
      )
    }
    add(popliteal, 'popliteal-artery')
  }

  {
    // the brachiocephalic veins — the innominate unions: the internal jugular
    // and subclavian junctions on each side join behind the sternoclavicular
    // joints, the left vein crossing the midline to reach the superior vena
    // cava's top while the right drops nearly straight into it
    const brachiocephalic = new THREE.Group()
    for (const s of SIDES) {
      brachiocephalic.add(
        tube(
          [V3(s * 9, 382, 15), V3(s * 4, 385, 17), V3(0, 388, 18), V3(-5, 390, 16), V3(-8, 392, 14)],
          [3.6, 3.4, 3.4, 3.4, 3.2],
          'vein',
          { tubular: 20 },
        ),
      )
    }
    add(brachiocephalic, 'brachiocephalic-veins')
  }

  {
    // the common iliac veins — the venous twin of the iliac arterial chain:
    // each femoral vein's groin origin ascends up-medially and posteriorly to
    // the L5-level union where the two unite into the inferior vena cava (the
    // left one crossing right of the midline behind the right common iliac
    // artery, the classic May–Thurner crossing)
    const iliacVeins = new THREE.Group()
    for (const s of SIDES) {
      iliacVeins.add(
        tube(
          [V3(s * 15, 243, 15), V3(s * 7, 250, 6), V3(s * 1, 254, -2), V3(-8, 252, -6)],
          [4.4, 4.6, 4.8, 5],
          'vein',
          { tubular: 18 },
        ),
      )
    }
    add(iliacVeins, 'common-iliac-vein')
  }

  {
    // the azygos vein — the right para-spinal ascent: it rises beside the
    // vertebral column on the patient's right (x negative), arches over the
    // right main bronchus at the tracheal bifurcation and drains into the
    // superior vena cava's posterior wall — the venous companion the seated
    // thoracic duct's para-spinal course pairs with
    add(
      tube(
        [
          V3(-4, 228, -12), V3(-7, 260, -16), V3(-8, 300, -16), V3(-8, 340, -15),
          V3(-8, 366, -13), V3(-9, 376, -8), V3(-11, 382, 2), V3(-13, 388, 12),
        ],
        [1.8, 1.8, 1.8, 1.8, 1.8, 1.7, 1.6, 1.5],
        'vein',
        { tubular: 36 },
      ),
      'azygos-vein',
    )
  }

  /* ---------- portal vein ---------- */
  add(
    tube([V3(-6, 300, 18), V3(-12, 306, 18), V3(-18, 310, 18), V3(-24, 320, 18)], [4, 4.2, 4.2, 4], 'vein', { tubular: 16 }),
    'hepatic-portal-vein',
  )

  return finishScene(group, parts)
}
