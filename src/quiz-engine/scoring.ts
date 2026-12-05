import type { Mcq } from '@/types/content'
import type { QuizSystemId } from '@/lib/utils'
import type { ExamRecord } from '@/stores/progress'

export function shuffle<T>(arr: T[], seed = 1): T[] {
  const a = [...arr]
  let s = 2147483647 * (seed % 100) + 1
  const rnd = () => {
    s = (s * 48271) % 2147483647
    return s / 2147483647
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
