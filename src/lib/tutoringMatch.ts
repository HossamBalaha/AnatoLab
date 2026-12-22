/**
 * tutoringMatch.ts — CLASS-TUTOR: the anonymous peer-tutoring matchmaker.
 *
 * Pure functions over the shared grade ledger (plus this device's local
 * mastery, folded in by the caller as extra pseudo-rows): each seat gets a
 * per-system accuracy profile, pairs are scored by the mutual gain of
 * their COMPLEMENTARY gaps (A strong exactly where B is weak and vice
 * versa), and the top-3 disjoint pairs come back with anonymous handles
 * ("Tutor 1", "Tutor 2") plus the topic areas each side should teach and
 * learn. Nothing leaves the device — the panel states it.
 */

import type { LedgerRow } from "@/lib/ledger"

/** One system's accuracy for one seat. */
export interface SystemStat {
  answered: number
  correct: number
  accuracy: number
}

/** One seat's whole profile: per-system accuracy + total activity. */
export interface SeatProfile {
  seat: string
  bySystem: Record<string, SystemStat>
  answered: number
}

/** The local-mastery input shape: seat → system → {correct, answered}.
 *  (The panel folds the progress store's per-structure mastery into this
 *  through the global structure index before calling the matcher.) */
export type MasteryInput = Record<string, Record<string, { correct: number; answered: number }>>

/** The accuracy gap at which a system becomes a named teach/learn topic. */
export const TEACH_LEARN_GAP = 0.25

/** One matched pair of seats — handles are anonymous, the seats ride
 *  along only so the caller can recognize their own match. */
export interface TutoringPair {
  a: { seat: string; handle: string; teach: string[]; learn: string[] }
  b: { seat: string; handle: string; teach: string[]; learn: string[] }
  gain: number
}

/** Resolves a ledger row's caseId to its anatomical system; null when the
 *  row carries no system knowledge (relay-race rows, unknown cases). The
 *  panel passes a resolver built from the case bank; the default reads
 *  the explicit "sys:<system>:<caseId>" prefix synthetic rows may carry. */
export type SystemResolver = (caseId: string) => string | null

/** The default resolver: explicit "sys:<system>:…" prefixes only. */
export const defaultSystemResolver: SystemResolver = (caseId) => {
  if (!caseId.startsWith("sys:")) return null
  const parts = caseId.split(":")
  return parts.length >= 2 && parts[1]!.length > 0 ? parts[1]! : null
}

/** Build every seat's profile from the ledger rows plus the local mastery
 *  input (union: mastery adds answers on top of the ledger's). Rows with
 *  no resolvable system still count toward the seat's existence — a seat
 *  that only raced never gets a system profile, but it still exists for
 *  the caller. Pure. */
export function seatProfiles(
  rows: LedgerRow[],
  mastery: MasteryInput = {},
  systemOf: SystemResolver = defaultSystemResolver,
): SeatProfile[] {
  const profiles = new Map<string, SeatProfile>()
  const touch = (seat: string): SeatProfile => {
    let p = profiles.get(seat)
    if (p == null) {
      p = { seat, bySystem: {}, answered: 0 }
      profiles.set(seat, p)
    }
    return p
  }
  const addAnswer = (seat: string, system: string, correct: boolean) => {
    const p = touch(seat)
    const stat = p.bySystem[system] ?? { answered: 0, correct: 0, accuracy: 0 }
    stat.answered += 1
    if (correct) stat.correct += 1
    stat.accuracy = stat.answered > 0 ? stat.correct / stat.answered : 0
    p.bySystem[system] = stat
    p.answered += 1
  }
  for (const r of rows) {
    const system = systemOf(r.caseId)
    if (system != null) addAnswer(r.seat, system, r.correct)
    else touch(r.seat)
  }
  for (const [seat, systems] of Object.entries(mastery)) {
    for (const [system, m] of Object.entries(systems)) {
      for (let i = 0; i < Math.max(0, m.answered); i++) addAnswer(seat, system, i < m.correct)
    }
  }
  // deterministic order: alphabetically by seat
  return [...profiles.values()].sort((a, b) => a.seat.localeCompare(b.seat))
}

