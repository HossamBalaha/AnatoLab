import * as THREE from 'three'
import { nub, noisyBlob, tube } from '../toolkit'
import { finishScene, part, type BuiltScene } from './base'

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

export function buildUrinary(): BuiltScene {
  const group = new THREE.Group()
  const parts: ReturnType<typeof part>[] = []
  const add = (o: THREE.Object3D, sid: string, layer = 4) => {
    group.add(o)
    parts.push(part(o, sid, layer))
  }

  /* kidneys (pair -> one structure id) — the RIGHT kidney (s = −1,
     patient right = −x) sits slightly LOWER than the left: the liver's
     right lobe crowds it down, exactly as in the body (~1.5 cm ≈ 4
     phantom units) */
  {
    const g = new THREE.Group()
    for (const s of SIDES) {
      const drop = s === -1 ? -4 : 0
      const k = noisyBlob(V3(s * 14, 282 + drop, -14), 13, 'kidney', 0.05, 4, 11)
      k.scale.set(0.85, 1.25, 0.95)
      k.rotation.z = s * 0.22
      g.add(k)
      // surface zones drawn onto the same group: pyramid tips (medulla hint)
      for (let i = 0; i < 3; i++) {
        const pyr = nub(V3(s * 12 - s * 6, 288 + drop - i * 10, -10), 3.6, 'soft')
        pyr.scale.set(1, 1.4, 0.5)
        g.add(pyr)
      }
      const pelvis = tube(
        [V3(s * 9, 276 + drop, -12), V3(s * 11, 270 + drop, -10), V3(s * 12, 266 + drop, -8)],
        [3.4, 3.8, 4],
        'soft',
        { tubular: 10 },
      )
      g.add(pelvis)
    }
    add(g, 'kidney')
  }

  /* nephron: a macro nephron floating beside the RIGHT kidney (x −40 is
     patient right in body space), a teaching scale-up. */
  {
    const g = new THREE.Group()
    const base = V3(-40, 300, 6)
    // glomerulus in capsule
    const capsule = nub(base, 7, 'soft')
    capsule.scale.set(1.15, 1, 1)
    const coil = tube(
      [
        base.clone().add(V3(-3, 0, 2)),
        base.clone().add(V3(0, 3, 3)),
        base.clone().add(V3(3, 0, 2)),
        base.clone().add(V3(0, -3, 3)),
        base.clone().add(V3(-2, 1, 4)),
      ],
      [1.6, 1.5, 1.4, 1.5, 1.6],
      'artery',
      { tubular: 60 },
    )
    // PCT
    const pct = tube(
      [
        base.clone().add(V3(6, -2, 3)),
        base.clone().add(V3(12, -4, 4)),
        base.clone().add(V3(18, -3, 5)),
      ],
      [3, 2.8, 2.6],
      'vein',
      { tubular: 40 },
    )
    // loop of Henle
    const loop = tube(
      [
        base.clone().add(V3(22, -4, 5)),
        base.clone().add(V3(26, -14, 4)),
        base.clone().add(V3(27, -28, 2)),
        base.clone().add(V3(26, -14, 0)),
        base.clone().add(V3(24, -2, 2)),
      ],
      [2.4, 2.2, 2, 2.2, 2.4],
      'vein',
      { tubular: 70 },
    )
    // DCT + collecting duct
    const dct = tube(
      [
        base.clone().add(V3(24, 0, 2)),
        base.clone().add(V3(18, 4, 3)),
        base.clone().add(V3(12, 5, 4)),
      ],
      [2.4, 2.2, 2.2],
      'vein',
      { tubular: 24 },
    )
    const cd = tube(
      [
        base.clone().add(V3(12, 5, 4)),
        base.clone().add(V3(10, 10, 4)),
        base.clone().add(V3(9, 18, 2)),
        base.clone().add(V3(8, 26, 0)),
      ],
      [2.6, 3, 3.4, 3.8],
      'soft',
      { tubular: 20 },
    )
    g.add(capsule, coil, pct, loop, dct, cd)
    add(g, 'nephron')
  }

  /* ureters, bladder, urethra */
  for (const s of SIDES) {
    add(
      tube(
        [V3(s * 12, 266, -8), V3(s * 11, 250, 0), V3(s * 8, 236, 8), V3(s * 4, 228, 16)],
        [2.6, 2.4, 2.4, 2.2],
        'soft',
        { tubular: 24 },
      ),
      'ureter',
    )
  }
  {
    // BLADDER-SEAT: the organ tucks behind the pubis inside the pelvic
    // bowl (the old front controls at z 22-24 pushed past the shell)
    // an exact ellipsoid (the old blobMesh ballooned ~15u past its own
    // control ring and through the lower abdominal wall)
    const bl = nub(V3(0, 227, 15), 11, 'organ')
    bl.scale.set(1.15, 1.3, 0.85)
    add(bl, 'urinary-bladder')
    add(tube([V3(0, 212, 20), V3(0, 204, 20), V3(0, 198, 19)], [2.6, 2.4, 2.2], 'soft', { tubular: 10 }), 'urethra')
  }

  return finishScene(group, parts)
}
