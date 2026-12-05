import * as THREE from 'three'
import { nub, ring, sheet, tube } from '../toolkit'
import { finishScene, part, type BuiltScene } from './base'

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

/**
 * The muscular system — a procedural teaching model where every muscle is
 * placed from the shared body-space landmark table (LM3) so the 3D always
 * agrees with the 2D diagrams and the skeletal build:
 *
 *  - every muscle belly is a FUSIFORM tube — tendon-thin ends swelling to a
 *    central belly, the real shape of a skeletal muscle, instead of the old
 *    uniform capsules that read as floating sausages;
 *  - the head muscles all sit INSIDE the integumentary head blob (temple
 *    ±24, brow z≈28, lips z≈32, chin y≈391) anchored to the facial
 *    landmarks — the old coordinates floated outside the face shell and
 *    rendered as detached red patches;
 *  - the arm muscles run VERTICALLY down the arm column (x≈40–48) from the
 *    shoulder girdle to the wrist — the old biceps crossed the chest
 *    diagonally from the sternum and read as a stray band across the pecs;
 *  - multi-headed muscles are built as their real heads (biceps 2, triceps
 *    3, deltoid 3, quadriceps 4, gastrocnemius 2) converging on the real
 *    insertion sites.
 */

interface MuscleDef {
  sid: string
  layer: number
  /** single-side geometry builder; called for -1 and +1 unless midline */
  side: (s: number) => THREE.Object3D
  /** unpaired midline structures get side() called once */
  midline?: boolean
}

/**
 * A fusiform muscle belly between two attachment points: the tube sweeps a
 * radius profile that starts tendon-thin, swells to the full belly radius
 * and tapers to the distal tendon again — the real two-tendon shape of a
 * skeletal muscle. `sag` bows the belly off the straight origin–insertion
 * line (the perpendicular arc a real muscle belly takes), `taper` sets how
 * thin the tendon ends are.
 */
const fusiform = (
  from: THREE.Vector3,
  to: THREE.Vector3,
  r: number,
  opts: { sag?: number; taper?: number; taperEnd?: number } = {},
) => {
  // the belly bows perpendicular to the origin–insertion line (in the
  // x–y plane, the plane every limb muscle arcs in)
  const sag = opts.sag ?? 0
  const mid = from.clone().add(to).multiplyScalar(0.5)
  if (sag !== 0) {
    const dir = new THREE.Vector3().subVectors(to, from)
    const perp = new THREE.Vector3(-dir.y, dir.x, 0).normalize()
    mid.addScaledVector(perp, sag)
  }
  const taper = opts.taper ?? 0.45
  const taperEnd = opts.taperEnd ?? taper * 1.15
  return tube(
    [from.clone(), mid, to.clone()],
    [r * taper, r, r * taperEnd],
    'muscle',
    { tubular: 22, radial: 12 },
  )
}

/** A thin aponeurotic sheet between four points (platysma, obliques, pecs). */
const sheetMuscle = (
  pts: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3],
) => sheet(pts, 'muscle')

/** A compact rounded muscle mass (the thenar pad, muscle slips). */
const muscleNub = (at: THREE.Vector3, r: number) => nub(at, r, 'muscle')

