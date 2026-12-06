/*
 * bake-cardiovascular-glb.ts — the cardiovascular real-frame geometry baker.
 *
 * This is the SOURCE of public/models/cardiovascular.glb. The whole vessel
 * tree is authored procedurally in the fixed real-body frame (millimetres,
 * +x = patient LEFT, +y up, 0 = soles, +z = patient front) against the
 * MEASURED body — the skin/muscle corridors, the joints and the organs were
 * probed with the qa/ measurement specs before these courses were written:
 *
 *   joints (measured):  shoulder (±163, 1311, 84) · elbow (±221, 1030, 70)
 *                       radius head (±231, 1030, 75) · ulna head (±212, 1030, 64)
 *                       wrist (radius ±262 / ulna ±238, 812, 114)
 *                       hip (±100, 811, 76) · knee condyles (±73, 400, 72)
 *                       tibia plateau (±69, 362, 75) · malleoli (±45, 15, 65)
 *   spine front:        z 40-70 (T8-T10, y 1160-1280) → z 80-95 (L1-L4, y 950-1050)
 *   lungs:              hila x ±31..55 at y 1255-1310, z 95-145 (the lungs
 *                       reach the midline BEHIND the heart — left edge x≈31)
 *   sternum slab:       z ≈ 172-205 at y 1200-1320; the RV front may touch
 *   organs:             liver (-115..94, 1028..1183, 43..202) · stomach
 *                       (-29..105, 1040..1157, 81..194) · pancreas
 *                       (-57..73, 1004..1078, 95..146) · kidneys
 *                       (±88/90, 967..1090, 60..112) · trachea (±13, 1285..1395, 77..110)
 *
 * The deep chain's junctions with the SEATED bridge parts (the iliac chain,
 * the axillary, the popliteal, the brachiocephalic veins, the azygos — the
 * REAL_SEATS in src/three/loaders/bodyparts.ts) are shared anchors, so the
 * tree reads continuous end to end by construction.
 *
 * Calibres are the real anatomical ones (aorta 30→18, SVC/IVC 26-28,
 * common carotid 15, brachial 12, radial/ulnar 8-9, femoral 15, GSV 8-14...).
 *
 * Run:   bun tools/bake-cardiovascular-glb.ts
 */
import * as THREE from 'three'
import { Document, NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression } from '@gltf-transform/extensions'
import { MeshoptEncoder } from 'meshoptimizer'
import { belly, lobeSweep, nub, ring, tube } from '../src/three/toolkit'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/* ────────────────────────────────────────────────────────────────────────
 * THE ANCHOR TABLE — every junction is written ONCE here and both parts
 * build through the same point, so the tree is continuous by construction.
 * Real-frame millimetres: +x = patient LEFT, +y up, +z = anterior.
 * ──────────────────────────────────────────────────────────────────────── */
export const ANCHORS = {
  // ——— the heart (seated in the measured mediastinum: the base centre
  // posterior-superior, the apex to the patient's LEFT-anterior-inferior) ———
  aorticValve: V(8, 1246, 150), // the LVOT root — the ascending aorta starts here
  pulmValve: V(22, 1258, 166), // the RVOT root — the pulmonary trunk starts here
  mitralValve: V(28, 1242, 134),
  tricuspidValve: V(-16, 1244, 146),
  lvApex: V(74, 1162, 120), // the LV apex — 5th ICS, midclavicular line (±85 measured)
  raCenter: V(-32, 1252, 134), // the right atrium — the right heart border
  raAppendage: V(-50, 1266, 150), // the right auricle against the RA's shoulder
  laCenter: V(30, 1256, 116), // the left atrium — the posterior base chamber
  laAppendage: V(49, 1266, 130), // the left auricle against the LA's shoulder
  saNode: V(-28, 1272, 138), // the SA node at the SVC–RA junction
  avNode: V(0, 1236, 140), // the AV node in the AV septum
  svcTop: V(-14, 1312, 113), // the brachiocephalic union → SVC start
  raSvcEntry: V(-26, 1262, 128),
  raIvcEntry: V(-24, 1238, 124), // inside the RA's inferior wall
  // ——— the aorta and its arch ———
  archApex: V(6, 1310, 120), // the arch's top, left of the trachea
  innominate: V(5, 1308, 125), // the brachiocephalic trunk's root on the arch
  innSplit: V(-10, 1335, 112), // the innominate's carotid/subclavian split
  leftCarotidRoot: V(7, 1310, 123),
  leftSubclavianRoot: V(13, 1306, 116),
  subclavianEndR: V(-80, 1331, 98), // the 1st rib's lateral edge — the axillary seat starts here
  subclavianEndL: V(82, 1331, 99),
  carotidTopR: V(-11, 1420, 108), // the bifurcation at the thyroid cartilage level
  carotidTopL: V(12, 1420, 108),
  ijvTopR: V(-14, 1432, 106), // the jugular foramen region
  ijvTopL: V(18, 1432, 104),
  ijvUnionR: V(-10, 1336, 116), // the IJV × subclavian union (the BC vein seat)
  ijvUnionL: V(10, 1336, 117),
  subclavianVeinR: V(-135, 1288, 95), // the axillary vein's arm end (meets the cephalic)
  subclavianVeinL: V(138, 1286, 94),
  // ——— the pulmonary circuit (the lungs reach the midline behind the
  // heart; their medial edge at the hilum band is x≈±31) ———
  paBifurc: V(24, 1302, 142),
  leftHilum: V(50, 1285, 123),
  rightHilum: V(-48, 1282, 122),
  // ——— the arm chain (the arm hangs abducted: shoulder ±163 → elbow ±221
  // → wrist ±250; the brachial rides the MEDIAL arm, the superficial veins
  // the lateral/medial subcutaneous rims) ———
  brachialTopL: V(144, 1273, 83), // the axillary seat's lateral end
  cubitalFossaL: V(204, 1022, 84), // the brachial's division at the elbow
  radialEndL: V(252, 795, 116), // the radial pulse at the wrist's palm side
  ulnarEndL: V(240, 795, 108),
  cephalicEndL: V(132, 1290, 96), // the deltopectoral junction onto the axillary vein
  basilicEndL: V(142, 1286, 91), // pierces the deep fascia onto the axillary vein
  // ——— the leg chain (hip ±100 → knee ±73 → malleoli ±45) ———
  aorticBifurc: V(2, 949, 106), // the L4 bifurcation — the iliac chain starts here
  externalIliacStartL: V(32, 868, 114), // the common → external iliac bend
  femoralGroinL: V(46, 832, 118), // the mid-inguinal point under the ligament
  femoralVeinGroinL: V(40, 828, 120),
  adductorHiatusL: V(68, 471, 80), // the femoral artery's canal exit — the popliteal starts here
  femoralVeinEndL: V(64, 486, 76),
  tibialOriginL: V(67, 248, 58), // the tibial's origin below the knee
  tibialEndL: V(55, 8, 62), // behind the medial malleolus
  saphenousAnkleL: V(54, 22, 74), // anterior to the medial malleolus, 8 mm under the medial surface
  saphenousFemoralL: V(44, 795, 112), // the saphenous opening onto the femoral vein
  // ——— the viscera (measured) ———
  ivcBottom: V(-8, 953, 98), // the common iliac vein seat's top
  celiacRoot: V(10, 1128, 88), // off the aorta's front at T12
  smaRoot: V(10, 1105, 90), // L1
  imaRoot: V(8, 988, 99), // L3
  portaHepatis: V(-22, 1080, 134), // the liver's hilum
  kidneyHilumL: V(46, 1030, 88),
  kidneyHilumR: V(-45, 1032, 90),
  splenicEnd: V(55, 1098, 108),
  lesserCurve: V(4, 1150, 148), // the stomach's lesser curvature
} as const

