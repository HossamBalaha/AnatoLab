/**
 * sex.ts — which reproductive structures belong to which body model.
 *
 * The atlas can show the male assembly, the female assembly, or both
 * side-by-side (the teaching default). Structure ids not listed here are
 * sex-agnostic and always visible. The real-mesh (BodyParts3D) bundles use
 * the same ids, so one map serves both the procedural and the GLB scenes.
 */

export type SexMode = 'both' | 'female' | 'male'

const MALE_SIDS = new Set([
  'testes',
  'epididymis',
  'vas-deferens',
  'seminal-vesicles',
  'prostate',
  'penis',
  'ejaculatory-duct',
  'bulbourethral-glands',
  'scrotum',
])

const FEMALE_SIDS = new Set([
  'ovaries',
  'fallopian-tubes',
  'uterus',
  'vagina',
  'vulva',
])

/** Sex of a structure id, or null when it is not a reproductive part. */
export function sexOfSid(sid: string): 'male' | 'female' | null {
  if (MALE_SIDS.has(sid)) return 'male'
  if (FEMALE_SIDS.has(sid)) return 'female'
  return null
}

/** The external-genitalia structure ids — the parts the initial whole-body
 *  view starts WITHOUT (the modest first paint): the penis, scrotum and
 *  testes/epididymis riding it (the scrotal contents sit inside the sac,
 *  so hiding the sac alone would leave them floating), and the vulva with
 *  the vaginal canal it opens into. Everything else — the internal
 *  reproductive viscera, the skin shell, every other system — stays on
 *  stage; the Genitals chip (and a live selection on any of these sids)
 *  brings the assembly back at any time. This is a VIEW default only:
 *  nothing is removed from the system itself. */
export const GENITAL_SIDS: ReadonlySet<string> = new Set([
  'penis',
  'scrotum',
  'testes',
  'epididymis',
  'vulva',
  'vagina',
])

/** True when a structure id belongs to the external genitalia assembly. */
export function isGenitalSid(sid: string): boolean {
  return GENITAL_SIDS.has(sid)
}

/** True when a part should render under the given body-model setting. */
export function visibleUnderSex(sid: string, mode: SexMode): boolean {
  if (mode === 'both') return true
  const sex = sexOfSid(sid)
  if (sex == null) return true
  return sex === mode
}
