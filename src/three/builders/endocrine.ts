import * as THREE from 'three'
import { noisyBlob, nub, tube } from '../toolkit'
import { finishScene, part, type BuiltScene } from './base'

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

/**
 * The endocrine system — the hormone-secreting glands placed from the shared
 * body-space landmark table so the 3D always agrees with the 2D diagrams
 * and the neighbouring system builds:
 *
 *  - the pituitary hangs at its sella turcica landmark (0, 418, 6), carrying
 *    the infundibulum stalk up to the hypothalamic nuclei — the real
 *    hypothalamo-hypophyseal axis, not a floating sphere;
 *  - the pineal gland sits posterior-superior to it (0, 424, −2);
 *  - the thyroid is the true butterfly: two elongated lobes flanking the
 *    trachea at the 2nd–4th tracheal rings joined by a proper isthmus part,
 *    with the four parathyroids studding the POSTERIOR lobe surfaces;
 *  - each adrenal is a crescent cap straddling the superior pole of its
 *    kidney ghost (kidney (±14, 282, −14) → cap (±14.5, 293, −13)), not a
 *    sphere floating above it;
 *  - the pancreatic islets stud the pancreas ghost along the SAME path the
 *    digestive system builds (head at the duodenal curve, tail to the
 *    spleen), so the two systems never disagree where the pancreas lies.
 */
