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
 *
 * AUTH-PEER-REVIEW: the same store now also carries STUDENT submissions —
 * an authored bundle may carry `authorKind: 'student'` and a `peerReviews`
 * array. Every extension is optional and the shape guard still accepts
 * the OLD bundles verbatim (an instructor deck from before this feature
 * keeps working untouched), while the fixed five-item rubric
 * (AutoRubric — pure, machine-checkable) pre-marks the review form.
 */
import type { ClinicalCase } from './cases'
import { CIRCUITS } from './circuits'
import { SYSTEMS } from '@/lib/utils'

/** The localStorage key the authored bundles persist under. */
const KEY = 'al-authored-cases'

// ——— the peer-review extension ————————————————————————————————————————

/** One machine-checkable rubric item (the fixed five-item rubric). */
export interface RubricCheck {
  /** the rubric item id — an i18n key under classroom.reviewRubric.*. */
  item: string
  ok: boolean
}

/** One peer review of one student case. */
export interface PeerReview {
  /** the reviewing seat (an anonymous seat id, never a roster name). */
  reviewer: string
  at: number
  rubric: RubricCheck[]
  /** 0–100. */
  score: number
  comment: string
}

/** An authored bundle with the student-submission metadata (every field
 *  optional — the instructor's plain bundles stay exactly as they were). */
export type AuthoredCaseRecord = ClinicalCase & {
  authorKind?: 'instructor' | 'student'
  peerReviews?: PeerReview[]
}

/** The fixed rubric's item ids (in review order). */
export const RUBRIC_ITEMS = ['answerable', 'localization', 'distractors', 'explanation', 'circuit'] as const

/**
 * AutoRubric — the machine's pre-marking of the fixed five-item review
 * rubric. Honest heuristics, each one stated:
 *  - answerable: a real vignette (≥ 60 chars) carrying a question;
 *  - localization: the localizationSid exists in the anatomy pool;
 *  - distractors: exactly 4 non-empty, unique options with a valid answer
 *    index;
 *  - explanation: the mechanism is actually taught (> 80 chars);
 *  - circuit: the trace's circuitId resolves in the circuit library (the
 *    same check the atlas runs before offering a case).
 * Pure.
 */
export function AutoRubric(c: ClinicalCase, structures: ReadonlyArray<{ id: string }>): RubricCheck[] {
  const poolHas = (sid: string) => structures.some((s) => s.id === sid)
  const options = c.options ?? []
  return [
    {
      item: 'answerable',
      ok: c.presentation.trim().length >= 60 && c.question.trim().length > 0,
    },
    { item: 'localization', ok: poolHas(c.localizationSid) },
    {
      item: 'distractors',
      ok:
        options.length === 4 &&
        options.every((o) => o.trim().length > 0) &&
        new Set(options.map((o) => o.trim().toLowerCase())).size === 4 &&
        c.answer >= 0 &&
        c.answer < options.length,
    },
    { item: 'explanation', ok: c.explanation.trim().length > 80 },
    { item: 'circuit', ok: CIRCUITS.some((x) => x.id === c.circuitId) },
  ]
}

/** The rubric's 0–100 score: the share of checked items, rounded. Pure. */
export function ReviewScore(rubric: RubricCheck[]): number {
  if (rubric.length === 0) return 0
  return Math.round((100 * rubric.filter((r) => r.ok).length) / rubric.length)
}

/** A record's average peer-review score (null when nobody reviewed it). Pure. */
export function averageReviewScore(rec: AuthoredCaseRecord): number | null {
  const reviews = rec.peerReviews ?? []
  if (reviews.length === 0) return null
  return Math.round(reviews.reduce((sum, r) => sum + r.score, 0) / reviews.length)
}

/** The minimal shape guard — every authored bundle must carry the schema's
 *  required fields before it is allowed onto the case deck. The
 *  student-submission fields (authorKind, peerReviews) are deliberately
 *  NOT required: old instructor bundles pass untouched. */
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

