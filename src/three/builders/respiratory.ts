import * as THREE from 'three'
import { blobMesh, latheAt, nub, tube } from '../toolkit'
import { finishScene, part, type BuiltScene } from './base'

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

export function buildRespiratory(): BuiltScene {
  const group = new THREE.Group()
  const parts: ReturnType<typeof part>[] = []
  const add = (o: THREE.Object3D, sid: string, layer = 4) => {
    group.add(o)
    parts.push(part(o, sid, layer))
  }

  /* airway head */
  {
    const nasal = blobMesh(
      [V3(-6, 428, 26), V3(0, 430, 30), V3(6, 428, 26), V3(0, 420, 28), V3(-4, 424, 24), V3(4, 424, 24)],
      'soft',
    )
    add(nasal, 'nasal-cavity', 3)
    // PHARYNX/LARYNX-SEAT: the throat's air column tucks INSIDE the neck
    // oval's front wall (front z ≈ 24 at those heights) — the old z 24-28
    // stations printed through the skin of the throat
    add(
      tube([V3(0, 424, 21), V3(0, 416, 19), V3(0, 406, 18), V3(0, 396, 18)], [4.6, 5, 5.4, 5.6], 'soft', { tubular: 16 }),
      'pharynx',
      3,
    )
    const larynx = blobMesh([V3(0, 400, 21), V3(6, 396, 19), V3(0, 390, 21), V3(-6, 396, 19), V3(0, 396, 23)], 'cartilage')
    add(larynx, 'larynx', 3)
  }

  /* trachea + bronchi */
  {
    const g = new THREE.Group()
    g.add(
      tube(
        [V3(0, 390, 22), V3(0, 372, 20), V3(0, 358, 16), V3(0, 348, 12)],
        [4.6, 4.6, 4.4, 4.6],
        'cartilage',
        { tubular: 40 },
      ),
    )
    // cartilage rings
    for (let i = 0; i < 7; i++) {
      const r = nub(V3(0, 388 - i * 6, 22), 4.8, 'cartilage')
      r.scale.set(1, 0.18, 1)
      g.add(r)
    }
    add(g, 'trachea')
    const bronchiG = new THREE.Group()
    for (const s of SIDES) {
      bronchiG.add(
        tube(
          [V3(0, 348, 12), V3(s * 8, 344, 10), V3(s * 14, 340, 8), V3(s * 20, 342, 8), V3(s * 26, 346, 8)],
          [3.6, 3, 2.6, 2.2, 1.8],
          'cartilage',
          { tubular: 30 },
        ),
      )
    }
    add(bronchiG, 'bronchi')
  }

  /* lungs with lobes */
  {
    const g = new THREE.Group()
    for (const s of SIDES) {
      const lung = blobMesh(
        [
          V3(s * 14, 386, 6), V3(s * 30, 372, 10), V3(s * 36, 352, 8), V3(s * 34, 330, 6),
          V3(s * 26, 312, 6), V3(s * 12, 316, 12), V3(s * 8, 344, 14), V3(s * 10, 366, 12),
        ],
        'lung',
      )
      if (s < 0) {
        lung.scale.set(1.08, 1, 1.04) // right lung (viewer left) slightly bigger, 3 lobes
        // fissure lines: oblique + horizontal
        g.add(tube([V3(-30, 366, 14), V3(-22, 350, 16), V3(-14, 334, 14)], [0.9, 0.8, 0.7], 'soft', { tubular: 20 }))
        g.add(tube([V3(-34, 350, 12), V3(-24, 352, 16)], [0.8, 0.7], 'soft', { tubular: 10 }))
      } else {
        lung.scale.set(0.94, 1, 0.98) // left lung: 2 lobes + cardiac notch
        g.add(tube([V3(28, 372, 12), V3(20, 352, 14), V3(14, 336, 12)], [0.9, 0.8, 0.7], 'soft', { tubular: 20 }))
        // cardiac notch bite: position a soft-colored blob overlapping? skip — scale conveys it in 2D diagram
      }
      g.add(lung)
    }
    add(g, 'lungs')
  }

  /* pleura: translucent envelope over the lungs */
  {
    const g = new THREE.Group()
    for (const s of SIDES) {
      const pl = blobMesh(
        [
          V3(s * 12, 390, 6), V3(s * 32, 374, 10), V3(s * 39, 352, 8), V3(s * 37, 328, 6),
          V3(s * 28, 308, 6), V3(s * 11, 312, 12), V3(s * 7, 344, 14), V3(s * 9, 368, 12),
        ],
        'soft',
      )
      const mat = (pl.material as THREE.MeshStandardMaterial).clone()
      mat.transparent = true
      mat.opacity = 0.18
      pl.material = mat
      // keep the authored translucency across highlight/x-ray passes
      pl.userData.customMat = mat
      g.add(pl)
    }
    add(g, 'pleura')
  }

  /* diaphragm */
  {
    // the dome — squashed to the trunk's own elliptical section: the old
    // circular rim (r 48) reached z≈-44 at the back, 13 units past the
    // shell's back wall; the rim now rides z 0.72 and stays inside
    const dome = latheAt(
      [[0.5, 0], [18, 3], [34, 8], [43, 14], [46, 22]],
      V3(0, 306, 4),
      'muscle',
      28,
    )
    dome.rotation.x = Math.PI
    dome.scale.set(1, 1, 0.72)
    add(dome, 'diaphragm', 3)
  }

  /* alveolar cluster at the end of a bronchiole (teaching close-up) */
  {
    const g = new THREE.Group()
    // ALVEOLI-SEAT: the close-up cluster pulled inside the lung's own
    // lateral field (the old sacs at x 40-48 rode past the chest wall)
    const base = V3(30, 336, 12)
    g.add(tube([V3(22, 346, 8), V3(26, 342, 10), base], [2, 1.6, 1.4], 'cartilage', { tubular: 12 }))
    const sacs: [number, number, number][] = [
      [5, 4, 0], [9, 2, 2], [7, -3, 3], [2, 6, 3], [10, 6, -2], [4, -6, 2], [12, 0, 5],
    ]
    for (const o of sacs) g.add(nub(base.clone().add(V3(o[0], o[1], o[2])), 3.2, 'lung'))
    add(g, 'alveoli')
  }

  return finishScene(group, parts)
}
