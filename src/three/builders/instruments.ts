import * as THREE from 'three'
import { belly, latheAt, nub, ring, tube } from '../toolkit'
import { tissueMaterial } from '../materials'
import { finishScene, part, type BuiltScene } from './base'
import type { SystemId } from '../../lib/utils'

/**
 * instruments.ts — MUSEUM-3D, the historical-instruments archive builder.
 *
 * Eight early medical instruments, each a small procedural diorama in a
 * ~200-unit box centered at the origin (the museum viewer frames whatever
 * the built scene's bounds are). Every instrument is generated from the
 * toolkit primitives — no meshes are imported — and every user-facing word
 * rides the atlas i18n keys (atlas.museum.<id>.name / .inventor / .use /
 * .replacedBy); this table names only ids, years and the atlas structures
 * each instrument interacts with.
 */

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** One museum instrument: its diorama and its atlas footprint. */
export interface InstrumentEntry {
  id: string
  /** the year of the landmark description */
  year: number
  /** the historically-scaled era data — the century the pattern belongs to
   *  and the TYPICAL overall length a museum example carries (typical
   *  dimensions, honestly approximate; the atlas's own measured-millimetre
   *  convention — the same mm the caliper reports) */
  era: {
    century: number
    lengthMm: number
    /** the i18n key of the era note (atlas.museum.<id>.era) */
    noteKey: string
  }
  /** the atlas structures it interacts with — verified sids, linked to
   *  /atlas/<system>/<sid> by the museum page */
  anatomySids: string[]
  /** builds the diorama (~200-unit box, centered at the origin) */
  build(): THREE.Group
}

/** The sid → system map for the "See in the atlas" links (verified against
 *  the anatomy data; structureByIdGlobal needs loaded bundles the museum
 *  page never fetches). */
export const SID_TO_SYSTEM: Record<string, SystemId> = {
  heart: 'cardiovascular',
  lungs: 'respiratory',
  vagina: 'reproductive',
  parietal: 'skeletal',
  mesentery: 'digestive',
  uterus: 'reproductive',
  placenta: 'reproductive',
  'inner-ear': 'nervous',
  eye: 'nervous',
  retina: 'nervous',
}

/** A flattened curved blade — the speculum and forceps blade shape. */
function blade(pts: THREE.Vector3[], radii: number[], squash: number): THREE.Mesh {
  const mesh = tube(pts, radii, 'bone', { tubular: 36 })
  mesh.scale.x = squash
  return mesh
}

