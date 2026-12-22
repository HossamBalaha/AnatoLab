import type { Mcq } from '@/types/content'
import type { QuizSystemId } from '@/lib/utils'
import type { ExamRecord } from '@/stores/progress'

export function shuffle<T>(arr: T[], seed = 1): T[] {
  const a = [...arr]
  // The seed is hashed first (a splitmix-style avalanche) so consecutive
  // seed values produce INDEPENDENT streams. The old raw ladder —
  // 2147483647 * (seed % 100) + 1 — collapsed the input space to a hundred
  // related Lehmer starts, and a hundred consecutive seeds dealt only a
  // third of an eight-card deck (the scenario randomizer surfaced it);
  // every seed now owns a well-mixed stream while staying deterministic.
  let h = (seed ^ 0x9e3779b9) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  h = (h ^ (h >>> 16)) >>> 0
  const rnd = () => {
    h = (h + 0x6d2b79f5) >>> 0
    let t = h
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export interface McqRunItem {
  q: Mcq
  picked: number | null
}

export function pickMcqs<T>(bank: T[], n: number, seed = 7): T[] {
  return shuffle(bank, seed).slice(0, n)
}

/** A question with its options shuffled — the answer index travels with the permutation. */
export interface ShuffledMcq {
  q: Mcq
  options: string[]
  answer: number
}

/** Deterministically shuffle one item's options, remapping the keyed answer index. */
export function shuffleOptions(q: Mcq, seed = 1): ShuffledMcq {
  const indices = q.options.en.map((_, i) => i)
  const order = shuffle(indices, seed)
  return {
    q,
    options: order.map((i) => q.options.en[i]!),
    answer: order.indexOf(q.answer),
  }
}

/** A stable numeric seed derived from an id string, so a run never re-shuffles mid-flight. */
export function seedFromId(id: string, salt = 0): number {
  let h = salt
  for (const ch of id) {
    h = (h * 31 + ch.charCodeAt(0)) % 2147483647
  }
  return h % 1000
}

/** Filter a bank to a difficulty band before the deal. */
export function filterByDifficulty<T extends { difficulty?: number; kind?: string }>(bank: T[], difficulty: string): T[] {
  if (difficulty === "foundational") return bank.filter((q) => (q.difficulty ?? 1) < 3)
  if (difficulty === "clinical") return bank.filter((q) => (q.difficulty ?? 1) >= 3 || q.kind === "clinical")
  if (difficulty === "easy") return bank.filter((q) => q.difficulty === 1)
  if (difficulty === "medium") return bank.filter((q) => q.difficulty === 2)
  if (difficulty === "hard") return bank.filter((q) => q.difficulty === 3)
  return bank
}

/** Filter a bank to the selected question formats. */
export function filterByKinds<T extends { kind?: string }>(bank: T[], kinds: string[]): T[] {
  if (kinds.length === 0 || kinds.includes("all")) return bank
  return bank.filter((q) => kinds.includes(q.kind ?? "mcq"))
}

/** Drop near-duplicate stems from a merged multi-system bank so a mixed run never asks twice. */
export function dedupeByStem<T>(bank: T[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const item of bank) {
    const key = keyOf(item).toLowerCase().replace(/[^a-z0-9 ]/g, "").trim()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

/* ---------- adaptive difficulty (the studio's dynamic band ladder) ---------- */

/** The rolling per-run state behind the adaptive deal — kept in memory only
 *  (a run's ladder never persists across sessions, by design). */
export interface AdaptiveDifficultyState {
  /** how many recent answers the estimator looks at. */
  windowSize: number
  /** the most recent answers, oldest dropped once the window fills. */
  recentCorrect: boolean[]
  /** the matching per-answer times (ms). */
  recentMs: number[]
  /** the 1–3 difficulty band the next question is drawn from. */
  currentBand: 1 | 2 | 3
}

/** A fresh ladder — band 1 until the answers say otherwise. */
export function InitialAdaptiveDifficultyState(windowSize = 8): AdaptiveDifficultyState {
  return { windowSize, recentCorrect: [], recentMs: [], currentBand: 1 }
}

/** The median of a small sample (the speed estimator's yardstick). */
function medianOf(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
}

/** The next difficulty band from one more answer — a moving success-rate
 *  estimator over the state's window (pure: the state is never mutated).
 *
 *  Above target+0.15 AND fast (the answer beat 0.6× the window's median
 *  time) climbs one band; below target−0.15 drops one band; anything else
 *  holds. Fewer than three observations hold the band (one lucky answer
 *  must never jump the ladder), and the result clamps to 1..3. */
export function NextAdaptiveBand(
  state: AdaptiveDifficultyState,
  correct: boolean,
  ms: number,
  targetRate = 0.7,
): 1 | 2 | 3 {
  const window = [...state.recentCorrect, correct].slice(-state.windowSize)
  const band = state.currentBand
  // three answers minimum — the estimator needs real evidence to move
  if (window.length < 3) return band
  const rate = window.filter(Boolean).length / window.length
  const times = [...state.recentMs, ms].slice(-state.windowSize)
  const median = medianOf(times)
  const fast = median > 0 && ms < 0.6 * median
  if (rate > targetRate + 0.15 && fast) return Math.min(3, band + 1) as 1 | 2 | 3
  if (rate < targetRate - 0.15) return Math.max(1, band - 1) as 1 | 2 | 3
  return band
}

/** Fold one answer into the ladder — returns the next state with the window
 *  slid and the band recomputed by NextAdaptiveBand. */
export function RecordAdaptiveResult(
  state: AdaptiveDifficultyState,
  correct: boolean,
  ms: number,
  targetRate = 0.7,
): AdaptiveDifficultyState {
  return {
    windowSize: state.windowSize,
    recentCorrect: [...state.recentCorrect, correct].slice(-state.windowSize),
    recentMs: [...state.recentMs, ms].slice(-state.windowSize),
    currentBand: NextAdaptiveBand(state, correct, ms, targetRate),
  }
}

/** Draw `count` questions for the ladder's current band — the current band
 *  first, widening one band out when it runs short, then the whole bank.
 *  Deterministic: the same bank, state and seed always deal the same items. */
export function SelectAdaptiveMcqs<T extends { difficulty?: number }>(
  bank: T[],
  state: AdaptiveDifficultyState,
  count: number,
  seed = 7,
): T[] {
  const band = state.currentBand
  const atBand = bank.filter((q) => (q.difficulty ?? 1) === band)
  // widen ±1 first, then the rest — never underfill a run. The pools are
  // shuffled IN PRIORITY ORDER (current band first, then the widening
  // rings) so a short current band still rides in full before its
  // neighbours enter — a uniform shuffle over the merged pool would let
  // neighbour items crowd out the band's own items.
  const near = bank.filter((q) => Math.abs((q.difficulty ?? 1) - band) === 1)
  const rest = bank.filter((q) => Math.abs((q.difficulty ?? 1) - band) > 1)
  const pool = [...shuffle(atBand, seed), ...shuffle(near, seed + 11), ...shuffle(rest, seed + 23)]
  return pool.slice(0, Math.max(0, count))
}

export function aggregateExam(
  blueprint: string,
  sections: { system: string; correct: number; total: number }[],
): ExamRecord {
  const total = sections.reduce((a, s) => a + s.total, 0)
  const correct = sections.reduce((a, s) => a + s.correct, 0)
  const perSystem: ExamRecord['perSystem'] = {}
  for (const s of sections) {
    const prev = perSystem[s.system] ?? { correct: 0, total: 0 }
    perSystem[s.system] = { correct: prev.correct + s.correct, total: prev.total + s.total }
  }
  return {
    id: `ex-${Date.now().toString(36)}`,
    blueprint,
    date: new Date().toISOString(),
    scorePct: total === 0 ? 0 : Math.round((correct / total) * 100),
    total,
    correct,
    perSystem,
  }
}

/* ---------- exam blueprints (authored, not generated) ---------- */
export interface BlueprintSection {
  kind: 'mcq' | 'id3d'
  system: QuizSystemId
  count: number
}

export interface Blueprint {
  id: string
  title: { en: string }
  blurb: { en: string }
  minutes: number
  sections: BlueprintSection[]
}

export const BLUEPRINTS: Blueprint[] = [
  {
    id: 'anatomy-midterm',
    title: { en: 'Anatomy Midterm' },
    blurb: { en: 'Skeletal + muscular foundations: osteology, myology, landmarks, and 3D identification.' },
    minutes: 25,
    sections: [
      { kind: 'mcq', system: 'skeletal', count: 10 },
      { kind: 'mcq', system: 'muscular', count: 10 },
      { kind: 'id3d', system: 'skeletal', count: 6 },
      { kind: 'id3d', system: 'muscular', count: 4 },
    ],
  },
  {
    id: 'physiology-final',
    title: { en: 'Physiology Final' },
    blurb: { en: 'Cardiovascular, respiratory, renal, and neuro physiology with a bioengineering lens.' },
    minutes: 30,
    sections: [
      { kind: 'mcq', system: 'cardiovascular', count: 10 },
      { kind: 'mcq', system: 'respiratory', count: 6 },
      { kind: 'mcq', system: 'urinary', count: 6 },
      { kind: 'mcq', system: 'nervous', count: 6 },
    ],
  },
  {
    id: 'full-mock',
    title: { en: 'Full A&P Mock' },
    blurb: { en: 'All eleven systems, mixed MCQ plus a 3D identification section. The real-deal rehearsal.' },
    minutes: 45,
    sections: [
      { kind: 'mcq', system: 'skeletal', count: 6 },
      { kind: 'mcq', system: 'muscular', count: 5 },
      { kind: 'mcq', system: 'cardiovascular', count: 5 },
      { kind: 'mcq', system: 'nervous', count: 5 },
      { kind: 'mcq', system: 'urinary', count: 4 },
      { kind: 'mcq', system: 'respiratory', count: 4 },
      { kind: 'mcq', system: 'digestive', count: 4 },
      { kind: 'mcq', system: 'endocrine', count: 3 },
      { kind: 'mcq', system: 'lymphatic', count: 3 },
      { kind: 'mcq', system: 'integumentary', count: 3 },
      { kind: 'mcq', system: 'reproductive', count: 3 },
      { kind: 'id3d', system: 'skeletal', count: 4 },
      { kind: 'id3d', system: 'cardiovascular', count: 3 },
      { kind: 'id3d', system: 'muscular', count: 3 },
    ],
  },
  {
    id: 'science-foundations',
    title: { en: 'Science Foundations' },
    blurb: { en: 'Cross-cutting basics: body organisation, cells, chemistry, units, physics and radiation — the language of A&P.' },
    minutes: 20,
    sections: [
      { kind: 'mcq', system: 'general', count: 20 },
      { kind: 'mcq', system: 'cardiovascular', count: 4 },
      { kind: 'mcq', system: 'urinary', count: 3 },
      { kind: 'mcq', system: 'respiratory', count: 3 },
    ],
  },
]

export function findBlueprint(id: string): Blueprint | undefined {
  return BLUEPRINTS.find((b) => b.id === id)
}

/** Build a custom blueprint from the quiz settings — the "compose your own exam" path. */
export function buildCustomBlueprint(
  systems: QuizSystemId[],
  perSystem: number,
  id3dCount: number,
  minutes: number,
): Blueprint {
  // the 3D-ID legs attach to the first real (non-general) systems that own anatomy.
  const id3dSystems = systems.filter((s) => s !== "general").slice(0, 2)
  const sections: BlueprintSection[] = systems.map((system) => ({
    kind: "mcq" as const,
    system,
    count: perSystem,
  }))
  for (const s of id3dSystems) {
    sections.push({ kind: "id3d", system: s, count: Math.max(1, Math.round(id3dCount / id3dSystems.length)) })
  }
  const total = sections.reduce((a, sec) => a + sec.count, 0)
  return {
    id: "custom",
    title: { en: "Custom Mock" },
    blurb: { en: `Your own blueprint: ${total} questions across ${systems.length} system${systems.length === 1 ? "" : "s"}, mixed MCQ${id3dCount > 0 ? " + 3D-ID" : ""}.` },
    minutes,
    sections,
  }
}
