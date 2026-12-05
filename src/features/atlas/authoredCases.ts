/**
 * authoredCases.ts — AUTH-CASE-01: the instructor's local case authoring.
 *
 * Instructors write their own patient bundles on the SAME schema the atlas
 * case engine runs (cases.ts ClinicalCase — presentation → localize →
 * trace → diagnose), stored under a localStorage key (nothing leaves the
 * browser). The authored bundles merge into the atlas case deck at load:
 * they appear in the case chooser, run through the same phase machine,
 * grade the same mastery results and can be exported/imported as JSON for
 * sharing between machines.
 */
import type { ClinicalCase } from './cases'
import { SYSTEMS } from '@/lib/utils'

/** The localStorage key the authored bundles persist under. */
const KEY = 'al-authored-cases'

/** Read every authored bundle (parse failures fall back to an empty deck —
 *  a corrupted store must never brick the atlas). */
export function loadAuthoredCases(): ClinicalCase[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isValidCaseShape) as ClinicalCase[]
  } catch {
    return []
  }
}

/** The minimal shape guard — every authored bundle must carry the schema's
 *  required fields before it is allowed onto the case deck. */
export function isValidCaseShape(c: unknown): boolean {
  if (c == null || typeof c !== 'object') return false
  const o = c as Record<string, unknown>
  return (
    typeof o.id === 'string' &&
    o.id.length > 0 &&
    typeof o.title === 'string' &&
    typeof o.system === 'string' &&
    SYSTEMS.includes(o.system as (typeof SYSTEMS)[number]) &&
    typeof o.presentation === 'string' &&
    typeof o.findings === 'string' &&
    typeof o.localizationSid === 'string' &&
    typeof o.localizationWhy === 'string' &&
    typeof o.circuitId === 'string' &&
    typeof o.traceNote === 'string' &&
    typeof o.question === 'string' &&
    Array.isArray(o.options) &&
    o.options.length >= 2 &&
    o.options.every((x) => typeof x === 'string') &&
    typeof o.answer === 'number' &&
    o.answer >= 0 &&
    o.answer < (o.options as string[]).length &&
    typeof o.explanation === 'string' &&
    typeof o.lens === 'string'
  )
}

/** Persist the whole authored deck (idempotent write). */
function persist(cases: ClinicalCase[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(cases, null, 2))
  } catch {
    /* private mode — the authored deck lives for this session only */
  }
}

/** Create (or overwrite by id) one authored bundle. Returns the stored case. */
export function saveAuthoredCase(c: ClinicalCase): ClinicalCase {
  const deck = loadAuthoredCases().filter((x) => x.id !== c.id)
  deck.push(c)
  persist(deck)
  return c
}

/** Remove one authored bundle by id. */
export function deleteAuthoredCase(id: string): void {
  persist(loadAuthoredCases().filter((x) => x.id !== id))
}

/** Import bundles from a JSON array (validated, id-collision-safe). */
export function importAuthoredCases(json: string): { ok: number; rejected: number } {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return { ok: 0, rejected: 0 }
  }
  const incoming = Array.isArray(parsed) ? parsed : [parsed]
  const valid = incoming.filter(isValidCaseShape) as ClinicalCase[]
  // each imported case gets a fresh id when the id already exists — the
  // import never silently overwrites an authored bundle
  const deck = loadAuthoredCases()
  const taken = new Set(deck.map((c) => c.id))
  for (const c of valid) {
    let id = c.id
    while (taken.has(id)) id = `${id}-${Math.random().toString(36).slice(2, 6)}`
    deck.push(taken.has(id) ? { ...c, id } : c)
    taken.add(id)
  }
  persist(deck)
  return { ok: valid.length, rejected: incoming.length - valid.length }
}

/** The authored deck as a shareable JSON string (one file, full schema). */
export function exportAuthoredCasesJson(): string {
  return JSON.stringify(loadAuthoredCases(), null, 2)
}
