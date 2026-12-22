/**
 * cranialNerves.ts — CN-TRACE, the data behind the cranial-nerve pathway
 * tracer.
 *
 * All twelve nerves, each with its step-through course: every course sid is
 * a structure the NERVOUS system view of the atlas actually carries
 * (verified against public/data/anatomy/nervous.json) so the tracer's focus,
 * pulse and select calls always land on live meshes. Every user-facing word
 * rides the atlas i18n keys (atlas.cn.<id>.name / .origin / .targets /
 * .modalities / .lesion / .step1..stepN) — this table names only ids.
 */

/** The modality class a nerve's chip reads. */
export type CranialNerveType = 'sensory' | 'motor' | 'mixed'

/** One division or named branch of a nerve. The atlas models each cranial
 *  nerve as ONE structure, so a branch row points at the parent nerve's own
 *  sid (never a fabricated division sid) and carries the honest offset note
 *  saying the division rides the nerve trunk's mesh. */
export interface CranialBranch {
  /** the atlas sid the row selects/pulses — the parent nerve's own sid */
  sid: string
  /** the i18n key of the branch's label */
  labelKey: string
  /** the honest i18n note shown when the branch shares the parent's sid */
  offsetNoteKey?: string
}

/** One documented inter-nerve communication. */
export interface CranialAnastomosis {
  /** the OTHER nerve's Roman numeral */
  withNerve: string
  /** the i18n key of the honest standard-fact note */
  noteKey: string
}

/** One documented probabilistic course variant of a nerve. */
export interface CranialVariant {
  id: string
  /** the i18n key of the variant's label */
  labelKey: string
  /** the i18n key of the honest variant note */
  noteKey: string
  /** verified sids pulsed when the variant is staged */
  sidsToPulse: string[]
}

/** One of the twelve cranial nerves. */
export interface CranialNerve {
  /** the Roman numeral badge */
  numeral: string
  /** the atlas structure id of the nerve's own tube */
  sid: string
  type: CranialNerveType
  /** the step-through course — verified sids, origin first; step N's note
   *  reads atlas.cn.<id>.stepN */
  courseSids: string[]
  /** the nerve's divisions/named branches (authored for V, VII, X, XI) */
  branches?: CranialBranch[]
  /** the nerve's documented inter-nerve communications (chorda tympani,
   *  the accessory–vagal interplay) */
  anastomoses?: CranialAnastomosis[]
  /** the nerve's documented probabilistic course variants */
  variants?: CranialVariant[]
}

