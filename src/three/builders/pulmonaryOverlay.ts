import * as THREE from 'three'
import { tube } from '../toolkit'
import { part, type BuiltScene } from './base'

/**
 * pulmonaryOverlay.ts — the pulmonary-circuit completion for the REAL
 * meshes, authored directly in the fixed real frame (mm).
 *
 * WHY: the real cardiovascular bundle carries the four chambers, the
 * valves, the coronary tree and the great vessels, but the pulmonary
 * circuit stops at the trunk — no left/right pulmonary arteries running
 * from the trunk's bifurcation out to the lung hila, and no pulmonary
 * veins returning from the hila into the left atrium. On the 3D stage
 * the heart read as an open loop: the trunk ended mid-air beside the
 * lungs and the left atrium hung unconnected (the connection audit's
 * measured boxes: the trunk tops out at y 1294 while the lung hila sit
 * around y 1230–1260, x ±20–55 — nothing bridges them).
 *
 * The overlay closes the loop with measured courses:
 *  - the LEFT pulmonary artery leaves the bifurcation (measured trunk
 *    apex ≈ (26, 1290, 130)), passes UNDER the aortic arch and drops to
 *    the left hilum (the left lung's medial surface reaches x ≈ 33 at
 *    heart level),
 *  - the RIGHT pulmonary artery crosses behind the SVC/RA to the right
 *    hilum (the right lung's medial surface reaches x ≈ −9),
 *  - two vein stubs per side return from each hilum into the left
 *    atrium's posterolateral walls (the LA box measures x −23..63,
 *    y 1199..1272, z 70..151 — the stubs land on its superior-posterior
 *    face around y 1245..1262).
 *
 * The parts register under the EXISTING content sids — the arteries join
 * 'pulmonary-trunk' (the trunk IS the trunk-plus-bifurcation anatomical
 * unit), the veins join 'left-atrium' (the LA receives exactly these four
 * veins) — so the tree cards, highlighting and focusing all keep working
 * with no new content keys: picking the pulmonary trunk lights the whole
 * trunk + both branches; picking the left atrium lights the atrium with
 * its four entering veins.
 *
 * The overlay attaches ONLY to real-frame scenes (SceneManager checks the
 * frame height): the procedural cardiovascular builder carries its own
 * branches at its own scale, and a procedural scene (~500 units tall)
 * must never receive these ~1750-frame courses.
 */

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** Build the overlay: one group, parts tagged for the trunk / atrium. */
export function buildPulmonaryOverlay(): BuiltScene {
  const group = new THREE.Group()

  /* ——— the pulmonary arteries (ride 'pulmonary-trunk') ——— */
  const arteries = new THREE.Group()
  // the left branch: from the bifurcation under the arch to the left hilum
  arteries.add(
    tube(
      [
        V3(26, 1288, 130), V3(34, 1282, 114), V3(40, 1272, 102),
        V3(42, 1262, 92), V3(38, 1254, 86),
      ],
      [7, 6.4, 5.8, 5.4, 5],
      'artery',
      { tubular: 40 },
    ),
  )
  // the right branch: behind the SVC/RA to the right hilum
  arteries.add(
    tube(
      [
        V3(24, 1286, 130), V3(12, 1278, 112), V3(-2, 1268, 102),
        V3(-14, 1258, 93), V3(-22, 1250, 86),
      ],
      [7, 6.4, 5.8, 5.4, 5],
      'artery',
      { tubular: 40 },
    ),
  )

  /* ——— the pulmonary veins (ride 'left-atrium') ——— */
  const veins = new THREE.Group()
  // right superior: the right hilum to the LA's right posterolateral wall
  veins.add(
    tube([V3(-20, 1252, 90), V3(-10, 1258, 101), V3(0, 1262, 109)], [6, 5.4, 5], 'vein', { tubular: 20 }),
  )
  // right inferior: a touch lower into the LA floor
  veins.add(
    tube([V3(-18, 1238, 86), V3(-8, 1244, 96), V3(2, 1248, 104)], [5.6, 5.2, 4.8], 'vein', { tubular: 20 }),
  )
  // left superior: the left hilum to the LA's left posterolateral wall
  veins.add(
    tube([V3(36, 1252, 88), V3(46, 1258, 100), V3(54, 1260, 107)], [6, 5.4, 5], 'vein', { tubular: 20 }),
  )
  // left inferior
  veins.add(
    tube([V3(34, 1238, 84), V3(44, 1244, 96), V3(52, 1246, 104)], [5.6, 5.2, 4.8], 'vein', { tubular: 20 }),
  )

  group.add(arteries, veins)
  // register under the existing content sids — see the file header
  const parts = [part(arteries, 'pulmonary-trunk', 4), part(veins, 'left-atrium', 4)]
  const bounds = new THREE.Box3()
  group.updateMatrixWorld(true)
  for (const p of parts) bounds.expandByObject(p.mesh)
  return { group, parts, bounds }
}
