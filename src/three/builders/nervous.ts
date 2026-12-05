import * as THREE from 'three'
import { belly, nub, noisyBlob, tube } from '../toolkit'
import { finishScene, part, type BuiltScene } from './base'
import { buildDetailedEye, registerEyeParts } from './EyeModel'

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

export function buildNervous(): BuiltScene {
  const group = new THREE.Group()
  const parts: ReturnType<typeof part>[] = []
  const add = (o: THREE.Object3D, sid: string, layer = 4) => {
    group.add(o)
    parts.push(part(o, sid, layer))
  }

  /* brain */
  {
    const cerebrum = new THREE.Group()
    for (const s of SIDES) {
      const hemi = noisyBlob(V3(s * 6, 426, 4), 21, 'brain', 0.09, 3.2, 21)
      hemi.scale.set(0.8, 0.95, 1.1)
      cerebrum.add(hemi)
    }
    add(cerebrum, 'cerebrum')
    // cerebellum: sits in the occipital fossa — pulled forward off the
    // occiput's back face so it stays inside the skin head blob.
    // CBL-SEAT: the fossa sits just behind the brainstem — z −11 keeps
    // the whole lobed mass inside the head's back wall at that latitude
    const cb = noisyBlob(V3(0, 405, -11), 9.5, 'brain', 0.12, 6, 22)
    cb.scale.set(1.4, 0.9, 0.8)
    add(cb, 'cerebellum')
    const bs = tube(
      [V3(0, 416, -5), V3(0, 404, -9), V3(0, 392, -11), V3(0, 386, -13)],
      [5.2, 4.8, 4.4, 4.2],
      'nerve',
      { tubular: 16 },
    )
    add(bs, 'brainstem')
    const th = nub(V3(0, 424, 8), 6.4, 'brain')
    th.scale.set(1.2, 0.9, 1.1)
    add(th, 'thalamus')
    const hy = nub(V3(0, 416, 12), 4.4, 'gland')
    add(hy, 'hypothalamus')
  }

  /* ---------- the cranial nerves I–XII — authored tubes on real courses ----------
     Every cranial nerve card once resolved to the brainstem proxy — the
     tubes below author each nerve's own course: the exit point on the
     brainstem, the foramen it traverses and the end organ it reaches
     (olfactory through the cribriform plate, optic to the chiasm and tracts,
     the eye-movers through the cavernous sinus to the orbit, the trigeminal
     root with its three divisions, the facial / vestibulocochlear pair into
     the temporal bone, the lower four through the jugular foramen region —
     glossopharyngeal, vagus, accessory — and the hypoglossal canal). */
  {
    // a paired tube registered under one cranial-nerve sid
    const cranial = (sid: string, pts: THREE.Vector3[], radius: number[]) => {
      const g = new THREE.Group()
      for (const s of SIDES) {
        g.add(tube(pts.map((p) => V3(p.x * s, p.y, p.z)), radius, 'nerve', { tubular: 14 }))
      }
      add(g, sid)
    }
    // CN I — the olfactory filaments: nasal mucosa through the cribriform
    // plate up to the olfactory bulb under the frontal lobe
    cranial('cn-i-olfactory', [V3(3, 410, 26), V3(3.5, 422, 20), V3(4, 428, 12)], [0.45, 0.45, 0.5])
    // CN II — the optic nerves, chiasm and tracts: each globe's posterior
    // pole converging at the chiasm, diverging again to the thalamus
    cranial('cn-ii-optic', [V3(7, 423, 18), V3(4, 421, 12), V3(0, 420, 8), V3(4, 421, 4), V3(5, 423, 1)], [0.75, 0.75, 0.85, 0.75, 0.7])
    // CN III — the oculomotor nerve: the interpeduncular fossa through the
    // cavernous sinus to the orbit's superior rectus
    cranial('cn-iii-oculomotor', [V3(0.5, 414, 0), V3(4, 418, 10), V3(7, 422, 20)], [0.6, 0.55, 0.55])
    // CN IV — the trochlear nerve: the dorsal midbrain around the peduncle
    // to the superior oblique (the thinnest course)
    cranial('cn-iv-trochlear', [V3(1, 417, -8), V3(3, 419, 4), V3(8, 424, 19)], [0.32, 0.32, 0.32])
    // CN V — the trigeminal root with its three divisions: the pons to the
    // Gasserian ganglion in Meckel's cave, then V1 orbital, V2 maxillary,
    // V3 mandibular
    {
      const g = new THREE.Group()
      for (const s of SIDES) {
        // the sensory + motor root
        g.add(tube([V3(1, 408, -4), V3(7, 410, 0), V3(11, 412, 4)].map((p) => V3(p.x * s, p.y, p.z)), [0.95, 0.9, 0.85], 'nerve', { tubular: 12 }))
        // V1 — the ophthalmic division to the orbit
        g.add(tube([V3(11, 412, 4), V3(9, 418, 12), V3(7, 423, 18)].map((p) => V3(p.x * s, p.y, p.z)), [0.6, 0.55, 0.55], 'nerve', { tubular: 12 }))
        // V2 — the maxillary division to the infraorbital foramen
        g.add(tube([V3(11, 412, 4), V3(12, 412, 14), V3(12, 411, 22)].map((p) => V3(p.x * s, p.y, p.z)), [0.6, 0.55, 0.5], 'nerve', { tubular: 12 }))
        // V3 — the mandibular division to the mandible
        g.add(tube([V3(11, 412, 4), V3(13, 404, 10), V3(14, 398, 18)].map((p) => V3(p.x * s, p.y, p.z)), [0.65, 0.6, 0.55], 'nerve', { tubular: 12 }))
      }
      add(g, 'cn-v-trigeminal')
    }
    // CN VI — the abducens nerve: the pontomedullary junction up through
    // the cavernous sinus to the lateral rectus (the long intracranial walk)
    cranial('cn-vi-abducens', [V3(0.5, 400, -10), V3(4, 412, 6), V3(8, 422, 19)], [0.42, 0.42, 0.42])
    // CN VII — the facial nerve: the pons into the internal acoustic
    // meatus, out at the stylomastoid foramen, then through the parotid to
    // the temporal and mandibular branches
    {
      const g = new THREE.Group()
      for (const s of SIDES) {
        // CNVII-SEAT: the parotid course pulled inside the cheek's own
        // surface line (the old x=22 stylomastoid rode outside the jaw)
        g.add(tube([V3(1, 404, -6), V3(10, 406, -3), V3(15, 409, -1)].map((p) => V3(p.x * s, p.y, p.z)), [0.65, 0.6, 0.55], 'nerve', { tubular: 14 }))
        g.add(tube([V3(17, 410, -1), V3(19, 404, -3)].map((p) => V3(p.x * s, p.y, p.z)), [0.55, 0.5], 'nerve', { tubular: 10 }))
        g.add(tube([V3(19, 404, -3), V3(16, 402, 5), V3(13, 408, 14)].map((p) => V3(p.x * s, p.y, p.z)), [0.5, 0.45, 0.45], 'nerve', { tubular: 12 }))
        g.add(tube([V3(19, 404, -3), V3(17, 400, 7), V3(14, 396, 14)].map((p) => V3(p.x * s, p.y, p.z)), [0.5, 0.45, 0.45], 'nerve', { tubular: 12 }))
      }
      add(g, 'cn-vii-facial')
    }
    // CN VIII — the vestibulocochlear nerve: the pons laterally into the
    // internal ear's meatus (the shortest lateral course)
    cranial('cn-viii-vestibulocochlear', [V3(1, 404, -4), V3(10, 408, -2), V3(21, 413, 2)], [0.65, 0.6, 0.55])
    // CN IX — the glossopharyngeal nerve: the medulla through the jugular
    // foramen down to the pharyngeal wall and tongue base
    cranial('cn-ix-glossopharyngeal', [V3(1, 394, -8), V3(9, 396, -2), V3(15, 398, 4), V3(9, 398, 18)], [0.55, 0.5, 0.5, 0.45])
    // CN X — the vagus nerve's cranial root: the medulla through the jugular
    // foramen joining the authored descending vagus course in the carotid sheath
    cranial('cn-x-vagus', [V3(1, 392, -6), V3(9, 394, 0), V3(14, 398, 6), V3(8, 404, 14)], [0.7, 0.65, 0.6, 0.6])
    // CN XI — the accessory nerve: the cranial root through the jugular
    // foramen, then out to the sternocleidomastoid and down to the trapezius
    cranial('cn-xi-accessory', [V3(1, 390, -8), V3(9, 392, -2), V3(14, 396, 2), V3(19, 390, 6), V3(10, 380, -12)], [0.6, 0.55, 0.55, 0.5, 0.5])
    // CN XII — the hypoglossal nerve: the medulla through the hypoglossal
    // canal curving forward into the tongue muscles
    cranial('cn-xii-hypoglossal', [V3(1, 388, -8), V3(8, 390, -2), V3(12, 392, 4), V3(8, 396, 14), V3(5, 400, 24)], [0.6, 0.55, 0.55, 0.5, 0.5])
  }

  /* spinal cord */
  {
    const g = new THREE.Group()
    // the cord stops at the conus medullaris (L1–L2, y≈228 — the landmark
    // table's cordLumbar); the cauda equina fan below carries the canal.
    g.add(
      tube(
        [V3(0, 390, -20), V3(0, 352, -26), V3(0, 310, -27), V3(0, 262, -24), V3(0, 228, -20)],
        [4, 3.6, 3.2, 2.8, 2.4],
        'nerve',
        { tubular: 50 },
      ),
    )
    // cauda equina fan (thin threads)
    for (let i = 0; i < 5; i++) {
      g.add(
        tube(
          [V3(0, 230, -20), V3((i - 2) * 3, 214, -19), V3((i - 2) * 4, 198, -18)],
          [0.7, 0.6, 0.5],
          'nerve',
          { tubular: 10 },
        ),
      )
    }
    add(g, 'spinal-cord')
  }

  /* peripheral nerves */
  for (const s of SIDES) {
    // the vagus emerges at the jugular foramen (where the CN X cranial root
    // ends) and descends the carotid sheath, then the posterior mediastinum
    // (z≈12, behind the heart alongside the esophagus) to the stomach.
    add(
      tube(
        [
          V3(s * 8, 404, 14), V3(s * 8, 392, 16), V3(s * 8, 378, 16),
          V3(s * 9, 356, 12), V3(s * 9, 336, 12), V3(s * 10, 316, 12), V3(s * 10, 300, 20),
        ],
        [2, 1.9, 1.9, 2, 1.9, 1.8, 1.7],
        'nerve',
        { tubular: 50 },
      ),
      'vagus-nerve',
    )
    add(
      tube([V3(s * 5, 388, 10), V3(s * 4, 370, 14), V3(s * 3, 352, 18), V3(s * 2, 336, 20)], [1.8, 1.7, 1.7, 1.6], 'nerve', { tubular: 24 }),
      'phrenic-nerve',
    )
    // brachial plexus tangle
    {
      const g = new THREE.Group()
      for (let i = 0; i < 5; i++) {
        g.add(
          tube(
            [V3(s * (6 + i * 2), 390 - i * 3, -8), V3(s * 24, 386, 8), V3(s * (38 + i), 380 - i * 2, 8)],
            [1.6, 1.4, 1.3],
            'nerve',
            { tubular: 20 },
          ),
        )
      }
      add(g, 'brachial-plexus')
    }
    add(
      tube(
        [V3(s * 42, 378, 8), V3(s * 45, 350, 10), V3(s * 46, 320, 10), V3(s * 46, 290, 11), V3(s * 46, 262, 13)],
        [2.2, 2, 1.9, 1.8, 1.7],
        'nerve',
        { tubular: 30 },
      ),
      'median-nerve',
      3,
    )
    add(
      tube(
        [V3(s * 40, 378, 6), V3(s * 42, 348, 8), V3(s * 42, 320, 7), V3(s * 43, 292, 9), V3(s * 43, 262, 10)],
        [2, 1.9, 1.8, 1.7, 1.6],
        'nerve',
        { tubular: 30 },
      ),
      'ulnar-nerve',
      3,
    )
    add(
      tube(
        [V3(s * 44, 382, 4), V3(s * 48, 370, -4), V3(s * 47, 350, 0), V3(s * 46, 322, 6), V3(s * 47, 292, 8), V3(s * 48, 262, 10)],
        [2.2, 2, 1.9, 1.9, 1.8, 1.7],
        'nerve',
        { tubular: 30 },
      ),
      'radial-nerve',
      3,
    )
    // intercostals: three short arcs per side
    {
      const g = new THREE.Group()
      for (const y of [372, 356, 340]) {
        g.add(
          tube(
            [V3(s * 8, y, -16), V3(s * 30, y - 1, -10), V3(s * 38, y - 2, 4), V3(s * 14, y, 22)],
            [1.5, 1.4, 1.3, 1.2],
            'nerve',
            { tubular: 30 },
          ),
        )
      }
      add(g, 'intercostal-nerves', 3)
    }
    // sympathetic chain: the gangliated trunk bows with the spine's own
    // curvatures — cervical (z −16), thoracic (z −20), lumbar (z −16) —
    // anterolateral to the vertebral bodies, the course the real-frame seat
    // maps beside the vertebrae
    {
      const g = new THREE.Group()
      const chainZ = (y: number) => (y > 340 ? -16 : y > 250 ? -20 : -16)
      for (let i = 0; i < 10; i++) {
        const y = 386 - i * 18
        g.add(nub(V3(s * 8, y, chainZ(y)), 2.2, 'nerve'))
        if (i < 9) {
          const y2 = 386 - (i + 1) * 18
          g.add(belly(V3(s * 8, y, chainZ(y)), V3(s * 8, y2, chainZ(y2)), 1, 'nerve'))
        }
      }
      add(g, 'sympathetic-chain')
    }
    // sciatic: thick posterior thigh cable — SCIATIC-SEAT: the old course
    // rode the BACK WALL of the thigh (z -10..-18) and printed outside the
    // leg's skin; the true nerve runs DEEP — anterior to the hamstrings,
    // posterior to the adductors — mid-thigh at z≈-4..-6.
    add(
      tube(
        [V3(s * 12, 232, -7), V3(s * 13, 210, -6), V3(s * 15, 180, -5), V3(s * 16, 155, -3), V3(s * 17, 136, -2)],
        [3.4, 3.2, 3, 2.8, 2.4],
        'nerve',
        { tubular: 30 },
      ),
      'sciatic-nerve',
      3,
    )
    add(
      tube([V3(s * 13, 246, 20), V3(s * 15, 220, 16), V3(s * 17, 190, 14), V3(s * 17, 160, 14), V3(s * 17, 138, 14)], [2.6, 2.4, 2.3, 2.2, 2], 'nerve', { tubular: 26 }),
      'femoral-nerve',
      3,
    )
    /* special senses */
    {
      // the inner-ear loop rides INSIDE the head blob's temporal bone — the
      // old ring flared to x=26 and poked through the temple surface (the
      // "red elements outside the head" artifact).
      const ie = tube(
        [
          V3(s * 21, 414, 2), V3(s * 23, 418, -2), V3(s * 21, 421, -5),
          V3(s * 23, 424, -2), V3(s * 22, 427, 2), V3(s * 20, 424, 4),
        ],
        [1.4, 1.2, 1.2, 1.2, 1.2, 1.2],
        'nerve',
        { tubular: 60 },
      )
      add(ie, 'inner-ear')
    }
  }

  /* special senses — the paired detailed globes (cornea, iris, lens, coats,
     ciliary body, sheathed optic nerve and six eye muscles per side) */
  {
    const eyeLayers = (sid: string) => (sid === 'optic-nerve' ? 4 : 3)
    for (const side of SIDES) {
      const eye = buildDetailedEye()
      const globeScale = 9.2
      eye.group.scale.set(side > 0 ? globeScale : -globeScale, globeScale, globeScale)
      eye.group.position.set(side * 7, 423, 26)
      group.add(eye.group)
      registerEyeParts(eye, eyeLayers, parts)
    }
  }

  return finishScene(group, parts)
}
