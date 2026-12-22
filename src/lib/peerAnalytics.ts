/**
 * peerAnalytics.ts — peer-comparison analytics over the shared grade ledger
 * (Task 6). Pure functions, no storage: every stat derives from the ledger
 * rows the caller already holds, so the class comparison is identical in
 * every tab that feeds it the same rows.
 *
 * The percentile is the standard percentile rank: for a seat with accuracy x,
 *   percentile = 100 * (L + 0.5*T) / N
 * where L = seats with accuracy strictly lower than x, T = the tied group
 * (seats with accuracy equal to x, including the seat itself) and N = all
 * seats — i.e. the share of seats strictly below plus half the tied group,
 * so ties share the average instead of arbitrarily splitting ranks.
 */

import type { LedgerRow } from "@/lib/ledger"
import { CASES } from "@/features/atlas/cases"
import { loadAuthoredCases } from "@/features/atlas/authoredCases"

/** Resolves a caseId to its anatomical system (read-only over the case bank
 *  — the staged atlas cases plus the authored bundles, exactly the mapping
 *  CasePanel and the tutoring matcher use). */
export type SystemResolver = (caseId: string) => string | null

/** The case-bank resolver: caseId → system, from the staged + authored
 *  bundles. Rebuilt per call (both reads are cheap local ones), so authored
 *  cases land in the heatmap the moment they exist. Pure. */
export function caseSystemResolver(): SystemResolver {
  const byId = new Map<string, string>()
  for (const c of CASES) byId.set(c.id, c.system)
  for (const c of loadAuthoredCases()) byId.set(c.id, c.system)
  return (caseId) => byId.get(caseId) ?? null
}

/** One seat's peer-comparison score. */
export interface SeatScore {
  seat: string
  answered: number
  correct: number
  /** correct / answered (0 when nothing answered) */
  accuracy: number
  /** standard percentile rank in 0..100 */
  percentile: number
}

/** One case's difficulty stats. */
export interface CaseScore {
  caseId: string
  caseTitle: string
  answered: number
  correct: number
  /** correct / answered (0 when never answered) */
  accuracy: number
}

/** The whole class in three numbers. */
export interface ClassSummary {
  seats: number
  answered: number
  accuracy: number
}

/** Per-seat totals with the standard percentile rank, sorted by accuracy
 *  descending (alphabetical seat breaks the ties deterministically). */
export function seatScores(rows: LedgerRow[]): SeatScore[] {
  // per-seat totals, keyed by the seat's first appearance
  const bySeat = new Map<string, { answered: number; correct: number }>()
  for (const r of rows) {
    const agg = bySeat.get(r.seat) ?? { answered: 0, correct: 0 }
    agg.answered += 1
    if (r.correct) agg.correct += 1
    bySeat.set(r.seat, agg)
  }
  const scores: SeatScore[] = Array.from(bySeat.entries()).map(([seat, agg]) => ({
    seat,
    answered: agg.answered,
    correct: agg.correct,
    accuracy: agg.answered > 0 ? agg.correct / agg.answered : 0,
    percentile: 0,
  }))
  // the percentile rank: strictly-below count plus half the tied group
  const n = scores.length
  for (const s of scores) {
    let below = 0
    let tied = 0
    for (const o of scores) {
      if (o.accuracy < s.accuracy) below += 1
      else if (o.accuracy === s.accuracy) tied += 1
    }
    s.percentile = n > 0 ? (100 * (below + 0.5 * tied)) / n : 0
  }
  scores.sort((a, b) => b.accuracy - a.accuracy || a.seat.localeCompare(b.seat))
  return scores
}

/** Per-case difficulty stats, hardest first (lowest class accuracy), caseId
 *  breaking the ties deterministically. The title is the first seen row's. */
export function caseScores(rows: LedgerRow[]): CaseScore[] {
  const byCase = new Map<string, CaseScore>()
  for (const r of rows) {
    const agg =
      byCase.get(r.caseId) ??
      { caseId: r.caseId, caseTitle: r.caseTitle, answered: 0, correct: 0, accuracy: 0 }
    agg.answered += 1
    if (r.correct) agg.correct += 1
    byCase.set(r.caseId, agg)
  }
  const out = Array.from(byCase.values()).map((c) => ({
    ...c,
    accuracy: c.answered > 0 ? c.correct / c.answered : 0,
  }))
  out.sort((a, b) => a.accuracy - b.accuracy || a.caseId.localeCompare(b.caseId))
  return out
}