/** mirror an anchor for the other side (x → −x) */
const M = (p: THREE.Vector3) => V(-p.x, p.y, p.z)

/* ────────────────────────────────────────────────────────────────────────
 * the node table: sid → geometry (merged; every tissue keeps its own node)
 * ──────────────────────────────────────────────────────────────────────── */
export function buildCardioNodes(): Map<string, THREE.BufferGeometry> {
  const nodes = new Map<string, THREE.BufferGeometry>()

  /* ════════ the heart ════════
   * The ventricular mass: the LV cone (a lobeSweep down the curved long
   * axis to the apex) + the RV crescent leaning on the LV's right-anterior
   * flank, thick at the base, fading before the apex so the anatomical
   * apex reads pure LV. The atria are real-proportioned ellipsoids SEATED
   * ON the base rim (not floating blobs): the RA forms the right heart
   * border, the LA sits posteriorly, both with their dog-ear appendages,
   * and the four pulmonary veins return into the LA's walls. */
  const heartTissue = 'myocardium' as const
  {
    // the LEFT ventricle — the dominant cone, widest at the fibrous base,
    // tapering along the curved axis to the apex
    const lv = lobeSweep(
      [V(6, 1262, 142), V(30, 1204, 138), ANCHORS.lvApex],
      {
        radius: 27,
        squash: [1.12, 0.9],
        // a BLUNT apex: the stock taper closes too early, thinning the
        // distal third into an elongated hook; this profile holds the
        // myocardial thickness until the last 15% then rounds to the tip
        taper: (t: number) => Math.pow(Math.max(1 - Math.pow(t, 2.4), 0), 0.5),
        tubular: 56,
        radial: 34,
      },
      heartTissue,
    )
    // the RIGHT ventricle — the crescent: a flatter sweep whose axis runs
    // down the anterior septum, bulging toward the patient-right anterior
    // wall, stopping short of the apex
    const rv = lobeSweep(
      [V(-14, 1256, 156), V(6, 1208, 152), V(32, 1172, 132)],
      {
        radius: 21,
        squash: [0.98, 1.08],
        lobes: [{ dir: V(-0.52, 0, 0.85), gain: 0.22, fade: 1.1 }],
        tubular: 48,
        radial: 30,
      },
      heartTissue,
    )
    // the interventricular septum — the divider, revealed by the cut plane
    const sept = belly(V(-4, 1250, 142), V(46, 1180, 126), 16, heartTissue)
    sept.scale.set(0.55, 1, 1.45)
    nodes.set('left-ventricle', merge([lv]))
    nodes.set('right-ventricle', merge([rv]))
    nodes.set('interventricular-septum', merge([sept]))

    // the atria — ellipsoids seated ON the base rim
    const ra = nub(ANCHORS.raCenter, 22, 'organ')
    ra.scale.set(1.1, 0.95, 1.05)
    const raAppend = nub(ANCHORS.raAppendage, 10, 'organ')
    nodes.set('right-atrium', merge([ra, raAppend]))

    const la = nub(ANCHORS.laCenter, 18, 'organ')
    la.scale.set(1.1, 0.85, 1.1)
    const laAppend = nub(ANCHORS.laAppendage, 7.5, 'organ')
    // the four pulmonary veins return into the LA's walls — the LEFT pair
    // from the left lung's medial edge (x≈40), the RIGHT pair crossing the
    // midline from behind the atria (the lungs reach the midline there)
    const pvL1 = tube([V(44, 1272, 112), V(34, 1266, 114), V(28, 1262, 115)], [5, 4.5, 4.5], 'vein', { tubular: 12 })
    const pvL2 = tube([V(42, 1248, 110), V(32, 1250, 112), V(28, 1255, 113)], [4.5, 4.2, 4.2], 'vein', { tubular: 12 })
    const pvR1 = tube([V(-40, 1272, 110), V(-8, 1268, 114), V(18, 1262, 116)], [5, 4.5, 4.5], 'vein', { tubular: 16 })
    const pvR2 = tube([V(-38, 1248, 108), V(-6, 1252, 113), V(16, 1258, 114)], [4.5, 4.2, 4.2], 'vein', { tubular: 16 })
    nodes.set('left-atrium', merge([la, laAppend, pvL1, pvL2, pvR1, pvR2]))

    // the valve annuli — tori in the fibrous base plane
    const av = ring(ANCHORS.aorticValve, 11.5, 3, 'tendon')
    av.rotation.x = -0.9
    nodes.set('aortic-valve', merge([av]))
    const pv = ring(ANCHORS.pulmValve, 10.5, 2.8, 'tendon')
    pv.rotation.x = -0.9
    nodes.set('pulmonary-valve', merge([pv]))
    const mv = ring(ANCHORS.mitralValve, 9.5, 2.6, 'tendon')
    mv.rotation.x = 0.75
    nodes.set('mitral-valve', merge([mv]))
    const tv = ring(ANCHORS.tricuspidValve, 11.5, 2.6, 'tendon')
    tv.rotation.x = 0.75
    nodes.set('tricuspid-valve', merge([tv]))

    // the conduction nodes — the SA node at the SVC–RA junction, the AV
    // node in the AV septum by the coronary-sinus ostium
    nodes.set('sa-node', merge([nub(ANCHORS.saNode, 6, 'nerve')]))
    nodes.set('av-node', merge([nub(ANCHORS.avNode, 5, 'nerve')]))

    // the coronaries riding the heart's own grooves: the LAD down the
    // ANTERIOR interventricular groove to the apex, the circumflex around
    // the left AV groove, the RCA around the right AV groove
    const lad = tube(
      [V(13, 1256, 162), V(21, 1230, 163), V(37, 1200, 157), V(57, 1176, 146), V(72, 1164, 134)],
      [4.6, 4.2, 3.7, 3.2, 2.7],
      'artery',
      { tubular: 40 },
    )
    const cx = tube(
      [V(14, 1252, 157), V(31, 1244, 148), V(46, 1234, 134)],
      [4.1, 3.7, 3.2],
      'artery',
      { tubular: 28 },
    )
    const rca = tube(
      [V(0, 1254, 163), V(-12, 1242, 155), V(-27, 1232, 143), V(-33, 1214, 133)],
      [4.4, 4, 3.6, 3.1],
      'artery',
      { tubular: 28 },
    )
    nodes.set('coronary-arteries', merge([lad, cx, rca]))
  }

  /* ════════ the aorta ════════
   * From the aortic annulus up the anterior right, over the arch apex
   * (left of the trachea), descending ON the vertebral column's left
   * front (the spine front was measured: z 40-70 at y 1160-1280, 80-95 at
   * y 950-1050 — the descending course hugs it), to the L4 bifurcation. */
  nodes.set(
    'aorta',
    merge([
      tube(
        [
          ANCHORS.aorticValve, V(6, 1292, 142), ANCHORS.archApex, V(14, 1302, 98),
          V(13, 1250, 80), V(12, 1150, 84), V(11, 1050, 96), V(9, 990, 102),
          ANCHORS.aorticBifurc,
        ],
        [14, 13, 12, 11.2, 10.8, 10, 9.5, 9, 8.5],
        'artery',
        { tubular: 110, radial: 14 },
      ),
    ]),
  )

  /* ════════ the arch's TRUE asymmetric branches ════════
   * The brachiocephalic trunk first (splitting into the RIGHT carotid +
   * subclavian), then the LEFT common carotid, then the LEFT subclavian. */
  const innominateTrunk = tube(
    [ANCHORS.innominate, V(0, 1322, 118), ANCHORS.innSplit],
    [10, 9, 8.5],
    'artery',
    { tubular: 16 },
  )
  const subclavianR = tube(
    [ANCHORS.innSplit, V(-32, 1331, 107), V(-56, 1328, 102), ANCHORS.subclavianEndR],
    [8.5, 8, 8, 8],
    'artery',
    { tubular: 28 },
  )
  const subclavianL = tube(
    [ANCHORS.leftSubclavianRoot, V(36, 1322, 109), V(58, 1331, 104), ANCHORS.subclavianEndL],
    [9, 8.5, 8.5, 8.5],
    'artery',
    { tubular: 28 },
  )
  nodes.set('subclavian-artery', merge([innominateTrunk, subclavianR, subclavianL]))

  // the common carotids — the RIGHT one rises off the innominate's split,
  // the LEFT one directly off the arch (the real asymmetry); both flank
  // the trachea (measured: x ±13, z 77-110) up to the bifurcation
  nodes.set(
    'common-carotid-artery',
    merge([
      tube(
        [ANCHORS.innSplit, V(-11, 1368, 112), V(-11, 1400, 110), ANCHORS.carotidTopR],
        [8, 7.5, 7, 6.5],
        'artery',
        { tubular: 28 },
      ),
      tube(
        [ANCHORS.leftCarotidRoot, V(11, 1352, 114), V(11, 1392, 112), ANCHORS.carotidTopL],
        [8, 7.5, 7, 6.5],
        'artery',
        { tubular: 28 },
      ),
    ]),
  )

  /* ════════ the pulmonary circuit ════════
   * The trunk rises from the pulmonary annulus ANTERIOR-left of the
   * ascending aorta and bifurcates under the arch; the branch PAs end
   * INSIDE the lungs' medial surfaces (the hila measured x≈±31..55). */
  const pTrunk = tube(
    [V(10, 1246, 160), ANCHORS.pulmValve, V(26, 1292, 158), ANCHORS.paBifurc],
    [11.5, 10.5, 10, 9.5],
    'artery',
    { tubular: 40, radial: 14 },
  )
  const paL = tube(
    [ANCHORS.paBifurc, V(38, 1292, 130), ANCHORS.leftHilum],
    [8, 7, 6],
    'artery',
    { tubular: 24 },
  )
  const paR = tube(
    [ANCHORS.paBifurc, V(0, 1295, 136), V(-28, 1288, 128), ANCHORS.rightHilum],
    [8, 7, 6.5, 6],
    'artery',
    { tubular: 28 },
  )
  nodes.set('pulmonary-trunk', merge([pTrunk, paL, paR]))

  /* ════════ the venous great vessels ════════ */
  nodes.set(
    'superior-vena-cava',
    merge([
      tube(
        [ANCHORS.svcTop, V(-20, 1280, 120), ANCHORS.raSvcEntry],
        [12.5, 13, 13],
        'vein',
        { tubular: 26, radial: 14 },
      ),
    ]),
  )
  // the IVC — the patient-RIGHT of the spine (front z 80-95 measured),
  // through the diaphragm into the RA's posteroinferior wall
  nodes.set(
    'inferior-vena-cava',
    merge([
      tube(
        [ANCHORS.ivcBottom, V(-10, 990, 94), V(-13, 1050, 98), V(-18, 1150, 108), V(-22, 1200, 118), ANCHORS.raIvcEntry],
        [12, 12.5, 13, 13, 13, 12.5],
        'vein',
        { tubular: 56, radial: 14 },
      ),
    ]),
  )

  // the internal jugulars — lateral to the carotids, down to the BC unions
  nodes.set(
    'internal-jugular-vein',
    merge([
      tube(
        [ANCHORS.ijvTopR, V(-16, 1380, 114), V(-14, 1345, 116), ANCHORS.ijvUnionR],
        [8.5, 8, 8, 8],
        'vein',
        { tubular: 24 },
      ),
      tube(
        [ANCHORS.ijvTopL, V(18, 1380, 114), V(16, 1345, 117), ANCHORS.ijvUnionL],
        [8.5, 8, 8, 8],
        'vein',
        { tubular: 24 },
      ),
    ]),
  )

  // the subclavian veins — crossing under the clavicles (measured: the
  // clavicle runs (±19,1330,~115)→(±86,1337,100)) and continuing down the
  // arm as the axillary vein so the venous chain reads continuous to the
  // cephalic and basilic ends
  nodes.set(
    'subclavian-vein',
    merge([
      tube(
        [ANCHORS.ijvUnionR, V(-40, 1328, 112), V(-78, 1316, 104), V(-105, 1300, 99), ANCHORS.subclavianVeinR],
        [10, 10, 9.5, 9, 8],
        'vein',
        { tubular: 40 },
      ),
      tube(
        [ANCHORS.ijvUnionL, V(40, 1328, 112), V(78, 1316, 104), V(112, 1298, 98), ANCHORS.subclavianVeinL],
        [10, 10, 9.5, 9, 8],
        'vein',
        { tubular: 40 },
      ),
    ]),
  )

  /* ════════ the arms ════════
   * The arm hangs abducted (shoulder ±163 → elbow ±221 → wrist ±250,
   * measured): the brachial rides the MEDIAL arm, the radial/ulnar dive
   * the forearm's lateral/medial anterior rims, the superficial veins
   * ride the subcutaneous lateral (cephalic) and medial (basilic) rims. */
  for (const s of [1, -1] as const) {
    const at = (p: THREE.Vector3) => (s === 1 ? p : M(p))
    const brachial = tube(
      [
        at(ANCHORS.brachialTopL), at(V(158, 1220, 85)), at(V(172, 1160, 84)),
        at(V(185, 1090, 80)), at(V(196, 1048, 78)), at(ANCHORS.cubitalFossaL),
      ],
      [7, 6.5, 6, 6, 6, 5.5],
      'artery',
      { tubular: 36 },
    )
    const radial = tube(
      [
        at(ANCHORS.cubitalFossaL), at(V(220, 940, 90)), at(V(234, 868, 96)),
        at(V(248, 812, 110)), at(ANCHORS.radialEndL),
      ],
      [4.5, 4.5, 4.5, 4.5, 4],
      'artery',
      { tubular: 32 },
    )
    const ulnar = tube(
      [
        at(ANCHORS.cubitalFossaL), at(V(212, 940, 84)), at(V(222, 868, 88)),
        at(V(236, 812, 102)), at(ANCHORS.ulnarEndL),
      ],
      [4.5, 4.5, 4.5, 4.5, 4],
      'artery',
      { tubular: 32 },
    )
    nodes.set(`brachial-artery:${s}`, merge([brachial]))
    nodes.set(`radial-artery:${s}`, merge([radial]))
    nodes.set(`ulnar-artery:${s}`, merge([ulnar]))

    // the superficial arm veins — the subcutaneous plane: the cephalic up
    // the LATERAL rim over the deltoid to the deltopectoral groove, the
    // basilic up the MEDIAL rim, the median cubital bridging the cubital
    // fossa. Every station sits 6-10 mm under the measured skin surface.
    const cephalic = tube(
      [
        at(V(262, 800, 106)), at(V(255, 870, 98)), at(V(247, 940, 90)), at(V(240, 1012, 78)),
        at(V(236, 1080, 74)), at(V(227, 1160, 72)), at(V(208, 1240, 76)),
        at(V(178, 1300, 92)), at(ANCHORS.cephalicEndL),
      ],
      [4, 4, 4, 4.2, 4.2, 4.2, 4.2, 4.2, 4.2],
      'vein',
      { tubular: 56 },
    )
    const basilic = tube(
      [
        at(V(243, 800, 104)), at(V(233, 870, 95)), at(V(226, 940, 86)), at(V(222, 1012, 80)),
        at(V(214, 1090, 80)), at(V(203, 1170, 82)), at(V(190, 1240, 85)), at(ANCHORS.basilicEndL),
      ],
      [4, 4.2, 4.2, 4.2, 4.5, 4.5, 4.5, 4.5],
      'vein',
      { tubular: 48 },
    )
    const medianCubital = tube(
      [at(V(238, 1015, 84)), at(V(230, 1008, 90)), at(V(223, 1013, 82))],
      [3.6, 3.8, 3.8],
      'vein',
      { tubular: 14 },
    )
    nodes.set(`superficial-arm-veins:${s}`, merge([cephalic, basilic, medianCubital]))
  }
  // the arm pairs ship as ONE node per sid (the manifest's real list has
  // one entry per structure, both sides inside) — merge the per-side
  // geometries back together
  mergeSidePairs(nodes, ['brachial-artery', 'radial-artery', 'ulnar-artery', 'superficial-arm-veins'])

  /* ════════ the legs ════════
   * The femoral artery drops the femoral triangle's centerline into the
   * adductor canal; the femoral vein rides MEDIAL to it; the great
   * saphenous runs the medial subcutaneous rim from the medial malleolus
   * to the saphenous opening. */
  for (const s of [1, -1] as const) {
    const at = (p: THREE.Vector3) => (s === 1 ? p : M(p))
    nodes.set(
      `femoral-artery:${s}`,
      merge([
        tube(
          [
            at(ANCHORS.femoralGroinL), at(V(50, 795, 120)), at(V(54, 740, 112)),
            at(V(59, 660, 100)), at(V(64, 540, 86)), at(ANCHORS.adductorHiatusL),
          ],
          [8, 7.5, 7, 6.5, 6, 5.5],
          'artery',
          { tubular: 42 },
        ),
      ]),
    )
    nodes.set(
      `femoral-vein:${s}`,
      merge([
        tube(
          [
            at(ANCHORS.femoralVeinGroinL), at(V(45, 795, 120)), at(V(49, 740, 112)),
            at(V(55, 660, 100)), at(V(61, 540, 86)), at(ANCHORS.femoralVeinEndL),
          ],
          [9, 8.5, 8, 7.5, 7, 6.5],
          'vein',
          { tubular: 42 },
        ),
      ]),
    )
    nodes.set(
      `great-saphenous-vein:${s}`,
      merge([
        tube(
          [
            at(ANCHORS.saphenousAnkleL), at(V(56, 80, 76)), at(V(54, 160, 74)),
            at(V(50, 240, 70)), at(V(47, 320, 70)), at(V(44, 400, 68)),
            at(V(40, 470, 82)), at(V(44, 560, 90)), at(V(52, 650, 98)),
            at(V(53, 730, 106)), at(ANCHORS.saphenousFemoralL),
          ],
          [4.5, 4.5, 4.5, 4.5, 5, 5, 5, 5.5, 6, 6.5, 7],
          'vein',
          { tubular: 72 },
        ),
      ]),
    )
    nodes.set(
      `tibial-artery:${s}`,
      merge([
        tube(
          [
            at(ANCHORS.tibialOriginL), at(V(63, 180, 56)), at(V(60, 110, 58)),
            at(V(57, 40, 60)), at(ANCHORS.tibialEndL),
          ],
          [5, 4.5, 4.5, 4.5, 4],
          'artery',
          { tubular: 36 },
        ),
      ]),
    )
  }
  mergeSidePairs(nodes, ['femoral-artery', 'femoral-vein', 'great-saphenous-vein', 'tibial-artery'])

  /* ════════ the deep bridge chains (formerly seated supplements) ════════
   * The iliac chain, the axillary, the popliteal, the brachiocephalic
   * veins and the azygos used to ride REAL_SEATS (box-to-box mapped
   * supplement parts whose shapes never matched the measured courses).
   * They are now baked here with the same measured anatomy as the rest
   * of the tree — same anchors, same calibres, continuous by construction. */
  // the common iliac arteries — the L4 bifurcation → the external iliac bend
  nodes.set(
    'common-iliac-artery',
    merge([
      tube(
        [ANCHORS.aorticBifurc, V(14, 922, 112), V(24, 892, 116), ANCHORS.externalIliacStartL],
        [9, 8.5, 8, 7.5],
        'artery',
        { tubular: 30 },
      ),
      tube(
        [M(ANCHORS.aorticBifurc), V(-14, 922, 112), V(-24, 892, 116), M(ANCHORS.externalIliacStartL)],
        [9, 8.5, 8, 7.5],
        'artery',
        { tubular: 30 },
      ),
    ]),
  )
  // the external iliac arteries — the pelvic brim run to the mid-inguinal point
  nodes.set(
    'external-iliac-artery',
    merge([
      tube(
        [ANCHORS.externalIliacStartL, V(38, 848, 112), V(44, 836, 110), ANCHORS.femoralGroinL],
        [7.5, 7.2, 7, 6.8],
        'artery',
        { tubular: 26 },
      ),
      tube(
        [M(ANCHORS.externalIliacStartL), V(-38, 848, 112), V(-44, 836, 110), M(ANCHORS.femoralGroinL)],
        [7.5, 7.2, 7, 6.8],
        'artery',
        { tubular: 26 },
      ),
    ]),
  )
  // the common iliac veins — the venous twins ascending the pelvic brim to
  // the IVC's lower union (the LEFT vein crosses the midline at L5, the
  // RIGHT rides the patient-right of the sacrum's front)
  nodes.set(
    'common-iliac-vein',
    merge([
      tube(
        [M(ANCHORS.femoralVeinGroinL), V(-30, 850, 108), V(-20, 890, 104), ANCHORS.ivcBottom],
        [10, 11, 11.5, 12],
        'vein',
        { tubular: 30 },
      ),
      tube(
        [ANCHORS.femoralVeinGroinL, V(30, 850, 108), V(16, 896, 100), V(2, 940, 98), ANCHORS.ivcBottom],
        [10, 11, 11.5, 12, 12],
        'vein',
        { tubular: 34 },
      ),
    ]),
  )
  // the axillary arteries — the 1st rib's lateral edge to the brachial's
  // humeral origin (the measured corridor: (±82,1331,99) → (±144,1273,83))
  nodes.set(
    'axillary-artery',
    merge([
      tube(
        [ANCHORS.subclavianEndL, V(95, 1320, 95), V(115, 1300, 90), ANCHORS.brachialTopL],
        [8, 7.6, 7.2, 6.8],
        'artery',
        { tubular: 28 },
      ),
      tube(
        [ANCHORS.subclavianEndR, V(-95, 1320, 95), V(-115, 1300, 90), M(ANCHORS.brachialTopL)],
        [8, 7.6, 7.2, 6.8],
        'artery',
        { tubular: 28 },
      ),
    ]),
  )
  // the popliteal arteries — the adductor hiatus down the back of the
  // knee (the measured leg corridor: the leg center (76,78) at y 400) to
  // the tibial's origin
  nodes.set(
    'popliteal-artery',
    merge([
      tube(
        [
          ANCHORS.adductorHiatusL, V(68, 445, 66), V(66, 420, 58), V(63, 395, 55),
          V(65, 370, 56), V(66, 330, 58), ANCHORS.tibialOriginL,
        ],
        [5.5, 5.2, 5, 4.8, 4.6, 4.4, 4],
        'artery',
        { tubular: 44 },
      ),
      tube(
        [
          M(ANCHORS.adductorHiatusL), V(-68, 445, 66), V(-66, 420, 58), V(-63, 395, 55),
          V(-65, 370, 56), V(-66, 330, 58), M(ANCHORS.tibialOriginL),
        ],
        [5.5, 5.2, 5, 4.8, 4.6, 4.4, 4],
        'artery',
        { tubular: 44 },
      ),
    ]),
  )
  // the brachiocephalic veins — the IJV × subclavian unions (y ~1336)
  // descending to the SVC's top; the LEFT vein crosses the midline in
  // front of the innominate artery's root, as in life
  nodes.set(
    'brachiocephalic-veins',
    merge([
      tube(
        [ANCHORS.ijvUnionR, V(-12, 1325, 115), ANCHORS.svcTop],
        [9.5, 9.5, 9.5],
        'vein',
        { tubular: 18 },
      ),
      tube(
        [ANCHORS.ijvUnionL, V(6, 1328, 117), V(-2, 1318, 115), ANCHORS.svcTop],
        [9.5, 9.5, 9.5, 9.5],
        'vein',
        { tubular: 22 },
      ),
    ]),
  )
  // the azygos vein — the right para-spinal ascent on the vertebral
  // bodies' right flank (the seated thoracic duct's measured corridor:
  // x -5..-13, z 40-55 — the azygos rides just right of it), arching over
  // the right main bronchus into the SVC's posterior wall
  nodes.set(
    'azygos-vein',
    merge([
      tube(
        [
          V(-13, 1000, 62), V(-16, 1060, 60), V(-17, 1120, 62), V(-18, 1180, 64),
          V(-19, 1240, 70), V(-18, 1280, 82), V(-15, 1302, 100),
        ],
        [4.5, 5, 5.5, 6, 6.5, 6.5, 6.5],
        'vein',
        { tubular: 52 },
      ),
    ]),
  )

  /* ════════ the abdominal viscera branches ════════ */
  // the renal arteries — off the aorta's flanks at L1–L2 toward the
  // measured kidney hila; the RIGHT artery passes BEHIND the IVC (the
  // IVC's measured course is z≈96, r≈14 → the crossing rides z≈80)
  nodes.set(
    'renal-artery',
    merge([
      tube([V(11, 1042, 96), V(28, 1036, 92), ANCHORS.kidneyHilumL], [6, 5, 4.5], 'artery', { tubular: 16 }),
      tube([V(11, 1042, 96), V(0, 1041, 80), V(-25, 1036, 82), ANCHORS.kidneyHilumR], [6, 5, 4.5, 4.5], 'artery', { tubular: 20 }),
    ]),
  )
  // the renal veins — the LEFT vein crosses the midline IN FRONT of the
  // aorta (the aorta's front at L1 is z≈100 → the crossing rides z≈110),
  // the RIGHT vein enters the IVC's right side directly
  nodes.set(
    'renal-vein',
    merge([
      tube([V(50, 1020, 86), V(30, 1017, 92), V(10, 1015, 110), V(-10, 1015, 95)], [6, 6.5, 6.5, 7], 'vein', { tubular: 24 }),
      tube([V(-48, 1018, 88), V(-30, 1015, 95), V(-10, 1015, 98)], [5.5, 6, 6.5], 'vein', { tubular: 16 }),
    ]),
  )

  // the celiac trunk — the foregut fan measured against the viscera: the
  // left gastric up the stomach's lesser curve, the common hepatic to the
  // porta hepatis, the splenic along the pancreas' upper rim
  const celiacStem = tube([V(11, 1128, 90), V(9, 1122, 105)], [6, 5], 'artery', { tubular: 10 })
  const leftGastric = tube([V(9, 1122, 105), V(5, 1140, 128), ANCHORS.lesserCurve], [4, 3.5, 3], 'artery', { tubular: 18 })
  const commonHepatic = tube(
    [V(9, 1122, 105), V(-6, 1120, 128), V(-18, 1105, 134), ANCHORS.portaHepatis],
    [4.5, 4, 3.5, 3.2],
    'artery',
    { tubular: 20 },
  )
  const splenic = tube(
    [V(9, 1122, 105), V(28, 1115, 118), V(46, 1103, 112), ANCHORS.splenicEnd],
    [4.5, 4, 3.5, 3],
    'artery',
    { tubular: 20 },
  )
  nodes.set('celiac-trunk', merge([celiacStem, leftGastric, commonHepatic, splenic]))

  // the superior mesenteric artery — down the mesentery's root, anterior
  // to the aorta through the measured bowel region (front z to 183)
  nodes.set(
    'superior-mesenteric-artery',
    merge([
      tube(
        [V(10, 1105, 92), V(6, 1092, 112), V(3, 1050, 145), V(2, 1000, 165), V(4, 952, 160)],
        [6, 5.5, 5, 4.5, 4],
        'artery',
        { tubular: 36 },
      ),
    ]),
  )
  // the inferior mesenteric artery — the hindgut's artery at L3, running
  // to the patient's left
  nodes.set(
    'inferior-mesenteric-artery',
    merge([
      tube(
        [ANCHORS.imaRoot, V(0, 972, 115), V(-10, 948, 128), V(-16, 925, 135)],
        [4.5, 4, 3.5, 3],
        'artery',
        { tubular: 24 },
      ),
    ]),
  )
  // the hepatic portal vein — behind the pancreas' neck to the porta hepatis
  nodes.set(
    'hepatic-portal-vein',
    merge([
      tube([V(0, 1090, 124), V(-12, 1086, 130), V(-18, 1082, 133), ANCHORS.portaHepatis], [8, 8.5, 9, 9], 'vein', { tubular: 18 }),
    ]),
  )

  return nodes
}