/** Read every authored bundle (parse failures fall back to an empty deck —
 *  a corrupted store must never brick the atlas). */
export function loadAuthoredCases(): ClinicalCase[] {
  return loadAuthoredCaseRecords()
}

/** Read every authored bundle WITH its submission metadata. */
export function loadAuthoredCaseRecords(): AuthoredCaseRecord[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isValidCaseShape) as AuthoredCaseRecord[]
  } catch {
    return []
  }
}

/** Persist the whole authored deck (idempotent write). */
function persist(cases: AuthoredCaseRecord[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(cases, null, 2))
  } catch {
    /* private mode — the authored deck lives for this session only */
  }
}

/** Create (or overwrite by id) one authored bundle. The submission
 *  metadata does NOT survive a plain overwrite — the content changed, so
 *  any old reviews are stale and the sheet starts fresh (authorKind is
 *  kept: a student editing their submission stays a student). */
export function saveAuthoredCase(c: ClinicalCase): ClinicalCase {
  const all = loadAuthoredCaseRecords()
  const prior = all.find((x) => x.id === c.id)
  const deck = all.filter((x) => x.id !== c.id)
  const record: AuthoredCaseRecord =
    prior?.authorKind === 'student' ? { ...c, authorKind: 'student', peerReviews: [] } : { ...c }
  deck.push(record)
  persist(deck)
  return c
}

/** Create (or overwrite by id) one bundle WITH submission metadata. */
export function saveAuthoredCaseRecord(rec: AuthoredCaseRecord): AuthoredCaseRecord {
  const deck = loadAuthoredCaseRecords().filter((x) => x.id !== rec.id)
  deck.push(rec)
  persist(deck)
  return rec
}

/** Remove one authored bundle by id. */
export function deleteAuthoredCase(id: string): void {
  persist(loadAuthoredCaseRecords().filter((x) => x.id !== id))
}

/** Submit one bundle for peer review: marks it a student submission with
 *  a fresh empty review sheet. Returns the updated record (null when the
 *  id is unknown). */
export function submitForPeerReview(id: string): AuthoredCaseRecord | null {
  const deck = loadAuthoredCaseRecords()
  const rec = deck.find((x) => x.id === id)
  if (rec == null) return null
  const next: AuthoredCaseRecord = { ...rec, authorKind: 'student', peerReviews: [] }
  persist(deck.map((x) => (x.id === id ? next : x)))
  return next
}

/** Append one peer review (the reviewer's seat is the anonymity handle —
 *  the CALLER decides what to put there; the classroom passes the seat).
 *  Returns the record's new average score (null when the id is unknown). */
export function appendPeerReview(id: string, review: Omit<PeerReview, 'at'> & { at?: number }): number | null {
  const deck = loadAuthoredCaseRecords()
  const rec = deck.find((x) => x.id === id)
  if (rec == null) return null
  const full: PeerReview = { ...review, at: review.at ?? Date.now() }
  const next: AuthoredCaseRecord = {
    ...rec,
    peerReviews: [...(rec.peerReviews ?? []), full],
  }
  persist(deck.map((x) => (x.id === id ? next : x)))
  return averageReviewScore(next)
}

/** Publish a reviewed student case into the instructor deck (the teacher's
 *  approve action): the authorKind flips back to 'instructor'. Returns
 *  the updated record (null when the id is unknown). */
export function publishStudentCase(id: string): AuthoredCaseRecord | null {
  const deck = loadAuthoredCaseRecords()
  const rec = deck.find((x) => x.id === id)
  if (rec == null) return null
  const next: AuthoredCaseRecord = { ...rec, authorKind: 'instructor' }
  persist(deck.map((x) => (x.id === id ? next : x)))
  return next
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
  const valid = incoming.filter(isValidCaseShape) as AuthoredCaseRecord[]
  // each imported case gets a fresh id when the id already exists — the
  // import never silently overwrites an authored bundle
  const deck = loadAuthoredCaseRecords()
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
  return JSON.stringify(loadAuthoredCaseRecords(), null, 2)
}
