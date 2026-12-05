import * as THREE from 'three'
import { blobMesh, nub, ring, tube } from '../toolkit'
import { finishScene, part, type BuiltScene } from './base'

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

/** Reproductive: male assembly at x=-46, female at x=+46 (side-by-side teaching view). */
export function buildReproductive(): BuiltScene {
  const group = new THREE.Group()
  const parts: ReturnType<typeof part>[] = []
  const add = (o: THREE.Object3D, sid: string, layer = 4) => {
    group.add(o)
    parts.push(part(o, sid, layer))
  }

  /* ---------- male (viewer left) ---------- */
  const mx = -46
  {
    // testes
    const g = new THREE.Group()
    for (const s of SIDES) {
      g.add(nub(V3(mx + s * 8, 186, 22), 6.4, 'gland'))
    }
    add(g, 'testes')
    // epididymis C-curls on each testis
    {
      const g = new THREE.Group()
      for (const s of SIDES) {
        g.add(
          tube(
            [V3(mx + s * 14, 190, 24), V3(mx + s * 13, 184, 26), V3(mx + s * 10, 181, 24), V3(mx + s * 8, 186, 22)],
            [1.8, 1.7, 1.6, 1.6],
            'soft',
            { tubular: 30 },
          ),
        )
      }
      add(g, 'epididymis')
    }
    // vas deferens up to the prostate
    {
      const g = new THREE.Group()
      for (const s of SIDES) {
        g.add(
          tube(
            [V3(mx + s * 8, 186, 22), V3(mx + s * 9, 200, 20), V3(mx + s * 7, 212, 20), V3(mx + s * 2, 218, 20)],
            [1.8, 1.7, 1.7, 1.6],
            'soft',
            { tubular: 20 },
          ),
        )
      }
      add(g, 'vas-deferens')
    }
    // prostate donut + penis
    const pros = ring(V3(mx, 218, 22), 5.4, 2.4, 'gland')
    pros.rotation.x = Math.PI / 2
    add(pros, 'prostate')
    {
      const g = new THREE.Group()
      g.add(
        tube(
          [V3(mx, 214, 22), V3(mx, 204, 24), V3(mx, 196, 28), V3(mx, 188, 30)],
          [4.6, 4.4, 4.2, 4],
          'organ',
          { tubular: 16 },
        ),
      )
      g.add(tube([V3(mx, 214, 22), V3(mx, 196, 28), V3(mx, 186, 31)], [1.6, 1.5, 1.4], 'soft', { tubular: 12 }))
      add(g, 'penis', 3)
    }
  }

  /* ---------- female (viewer right) ----------
     Anatomy follows the body landmark table: fundus y≈250 leaning over the
     bladder, cervix at y≈226, the canal angling forward-down to the
     introitus behind the pubis (y≈208, z≈24) with a soft vulva mound, the
     ovaries at the pelvic brim and the fimbriae sweeping over each ovary. */
  const fx = 46
  {
    // uterus: anteverted pear — fundus wide up at y≈250, isthmus narrowing
    // to the cervix at y≈226, tilted forward over the bladder dome.
    const ut = blobMesh(
      [V3(fx, 250, 21), V3(fx + 8, 247, 20), V3(fx + 7, 237, 19), V3(fx, 226, 17), V3(fx - 7, 237, 19), V3(fx - 8, 247, 20)],
      'organ',
    )
    ut.scale.set(1, 1.15, 0.9)
    ut.rotation.x = -0.12
    add(ut, 'uterus')
    // fallopian tubes: from the fundus corners arcing out and curling down
    // over the ovaries, the fimbrial ends flaring wide.
    {
      const g = new THREE.Group()
      for (const s of SIDES) {
        g.add(
          tube(
            [
              V3(fx + s * 6, 250, 21), V3(fx + s * 16, 251, 21), V3(fx + s * 24, 249, 21),
              V3(fx + s * 28, 245, 21), V3(fx + s * 30, 240, 20),
            ],
            [1.8, 1.7, 1.6, 1.5, 1.9],
            'soft',
            { tubular: 26 },
          ),
        )
      }
      add(g, 'fallopian-tubes')
    }
    // ovaries: almond glands lateral at the pelvic brim.
    {
      const g = new THREE.Group()
      for (const s of SIDES) {
        const ovary = nub(V3(fx + s * 31, 238, 19), 3.6, 'gland')
        ovary.scale.set(0.8, 1.2, 0.6)
        g.add(ovary)
      }
      add(g, 'ovaries')
    }
    // vagina: the canal descends from the cervix (posterior) curving
    // forward to the introitus just behind the pubic arch.
    add(
      tube([V3(fx, 226, 17), V3(fx, 220, 19), V3(fx, 214, 21), V3(fx, 208, 24)], [4.2, 4, 3.8, 3.6], 'soft', { tubular: 14 }),
      'vagina',
    )
    // vulva: the soft external mound at the introitus (superficial layer).
    {
      const g = new THREE.Group()
      const vulva = blobMesh(
        [V3(fx, 204, 22), V3(fx + 5, 205, 24), V3(fx - 5, 205, 24), V3(fx, 203, 27), V3(fx + 3, 206, 25), V3(fx - 3, 206, 25)],
        'soft',
      )
      vulva.scale.set(1, 0.6, 0.7)
      g.add(vulva)
      add(g, 'vulva', 1)
    }
    // broad ligament: the peritoneal sheet flanking the uterus.
    {
      const g = new THREE.Group()
      for (const s of SIDES) {
        const wing = tube(
          [V3(fx + s * 2, 248, 19), V3(fx + s * 12, 240, 18), V3(fx + s * 20, 234, 17)],
          [1.6, 1.2, 0.9],
          'soft',
          { tubular: 14 },
        )
        g.add(wing)
      }
      // INTENTIONAL duplicate sid: the broad-ligament group registers under
      // 'uterus' so family-highlighting the uterus selects its supporting
      // ligament too — documented here so a future audit doesn't read it as
      // an accidental id collision.
      add(g, 'uterus', 3)
    }
  }

  return finishScene(group, parts)
}