/** The mutual gain of pairing seat a with seat b: the sum over systems of
 *  |accuracy_a − accuracy_b|, each system weighted by the pair's combined
 *  activity there (a system both seats practiced hard matters much more
 *  than a system one of them answered once). Pure. */
export function PairGain(a: SeatProfile, b: SeatProfile): number {
  const systems = new Set([...Object.keys(a.bySystem), ...Object.keys(b.bySystem)])
  const totalActivity = a.answered + b.answered
  if (totalActivity === 0 || systems.size === 0) return 0
  let gain = 0
  for (const system of systems) {
    const sa = a.bySystem[system]
    const sb = b.bySystem[system]
    if (sa == null && sb == null) continue
    const diff = Math.abs((sa?.accuracy ?? 0) - (sb?.accuracy ?? 0))
    const weight = ((sa?.answered ?? 0) + (sb?.answered ?? 0)) / totalActivity
    gain += diff * weight
  }
  return gain
}

/** The teach/learn topics for one side of a pair: the systems where the
 *  other side is ahead by at least the gap threshold, strongest first. */
function topicsFor(me: SeatProfile, other: SeatProfile, teach: boolean): string[] {
  const out: Array<{ system: string; gap: number }> = []
  for (const [system, stat] of Object.entries(me.bySystem)) {
    const theirs = other.bySystem[system]
    // a topic needs BOTH sides to have practiced it — teaching a system
    // the other seat never touched is not a complementary gap
    if (theirs == null) continue
    const gap = teach ? stat.accuracy - theirs.accuracy : theirs.accuracy - stat.accuracy
    if (gap >= TEACH_LEARN_GAP) out.push({ system, gap })
  }
  out.sort((x, y) => y.gap - x.gap || x.system.localeCompare(y.system))
  return out.map((x) => x.system)
}

/** A tiny deterministic PRNG (mulberry32) for the shuffle tie-break. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Match the seats into the top-3 complementary pairs (greedy by mutual
 *  gain, disjoint — every seat appears at most once; the optional seed
 *  shuffles the candidate order for the panel's shuffle button). Pure. */
export function TutoringMatch(
  rows: LedgerRow[],
  mastery: MasteryInput = {},
  seed = 0,
  systemOf: SystemResolver = defaultSystemResolver,
): TutoringPair[] {
  const profiles = seatProfiles(rows, mastery, systemOf)
  if (profiles.length < 2) return []
  // every candidate pair, scored
  const candidates: Array<{ a: SeatProfile; b: SeatProfile; gain: number }> = []
  for (let i = 0; i < profiles.length; i++) {
    for (let j = i + 1; j < profiles.length; j++) {
      // never pair a seat with itself (i < j guarantees it) and skip
      // pairs with nothing to trade — a 0-gain pairing teaches nobody
      const gain = PairGain(profiles[i]!, profiles[j]!)
      if (gain > 0) candidates.push({ a: profiles[i]!, b: profiles[j]!, gain })
    }
  }
  // the shuffle: a seeded tie-break jitter so the panel's shuffle button
  // legitimately reshuffles equal-gain candidates without changing the
  // underlying math
  const rng = mulberry32(seed || 1)
  const jitter = candidates.map((c) => ({ c, k: rng() }))
  jitter.sort((x, y) => y.c.gain + y.k * 1e-9 - (x.c.gain + x.k * 1e-9) || x.c.a.seat.localeCompare(y.c.a.seat))
  const used = new Set<string>()
  const out: TutoringPair[] = []
  for (const { c } of jitter) {
    if (out.length >= 3) break
    if (used.has(c.a.seat) || used.has(c.b.seat)) continue
    used.add(c.a.seat)
    used.add(c.b.seat)
    const idx = out.length
    out.push({
      a: {
        seat: c.a.seat,
        handle: `Tutor ${2 * idx + 1}`,
        teach: topicsFor(c.a, c.b, true),
        learn: topicsFor(c.a, c.b, false),
      },
      b: {
        seat: c.b.seat,
        handle: `Tutor ${2 * idx + 2}`,
        teach: topicsFor(c.b, c.a, true),
        learn: topicsFor(c.b, c.a, false),
      },
      gain: c.gain,
    })
  }
  return out
}