/** The eight curated instruments, oldest first. */
export const INSTRUMENTS: InstrumentEntry[] = [
  {
    // 1816 — Laennec's rolled-paper monaural tube: a turned wooden cylinder
    // with a detachable earplate at one end
    id: 'laennec-stethoscope',
    year: 1816,
    // typical museum example: ~28 cm turned-wood monaural tube (the paper
    // prototype was ~30 cm; the surviving wooden patterns run shorter)
    era: { century: 19, lengthMm: 280, noteKey: 'atlas.museum.laennec-stethoscope.era' },
    anatomySids: ['heart'],
    build: () => {
      const g = new THREE.Group()
      g.add(
        latheAt(
          [[9, -46], [10, -36], [11, -12], [11, 12], [10, 36], [11.5, 46], [9, 50]],
          V3(0, 0, 0),
          'hair',
          28,
        ),
      )
      g.add(latheAt([[0, 50], [6, 51], [8.5, 54]], V3(0, 0, 0), 'tendon', 24))
      return g
    },
  },
  {
    // 1852 — the Cammann binaural: a flared chest bell below, two sprung
    // metal tubes rising to ivory-tipped earpieces
    id: 'binaural-stethoscope',
    year: 1852,
    // typical overall span of the sprung Cammann pattern, bell to earpieces
    era: { century: 19, lengthMm: 320, noteKey: 'atlas.museum.binaural-stethoscope.era' },
    anatomySids: ['heart', 'lungs'],
    build: () => {
      const g = new THREE.Group()
      g.add(
        latheAt([[7.5, -44], [9, -40], [5, -33], [3, -27], [2.4, -22]], V3(0, -12, 0), 'bone', 26),
      )
      for (const s of [-1, 1] as const) {
        g.add(
          tube(
            [V3(s * 1.5, -32, 0), V3(s * 5, -12, 3), V3(s * 8, 12, 1), V3(s * 5.5, 34, 0)],
            [1.8, 1.8, 1.8, 1.8],
            'bone',
            { tubular: 30 },
          ),
        )
        g.add(nub(V3(s * 5, 37, 0), 3, 'tendon'))
      }
      return g
    },
  },
  {
    // 1861 — the Sims speculum: three curved blades around an axis with a
    // wooden handle below
    id: 'vaginal-speculum',
    year: 1861,
    // typical pewter Sims pattern: ~16 cm blade-to-handle span
    era: { century: 19, lengthMm: 160, noteKey: 'atlas.museum.vaginal-speculum.era' },
    anatomySids: ['vagina'],
    build: () => {
      const g = new THREE.Group()
      for (let i = 0; i < 3; i++) {
        const b = blade(
          [V3(0, -40, 4), V3(0, -12, 11), V3(0, 12, 11), V3(0, 34, 5)],
          [8, 8.5, 7.5, 5.5],
          0.35,
        )
        b.rotation.y = (i / 3) * Math.PI * 2
        g.add(b)
      }
      g.add(latheAt([[0, -42], [7, -41], [9.5, -38]], V3(0, 0, 8), 'hair', 24))
      g.add(tube([V3(0, -44, 8), V3(0, -58, 10), V3(0, -66, 12)], [2.6, 2.4, 2.2], 'hair', { tubular: 12 }))
      return g
    },
  },
  {
    // the trephine — a crown of teeth on an open cylinder, with the T-bar
    // handle above (the oldest neurosurgical hand drill)
    id: 'trephine',
    year: 1774,
    // typical 18th-century crown trephine with its T-bar: ~17 cm overall
    era: { century: 18, lengthMm: 170, noteKey: 'atlas.museum.trephine.era' },
    anatomySids: ['parietal'],
    build: () => {
      const g = new THREE.Group()
      g.add(latheAt([[9, -12], [9, 12], [7, 15], [5, 16]], V3(0, 0, 0), 'bone', 26))
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        g.add(nub(V3(Math.cos(a) * 8.6, -13.5, Math.sin(a) * 8.6), 1.5, 'tendon'))
      }
      g.add(tube([V3(0, 16, 0), V3(0, 42, 0)], [2.4, 2.4], 'hair', { tubular: 4 }))
      g.add(belly(V3(-14, 44, 0), V3(14, 44, 0), 2.2, 'hair'))
      return g
    },
  },
  {
    // the trocar and cannula — the pointed stylet protruding from its
    // wooden-handled sleeve, the ascites tap of two centuries
    id: 'trocar-with-cannula',
    year: 1845,
    // typical stylet-plus-sleeve length of the ascites tap set
    era: { century: 19, lengthMm: 150, noteKey: 'atlas.museum.trocar-with-cannula.era' },
    anatomySids: ['mesentery'],
    build: () => {
      const g = new THREE.Group()
      g.add(latheAt([[0, -48], [1, -42], [2.1, -34], [2.6, -20], [2.6, 24], [2.6, 34]], V3(0, 0, 0), 'bone', 20))
      g.add(latheAt([[4.2, -30], [4.2, 22], [5.6, 30], [8, 34], [8, 44], [0, 46]], V3(0, 0, 0), 'hair', 22))
      g.add(nub(V3(0, 47, 0), 2.6, 'tendon'))
      return g
    },
  },
  {
    // the obstetric forceps — two fenestrated curved blades meeting at the
    // English lock, each with its own handle above
    id: 'obstetric-forceps',
    year: 1725,
    // typical 18th-century English-pattern overall length (the blades take
    // roughly half of it, the shanks and handles the rest)
    era: { century: 18, lengthMm: 350, noteKey: 'atlas.museum.obstetric-forceps.era' },
    anatomySids: ['uterus', 'placenta'],
    build: () => {
      const g = new THREE.Group()
      for (const s of [-1, 1] as const) {
        const b = blade(
          [V3(s * 4.5, 30, 0), V3(s * 6.5, 8, 5), V3(s * 8, -14, 4), V3(s * 5.5, -34, 0)],
          [4.6, 5, 4.4, 3.4],
          0.42,
        )
        g.add(b)
        g.add(tube([V3(s * 4.5, 30, 0), V3(s * 7, 48, -2)], [1.9, 1.9], 'hair', { tubular: 8 }))
        g.add(nub(V3(s * 7.5, 51, -2), 2.6, 'tendon'))
      }
      g.add(ring(V3(0, 32, 0), 3, 1, 'bone'))
      return g
    },
  },
  {
    // the aural speculum — the simple lathe funnel, wide end to the ear
    id: 'aural-speculum',
    year: 1830,
    // typical pewter ear funnel: a ~7 cm cone with its short mount
    era: { century: 19, lengthMm: 70, noteKey: 'atlas.museum.aural-speculum.era' },
    anatomySids: ['inner-ear'],
    build: () => {
      const g = new THREE.Group()
      g.add(latheAt([[3, -42], [4.6, -26], [7.5, -10], [11.5, -2], [13, 0]], V3(0, 0, 0), 'bone', 28))
      const rim = ring(V3(0, 0, 0), 13.4, 1.1, 'tendon')
      rim.rotation.x = Math.PI / 2
      g.add(rim)
      g.add(tube([V3(0, 2, 0), V3(0, 16, 2), V3(0, 26, 3)], [2.6, 2.4, 2.2], 'hair', { tubular: 10 }))
      return g
    },
  },
  {
    // 1851 — Helmholtz's ophthalmoscope: the tilting mirror disc with its
    // aperture holes on a turned handle
    id: 'ophthalmoscope',
    year: 1851,
    // typical Helmholtz pattern: mirror disc plus ~13 cm turned handle
    era: { century: 19, lengthMm: 170, noteKey: 'atlas.museum.ophthalmoscope.era' },
    anatomySids: ['eye', 'retina'],
    build: () => {
      const g = new THREE.Group()
      g.add(tube([V3(0, -44, 0), V3(0, -10, 0)], [3, 3], 'hair', { tubular: 4 }))
      const head = new THREE.Group()
      head.add(
        latheAt([[13, -1.4], [13, 1.4], [12.6, 1.8], [10.6, 1.9], [0, 1.9]], V3(0, 0, 0), 'soft', 30),
      )
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5
        head.add(nub(V3(Math.cos(a) * 6.6, 2.1, Math.sin(a) * 6.6), 0.9, 'hair'))
      }
      const center = ring(V3(0, 0, 2.4), 1.4, 0.5, 'tendon')
      head.add(center)
      head.add(ring(V3(0, 0, -2.2), 5, 1, 'bone'))
      head.position.y = 2
      head.rotation.x = -0.3
      g.add(head)
      return g
    },
  },
]

