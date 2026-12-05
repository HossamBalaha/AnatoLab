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
