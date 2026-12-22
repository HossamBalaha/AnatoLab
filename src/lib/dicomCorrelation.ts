/**
 * dicomCorrelation.ts — the pure fraction/level mapping behind the DICOM
 * viewer's "Correlate 3D" mode (CORRELATE-01): the DICOM stack's slice
 * index and the procedural atlas model's cross-section level share ONE
 * 0..1 fraction, and this module owns every conversion between them.
 *
 * Everything here is plain arithmetic on numbers — no DOM, no three.js —
 * so the unit suite can pin the round-trip mapping (slice → fraction →
 * level → fraction → slice) exactly.
 */

/** Clamp a value into [0, 1]. */
function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

/** The stack fraction of a slice index — 0 for the first slice, 1 for the
 *  last; a single-slice stack sits at 0 by convention. */
export function fractionOfIndex(idx: number, count: number): number {
  if (!Number.isFinite(idx) || count <= 1) return 0
  return clamp01(idx / (count - 1))
}

/** The slice index nearest a stack fraction — the slider's inverse mapping. */
export function indexOfFraction(fraction: number, count: number): number {
  const f = clamp01(fraction)
  if (count <= 1) return 0
  return Math.min(count - 1, Math.max(0, Math.round(f * (count - 1))))
}

/** The world level a fraction maps to on an axis spanning [lo, hi] — the
 *  cross-section plane's own coordinate along that axis. */
export function levelOfFraction(fraction: number, lo: number, hi: number): number {
  const f = clamp01(fraction)
  // a degenerate span parks the level at its single point
  if (!(hi > lo)) return lo
  return lo + (hi - lo) * f
}

/** The fraction a world level corresponds to on an axis spanning [lo, hi]
 *  — the readout's inverse (clamped: outside the span reads as 0 or 1). */
export function fractionOfLevel(level: number, lo: number, hi: number): number {
  if (!(hi > lo)) return 0
  return clamp01((level - lo) / (hi - lo))
}

/** One structure's measured extent along the section axis (its world
 *  bounding-box span) — the level scan's unit of geography. */
export interface LevelSpan {
  sid: string
  lo: number
  hi: number
}

/** The sids whose geometry the level passes straight through — a
 *  sliceContents-style bounding-box scan: a structure is IN the section
 *  when its span straddles the level. */
export function spansLevel(spans: LevelSpan[], level: number): string[] {
  return spans.filter((s) => s.lo <= level && level <= s.hi).map((s) => s.sid)
}

/** The sids nearest a level, closest-span-center first — the readout when
 *  nothing straddles the level exactly (a band scan widens the section
 *  honestly instead of showing an empty readout). */
export function structuresNearLevel(spans: LevelSpan[], level: number, band: number, limit: number): string[] {
  const hits = spans
    .filter((s) => s.lo - band <= level && level <= s.hi + band)
    .map((s) => ({ sid: s.sid, dist: Math.max(s.lo - level, level - s.hi, 0) }))
  hits.sort((a, b) => a.dist - b.dist || a.sid.localeCompare(b.sid))
  return hits.slice(0, Math.max(0, limit)).map((h) => h.sid)
}

/** The percent readout of a fraction (rounded, clamped — never "100.4 %"). */
export function formatPercent(fraction: number): string {
  return `${Math.round(clamp01(fraction) * 100)}%`
}