/* ────────────────────────────────────────────────────────────────────────
 * helpers
 * ──────────────────────────────────────────────────────────────────────── */
function mergeSidePairs(nodes: Map<string, THREE.BufferGeometry>, sids: string[]): void {
  for (const sid of sids) {
    const a = nodes.get(`${sid}:1`)
    const b = nodes.get(`${sid}:-1`)
    if (!a || !b) continue
    nodes.set(sid, merge([a, b]))
    nodes.delete(`${sid}:1`)
    nodes.delete(`${sid}:-1`)
  }
}

function mergeGeoms(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // all toolkit primitives are indexed with position+normal — a plain
  // merge keeps them that way
  const out = new THREE.BufferGeometry()
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  let base = 0
  for (const g of geoms) {
    const pos = g.attributes.position
    const nor = g.attributes.normal
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i))
      normals.push(nor.getX(i), nor.getY(i), nor.getZ(i))
    }
    const idx = g.index
    if (idx) {
      for (let i = 0; i < idx.count; i++) indices.push(idx.getX(i) + base)
    } else {
      for (let i = 0; i < pos.count; i++) indices.push(i + base)
    }
    base += pos.count
  }
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  out.setIndex(indices)
  return out
}

function merge(meshes: THREE.BufferGeometry[] | THREE.Mesh[]): THREE.BufferGeometry {
  const geoms = (meshes as Array<THREE.Mesh | THREE.BufferGeometry>).map((m) => {
    if ((m as THREE.BufferGeometry).attributes) return m as THREE.BufferGeometry
    const mesh = m as THREE.Mesh
    mesh.updateMatrixWorld(true)
    const g = mesh.geometry.clone()
    g.applyMatrix4(mesh.matrixWorld)
    g.computeVertexNormals()
    return g
  })
  return mergeGeoms(geoms)
}