/** The twelve cranial nerves, I → XII. */
export const CRANIAL_NERVES: CranialNerve[] = [
  {
    numeral: 'I',
    sid: 'cn-i-olfactory',
    type: 'sensory',
    courseSids: ['cn-i-olfactory', 'cerebrum'],
  },
  {
    numeral: 'II',
    sid: 'cn-ii-optic',
    type: 'sensory',
    courseSids: ['eye', 'cn-ii-optic', 'optic-chiasm', 'cerebrum'],
  },
  {
    numeral: 'III',
    sid: 'cn-iii-oculomotor',
    type: 'motor',
    courseSids: ['midbrain', 'cn-iii-oculomotor', 'eye'],
  },
  {
    numeral: 'IV',
    sid: 'cn-iv-trochlear',
    type: 'motor',
    courseSids: ['midbrain', 'cn-iv-trochlear', 'eye'],
  },
  {
    numeral: 'V',
    sid: 'cn-v-trigeminal',
    type: 'mixed',
    courseSids: ['pons', 'cn-v-trigeminal', 'cerebrum'],
    // the three divisions — the atlas carries one trigeminal structure, so
    // each division row rides the nerve trunk's own mesh with the offset note
    branches: [
      { sid: 'cn-v-trigeminal', labelKey: 'atlas.cnBranch.v1', offsetNoteKey: 'atlas.cnBranch.trunkNote' },
      { sid: 'cn-v-trigeminal', labelKey: 'atlas.cnBranch.v2', offsetNoteKey: 'atlas.cnBranch.trunkNote' },
      { sid: 'cn-v-trigeminal', labelKey: 'atlas.cnBranch.v3', offsetNoteKey: 'atlas.cnBranch.trunkNote' },
    ],
    anastomoses: [
      // the chorda tympani (VII) joins the lingual nerve (V3) — taste from
      // the anterior two-thirds rides a V division to reach the brainstem
      { withNerve: 'VII', noteKey: 'atlas.cnAnastomosis.v-vii' },
    ],
    variants: [
      {
        id: 'v-auriculotemporal-loop',
        labelKey: 'atlas.cnVariant.v-auriculotemporal.label',
        noteKey: 'atlas.cnVariant.v-auriculotemporal.note',
        sidsToPulse: ['cn-v-trigeminal'],
      },
    ],
  },
  {
    numeral: 'VI',
    sid: 'cn-vi-abducens',
    type: 'motor',
    courseSids: ['pons', 'cn-vi-abducens', 'eye'],
  },
  {
    numeral: 'VII',
    sid: 'cn-vii-facial',
    type: 'mixed',
    courseSids: ['pons', 'cn-vii-facial', 'cerebrum'],
    // the classic five branches — all riding the facial trunk's own mesh
    branches: [
      { sid: 'cn-vii-facial', labelKey: 'atlas.cnBranch.vii-temporal', offsetNoteKey: 'atlas.cnBranch.trunkNote' },
      { sid: 'cn-vii-facial', labelKey: 'atlas.cnBranch.vii-zygomatic', offsetNoteKey: 'atlas.cnBranch.trunkNote' },
      { sid: 'cn-vii-facial', labelKey: 'atlas.cnBranch.vii-buccal', offsetNoteKey: 'atlas.cnBranch.trunkNote' },
      { sid: 'cn-vii-facial', labelKey: 'atlas.cnBranch.vii-mandibular', offsetNoteKey: 'atlas.cnBranch.trunkNote' },
      { sid: 'cn-vii-facial', labelKey: 'atlas.cnBranch.vii-cervical', offsetNoteKey: 'atlas.cnBranch.trunkNote' },
    ],
    anastomoses: [
      // the same chorda tympani communication, read from VII's side
      { withNerve: 'V', noteKey: 'atlas.cnAnastomosis.vii-v' },
    ],
    variants: [
      {
        // the marginal mandibular branch dips below the mandibular border
        // in a documented share of individuals — the facelift surgeon's map
        id: 'vii-marginal-dip',
        labelKey: 'atlas.cnVariant.vii-marginal-dip.label',
        noteKey: 'atlas.cnVariant.vii-marginal-dip.note',
        sidsToPulse: ['cn-vii-facial', 'mandible'],
      },
    ],
  },
  {
    numeral: 'VIII',
    sid: 'cn-viii-vestibulocochlear',
    type: 'sensory',
    courseSids: ['inner-ear', 'cn-viii-vestibulocochlear', 'pons', 'cerebellum'],
  },
  {
    numeral: 'IX',
    sid: 'cn-ix-glossopharyngeal',
    type: 'mixed',
    courseSids: ['medulla-oblongata', 'cn-ix-glossopharyngeal', 'cerebrum'],
  },
  {
    numeral: 'X',
    sid: 'cn-x-vagus',
    type: 'mixed',
    courseSids: ['medulla-oblongata', 'cn-x-vagus', 'cerebrum'],
    // the vagal branches — the pharyngeal plexus arm and the recurrent
    // laryngeal swing, both riding the vagal trunk's own mesh
    branches: [
      { sid: 'cn-x-vagus', labelKey: 'atlas.cnBranch.x-pharyngeal', offsetNoteKey: 'atlas.cnBranch.trunkNote' },
      { sid: 'cn-x-vagus', labelKey: 'atlas.cnBranch.x-recurrent-laryngeal', offsetNoteKey: 'atlas.cnBranch.trunkNote' },
    ],
    anastomoses: [
      // the cranial root of XI joins the vagus in the jugular foramen and
      // its fibres ride the vagal branches (the standard interplay note)
      { withNerve: 'XI', noteKey: 'atlas.cnAnastomosis.x-xi' },
    ],
    variants: [
      {
        // the right non-recurrent laryngeal nerve — a documented share of
        // right sides send the nerve straight to the larynx
        id: 'x-non-recurrent',
        labelKey: 'atlas.cnVariant.x-non-recurrent.label',
        noteKey: 'atlas.cnVariant.x-non-recurrent.note',
        sidsToPulse: ['cn-x-vagus', 'trachea'],
      },
    ],
  },
  {
    numeral: 'XI',
    sid: 'cn-xi-accessory',
    type: 'motor',
    courseSids: ['spinal-cord', 'cn-xi-accessory', 'medulla-oblongata'],
    // the two roots — the spinal ascent and the cranial part that travels
    // with the vagus, both riding the accessory trunk's own mesh
    branches: [
      { sid: 'cn-xi-accessory', labelKey: 'atlas.cnBranch.xi-spinal', offsetNoteKey: 'atlas.cnBranch.trunkNote' },
      { sid: 'cn-xi-accessory', labelKey: 'atlas.cnBranch.xi-cranial', offsetNoteKey: 'atlas.cnBranch.trunkNote' },
    ],
    anastomoses: [
      // the same jugular-foramen interplay, read from XI's side
      { withNerve: 'X', noteKey: 'atlas.cnAnastomosis.xi-x' },
    ],
  },
  {
    numeral: 'XII',
    sid: 'cn-xii-hypoglossal',
    type: 'motor',
    courseSids: ['medulla-oblongata', 'cn-xii-hypoglossal'],
  },
]

/** The i18n key stem of one nerve (atlas.cn.<stem>.…). */
export function cnKey(n: CranialNerve): string {
  return `atlas.cn.${n.sid.replace(/^cn-/, '').replace(/-.*$/, '')}`
}

/** The type chip's label key. */
export const CN_TYPE_KEYS: Record<CranialNerveType, string> = {
  sensory: 'atlas.cnTypeSensory',
  motor: 'atlas.cnTypeMotor',
  mixed: 'atlas.cnTypeMixed',
}

/** The deterministic variant pick — the same numeral + seed always pick the
 *  same documented variant (a pure pass, so the tests exercise it directly;
 *  a nerve without variants answers null). */
export function PickCranialVariant(
  numeral: string,
  seed: number,
): { nerve: CranialNerve; variant: CranialVariant } | null {
  const nerve = CRANIAL_NERVES.find((n) => n.numeral === numeral)
  if (!nerve || !nerve.variants || nerve.variants.length === 0) return null
  const idx = Math.abs(Math.trunc(seed)) % nerve.variants.length
  return { nerve, variant: nerve.variants[idx]! }
}