/** The whole class in three numbers: distinct seats, graded picks, accuracy. */
export function classSummary(rows: LedgerRow[]): ClassSummary {
  const seats = new Set(rows.map((r) => r.seat)).size
  const answered = rows.length
  const correct = rows.filter((r) => r.correct).length
  return { seats, answered, accuracy: answered > 0 ? correct / answered : 0 }
}

// ——— CLASS-DASH: the instructor dashboard's analytics (Task: dashboard) —

/** One system's class heatmap cell. */
export interface ClassHeatCell {
  /** graded picks that resolved to this system. */
  picks: number
  /** correct / picks, 0..100 (0 when nothing answered). */
  correctPct: number
}

/** The per-system class heatmap: every ledger row's caseId resolves to its
 *  anatomical system (the staged + authored case bank — rows that resolve
 *  nowhere, like relay-race rows, are skipped honestly). Pure. */
export function ClassHeatmap(rows: LedgerRow[], systemOf: SystemResolver = caseSystemResolver()): Record<string, ClassHeatCell> {
  const tally = new Map<string, { picks: number; correct: number }>()
  for (const r of rows) {
    const system = systemOf(r.caseId)
    if (system == null) continue
    const cell = tally.get(system) ?? { picks: 0, correct: 0 }
    cell.picks += 1
    if (r.correct) cell.correct += 1
    tally.set(system, cell)
  }
  const out: Record<string, ClassHeatCell> = {}
  for (const [system, cell] of tally.entries()) {
    out[system] = { picks: cell.picks, correctPct: cell.picks > 0 ? Math.round((100 * cell.correct) / cell.picks) : 0 }
  }
  return out
}

/** The per-seat lab-completion picture the dashboard's bars draw. Seats with
 *  no self-report read as 0 labs (the honest floor — silent seats are not
 *  invented activity). Pure. */
export interface LabCompletionSummary {
  seats: Array<{ seat: string; labs: number }>
  /** the class mean of the reported completions (0..∞, honest per-seat). */
  average: number
  /** how many seats reported at least one completed lab. */
  active: number
}

export function LabCompletion(
  students: ReadonlyArray<string>,
  completedLabsBySeat: Record<string, number>,
): LabCompletionSummary {
  const seats = students.map((seat) => ({ seat, labs: Math.max(0, Math.floor(completedLabsBySeat[seat] ?? 0)) }))
  const total = seats.reduce((a, s) => a + s.labs, 0)
  return {
    seats,
    average: seats.length > 0 ? total / seats.length : 0,
    active: seats.filter((s) => s.labs > 0).length,
  }
}

/** One seat's at-risk verdict. */
export interface AtRiskEntry {
  seat: string
  name: string
  risk: "low" | "watch" | "high"
  reasons: string[]
}

/** The at-risk list, reusing the percentile machinery: a seat lands on the
 *  list when its accuracy percentile is low, its answer volume trails the
 *  class, its reported quiz accuracy is poor, or it reports no lab
 *  completions while the class does. "high" needs two or more reasons (or a
 *  bottom-percentile accuracy), "watch" one, "low" none — deterministic,
 *  honest heuristics, stated as such in the dashboard. Pure. */
export function AtRiskList(
  rows: LedgerRow[],
  activity: Record<string, { labsCompleted?: number; casesSeen?: number; quizzesPct?: number; name?: string }>,
): AtRiskEntry[] {
  const scores = seatScores(rows)
  const classAverage = classSummary(rows).accuracy
  const out: AtRiskEntry[] = []
  for (const s of scores) {
    const act = activity[s.seat] ?? {}
    const reasons: string[] = []
    if (s.percentile <= 25) reasons.push("lowAccuracyPercentile")
    if (s.answered === 0 || (classAverage > 0 && s.accuracy < classAverage * 0.5)) reasons.push("fewAnswers")
    if ((act.quizzesPct ?? 0) < 50) reasons.push("lowQuizAccuracy")
    const classLabs = Object.values(activity).reduce((a, x) => a + (x.labsCompleted ?? 0), 0)
    if ((act.labsCompleted ?? 0) === 0 && classLabs > 0) reasons.push("noLabsCompleted")
    const risk = reasons.length >= 2 || s.percentile <= 10 ? "high" : reasons.length === 1 ? "watch" : "low"
    out.push({ seat: s.seat, name: act.name ?? s.seat, risk, reasons })
  }
  return out.sort((a, b) => {
    const rank = { high: 0, watch: 1, low: 2 } as const
    return rank[a.risk] - rank[b.risk] || a.seat.localeCompare(b.seat)
  })
}