/* ────────────────────────────────────────────────────────────────────────
 * the GLB writer — one node per sid, identity transforms, mm coordinates
 * (the loader assigns tissue materials from the manifest at load time;
 * the GLB carries simple per-tissue materials only for standalone viewers)
 * ──────────────────────────────────────────────────────────────────────── */
const TISSUE_HEX: Record<string, [number, number, number]> = {
  artery: [0.85, 0.28, 0.31],
  vein: [0.44, 0.56, 0.85],
  myocardium: [0.69, 0.31, 0.33],
  organ: [0.85, 0.54, 0.6],
  tendon: [0.85, 0.82, 0.76],
  nerve: [0.89, 0.76, 0.3],
}

// the tissue each sid's material carries (must match the manifest meta)
const TISSUE_BY_SID: Record<string, string> = {
  'left-ventricle': 'myocardium',
  'right-ventricle': 'myocardium',
  'interventricular-septum': 'myocardium',
  'right-atrium': 'organ',
  'left-atrium': 'organ',
  'aortic-valve': 'tendon',
  'pulmonary-valve': 'tendon',
  'mitral-valve': 'tendon',
  'tricuspid-valve': 'tendon',
  'axillary-artery': 'artery',
  'common-iliac-artery': 'artery',
  'external-iliac-artery': 'artery',
  'popliteal-artery': 'artery',
  'common-iliac-vein': 'vein',
  'brachiocephalic-veins': 'vein',
  'azygos-vein': 'vein',
  'sa-node': 'nerve',
  'av-node': 'nerve',
  'coronary-arteries': 'artery',
  aorta: 'artery',
  'subclavian-artery': 'artery',
  'common-carotid-artery': 'artery',
  'pulmonary-trunk': 'artery',
  'brachial-artery': 'artery',
  'radial-artery': 'artery',
  'ulnar-artery': 'artery',
  'femoral-artery': 'artery',
  'tibial-artery': 'artery',
  'renal-artery': 'artery',
  'celiac-trunk': 'artery',
  'superior-mesenteric-artery': 'artery',
  'inferior-mesenteric-artery': 'artery',
  'superior-vena-cava': 'vein',
  'inferior-vena-cava': 'vein',
  'internal-jugular-vein': 'vein',
  'subclavian-vein': 'vein',
  'superficial-arm-veins': 'vein',
  'femoral-vein': 'vein',
  'great-saphenous-vein': 'vein',
  'renal-vein': 'vein',
  'hepatic-portal-vein': 'vein',
}