const MUSCLES: MuscleDef[] = [
  /* ---- head & neck ----
     Positions ride INSIDE the integumentary head blob (temple ±24, jaw
     ±22, brow z≈28, lips z≈32, chin y≈391) and are anchored on the shared
     facial landmark table: the eyes at (±7, 423), the mouth at (0, 411),
     the jaw angle at (±19, 398) and the mastoid at (±16, 410). */
  {
    sid: 'occipitofrontalis',
    layer: 1,
    side: (s) => {
      const g = new THREE.Group()
      // the frontalis belly — vertical fibres from the galea down to the
      // brow ridge (the wrinkle-maker of the forehead)
      g.add(fusiform(V3(s * 8, 447, 9), V3(s * 8, 431, 26), 4, { sag: s * 1.5, taper: 0.5 }))
      // the galea aponeurotica — the tendon sheet spanning the crown from
      // the forehead back to the occiput
      g.add(sheetMuscle([V3(s * 6, 447, 12), V3(s * 6, 447, -14), V3(0, 448, -15), V3(0, 448, 13)]))
      // the occipitalis belly — the small strap at the back of the skull
      g.add(fusiform(V3(s * 9, 442, -19), V3(s * 10, 445, -12), 2.6))
      return g
    },
  },
  {
    sid: 'orbicularis-oculi',
    layer: 1,
    side: (s) => {
      const g = new THREE.Group()
      g.add(ring(V3(s * 7, 423, 28), 4.5, 1.6, 'muscle'))
      return g
    },
  },
  { sid: 'orbicularis-oris', layer: 1, midline: true, side: () => ring(V3(0, 411, 26), 4.8, 1.6, 'muscle') },
  {
    sid: 'buccinator',
    layer: 1,
    side: (s) =>
      // the cheek wall — a flat sheet from the mouth corner back to the jaw
      // ramus, the muscle that pushes food between the teeth
      sheetMuscle([V3(s * 9, 414, 22), V3(s * 14, 412, 16), V3(s * 14, 404, 17), V3(s * 9, 407, 22)]),
  },
  {
    sid: 'masseter',
    layer: 2,
    side: (s) =>
      // the jaw-closer — a compact quadrilateral strap from the zygomatic
      // arch straight down to the angle of the mandible
      fusiform(V3(s * 14, 423, 14), V3(s * 15, 403, 13), 2.8, { sag: s * 1.2 }),
  },
  {
    sid: 'temporalis',
    layer: 3,
    side: (s) => {
      const g = new THREE.Group()
      // the fan filling the temporal fossa: a broad anterior strap down to
      // the coronoid process of the mandible…
      g.add(fusiform(V3(s * 14, 437, 4), V3(s * 14, 418, 14), 4, { sag: -s * 1.5 }))
      // …and a posterior sheet filling the temple above the ear
      g.add(sheetMuscle([V3(s * 12, 440, -6), V3(s * 19, 436, -1), V3(s * 19, 418, 2), V3(s * 12, 420, -2)]))
      return g
    },
  },
  {
    sid: 'platysma',
    layer: 1,
    side: (s) =>
      // the thin neck sheet draping from the jaw down over the upper chest —
      // PLATYSMA-SEAT: the old corners (x±16..20 at the neck, z up to 20)
      // rode OUTSIDE the shell's neck oval (x half ≈11, front z ≈24); the
      // sheet now hangs inside the oval at the top and under the chest
      // skin at the bottom, exactly the subcutaneous strap it is.
      sheetMuscle([V3(s * 9, 400, 18), V3(s * 11, 397, 13), V3(s * 13, 364, 7), V3(s * 8, 364, 16)]),
  },
  {
    sid: 'sternocleidomastoid',
    layer: 1,
    side: (s) =>
      // the neck's diagonal strap — mastoid process to the sternal notch
      // (SCM-SEAT: the mastoid end pulls inside the shell's neck oval —
      // the old x=14 sat outside the jaw's own surface line)
      fusiform(V3(s * 9, 407, 9), V3(s * 4, 393, 22), 3.4, { sag: -s * 1.4 }),
  },

  /* ---- back ---- */
  {
    sid: 'trapezius',
    layer: 1,
    side: (s) => {
      const g = new THREE.Group()
      // the upper part — the neck-to-acromion kite that shrugs the
      // shoulders (the acromion corner pulled inside the shoulder's skin)
      g.add(sheetMuscle([V3(0, 400, -16), V3(s * 10, 386, -19), V3(s * 44, 390, -4), V3(s * 6, 396, -20)]))
      // the middle + lower part — the diamond from the spine out to the
      // scapula and down to the lower thoracic spine (inside the back)
      g.add(
        sheetMuscle(
          [V3(s * 6, 396, -20), V3(s * 44, 390, -4), V3(s * 37, 344, -15), V3(s * 4, 300, -24)],
        ),
      )
      return g
    },
  },
  {
    sid: 'latissimus-dorsi',
    layer: 1,
    side: (s) =>
      // the broad back sheet — the lower spine fan out to the humerus
      // (the humeral corner pulled inside the trunk's back surface)
      sheetMuscle([V3(s * 4, 296, -24), V3(s * 37, 344, -15), V3(s * 42, 378, -6), V3(s * 8, 266, -21)]),
  },
  {
    sid: 'erector-spinae',
    layer: 3,
    side: (s) => {
      const g = new THREE.Group()
      // the three real columns alongside the spine, sacrum to the ribs
      g.add(fusiform(V3(s * 4, 190, -22), V3(s * 4, 370, -24), 3)) // spinalis
      g.add(fusiform(V3(s * 8, 188, -21), V3(s * 8, 378, -23), 3.4)) // longissimus
      g.add(fusiform(V3(s * 13, 218, -20), V3(s * 13, 350, -24), 3.2)) // iliocostalis
      return g
    },
  },
  {
    sid: 'rhomboids',
    layer: 2,
    side: (s) =>
      // the deep layer between the cervical/thoracic spine and the medial
      // border of the scapula (riding the tucked scapula plate)
      sheetMuscle([V3(s * 3, 384, -18), V3(s * 35, 358, -16), V3(s * 35, 374, -17), V3(s * 3, 344, -22)]),
  },

  /* ---- chest ---- */
  {
    sid: 'pectoralis-major',
    layer: 1,
    side: (s) => {
      const g = new THREE.Group()
      // the real three converging heads: clavicular, sternal and costal
      // fibres, all sweeping onto the humeral insertion — a fan of three
      // distinct bands, not a chest plate
      const insert = V3(s * 44, 379, 10)
      g.add(fusiform(V3(s * 27, 390, 16), insert, 4, { sag: -s * 1.5 })) // clavicular head
      g.add(fusiform(V3(s * 10, 384, 28), insert, 4.8, { sag: -s * 3 })) // sternal head
      g.add(fusiform(V3(s * 11, 360, 27), insert, 4, { sag: -s * 3.5 })) // costal head
      return g
    },
  },
  {
    sid: 'pectoralis-minor',
    layer: 2,
    side: (s) =>
      // deep to the pec major — the anterior ribs up to the coracoid
      fusiform(V3(s * 19, 360, 26), V3(s * 37, 385, 14), 3.8),
  },
  {
    sid: 'serratus-anterior',
    layer: 2,
    side: (s) => {
      const g = new THREE.Group()
      // the finger slips from the ribs to the scapula — three slips read
      // as the serrated wall of a boxing anatomy plate (pulled inside the
      // chest wall's own surface line)
      g.add(fusiform(V3(s * 40, 374, 2), V3(s * 37, 386, -5), 2.4))
      g.add(fusiform(V3(s * 40, 360, 4), V3(s * 36, 376, -10), 2.4))
      g.add(fusiform(V3(s * 39, 346, 4), V3(s * 35, 364, -13), 2.2))
      return g
    },
  },

  /* ---- abdomen ---- */
  {
    sid: 'rectus-abdominis',
    layer: 1,
    side: (s) => {
      const g = new THREE.Group()
      // the six-pack column runs the whole anterior wall — costal margin
      // to the pubic crest, no waist gap
      g.add(fusiform(V3(s * 4, 390, 27), V3(s * 4, 236, 21), 4.4, { taper: 0.6 }))
      // the tendinous intersections — the three bands that carve the six-pack
      for (const y of [372, 358, 344]) {
        const band = nub(V3(s * 4, y, 29), 4.2, 'tendon')
        band.scale.set(1.25, 0.3, 1.15)
        g.add(band)
      }
      return g
    },
  },
  {
    sid: 'external-oblique',
    layer: 1,
    side: (s) =>
      // the lateral abdominal sheet, fibres running down-and-medial
      sheetMuscle([V3(s * 38, 344, 15), V3(s * 33, 258, 13), V3(s * 7, 233, 19), V3(s * 11, 356, 26)]),
  },
  { sid: 'internal-oblique', layer: 2, side: (s) => fusiform(V3(s * 31, 330, 14), V3(s * 10, 250, 22), 5, { sag: -s * 3 }) },
  { sid: 'transversus-abdominis', layer: 3, side: (s) => fusiform(V3(s * 29, 326, 10), V3(s * 8, 248, 18), 4.4, { sag: -s * 2.5 }) },

  /* ---- shoulder & arm ----
     The arm hangs at x≈40–48 from the acromion (±46, 388) to the wrist
     (±44, 258): every arm muscle now runs VERTICALLY inside that column
     (the old biceps started at the sternum and crossed the chest). */
  {
    sid: 'deltoid',
    layer: 1,
    side: (s) => {
      const g = new THREE.Group()
      // the three-headed shoulder cap wrapping the deltoid tuberosity —
      // DELTOID-SEAT: the heads wrap the ARM column (the shell's own arm
      // tube, axis x≈47-52, z≈5-8) instead of hanging behind/inside it
      g.add(fusiform(V3(s * 45, 388, 11), V3(s * 46, 350, 8), 6, { sag: -s * 2 })) // anterior
      g.add(fusiform(V3(s * 49, 389, 2), V3(s * 47, 350, 5), 6.8, { sag: s * 2 })) // lateral
      g.add(fusiform(V3(s * 47, 388, -4), V3(s * 49.5, 352, 2), 5.8, { sag: s * 2 })) // posterior
      return g
    },
  },
  { sid: 'supraspinatus', layer: 3, side: (s) => fusiform(V3(s * 42, 391, -5), V3(s * 45, 380, -3), 3) },
  { sid: 'infraspinatus', layer: 3, side: (s) => fusiform(V3(s * 41, 378, -8), V3(s * 44, 366, -3), 3.8) },
  { sid: 'subscapularis', layer: 3, side: (s) => fusiform(V3(s * 40, 380, 0), V3(s * 44, 368, 3), 3.8) },
  { sid: 'teres-major', layer: 3, side: (s) => fusiform(V3(s * 40, 366, -8), V3(s * 44, 377, -3), 3) },
  {
    sid: 'biceps-brachii',
    layer: 1,
    side: (s) => {
      const g = new THREE.Group()
      // the two real heads inside the anterior arm column, converging on
      // the radial tuberosity just past the elbow
      g.add(fusiform(V3(s * 43, 381, 8), V3(s * 45.5, 322, 9), 4.6, { sag: s * 1.8 })) // long head
      g.add(fusiform(V3(s * 42, 382, 12), V3(s * 44.5, 324, 11), 3.8, { sag: s * 1.2 })) // short head
      return g
    },
  },
  {
    sid: 'triceps-brachii',
    layer: 1,
    side: (s) => {
      const g = new THREE.Group()
      // the three heads of the posterior arm, converging on the olecranon —
      // TRICEPS-SEAT: the posterior belly rides INSIDE the shell's arm
      // tube (back wall z≈-4) instead of trailing 5+ units behind it
      const olecranon = V3(s * 41.5, 316, 4)
      g.add(fusiform(V3(s * 44, 384, -3), olecranon, 4.2)) // long head
      g.add(fusiform(V3(s * 49, 378, 1), olecranon, 3.6)) // lateral head
      g.add(fusiform(V3(s * 44, 376, 6), olecranon, 3.2)) // medial head
      return g
    },
  },
  { sid: 'brachialis', layer: 2, side: (s) => fusiform(V3(s * 44, 360, 9), V3(s * 44, 322, 9), 4) },
  { sid: 'coracobrachialis', layer: 3, side: (s) => fusiform(V3(s * 42, 382, 12), V3(s * 45, 352, 8), 2.6) },
  { sid: 'brachioradialis', layer: 1, side: (s) => fusiform(V3(s * 45, 320, 9), V3(s * 47, 270, 11), 3.6) },

  /* ---- forearm ---- */
  { sid: 'flexor-carpi-radialis', layer: 1, side: (s) => fusiform(V3(s * 45, 318, 10), V3(s * 45.5, 256, 12), 3) },
  { sid: 'flexor-carpi-ulnaris', layer: 1, side: (s) => fusiform(V3(s * 43, 318, 8), V3(s * 43.5, 256, 10), 3) },
  { sid: 'palmaris-longus', layer: 1, side: (s) => fusiform(V3(s * 44, 318, 12), V3(s * 45, 258, 13), 2.2) },
  { sid: 'flexor-digitorum-superficialis', layer: 2, side: (s) => fusiform(V3(s * 44, 318, 9), V3(s * 45, 252, 12), 4) },
  { sid: 'flexor-digitorum-profundus', layer: 3, side: (s) => fusiform(V3(s * 43, 316, 7), V3(s * 44.5, 250, 11), 3.4) },
  { sid: 'extensor-carpi-radialis', layer: 1, side: (s) => fusiform(V3(s * 47, 316, 6), V3(s * 47, 256, 8), 3.2) },
  { sid: 'extensor-digitorum', layer: 1, side: (s) => fusiform(V3(s * 46, 314, 4), V3(s * 46.5, 254, 6), 3.4) },
  { sid: 'extensor-carpi-ulnaris', layer: 1, side: (s) => fusiform(V3(s * 44, 314, 3), V3(s * 44.5, 254, 5), 2.8) },

  /* ---- hand ---- */
  {
    sid: 'thenar-group',
    layer: 1,
    side: (s) => {
      const g = new THREE.Group()
      // the thumb pad fused onto the palm — a mass plus the wrist tendon
      // bridge that keeps it reading as attached
      g.add(muscleNub(V3(s * 47.5, 231, 13), 4.6))
      g.add(fusiform(V3(s * 46, 240, 12), V3(s * 49, 222, 15), 3.2, { taper: 0.6 }))
      g.add(tube([V3(s * 46, 252, 11), V3(s * 46.5, 240, 11)], [1.6, 1.4], 'tendon', { tubular: 8, radial: 8 }))
      return g
    },
  },
  {
    sid: 'hypothenar-group',
    layer: 1,
    side: (s) => {
      const g = new THREE.Group()
      g.add(muscleNub(V3(s * 43.5, 230, 12), 3.6))
      g.add(fusiform(V3(s * 43.5, 238, 12), V3(s * 43, 221, 13), 2.8, { taper: 0.6 }))
      g.add(tube([V3(s * 44, 252, 10), V3(s * 43.5, 240, 11)], [1.5, 1.3], 'tendon', { tubular: 8, radial: 8 }))
      return g
    },
  },

  /* ---- hip & thigh ---- */
  {
    sid: 'iliopsoas',
    layer: 3,
    side: (s) => {
      const g = new THREE.Group()
      // the two real parts: the psoas column from the lumbar spine and the
      // iliacus sheet from the iliac fossa, converging on the femur
      g.add(fusiform(V3(s * 5, 302, 6), V3(s * 16, 248, 11), 4.2)) // psoas major
      g.add(fusiform(V3(s * 24, 270, 8), V3(s * 16, 248, 11), 3.8)) // iliacus
      return g
    },
  },
  {
    sid: 'sartorius',
    layer: 1,
    side: (s) =>
      // the longest strap in the body — ASIS to the medial knee
      fusiform(V3(s * 20, 244, 19), V3(s * 15, 136, 13), 2.6, { sag: s * 2.5 }),
  },
  {
    sid: 'quadriceps-femoris',
    layer: 1,
    side: (s) => {
      const g = new THREE.Group()
      // the four real heads converging through the patellar tendon onto
      // the tibial tuberosity
      const tib = V3(s * 18, 126, 12)
      g.add(fusiform(V3(s * 20, 242, 15), tib, 4.8, { sag: s * 1.5 })) // rectus femoris
      g.add(fusiform(V3(s * 25, 238, 7), V3(s * 22, 142, 9), 5, { sag: s * 1 })) // vastus lateralis
      g.add(fusiform(V3(s * 14, 238, 12), V3(s * 16, 142, 11), 4.6, { sag: -s * 1 })) // vastus medialis
      g.add(fusiform(V3(s * 20, 240, 9), V3(s * 19, 142, 9), 3.8)) // vastus intermedius
      // the patellar tendon — the shared distal insertion
      g.add(tube([tib, V3(s * 18, 124, 15)], [2.4, 1.8], 'tendon', { tubular: 8, radial: 8 }))
      return g
    },
  },
  {
    sid: 'adductor-group',
    layer: 2,
    side: (s) => {
      const g = new THREE.Group()
      // the medial thigh compartment: the adductor mass from the pubis
      // plus the long thin strap running to the medial knee
      g.add(fusiform(V3(s * 10, 236, 11), V3(s * 15, 192, 4), 5, { sag: -s * 2 }))
      g.add(fusiform(V3(s * 9, 234, 10), V3(s * 14, 150, 10), 2.2, { sag: -s * 1 }))
      return g
    },
  },
  {
    sid: 'gluteus-maximus',
    layer: 1,
    side: (s) =>
      // the broad hip sheet from the sacrum/iliac crest to the femur
      sheetMuscle([V3(s * 6, 262, -12), V3(s * 33, 258, -9), V3(s * 19, 218, -11), V3(s * 8, 244, -13)]),
  },
  {
    sid: 'gluteus-medius',
    layer: 2,
    side: (s) =>
      // the hip abductor from the iliac crest to the greater trochanter
      fusiform(V3(s * 31, 258, 3), V3(s * 26, 236, 0), 5.2, { sag: s * 1.5 }),
  },
  { sid: 'gluteus-minimus', layer: 3, side: (s) => fusiform(V3(s * 27, 254, 2), V3(s * 24, 238, 0), 3.8) },
  { sid: 'tensor-fasciae-latae', layer: 1, side: (s) => fusiform(V3(s * 31, 258, 13), V3(s * 25, 228, 7), 3.2) },

  /* ---- posterior thigh (the hamstrings) ---- */
  {
    sid: 'biceps-femoris',
    layer: 1,
    side: (s) => {
      const g = new THREE.Group()
      // the two heads converging on the fibular head
      const fibHead = V3(s * 23, 140, 1)
      g.add(fusiform(V3(s * 14, 218, -6), fibHead, 4, { sag: s * 0.8 })) // long head
      g.add(fusiform(V3(s * 22, 196, -3), fibHead, 3)) // short head
      return g
    },
  },
  { sid: 'semitendinosus', layer: 1, side: (s) => fusiform(V3(s * 13, 218, -6), V3(s * 16, 138, 8), 2.6, { sag: -s * 1 }) },
  { sid: 'semimembranosus', layer: 2, side: (s) => fusiform(V3(s * 15, 216, -7), V3(s * 17, 136, 4), 4.4, { sag: -s * 1.5 }) },

  /* ---- leg ---- */
  // LEG-SEAT: the anterior compartment's distal tendons stay INSIDE the
  // shin tube (the old ends at z 12-16 and x 19-21 ran past its wall)
  { sid: 'tibialis-anterior', layer: 1, side: (s) => fusiform(V3(s * 20, 132, 10), V3(s * 17, 55, 6.5), 3.6) },
  { sid: 'fibularis-longus', layer: 1, side: (s) => fusiform(V3(s * 24, 128, 2), V3(s * 20, 50, 5), 3.2, { sag: s * 1.5 }) },
  { sid: 'extensor-digitorum-longus', layer: 2, side: (s) => fusiform(V3(s * 22, 130, 8), V3(s * 19, 48, 7), 3.4) },
  {
    sid: 'gastrocnemius',
    layer: 1,
    side: (s) => {
      const g = new THREE.Group()
      // the two heads from the femoral condyles, converging into the
      // Achilles tendon down to the heel — the calf as it really is
      const achilles = V3(s * 18, 88, -5)
      g.add(fusiform(V3(s * 15, 136, 2), achilles, 5, { sag: s * 1 })) // medial head
      g.add(fusiform(V3(s * 22, 136, 2), achilles, 4.6, { sag: -s * 1 })) // lateral head
      g.add(tube([achilles, V3(s * 17.5, 64, -7), V3(s * 17, 47, -8.5)], [2.4, 1.9, 1.5], 'tendon', { tubular: 18 }))
      return g
    },
  },
  { sid: 'soleus', layer: 2, side: (s) => fusiform(V3(s * 20, 122, 3), V3(s * 18, 86, -5), 5, { sag: -s * 1.5 }) },

  /* ---- pelvic floor ---- */
  {
    sid: 'levator-ani',
    layer: 3,
    side: (s) =>
      // the pelvic diaphragm — a funnel sheet from the pubis around the bowl
      sheetMuscle([V3(s * 5, 226, 18), V3(s * 15, 218, -6), V3(s * 2, 206, -10), V3(s * 2, 224, 16)]),
  },
]

export function buildMuscular(): BuiltScene {
  const group = new THREE.Group()
  const parts: ReturnType<typeof part>[] = []
  for (const def of MUSCLES) {
    const g = new THREE.Group()
    if (def.midline) {
      g.add(def.side(1))
    } else {
      for (const s of SIDES) g.add(def.side(s))
    }
    group.add(g)
    parts.push(part(g, def.sid, def.layer))
  }
  return finishScene(group, parts)
}
