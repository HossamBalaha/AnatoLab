import * as THREE from 'three'
import { blobMesh, nub, tube } from '../toolkit'
import { finishScene, part, type BuiltScene } from './base'

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

export function buildLymphatic(): BuiltScene {
  const group = new THREE.Group()
  const parts: ReturnType<typeof part>[] = []
  const add = (o: THREE.Object3D, sid: string, layer = 4) => {
    group.add(o)
    parts.push(part(o, sid, layer))
  }

  /* spleen */
  {
    // SPLEEN-SEAT: pulled off the flank wall — the old lateral controls
    // (x up to 50) rode past the trunk's own silhouette at the ribs
    const sp = blobMesh(
      [V3(23, 340, 12), V3(37, 336, 10), V3(41, 326, 8), V3(37, 316, 8), V3(25, 320, 10), V3(19, 330, 12)],
      'lymph',
    )
    add(sp, 'spleen')
  }

  /* thymus */
  {
    const th = blobMesh([V3(0, 376, 24), V3(10, 372, 22), V3(8, 364, 22), V3(0, 360, 24), V3(-8, 364, 22), V3(-10, 372, 22)], 'lymph')
    add(th, 'thymus')
  }

  /* tonsils — TONSIL-SEAT: the faucial pair rides the palatal arch just
     behind the mouth's own z plane (the old z=26 sat outside the throat) */
  {
    const g = new THREE.Group()
    for (const s of SIDES) g.add(nub(V3(s * 6, 403, 22.5), 2.2, 'lymph'))
    add(g, 'tonsils', 3)
  }

  /* lymph node stations — the three palpable chains
     Each chain rides its real anatomical plane: the cervical nodes deep in
     the carotid sheath, the axillary cluster in the mid-axilla, the
     inguinal cluster superficial at the groin crease — the z spread the
     real-frame seat maps onto the body's own neck-to-groin span. */
  {
    const g = new THREE.Group()
    const station = (x: number, y: number, z: number, r = 2.4) => nub(V3(x, y, z), r, 'lymph')
    for (const s of SIDES) {
      // cervical chain — along the carotid sheath
      for (let i = 0; i < 3; i++) g.add(station(s * 12, 396 - i * 7, 14))
      // axillary cluster — the mid-axilla, posterior to the vessels
      for (let i = 0; i < 3; i++) g.add(station(s * (40 + (i % 2) * 3), 376 - i * 5, 6))
      // inguinal cluster — the superficial groin crease
      // INGUINAL-SEAT: the cluster tucks inside the groin's own crease
      for (let i = 0; i < 3; i++) g.add(station(s * (15 + (i % 2) * 3), 248 - i * 5, 20))
    }
    add(g, 'lymph-nodes', 2)
  }

  /* the cisterna chyli — the dilated origin sac of the thoracic duct —
     at the duct's own root, anterior to L1–L2 just below the aortic
     bifurcation (the audit's duct seat begins at the same level, y ≈ 940
     in the real frame): lymph from the intestinal and lumbar trunks
     pools here before the duct's ascent. */
  {
    const cisterna = nub(V3(-6.5, 234, -13), 3.4, 'lymph')
    cisterna.scale.set(1, 1.4, 1)
    add(cisterna, 'cisterna-chyli')
  }

  /* thoracic duct — the final revision's corrected course: it ascends the
     right-hand side of the vertebral column (x negative = patient right in
     body space), then ARCHES ACROSS THE MIDLINE at the top to drain into
     the LEFT venous angle (the left internal-jugular / subclavian junction
     — the left subclavian vein landmark sits at x +30). The authored curve
     once curled further RIGHT at its tip, so the procedural scene and the
     real-mesh seat both ended the duct on the wrong side of the neck. */
  add(
    tube(
      [
        V3(-6, 240, -16),
        V3(-8, 280, -18),
        V3(-9, 320, -18),
        V3(-10, 360, -14),
        V3(-10, 378, -12),
        V3(-8, 382, -2),
        V3(6, 384, 6),
        V3(18, 383, 10),
      ],
      [1.8, 1.8, 1.8, 1.8, 1.8, 1.7, 1.6, 1.5],
      'vein',
      { tubular: 40 },
    ),
    'thoracic-duct',
  )

  /* lymphatic vessels: faint web toward the nodes */
  {
    const g = new THREE.Group()
    for (const s of SIDES) {
      g.add(
        tube(
          [V3(s * 16, 244, 18), V3(s * 14, 226, 14), V3(s * 12, 208, 10), V3(s * 10, 196, 8), V3(s * 8, 190, 14)],
          [1.5, 1.4, 1.4, 1.3, 1.3],
          'lymph',
          { tubular: 20 },
        ),
      )
      g.add(
        tube(
          [V3(s * 40, 372, 10), V3(s * 36, 356, 8), V3(s * 30, 344, 6), V3(s * 22, 336, 8)],
          [1.4, 1.3, 1.3, 1.2],
          'lymph',
          { tubular: 16 },
        ),
      )
      g.add(
        tube(
          [V3(s * 12, 392, 18), V3(s * 10, 380, 16), V3(s * 9, 368, 16), V3(s * 8, 362, 18)],
          [1.4, 1.3, 1.3, 1.2],
          'lymph',
          { tubular: 16 },
        ),
      )
    }
    const mat = ((g.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).clone()
    mat.transparent = true
    mat.opacity = 0.7
    for (const c of g.children) {
      ;(c as THREE.Mesh).material = mat
      // keep the authored translucency across highlight/x-ray passes
      c.userData.customMat = mat
    }
    add(g, 'lymphatic-vessels', 2)
  }

  return finishScene(group, parts)
}
