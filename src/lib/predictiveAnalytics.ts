/**
 * predictiveAnalytics.ts — the local failure-risk analytics (pure, no DOM).
 *
 * Everything is computed from the progress store's own records — the SM-2
 * deck states, the per-structure mastery map and the study-day counters —
 * and nothing leaves the device. The risk score is an honest, documented
 * heuristic: it combines four weighted signals (overdue cards, mastery
 * decay, activity velocity, inactivity gap) into one 0–100 number with
 * three bands, and every recommendation it emits is rule-based and
 * traceable to one of those signals.
 */
import { isDue } from "@/quiz-engine/sm2"
import type { FlashcardState, MasteryEntry } from "@/stores/progress"
import { todayKey, type SystemId } from "@/lib/utils"

/** The progress-store slices the analytics reads (plain data, testable). */
export interface RiskInput {
  mastery: Record<string, MasteryEntry>
  flashcards: Record<string, FlashcardState>
  studyDays: Record<string, number>
  /** optional sid → system resolver so bare structure ids can be bucketed;
   *  composite "<system>:<qid>" keys always bucket by their prefix. */
  sidSystems?: Record<string, SystemId>
}

/** One weakest-system row (mastery fraction 0..1). */
export interface WeakSystem {
  system: SystemId
  masteryPct: number
  seen: number
}

/** The combined risk readout. */
export interface RiskSignals {
  /** SM-2 cards whose due date is today or earlier. */
  overdueCount: number
  /** share of seen structures scoring under 50% correct (0..1). */
  decayRate: number
  /** answers per day over the last 14 days. */
  velocityPerDay: number
  /** whole days since the last recorded study activity. */
  daysSinceActivity: number
  /** the lowest-mastery systems (ascending, up to 3). */
  weakestSystems: WeakSystem[]
  /** the combined heuristic, 0..100. */
  riskScore: number
  /** low (< 35) · watch (35–64) · high (≥ 65). */
  band: "low" | "watch" | "high"
}

/** A rule-based recommendation — an i18n key plus its interpolation values,
 *  so the page renders it through t() like every other UI string. */
export interface Recommendation {
  id: string
  key: string
  values: Record<string, string | number>
}

/** The band thresholds (rendered as a table on the analytics page). */
export const RISK_BANDS: { band: RiskSignals["band"]; min: number; max: number }[] = [
  { band: "low", min: 0, max: 34 },
  { band: "watch", min: 35, max: 64 },
  { band: "high", min: 65, max: 100 },
]

/** The four signal weights (they sum to 100 and are shown on the page). */
export const RISK_WEIGHTS = {
  overdue: 40,
  decay: 25,
  velocity: 20,
  inactivity: 15,
} as const

/** How many SM-2 overdue cards stop adding risk (the ratio saturates there). */
const OVERDUE_SATURATION = 0.5
/** Days of total inactivity after which the inactivity signal saturates. */
const INACTIVITY_SATURATION_DAYS = 14

/** Days counted per day-key since today (today = 0, yesterday = 1 …). */
function dayKeyOffset(key: string): number {
  const t = Date.parse(`${key}T00:00:00Z`)
  if (!Number.isFinite(t)) return Number.POSITIVE_INFINITY
  const now = Date.parse(`${todayKey()}T00:00:00Z`)
  return Math.round((now - t) / 86400000)
}

/** Sum the activity counters over a day range [from, to] (offsets, inclusive). */
function sumActivity(studyDays: Record<string, number>, from: number, to: number): number {
  let total = 0
  for (const [key, count] of Object.entries(studyDays)) {
    const off = dayKeyOffset(key)
    if (off >= from && off <= to) total += count
  }
  return total
}