async function main() {
  const nodes = buildCardioNodes()

  const doc = new Document()
  doc.createBuffer('cardiovascular')
  const materials = new Map<string, ReturnType<typeof doc.createMaterial>>()
  const matFor = (hex: string) => {
    if (!materials.has(hex)) {
      const [r, g, b] = TISSUE_HEX[hex] ?? [0.8, 0.8, 0.8]
      const mat = doc.createMaterial(hex).setBaseColorFactor([r, g, b, 1])
      mat.setMetallicFactor(0)
      mat.setRoughnessFactor(0.8)
      materials.set(hex, mat)
    }
    return materials.get(hex)!
  }

  const scene = doc.createScene('cardiovascular')
  // meshopt transport compression — the same codec every other system GLB
  // ships with; the app's GLTFLoader carries the MeshoptDecoder
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
  await MeshoptEncoder.ready
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
  for (const [sid, geom] of nodes) {
    const pos = geom.attributes.position
    const nor = geom.attributes.normal
    const idx = geom.index
    if (!pos || !nor) throw new Error(`${sid}: missing attributes`)
    const positionAccessor = doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos.array as ArrayLike<number>))
    const normalAccessor = doc.createAccessor().setType('VEC3').setArray(new Float32Array(nor.array as ArrayLike<number>))
    const tMesh = doc.createMesh(sid)
    const prim = doc.createPrimitive().setAttribute('POSITION', positionAccessor)
    prim.setAttribute('NORMAL', normalAccessor)
    if (idx) prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx.array as ArrayLike<number>)))
    const tissue = TISSUE_BY_SID[sid] ?? 'artery'
    prim.setMaterial(matFor(tissue))
    tMesh.addPrimitive(prim)
    const node = doc.createNode(sid).setMesh(tMesh)
    scene.addChild(node)
    const box = new THREE.Box3().setFromBufferAttribute(pos)
    console.log(
      `${sid}: ${pos.count} verts [${box.min.x.toFixed(0)},${box.min.y.toFixed(0)},${box.min.z.toFixed(0)} .. ${box.max.x.toFixed(0)},${box.max.y.toFixed(0)},${box.max.z.toFixed(0)}]`,
    )
  }
  await io.write('public/models/cardiovascular.glb', doc)
  console.log(`\nwrote public/models/cardiovascular.glb (${nodes.size} nodes)`)
}

await main()