/** The instrument lookup (null for unknown ids — the museum falls back to
 *  the first entry). */
export function instrumentById(id: string): InstrumentEntry | null {
  return INSTRUMENTS.find((i) => i.id === id) ?? null
}

/** Build one instrument's diorama as a framed BuiltScene — every mesh is
 *  tagged under the instrument's own sid, so the museum viewer selects and
 *  labels the whole diorama as one object.
 *
 *  With scaleTo true the diorama renders at its TRUE historical length: the
 *  authored geometry is uniformly scaled so its longest dimension equals
 *  the entry's documented era length (the atlas's measured-millimetre
 *  convention), and a FIXED reference rail rides beside it at a constant
 *  length — the camera frames the pair, so a 15 cm trocar renders visibly
 *  half the length of a 28 cm stethoscope beside the same rail. The rail
 *  never scales with the instrument (that would defeat the comparison). */
const REFERENCE_RAIL_MM = 300

export function buildInstrument(id: string, scaleTo = false): BuiltScene {
  const entry = instrumentById(id) ?? INSTRUMENTS[0]!
  const group = new THREE.Group()
  const parts: ReturnType<typeof part>[] = []
  const add = (o: THREE.Object3D) => {
    group.add(o)
    parts.push(part(o, entry.id, 4))
  }
  const built = entry.build()
  if (scaleTo) {
    // the authored diorama's own longest dimension → the documented length
    built.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(built)
    const size = box.getSize(new THREE.Vector3())
    const authoredMm = Math.max(size.x, size.y, size.z)
    const factor = authoredMm > 0 ? entry.era.lengthMm / authoredMm : 1
    built.scale.setScalar(factor)
    // the fixed reference rail — the honest comparison ruler at 300 mm
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(REFERENCE_RAIL_MM, 2.2, 2.2),
      tissueMaterial('hair'),
    )
    const midY = box.getCenter(new THREE.Vector3()).y * factor
    rail.position.set(0, midY - entry.era.lengthMm * 0.75 - 10, 0)
    add(rail)
  }
  // the children MOVE into the framed group — iterate a snapshot so the
  // live array mutation cannot skip every other child
  for (const child of [...built.children]) add(child)
  return finishScene(group, parts)
}
