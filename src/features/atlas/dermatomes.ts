/**
 * dermatomes.ts — the segmental sensory (and myotome) territory map.
 *
 * Standard teaching values (the classic dermatome chart as taught in every
 * A&P course: face V1–V3, neck C2–C4, the cape C4, arm ladder C5–T1, trunk
 * bands T2–L1 with the landmark levels, the leg ladder L2–S2, the sacral
 * triangle) plus each level's signature clinical landmark and myotome.
 * Original schematic artwork (DermatomeMap.tsx) — zones are approximate
 * teaching bands, the textbook chart's own convention.
 */

export type SegmentGroup = 'trigeminal' | 'cervical' | 'thoracic' | 'lumbar' | 'sacral'

export interface Dermatome {
  id: string
  /** display name, e.g. "C5" */
  label: string
  group: SegmentGroup
  /** the territory on the body surface (one line, chart language) */
  territory: string
  /** the signature clinical landmark level (nipple T4, umbilicus T10…) */
  landmark?: string
  /** the level's myotome — the key movement it drives */
  myotome?: string
  /** the classic reflex tied to the level */
  reflex?: string
}

export const DERMATOME_GROUPS: Record<SegmentGroup, string> = {
  trigeminal: 'Trigeminal (face)',
  cervical: 'Cervical C2–C8',
  thoracic: 'Thoracic T1–T12',
  lumbar: 'Lumbar L1–L5',
  sacral: 'Sacral S1–S5',
}

/** group → the schematic zone colour family (readable on every theme). */
export const DERMATOME_COLORS: Record<SegmentGroup, string> = {
  trigeminal: '#e8604c',
  cervical: '#0e8f86',
  thoracic: '#f97316',
  lumbar: '#22c55e',
  sacral: '#a855f7',
}

export const DERMATOMES: Dermatome[] = [
  { id: 'v1', label: 'V1', group: 'trigeminal', territory: 'Forehead, upper eyelid and scalp to the vertex', landmark: 'the supraorbital notch', myotome: '— (sensory division)' },
  { id: 'v2', label: 'V2', group: 'trigeminal', territory: 'Cheek, upper lip and the side of the nose', landmark: 'the infraorbital foramen', myotome: 'jaw closure / mastication (with V3)' },
  { id: 'v3', label: 'V3', group: 'trigeminal', territory: 'Lower lip, chin and the jaw angle', landmark: 'the mental foramen', myotome: 'mastication — the masseter jerk' },
  { id: 'c2', label: 'C2', group: 'cervical', territory: 'Back of the head (the occiput) — posterior on the chart', landmark: 'the occipital protuberance', myotome: 'neck extension (upper)' },
  { id: 'c3', label: 'C3', group: 'cervical', territory: 'The neck and parotid region', myotome: 'neck extension and side-bend' },
  { id: 'c4', label: 'C4', group: 'cervical', territory: 'The cape — over the shoulders and clavicles', landmark: 'the clavicle line', myotome: 'shoulder shrug (with C3, the diaphragm C3–5)' },
  { id: 'c5', label: 'C5', group: 'cervical', territory: 'Lateral arm — deltoid to the elbow', landmark: "the deltoid's injection site", myotome: 'elbow flexion (biceps)', reflex: 'biceps jerk' },
  { id: 'c6', label: 'C6', group: 'cervical', territory: 'Lateral forearm and the thumb', myotome: 'wrist extension', reflex: 'brachioradialis' },
  { id: 'c7', label: 'C7', group: 'cervical', territory: 'The palm — centred on the middle finger', myotome: 'elbow extension (triceps)', reflex: 'triceps jerk' },
  { id: 'c8', label: 'C8', group: 'cervical', territory: 'Medial forearm and the little finger', myotome: 'finger flexion' },
  { id: 't1', label: 'T1', group: 'thoracic', territory: 'Medial upper arm to the elbow', myotome: 'finger abduction' },
  { id: 't2', label: 'T2', group: 'thoracic', territory: 'The axilla and upper chest band', landmark: 'the axillary fold' },
  { id: 't3', label: 'T3', group: 'thoracic', territory: 'Upper chest band' },
  { id: 't4', label: 'T4', group: 'thoracic', territory: 'The chest band at the nipples — THE landmark level', landmark: 'the nipple line' },
  { id: 't5', label: 'T5', group: 'thoracic', territory: 'Mid-chest band, below the nipples' },
  { id: 't6', label: 'T6', group: 'thoracic', territory: 'Lower chest band' },
  { id: 't7', label: 'T7', group: 'thoracic', territory: 'Upper abdominal band' },
  { id: 't8', label: 'T8', group: 'thoracic', territory: 'Mid-abdominal band' },
  { id: 't9', label: 'T9', group: 'thoracic', territory: 'The band above the umbilicus' },
  { id: 't10', label: 'T10', group: 'thoracic', territory: 'The band at the umbilicus — THE landmark level', landmark: 'the umbilicus' },
  { id: 't11', label: 'T11', group: 'thoracic', territory: 'The band below the umbilicus' },
  { id: 't12', label: 'T12', group: 'thoracic', territory: 'The band at the groin crease' },
  { id: 'l1', label: 'L1', group: 'lumbar', territory: 'The groin and inguinal region', landmark: 'the inguinal ligament' },
  { id: 'l2', label: 'L2', group: 'lumbar', territory: 'Anterior thigh, upper third', myotome: 'hip flexion' },
  { id: 'l3', label: 'L3', group: 'lumbar', territory: 'Anterior thigh to the knee, medial knee', myotome: 'knee extension (with L4)', reflex: 'patellar jerk' },
  { id: 'l4', label: 'L4', group: 'lumbar', territory: 'Medial leg and ankle — the knee-jerk level', landmark: 'the medial malleolus', myotome: 'knee extension', reflex: 'patellar jerk' },
  { id: 'l5', label: 'L5', group: 'lumbar', territory: 'Dorsum of the foot and the great toe', landmark: 'the great toe web', myotome: 'great-toe dorsiflexion' },
  { id: 's1', label: 'S1', group: 'sacral', territory: 'Lateral foot edge and the sole', myotome: 'plantar flexion', reflex: 'ankle jerk' },
  { id: 's2', label: 'S2', group: 'sacral', territory: 'Posterior thigh (back of the chart)' },
  { id: 's3', label: 'S3', group: 'sacral', territory: 'The sacral triangle around the perineum' },
  { id: 's4', label: 'S4', group: 'sacral', territory: 'Perineum' },
  { id: 's5', label: 'S5', group: 'sacral', territory: 'The coccygeal patch' },
]
