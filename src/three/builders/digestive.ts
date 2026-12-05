import * as THREE from 'three'
import { blobMesh, nub, tube } from '../toolkit'
import { finishScene, part, type BuiltScene } from './base'

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

export function buildDigestive(): BuiltScene {
  const group = new THREE.Group()
  const parts: ReturnType<typeof part>[] = []
  const add = (o: THREE.Object3D, sid: string, layer = 4) => {
    group.add(o)
    parts.push(part(o, sid, layer))
  }

  /* mouth */
  {
    // TONGUE-SEAT: the tongue rides inside the mouth's own z plane (the
    // old z 29-30 tip printed past the lip landmark's own shell line)
    const tongue = blobMesh(
      [V3(0, 412, 27), V3(6, 410, 26), V3(4, 408, 27), V3(-4, 408, 27), V3(-6, 410, 26)],
      'organ',
    )
    tongue.scale.set(1, 0.8, 1)
    add(tongue, 'tongue', 3)
    const teethG = new THREE.Group()
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI - Math.PI / 2
      for (const s of SIDES) {
        const t = nub(V3(s * Math.sin(Math.abs(a)) * 10, 412 + Math.cos(a) * -2, 27.5), 1.6, 'bone')
        t.scale.set(0.8, 1.3, 0.8)
        teethG.add(t)
      }
    }
    add(teethG, 'teeth', 3)
    const sg = new THREE.Group()
    for (const s of SIDES) {
      sg.add(nub(V3(s * 18, 424, 15), 3.2, 'gland')) // parotid
      sg.add(nub(V3(s * 9, 408, 21), 2.4, 'gland')) // submandibular
      sg.add(nub(V3(s * 4, 408, 24), 1.9, 'gland')) // sublingual
    }
    add(sg, 'salivary-glands', 3)
  }

  /* esophagus — descends POSTERIOR to the trachea (z 12–14 against the
     trachea's z≈20, matching the esophT/esophHiatus landmarks) and enters
     the stomach at the cardia. */
  add(
    tube([V3(0, 402, 18), V3(0, 396, 14), V3(0, 372, 12), V3(0, 344, 14), V3(0, 326, 20)], [3.4, 3.4, 3.6, 3.6, 3.8], 'soft', { tubular: 30 }),
    'esophagus',
  )

  /* stomach */
  {
    const st = blobMesh(
      [
        V3(2, 330, 24), V3(14, 336, 22), V3(24, 334, 20), V3(26, 324, 20),
        V3(20, 314, 22), V3(8, 316, 24), V3(0, 322, 24), V3(-2, 328, 26),
      ],
      'organ',
    )
    add(st, 'stomach')
  }

  /* small intestine (coiled mass) */
  {
    const g = new THREE.Group()
    const coilPts: THREE.Vector3[] = []
    const cx = 2
    const cy = 288
    // spiral coil around center
    for (let i = 0; i < 64; i++) {
      const t = (i / 64) * Math.PI * 7
      const r = 22 - (i / 64) * 12
      coilPts.push(V3(cx + Math.cos(t) * r, cy + Math.sin(t) * 7 + (i % 8) * 1.2, 24 + Math.sin(t * 2) * 4))
    }
    g.add(tube(coilPts, 3.6, 'soft', { tubular: 220, radial: 10 }))
    add(g, 'small-intestine')
  }

  /* colon frame */
  {
    const g = new THREE.Group()
    // ascending — pulled off the flank wall like its descending twin
    g.add(
      tube(
        [V3(-33, 292, 18), V3(-34, 300, 18), V3(-35, 308, 18), V3(-33, 316, 19)],
        [5, 5, 5, 5],
        'soft',
        { tubular: 20 },
      ),
    )
    // transverse
    g.add(
      tube(
        [V3(-36, 316, 22), V3(-20, 322, 24), V3(0, 324, 26), V3(20, 322, 24), V3(36, 316, 22)],
        [5, 4.8, 5, 4.8, 5],
        'soft',
        { tubular: 30 },
      ),
    )
    // descending — COLON-SEAT: pulled off the flank wall and off the
    // abdomen's front (the old x 38 / z 22 course printed through skin)
    g.add(
      tube(
        [V3(33, 316, 18), V3(34, 306, 16), V3(34, 296, 16), V3(32, 288, 16)],
        [5, 5, 5, 5],
        'soft',
        { tubular: 20 },
      ),
    )
    // sigmoid + rectum
    g.add(
      tube(
        [V3(36, 288, 20), V3(30, 276, 20), V3(20, 264, 20), V3(8, 252, 20), V3(0, 240, 18)],
        [4.6, 4.4, 4.2, 4, 4],
        'soft',
        { tubular: 24 },
      ),
    )
    g.add(tube([V3(0, 240, 18), V3(0, 226, 16), V3(0, 214, 16)], [3.8, 3.6, 3.4], 'soft', { tubular: 10 }))
    add(g, 'large-intestine')
    // appendix
    // APPENDIX-SEAT: tucked onto the caecal base inside the abdominal wall
    add(tube([V3(-35, 290, 18), V3(-37, 284, 18), V3(-35, 279, 18)], [1.9, 1.7, 1.5], 'soft', { tubular: 10 }), 'appendix')
    add(tube([V3(0, 214, 16), V3(0, 204, 16)], [3.4, 3], 'soft', { tubular: 6 }), 'rectum')
  }

  /* liver + gallbladder */
  {
    // LIVER-SEAT: the lobe pulled off the flank wall — the old controls
    // (x −54, z 24) ballooned past the trunk's own silhouette at the ribs;
    // the liver now reads the true right hypochondrium, inside the wall
    const liver = blobMesh(
      [
        V3(-12, 340, 16), V3(-31, 338, 14), V3(-40, 330, 11), V3(-41, 318, 9),
        V3(-34, 308, 11), V3(-20, 310, 14), V3(-9, 320, 16), V3(-6, 332, 17),
      ],
      'liver',
    )
    add(liver, 'liver')
    const gb = blobMesh([V3(-24, 316, 22), V3(-18, 312, 22), V3(-17, 306, 22), V3(-23, 308, 22)], 'organ')
    gb.scale.set(1, 1.4, 1)
    add(gb, 'gallbladder')
  }

  /* pancreas */
  {
    const pan = tube(
      [V3(-20, 314, 12), V3(-8, 318, 14), V3(4, 320, 14), V3(16, 318, 12), V3(26, 312, 10)],
      [4, 4.6, 5, 4.4, 3.6],
      'gland',
      { tubular: 24 },
    )
    add(pan, 'pancreas')
  }

  return finishScene(group, parts)
}