export function buildEndocrine(): BuiltScene {
  const group = new THREE.Group()
  const parts: ReturnType<typeof part>[] = []
  const add = (o: THREE.Object3D, sid: string, layer = 4) => {
    group.add(o)
    parts.push(part(o, sid, layer))
  }
  /** A non-selectable teaching ghost (context organ) — visual only. */
  const addGhost = (o: THREE.Mesh) => {
    const mat = (o.material as THREE.MeshStandardMaterial).clone()
    mat.transparent = true
    mat.opacity = 0.12
    o.material = mat
    group.add(o)
  }

  /* ——— the hypothalamo-hypophyseal axis ————————————————
     The hypothalamic nuclei sit above the pituitary in the floor of the
     third ventricle; the infundibulum stalk carries the portal blood and
     the neural tract down to the gland in its sella turcica. */
  {
    // the brain context ghost — where the whole axis lives
    addGhost(noisyBlob(V3(0, 426, 2), 20, 'soft', 0.05, 3, 31))
    // the hypothalamic nuclei — the master regulator mass
    const hypo = nub(V3(0, 420, 9), 4.4, 'gland')
    hypo.scale.set(1.35, 0.8, 1)
    add(hypo, 'hypothalamic-nuclei')
    // the infundibulum — the stalk from the hypothalamus to the gland
    add(
      tube([V3(0, 419, 8.5), V3(0, 418.6, 7.5), V3(0, 418, 6.5)], [1.6, 1.3, 1.1], 'soft', { tubular: 12 }),
      'infundibulum',
      3,
    )
    // the pituitary — the pea in the sella turcica, below the optic chiasm
    const pit = nub(V3(0, 418, 6), 3, 'gland')
    pit.scale.set(1.25, 0.95, 1)
    add(pit, 'pituitary')
    // the pineal gland — posterior-superior, above the midbrain roof
    add(nub(V3(0, 424, -2), 2.4, 'gland'), 'pineal-gland')
  }

  /* ——— the thyroid butterfly + the four parathyroids —————————
     Two tapered "banana" lobes flanking the trachea at the 2nd–4th tracheal
     rings (±8, 394), joined across the front by the isthmus: each lobe runs
     from a pointed superior pole against the thyroid cartilage down to a
     blunt inferior pole, bowing slightly lateral through its course — the
     ellipsoid nub it once was carried no taper and no curve. */
  {
    const g = new THREE.Group()
    for (const s of SIDES) {
      // the tapered lobe — superior apex to blunt inferior pole, hugging
      // the trachea's lateral wall and bowing gently away from it mid-course
      // THYROID-SEAT: the butterfly hugs the trachea INSIDE the neck
      // oval's front wall (z ≈ 21-24 at these heights); the old lobes
      // at z 22.5-24.5 pushed the surface past the throat's skin
      g.add(
        tube(
          [V3(s * 8, 400, 20), V3(s * 8.5, 395, 21.5), V3(s * 7.5, 390, 21), V3(s * 6.5, 386, 19.5)],
          [1.6, 3.2, 2.8, 2.1],
          'gland',
          { tubular: 24 },
        ),
      )
    }
    add(g, 'thyroid')
    // the isthmus — its own selectable bridge across the trachea
    const isthmus = nub(V3(0, 391.5, 21.5), 2.2, 'gland')
    isthmus.scale.set(1.5, 0.9, 0.8)
    add(isthmus, 'thyroid-isthmus')
    // the four parathyroids — on the POSTERIOR surface of the lobes
    const pg = new THREE.Group()
    for (const s of SIDES) {
      for (const dy of [3, -1]) {
        pg.add(nub(V3(s * 7, 394 + dy, 18.5), 1.4, 'gland'))
      }
    }
    add(pg, 'parathyroid-glands')
  }

  /* ——— the thyroid arteries — the gland's own visible supply ——————
     The superior pair springs from the external carotid just above the
     bifurcation and descends onto the upper poles; the inferior pair rises
     from the thyrocervical trunk off the subclavian and curves up behind
     the carotid sheath onto the lower poles — together they visually root
     the butterfly to the arterial tree (the carotid to the isthmus) the
     connection audit found dangling. */
  {
    const superior = new THREE.Group()
    const inferior = new THREE.Group()
    for (const s of SIDES) {
      // the superior thyroid artery — carotid bifurcation to the upper pole
      superior.add(
        tube(
          [V3(s * 10, 412, 14), V3(s * 9.5, 406, 17.5), V3(s * 8, 400, 19)],
          [1.4, 1.3, 1.2],
          'artery',
          { tubular: 16 },
        ),
      )
      // the inferior thyroid artery — subclavian to the lower pole, curving
      // behind the carotid sheath to reach the gland's posterior surface
      inferior.add(
        tube(
          [V3(s * 24, 378, 10), V3(s * 18, 382, 13), V3(s * 13, 388, 16), V3(s * 8, 393, 18)],
          [1.4, 1.3, 1.2, 1.1],
          'artery',
          { tubular: 20 },
        ),
      )
    }
    add(superior, 'superior-thyroid-arteries')
    add(inferior, 'inferior-thyroid-arteries')
  }

  /* ——— the adrenal caps on their kidney ghosts ————————————————————
     Each adrenal is a crescent cap straddling the superior pole of its
     kidney — the right kidney (and its cap) sits slightly lower in the
     body (the liver crowds it down), mirrored here through the same
     −4-unit drop the urinary builder gives the right kidney. */
  for (const s of SIDES) {
    const drop = s === -1 ? -4 : 0
    // the kidney context ghost the cap rides on
    addGhost(noisyBlob(V3(s * 14, 282 + drop, -14), 12, 'soft', 0.05, 4, 32))
    // the crescent cap — flattened and hugging the kidney's top
    const cap = noisyBlob(V3(s * 14.5, 293 + drop, -13), 6.4, 'gland', 0.06, 4, 33)
    cap.scale.set(1.3, 0.55, 1.05)
    add(cap, 'adrenal-glands')
  }

  /* ——— the pancreatic islets along the pancreas ghost ————————————
     The ghost follows the SAME path the digestive system builds: head in
     the duodenal curve (patient right), body across the posterior
     abdominal wall, tail up toward the spleen. The islets stud the
     ghost's course — one to two million of them, a handful modelled. */
  {
    const ghost = tube(
      [V3(-20, 314, 12), V3(-8, 318, 14), V3(4, 320, 14), V3(16, 318, 12), V3(26, 312, 10)],
      [4, 4.6, 5, 4.4, 3.6],
      'soft',
      { tubular: 24 },
    )
    addGhost(ghost)
    const g = new THREE.Group()
    // the islets — small bright spheres studding the gland's course
    const isletSpots: [number, number, number][] = [
      [-16, 315, 15.5],
      [-8, 318, 16.5],
      [0, 320, 16.5],
      [8, 319, 15.5],
      [16, 316, 14],
      [22, 313, 12],
    ]
    for (const p of isletSpots) {
      const islet = nub(V3(p[0], p[1], p[2]), 2.4, 'gland')
      g.add(islet)
    }
    add(g, 'pancreatic-islets')
  }

  return finishScene(group, parts)
}