/** Compute the risk signals from the progress data (pure). */
export function RiskSignals(state: RiskInput): RiskSignals {
  // ——— overdue SM-2 cards (count vs the whole deck) ———
  const total = Object.keys(state.flashcards).length
  let overdueCount = 0
  for (const card of Object.values(state.flashcards)) {
    if (isDue(card)) overdueCount++
  }
  // a brand-new deck has nothing overdue — a ratio of 0, never NaN
  const overdueRatio = total > 0 ? overdueCount / total : 0

  // ——— mastery decay: seen structures stuck under 50% correct ———
  let seenCount = 0
  let decayedCount = 0
  for (const entry of Object.values(state.mastery)) {
    if (entry.seen <= 0) continue
    seenCount++
    if (entry.correct / entry.seen < 0.5) decayedCount++
  }
  const decayRate = seenCount > 0 ? decayedCount / seenCount : 0

  // ——— velocity: the last 14 days vs the 14 before them ———
  const recent = sumActivity(state.studyDays, 0, 13)
  const prior = sumActivity(state.studyDays, 14, 27)
  const velocityPerDay = recent / 14
  // the decline fraction: 0 when recent ≥ prior, → 1 when recent is 0
  // (a profile with no prior window has nothing to decline from)
  const decline = prior > 0 ? Math.max(0, (prior - recent) / prior) : 0

  // ——— inactivity gap ———
  let daysSinceActivity = Number.POSITIVE_INFINITY
  for (const key of Object.keys(state.studyDays)) {
    if ((state.studyDays[key] ?? 0) > 0) {
      daysSinceActivity = Math.min(daysSinceActivity, dayKeyOffset(key))
    }
  }
  if (!Number.isFinite(daysSinceActivity)) daysSinceActivity = -1 // never studied

  // ——— weakest systems (composite keys bucket by prefix; bare sids by the
  //      optional resolver) ———
  const perSystem = new Map<string, { correct: number; seen: number }>()
  for (const [key, entry] of Object.entries(state.mastery)) {
    let system: string | null = null
    if (key.includes(":")) {
      const prefix = key.slice(0, key.indexOf(":"))
      system = /^[a-z-]+$/.test(prefix) ? prefix : null
    } else {
      system = state.sidSystems?.[key] ?? null
    }
    if (system == null) continue
    const agg = perSystem.get(system) ?? { correct: 0, seen: 0 }
    agg.correct += entry.correct
    agg.seen += entry.seen
    perSystem.set(system, agg)
  }
  const weakestSystems: WeakSystem[] = [...perSystem.entries()]
    .map(([system, agg]) => ({
      system: system as SystemId,
      masteryPct: agg.seen > 0 ? agg.correct / agg.seen : 0,
      seen: agg.seen,
    }))
    .sort((a, b) => a.masteryPct - b.masteryPct || b.seen - a.seen)
    .slice(0, 3)

  // ——— the combined score, weighted per the documented table ———
  const overduePts = RISK_WEIGHTS.overdue * Math.min(1, overdueRatio / OVERDUE_SATURATION)
  const decayPts = RISK_WEIGHTS.decay * decayRate
  const velocityPts = RISK_WEIGHTS.velocity * decline
  const inactivityPts =
    daysSinceActivity < 0
      ? RISK_WEIGHTS.inactivity // never studied at all — the full gap signal
      : RISK_WEIGHTS.inactivity * Math.min(1, daysSinceActivity / INACTIVITY_SATURATION_DAYS)
  const riskScore = Math.round(Math.min(100, overduePts + decayPts + velocityPts + inactivityPts))
  const band: RiskSignals["band"] = riskScore >= RISK_BANDS[2]!.min ? "high" : riskScore >= RISK_BANDS[1]!.min ? "watch" : "low"

  return {
    overdueCount,
    decayRate,
    velocityPerDay,
    daysSinceActivity,
    weakestSystems,
    riskScore,
    band,
  }
}

/** The rule-based recommendations — every entry is traceable to one signal.
 *  `weakStructureLabels` are the caller's 3 weakest structure names (the
 *  structures themselves come from the mastery map, resolved by the page). */
export function Recommendations(
  signals: RiskSignals,
  weakStructureLabels: string[] = [],
): Recommendation[] {
  const out: Recommendation[] = []
  if (signals.overdueCount > 0) {
    out.push({ id: "overdue", key: "progress.risk.recOverdue", values: { count: signals.overdueCount } })
  }
  const weakest = signals.weakestSystems[0]
  if (weakest != null) {
    out.push({
      id: "weakest-system",
      key: "progress.risk.recWeakSystem",
      values: { system: weakest.system.replace(/-/g, " "), pct: Math.round(weakest.masteryPct * 100) },
    })
  }
  if (weakStructureLabels.length > 0) {
    out.push({
      id: "weak-structures",
      key: "progress.risk.recWeakStructs",
      values: { names: weakStructureLabels.slice(0, 3).join(", ") },
    })
  }
  if (signals.daysSinceActivity >= 3) {
    out.push({
      id: "inactive",
      key: "progress.risk.recInactive",
      values: { days: signals.daysSinceActivity },
    })
  }
  if (signals.velocityPerDay < 0.5 && signals.daysSinceActivity !== 0) {
    out.push({ id: "velocity", key: "progress.risk.recVelocity", values: {} })
  }
  if (signals.decayRate >= 0.4) {
    out.push({
      id: "decay",
      key: "progress.risk.recDecay",
      values: { pct: Math.round(signals.decayRate * 100) },
    })
  }
  if (out.length === 0) {
    out.push({ id: "keep", key: "progress.risk.recKeep", values: {} })
  }
  return out
}

/** One day of the activity series (the sparkline's data points). */
export interface ActivityPoint {
  /** YYYY-MM-DD */
  date: string
  count: number
}

/** The daily activity series over the last `days` days (oldest first) —
 *  zero-filled so the sparkline shows the gaps, not just the spikes. */
export function DailyActivity(studyDays: Record<string, number>, days = 28): ActivityPoint[] {
  const out: ActivityPoint[] = []
  const base = new Date(`${todayKey()}T00:00:00Z`)
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(base.getTime() - i * 86400000)
    const key = d.toISOString().slice(0, 10)
    out.push({ date: key, count: studyDays[key] ?? 0 })
  }
  return out
}
