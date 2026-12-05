/**
 * Physiology math — teaching-grade models, each calibrated to hit textbook
 * numbers at default parameters. Pure functions; graphs consume the outputs.
 */

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/* ---------- cardiac cycle ---------- */
export interface CardiacParams {
  hr: number // bpm
  inotropy: number // 0.6 .. 1.6, 1 = normal
  preloadMl: number // LVEDV target, mL
}

export interface CardiacState {
  co: number
  sv: number
  ef: number
  edv: number
  esv: number
  map: number
}

/** Frank-Starling + inotropy in one stroke-volume estimate. */
export function cardiacState(p: CardiacParams): CardiacState {
  const edv = clamp(p.preloadMl, 60, 160)
  const base = 68 + (edv - 120) * 0.55 // Starling slope
  const sv = clamp(base * p.inotropy, 15, 110)
  const esv = edv - sv
  const co = (p.hr * sv) / 1000 // L/min
  const ef = edv > 0 ? sv / edv : 0
  const map = clamp(70 + (co - 5) * 6, 40, 160)
  return { co, sv, ef, edv, esv, map }
}

/** PV loop polygon: [volume mL, pressure mmHg] points, closed. */
export function pvLoop(p: CardiacParams): [number, number][] {
  const s = cardiacState(p)
  const edv = s.edv
  const esv = s.esv
  // the systolic crown shares the Wiggers' OWN peak formula so the "you are
  // here" marker (driven by the same traces) rides ON the loop instead of
  // floating above it — the old stylized pesp (≈85 at rest) sat ~35 mmHg
  // under the trace peak (≈120), an incoherence the lab audit caught (EXP-19)
  const lvPeak = clamp(120 * p.inotropy + (p.preloadMl - 120) * 0.25, 60, 210)
  // the aortic-open pressure the isovolumic climb must beat (the aortic
  // diastolic face, nudged by preload) — S1→aortic-opens lives between the
  // EDPVR floor and this line
  const openP = clamp(80 + (p.preloadMl - 120) * 0.15, 55, 110)
  const fill = (v: number) => clamp(0.06 * (v - 55), 1, 14) + 6 // EDPVR-ish
  const pts: [number, number][] = []
  // filling: esv → edv along the EDPVR (the loop's low limb)
  for (let i = 0; i <= 10; i++) {
    const v = esv + (edv - esv) * (i / 10)
    pts.push([v, fill(v)])
  }
  // isovolumic contraction: vertical at edv, floor → the aortic-open line
  pts.push([edv, openP])
  // ejection down the ESPVR: the pressure crowns EARLY (≈60% of the stroke
  // out) then eases to the end-systolic point above the EDPVR
  const peakV = esv + (edv - esv) * 0.62
  pts.push([peakV, lvPeak])
  pts.push([esv, lvPeak * 0.86])
  // isovolumic relaxation: vertical at esv back to the diastolic floor (the
  // first point of the next cycle's filling — the loop closes cleanly)
  pts.push([esv, fill(esv)])
  return pts
}

/** The cardiac-cycle phase windows for one beat, as FRACTIONS of the cycle
 *  (phase 0 = the onset of atrial systole — the story's first step). The
 *  boundaries track heart rate so the Wiggers story stays honest: systole
 *  shortens far LESS than diastole as HR climbs (systole ≈ 0.3·cycle + 0.1 s
 *  — 0.35 s at 72 bpm, 0.22 s at 150 bpm, 0.40 s at 60 bpm), which is the
 *  asymmetry the lab's own objective teaches. All exports are pure so the
 *  chart, the runner mapping and the PV marker read ONE shared timeline. */
export interface CardiacPhaseWindows {
  /** cycle length in seconds */
  readonly cycle: number
  /** atrial systole end — S1, the AV valves snap shut (phase 0..aWave) */
  readonly aWave: number
  /** isovolumic-contraction end — the aortic valve opens */
  readonly ivcEnd: number
  /** ejection end — S2, the semilunar valves snap shut */
  readonly systoleEnd: number
  /** isovolumic-relaxation end — the AV valves reopen, filling begins */
  readonly ivrEnd: number
}

/** Derive the phase windows from heart rate (pure; clamped to sane HRs). */
export function cardiacPhases(hr: number): CardiacPhaseWindows {
  const bpm = clamp(hr, 30, 220)
  const cycle = 60 / bpm
  // systole ≈ 0.3·cycle + 0.1 s — but the three systolic pieces must leave
  // a real filling floor: at extreme HRs everything shrinks proportionally
  // so the windows always partition the cycle exactly (sum ≤ 1)
  let aWaveS = clamp(0.11, 0.045, cycle * 0.28)
  let systoleS = clamp(0.3 * cycle + 0.1, 0.16, cycle - 0.08)
  let ivrS = clamp(0.06, 0.025, (cycle - systoleS) * 0.35)
  const minFill = Math.min(0.06, cycle * 0.14)
  const total = aWaveS + systoleS + ivrS
  if (total > cycle - minFill) {
    const shrink = (cycle - minFill) / total
    aWaveS *= shrink
    systoleS *= shrink
    ivrS *= shrink
  }
  return {
    cycle,
    aWave: aWaveS / cycle,
    ivcEnd: (aWaveS + clamp(0.05, 0.02, systoleS * 0.25)) / cycle,
    systoleEnd: (aWaveS + systoleS) / cycle,
    ivrEnd: (aWaveS + systoleS + ivrS) / cycle,
  }
}

/** The authored lab steps (atrial-kick, ivc, ejection, ivr, filling) map
 *  onto the phase windows by id — one source of truth for the runner↔chart
 *  coupling so the chart cursor, the PV-loop marker and the highlighted
 *  phase always agree with the narration. Unknown ids fall back to null. */
export function cardiacStepWindow(stepId: string, hr: number): [number, number] | null {
  const w = cardiacPhases(hr)
  switch (stepId) {
    case 'atrial-kick':
    case 'atrial-systole':
      return [0, w.aWave]
    case 'ivc':
    case 'isovolumic-contraction':
      return [w.aWave, w.ivcEnd]
    case 'ejection':
      return [w.ivcEnd, w.systoleEnd]
    case 'ivr':
    case 'ivd':
    case 'isovolumic-relaxation':
      return [w.systoleEnd, w.ivrEnd]
    case 'filling':
    case 'rapid-filling':
      return [w.ivrEnd, 1]
    default:
      return null
  }
}

/** Wiggers-style pressures over one cycle (t in 0..1 phase). The four traces
 *  are CONTINUOUS across the cycle wrap (the volume ends filling at the same
 *  value the next beat's atrial kick starts from — the old model snapped
 *  ~20 mL at the wrap and ran the a-wave backwards). The aortic trace carries
 *  the dicrotic notch + diastolic run-off; the atrial trace carries the
 *  a/c/v waves with the x and y descents. */
export function wiggerSeries(phase: number, p: CardiacParams) {
  const s = cardiacState(p)
  const w = cardiacPhases(p.hr)
  const u = ((phase % 1) + 1) % 1
  // the inotropy gains (contractility scales the developed pressure)
  const gain = p.inotropy * 0.5 + 0.5
  // ——— LV volume: the five phases, continuous at the wrap ———
  const volume = volumeAt(u, s, w)
  // ——— LV pressure ———
  const lv = lvPressureAt(u, w, p, gain)
  // ——— aortic pressure (with the dicrotic notch and the diastolic decay) ———
  const aortic = aorticPressureAt(u, w, p, gain)
  // ——— atrial pressure: the a, c, v waves and the x/y descents ———
  const atrial = atrialPressureAt(u, w)
  return { lv, aortic, atrial, volume }
}

/** The ventricular volume through the five phases (mL) — piecewise smooth,
 *  continuous at the cycle wrap: filling ends at EDV − 0.18·SV and the next
 *  beat's a-wave tops off exactly from there. */
function volumeAt(u: number, s: CardiacState, w: CardiacPhaseWindows): number {
  const sv = s.edv - s.esv
  const preKick = s.edv - sv * 0.18
  if (u < w.aWave) {
    // atrial systole: the 'a' kick tops the last ~18% off toward EDV
    return preKick + sv * 0.18 * smoothstep(u / w.aWave)
  }
  if (u < w.ivcEnd) return s.edv // isovolumic contraction — volume fixed
  if (u < w.systoleEnd) {
    // ejection: rapid then reduced — fast out of the gate, easing to ESV
    const k = (u - w.ivcEnd) / (w.systoleEnd - w.ivcEnd)
    return s.edv - sv * (1 - Math.pow(1 - k, 1.7))
  }
  if (u < w.ivrEnd) return s.esv // isovolumic relaxation — volume fixed
  // filling: rapid early, diastasis late — ends exactly at preKick
  const k = (u - w.ivrEnd) / (1 - w.ivrEnd)
  return s.esv + sv * 0.82 * (1 - Math.pow(1 - k, 2.2))
}

/** Shared systolic pressure constants so every trace agrees at S1/S2. The
 *  LV peak rides ~120 mmHg at gain 1 (textbook rest), scaled by inotropy and
 *  nudged by preload; the aortic always rides just above it. */
function systolicPressures(p: CardiacParams, gain: number) {
  const dias = 80
  const openP = 80 // the valve opens exactly as the LV crosses the diastolic floor
  const atS2 = 100
  const lvPeak = clamp(120 * gain + (p.preloadMl - 120) * 0.25, 60, 210)
  return { dias, openP, atS2, lvPeak }
}

/** LV pressure (mmHg) — near-zero in diastole with a small a-wave transmit,
 *  the steep isovolumic climb, an early-peaking ejection, the fast
 *  isovolumic fall. */
function lvPressureAt(u: number, w: CardiacPhaseWindows, p: CardiacParams, gain: number): number {
  const P = systolicPressures(p, gain)
  const dias = 6
  const endP = P.atS2 - 4 // just under the aortic at S2 — the valve shuts
  if (u < w.aWave) {
    // the a-wave kick transmits a few mmHg into the ventricle
    return dias + 3 * Math.sin(Math.PI * (u / w.aWave))
  }
  if (u < w.ivcEnd) {
    // isovolumic contraction: the steep climb — ease-in so the slope reads
    const k = (u - w.aWave) / (w.ivcEnd - w.aWave)
    return dias + (P.openP - dias) * (0.25 * (k * k * (3 - 2 * k)) + 0.75 * k)
  }
  if (u < w.systoleEnd) {
    // ejection: rises to the peak through the rapid phase (~38%), then the
    // reduced phase eases down to just under the aortic pressure at S2
    const k = (u - w.ivcEnd) / (w.systoleEnd - w.ivcEnd)
    const peak = 0.38
    if (k < peak) {
      const t = k / peak
      return P.openP + (P.lvPeak - P.openP) * Math.sin(Math.PI * 0.5 * t)
    }
    const t = (k - peak) / (1 - peak)
    return P.lvPeak + (endP - P.lvPeak) * smoothstep(t)
  }
  if (u < w.ivrEnd) {
    // isovolumic relaxation: the fast fall back to diastolic
    const k = (u - w.systoleEnd) / (w.ivrEnd - w.systoleEnd)
    return dias + (endP - dias) * (1 - smoothstep(k))
  }
  // filling: quiet, near-flat diastolic
  return dias
}

/** Aortic pressure (mmHg): rides just above the LV through ejection, peaks
 *  early, eases to ~100 at S2, carries the dicrotic notch (incisura + the
 *  elastic-recoil rebound) and the exponential diastolic run-off. */
function aorticPressureAt(u: number, w: CardiacPhaseWindows, p: CardiacParams, gain: number): number {
  const P = systolicPressures(p, gain)
  if (u < w.aWave) {
    // the last of the previous beat's decay, easing onto the flat floor
    return P.dias + 4 * (1 - u / w.aWave)
  }
  if (u < w.ivcEnd) return P.dias // valve shut — the slow decay tail
  if (u < w.systoleEnd) {
    // the aortic RIDES the LV through ejection with a small positive gap
    // that widens slightly as the flow decelerates — the aortic can never
    // dip under the LV while the valve is open, and the gap landing at ~4
    // mmHg at S2 hands the notch a 100 mmHg starting point
    const k = (u - w.ivcEnd) / (w.systoleEnd - w.ivcEnd)
    const lvNow = lvPressureAt(u, w, p, gain)
    return lvNow + 2 + 2 * k
  }
  // after S2: the dicrotic notch window then the diastolic decay
  const notchSpan = clamp(0.05 / w.cycle, 0.02, (1 - w.systoleEnd) * 0.25)
  const k = u - w.systoleEnd
  if (k < notchSpan * 0.45) {
    // the incisura: a sharp small dip as the valve snaps shut
    const t = k / (notchSpan * 0.45)
    return P.atS2 - 5 * smoothstep(t)
  }
  if (k < notchSpan) {
    // the rebound bump riding the elastic recoil wave
    const t = (k - notchSpan * 0.45) / (notchSpan * 0.55)
    return P.atS2 - 5 + 7 * Math.sin(Math.PI * t)
  }
  // diastolic run-off: the elastic decay eases toward the next beat's
  // diastolic floor — pinned so the trace stays continuous at the wrap
  const t = clamp((k - notchSpan) / Math.max(1e-3, 1 - w.systoleEnd - notchSpan), 0, 1)
  const a0 = P.atS2 + 2
  const a1 = P.dias + 4
  return a0 + (a1 - a0) * (1 - Math.pow(1 - t, 0.6))
}

/** Left-atrial pressure (mmHg): the a-wave (atrial systole), the c-wave
 *  (the AV leaflets bulging into the atrium at S1), the x-descent, the
 *  v-wave (venous filling through systole, peaking as the AV valves reopen)
 *  and the y-descent (the rapid emptying into the ventricle). */
function atrialPressureAt(u: number, w: CardiacPhaseWindows): number {
  const base = 5
  const aPeak = 10
  const vPeak = 9.5
  const cPeak = 7.5
  if (u < w.aWave) {
    // a-wave: rises through atrial systole, easing off toward S1
    const t = u / w.aWave
    return base + (aPeak - base) * Math.sin(Math.PI * Math.pow(t, 0.8))
  }
  // c-wave + x-descent: rides the first ~0.06 s after S1
  const cSpan = clamp(0.06 / w.cycle, 0.015, (w.systoleEnd - w.aWave) * 0.2)
  if (u < w.aWave + cSpan) {
    const t = (u - w.aWave) / cSpan
    return base + (aPeak - base) * Math.max(0, 1 - t * 3) + (cPeak - base) * Math.sin(Math.PI * t)
  }
  if (u < w.systoleEnd) {
    // x-descent into the v-wave build: the atrium fills while the AV valve
    // is shut; the v-wave climbs as the ventricle pulls the atrial floor
    const t = (u - w.aWave - cSpan) / Math.max(1e-3, w.systoleEnd - w.aWave - cSpan)
    return base + (vPeak - base) * smoothstep(t)
  }
  if (u < w.ivrEnd) {
    // v-wave peak just before the AV valves reopen
    return vPeak
  }
  // y-descent: the rapid emptying into the ventricle, then the quiet tail
  const ySpan = clamp(0.1 / w.cycle, 0.02, (1 - w.ivrEnd) * 0.4)
  const t = clamp((u - w.ivrEnd) / ySpan, 0, 1)
  return vPeak - (vPeak - base - 1) * smoothstep(t)
}

/** The plain 0..1 smoothstep (the shared easing for the piecewise traces). */
function smoothstep(t: number): number {
  const k = clamp(t, 0, 1)
  return k * k * (3 - 2 * k)
}

/* ---------- hemodynamics ---------- */
export interface HemoParams {
  hr: number
  sv: number
  svr: number // Wood-ish units, 1 = normal
}

export function hemoNumbers(p: HemoParams) {
  const co = (p.hr * p.sv) / 1000
  const map = clamp(93 * (co / 5) * p.svr * 0.85 + 12, 30, 220)
  return { co, map, pulse: map + (p.svr * 4 + 6) }
}

/** Arterial waveform samples over `seconds`. */
export function arterialWave(p: HemoParams, seconds: number, dt = 0.008) {
  const n = Math.round(seconds / dt) + 1
  const out: number[] = []
  const { map, pulse } = hemoNumbers(p)
  const period = 60 / p.hr
  for (let i = 0; i < n; i++) {
    const t = i * dt
    const ph = (t % period) / period
    const syst = Math.pow(Math.sin(Math.PI * clamp(ph / 0.34, 0, 1)), 1.3)
    const dicrotic = 0.12 * Math.pow(Math.sin(Math.PI * clamp((ph - 0.42) / 0.2, 0, 1)), 2)
    out.push(map - pulse * 0.42 + pulse * 0.84 * syst + pulse * dicrotic)
  }
  return out
}

/* ---------- GFR control ---------- */
export interface GfrParams {
  ra: number // afferent resistance units (1..4), 2 = normal
  re: number // efferent resistance units
  pa: number // mean arterial pressure mmHg
  tgf: boolean // tubuloglomerular feedback autoregulation
}

export function gfrAt(p: GfrParams): { gfr: number; q: number; pglom: number } {
  const pv = 8
  const q = Math.max(1, (p.pa - pv) / (p.ra + p.re)) // "renal flow units"
  let pglom = p.pa - q * p.ra * 0.8
  if (p.tgf) {
    // autoregulation: afferent tone rises with pressure, flattening Pglom
    const tone = clamp((p.pa - 80) / 100, 0, 1)
    pglom = pglom * (1 - 0.28 * tone) + 4 * tone
  }
  const oncotic = 29
  const pbs = 15
  const driving = pglom - pbs - oncotic
  const gfr = clamp(driving * 7.6, 0, 260)
  return { gfr, q, pglom }
}

/** GFR vs Pa sweep for a given efferent tone — shows the autoregulation plateau. */
export function gfrSweep(re: number, tgfb: boolean, paMin = 40, paMax = 200, steps = 80) {
  const xs: number[] = []
  const ys: number[] = []
  for (let i = 0; i <= steps; i++) {
    const pa = paMin + ((paMax - paMin) * i) / steps
    const ra = 2 + (tgfb ? clamp((pa - 100) / 60, -0.4, 1.2) * 0.8 : 0)
    const { gfr } = gfrAt({ ra, re, pa, tgf: tgfb })
    xs.push(pa)
    ys.push(gfr)
  }
  return { xs, ys }
}

/* ---------- respiratory mechanics ---------- */
export interface RespParams {
  rate: number
  compliance: number // L/cmH2O
  raw: number // airway resistance index 1..8
}

export function respWave(p: RespParams, seconds = 12, dt = 0.02) {
  const n = Math.round(seconds / dt) + 1
  const period = 60 / p.rate
  const pdr = 5 // driving pressure swing amplitude cmH2O (fixed neural drive)
  const vt = 2 * pdr * p.compliance * 1000 // mL
  const vol: number[] = []
  const flow: number[] = []
  const palv: number[] = []
  const ppl: number[] = []
  for (let i = 0; i < n; i++) {
    const t = i * dt
    const ph = (t % period) / period
    const insp = ph < 0.4
    const s = insp ? ph / 0.4 : (1 - ph) / 0.6
    const v = (vt / 2) * (insp ? s : 1 - s) // 0..Vt
    const dvdt = (insp ? 1 : -1) * (vt / 1000) / (period * (insp ? 0.4 : 0.6) * 60 / 60)
    const flowLps = insp ? dvdt / p.raw * 8 : dvdt / p.raw * 8
    vol.push(v)
    flow.push(flowLps)
    palv.push(-insp ? -pdr * 0.4 * s : pdr * 0.4 * s)
    ppl.push(-5 - 3 * (insp ? s : 1 - s))
  }
  return { t: Array.from({ length: n }, (_, i) => +(i * dt).toFixed(3)), vol, flow, palv, ppl, vt }
}

/* ---------- action potential train ---------- */
export interface ApParams {
  stim: number // 0..2, threshold at 1
  gk: number // 0.5..2, potassium conductance scale
}

export function apTrain(p: ApParams, ms = 400, dt = 0.5) {
  const n = Math.round(ms / dt) + 1
  const out = new Array<number>(n).fill(-70)
  if (p.stim < 1) return { v: out, spikes: 0, freqHz: 0 }
  const ahp = 4 + 8 * p.gk // ms after-hyperpol
  const period = clamp(10 + ahp, 12, 40)
  const spikes: number[] = []
  for (let t = 10; t < ms; t += period) spikes.push(t)
  for (const s0 of spikes) {
    for (let i = 0; i < n; i++) {
      const t = i * dt
      if (t < s0 - 2 || t > s0 + ahp + 4) continue
      const local = t - s0
      if (local < 0) out[i] += 6 * (local + 2) / 2 // pre-depol
      else if (local < 0.8) out[i] = -70 + 100 * (local / 0.8)
      else if (local < 1.6) out[i] = 30 - 20 * ((local - 0.8) / 0.8)
      else if (local < 3.5) out[i] = 10 - 90 * ((local - 1.6) / 1.9)
      else out[i] = Math.min(-70, -80 + (local - 3.5) / ahp * 10)
    }
  }
  return { v: out, spikes: spikes.length, freqHz: 1000 / period }
}

/* ---------- muscle: length-tension + force-velocity ---------- */
export function lengthTension(): { xs: number[]; ys: number[] } {
  const xs: number[] = []
  const ys: number[] = []
  for (let i = 0; i <= 60; i++) {
    const len = 1.2 + (i / 60) * 2 // 1.2..3.2 µm
    let active: number
    if (len <= 2.2) active = (len - 1.2) / 1.0
    else active = Math.max(0, 1 - (len - 2.2) / 0.9)
    const passive = Math.max(0, (len - 2.6) / 0.6) * 0.35
    xs.push(len)
    ys.push(clamp(active + passive, 0, 1.25))
  }
  return { xs, ys }
}

export function forceVelocity(load: number): { xs: number[]; ys: number[]; vAt: number } {
  const xs: number[] = []
  const ys: number[] = []
  for (let i = 0; i <= 50; i++) {
    const l = i / 50
    const v = (1 - l) / (1 + l / 0.25) // Hill relation, Vmax normalized
    xs.push(l)
    ys.push(v)
  }
  return { xs, ys, vAt: (1 - load) / (1 + load / 0.25) }
}

/* ---------- endocrine feedback ---------- */
export interface EndoParams {
  setpoint: number
  gain: number // 0.5..3
  disturbance: number // 0..3 (stress input)
}

export function endoSim(p: EndoParams, hours = 24, dt = 0.05) {
  const n = Math.round(hours / dt) + 1
  const h: number[] = []
  let level = p.setpoint * 0.5
  const kSyn = 1.1
  const kClear = 0.5
  for (let i = 0; i < n; i++) {
    const t = i * dt
    const stress = t > 8 && t < 12 ? p.disturbance : 0
    const effectiveSet = p.setpoint + stress * 6
    const fb = level * p.gain
    const d = kSyn * (effectiveSet - fb) - kClear * level * 0.4
    level = Math.max(0, level + d * dt)
    h.push(level)
  }
  return { t: Array.from({ length: n }, (_, i) => +(i * dt).toFixed(2)), h }
}

/* ---------- digestion transit ---------- */
export interface DigParams {
  mealGrams: number
  fiber: number // 0..1
}

export function digestionSim(p: DigParams, hours = 30, dt = 0.1) {
  const n = Math.round(hours / dt) + 1
  const stomach: number[] = []
  const bowel: number[] = []
  const colon: number[] = []
  const out: number[] = []
  let s = p.mealGrams
  let b = 0
  let c = 0
  let o = 0
  const tauS = 1.1 - p.fiber * 0.35 // stomach emptying rate (per h)
  const tauB = 1.8
  const tauC = 0.55 + p.fiber * 0.5 // colon slower with fiber? faster transit actually: fiber speeds transit
  for (let i = 0; i < n; i++) {
    const ds = -(s * tauS) * dt
    const db = -(b * tauB) * dt
    const dc = -(c * tauC) * dt
    s = Math.max(0, s + ds)
    b = Math.max(0, b - ds + db)
    c = Math.max(0, c - db + dc)
    o += -dc
    stomach.push(s)
    bowel.push(b)
    colon.push(c)
    out.push(o)
  }
  return {
    t: Array.from({ length: n }, (_, i) => +(i * dt).toFixed(2)),
    stomach,
    bowel,
    colon,
    out,
  }
}

/* ---------- hemostasis (clot growth + lysis) ---------- */
export interface HemostasisParams {
  platelets: number // 20..450 (×10³/µL) — plug growth scales with it
  injuryMm: number // 0.5..5 — cut width; bigger cut needs more plug
}

/**
 * Simplified kinetics of the three hemostatic waves: the platelet plug
 * (minutes, ADP-driven), the fibrin clot that follows, and the much later
 * plasmin clean-up. Shape follows textbook time courses (plug first,
 * fibrin peaks after, lysis last) — not a patient-specific model.
 */
export function hemostasisSim(p: HemostasisParams, minutes = 30, dt = 0.1) {
  const n = Math.round(minutes / dt) + 1
  const plug: number[] = []
  const fibrin: number[] = []
  const lysis: number[] = []
  const plugMax = Math.min(1, p.platelets / 150) * (2 / (1 + p.injuryMm * 0.35))
  const fibrinMax = 0.75 * (2 / (1 + p.injuryMm * 0.25))
  let pi = 0
  let fi = 0
  let ly = 0
  for (let i = 0; i < n; i++) {
    const t = i * dt
    // plug: fast rise limited by platelet supply
    pi += (plugMax - pi) * Math.min(1, 0.5 * dt)
    // fibrin: needs thrombin generation, slower but reaches higher
    const thrombin = pi > 0.35 ? 1 : 0.15
    fi += (fibrinMax * thrombin - fi) * Math.min(1, 0.22 * dt)
    // lysis: plasmin activation starts once the clot is mature
    const plasmin = t > 10 && fi > 0.6 ? 1 : 0
    ly += ((plasmin ? fibrinMax : 0) - ly) * Math.min(1, 0.08 * dt)
    plug.push(+(pi * 100).toFixed(1))
    fibrin.push(+(fi * 100).toFixed(1))
    lysis.push(+(ly * 100).toFixed(1))
  }
  return {
    t: Array.from({ length: n }, (_, i) => +(i * dt).toFixed(1)),
    plug,
    fibrin,
    lysis,
  }
}

/* ---------- vision optics (thin-lens accommodation) ---------- */
export interface VisionParams {
  objectDistanceCm: number // 10..∞ mapped 10..600
}

/** Diopters the lens must ADD to focus an object at distance d (relaxed = far). */
export function accommodationDemand(dCm: number): number {
  const dM = Math.max(0.01, dCm / 100)
  return 1 / dM // P = 1/f for a far point at that distance
}

/** Focused vs defocused: retinal blur circle grows with diopter mismatch. */
export function visionSim(p: VisionParams) {
  const demand = Math.min(8.5, accommodationDemand(p.objectDistanceCm))
  const amplitude = 4 // typical young-adult accommodation reserve (D)
  const xs: number[] = []
  const needed: number[] = []
  const available: number[] = []
  const blur: number[] = []
  for (let i = 0; i <= 60; i++) {
    const d = 10 + (i / 60) * 590 // 10 cm .. 6 m
    const nd = Math.min(8.5, accommodationDemand(d))
    xs.push(+d.toFixed(0))
    needed.push(+nd.toFixed(2))
    available.push(Math.min(amplitude, demand === 0 ? amplitude : amplitude))
    const shortfall = Math.max(0, nd - amplitude)
    blur.push(+(shortfall * 1.4).toFixed(2))
  }
  return { xs, needed, available, blur, atDemand: demand }
}

/* ---------- hearing (basilar membrane tonotopy) ---------- */
export interface HearingParams {
  freqHz: number // 100..8000
}

/**
 * Envelope of the travelling wave on the basilar membrane for a pure tone:
 * a sharply peaked Gaussian whose position moves logarithmically from the
 * base (stiff, high f) to the apex (floppy, low f). Classic von Békésy shape.
 */
export function basilarEnvelope(p: HearingParams) {
  const fMin = 100
  const fMax = 8000
  // normalized place 0 = base .. 1 = apex; log-frequency mapping
  const placeOf = (f: number) => 1 - Math.log(f / fMin) / Math.log(fMax / fMin)
  const peak = placeOf(Math.min(fMax, Math.max(fMin, p.freqHz)))
  const xs: number[] = []
  const ys: number[] = []
  for (let i = 0; i <= 100; i++) {
    const x = i / 100
    xs.push(+x.toFixed(3))
    ys.push(+Math.exp(-Math.pow((x - peak) / 0.085, 2)).toFixed(3))
  }
  return { xs, ys, peak }
}

export function hearingSim(p: HearingParams) {
  const main = basilarEnvelope(p)
  const ref = basilarEnvelope({ freqHz: p.freqHz > 1000 ? 250 : 4000 })
  return { ...main, refYs: ref.ys }
}

/* ---------- ovarian cycle (28-day hormones) ---------- */
export interface CycleParams {
  cycleDays: number // 21..35
}

/**
 * Textbook-shaped hormone profiles over one cycle (FSH, LH, estradiol,
 * progesterone), each normalized to its own scale: gentle FSH rise in the
 * follicular phase, the mid-cycle LH spike, the estradiol peak just before
 * it, and the luteal progesterone plateau. Luteal length is fixed at ~14
 * days, so cycle length varies through the follicular phase — the same
 * rule clinicians use to predict ovulation day.
 */
export function ovarianSim(p: CycleParams) {
  const n = p.cycleDays
  const t: number[] = []
  const fsh: number[] = []
  const lh: number[] = []
  const e2: number[] = []
  const p4: number[] = []
  const ovDay = n - 14
  for (let d = 1; d <= n; d++) {
    t.push(d)
    // FSH: early rise recruiting follicles, small mid-cycle blip, luteal low
    const fshBase = d < ovDay ? 4 + 6 * Math.exp(-Math.pow((d - 3) / 4, 2)) : 3
    const fshBlip = 5 * Math.exp(-Math.pow((d - (ovDay - 0.5)) / 1.2, 2))
    fsh.push(+(fshBase + fshBlip).toFixed(2))
    // LH: low until the switch, then the surge
    const lhBase = d < ovDay - 2 ? 4 : d > ovDay + 1 ? 3 : 5
    const surge = 38 * Math.exp(-Math.pow((d - ovDay) / 0.9, 2))
    lh.push(+(lhBase + surge).toFixed(2))
    // estradiol: follicular rise, peak just before the surge, secondary luteal bump
    const e2Foll = d <= ovDay ? 40 + 190 * Math.exp(-Math.pow((d - (ovDay - 1.5)) / 3.4, 2)) : 0
    const e2Lut = d > ovDay ? 90 * Math.exp(-Math.pow((d - (ovDay + 7)) / 5, 2)) : 0
    e2.push(+(e2Foll + e2Lut).toFixed(1))
    // progesterone: zero until luteinization, plateau ~day ov+7, collapse -> menses
    const p4Lut = d > ovDay ? 160 * Math.exp(-Math.pow((d - (ovDay + 7)) / 4.6, 2)) : 0
    p4.push(+p4Lut.toFixed(1))
  }
  return { t, fsh, lh, e2, p4, ovDay }
}

/* ---------- chemoreception (sensory adaptation) ---------- */
export interface ChemoParams {
  stimulusMin: number // 0..5 minutes since onset
}

/**
 * Adaptation decay of smell and taste receptor firing under a constant
 * stimulus: olfactory receptors halve within ~1 s (k ≈ 0.7/s), gustatory
 * receptors fade over minutes (k ≈ 0.03/s). Classic exponential decay.
 */
export function chemoreceptionSim(p: ChemoParams, minutes = 5, dt = 0.02) {
  const n = Math.round(minutes / dt) + 1
  const kSmell = 0.7 / 60 // per minute (≈ 0.7/s)
  const kTaste = 0.03 // per minute
  const t: number[] = []
  const smell: number[] = []
  const taste: number[] = []
  for (let i = 0; i < n; i++) {
    const m = i * dt
    t.push(+m.toFixed(2))
    smell.push(+(100 * Math.exp(-kSmell * m)).toFixed(1))
    taste.push(+(100 * Math.exp(-kTaste * m)).toFixed(1))
  }
  const atMin = 100 * Math.exp(-kSmell * p.stimulusMin)
  const atMinTaste = 100 * Math.exp(-kTaste * p.stimulusMin)
  return { t, smell, taste, atSmell: atMin, atTaste: atMinTaste }
}

/* ---------- systemic circulation: the vascular pressure ladder ---------- */
export interface CirculationParams {
  /** systemic vascular resistance multiplier (0.4–2.5, 1 = normal) */
  svr: number
  /** cardiac output, L/min */
  co: number
}

/**
 * Mean pressure along the vascular tree: aorta → large arteries →
 * arterioles → capillaries → venules → veins → right atrium. The steepest
 * drop lives in the arterioles ("the resistance vessels") and deepens as
 * SVR rises — that single fact explains most of circulatory physiology.
 */
export function vascularLadder(p: CirculationParams): { labels: string[]; mean: number[]; map: number } {
  // arteriolar tone steepens the mid-ladder drop; CO supports aortic pressure
  const arteriolarDrop = 52 * p.svr // aorta→capillary drop
  const aortic = clamp(70 + (p.co - 5) * 6 + (p.svr - 1) * 12, 40, 150)
  const mean = [
    aortic,
    aortic * 0.96,
    Math.max(18, aortic - arteriolarDrop * 0.85),
    Math.max(12, aortic - arteriolarDrop),
    Math.max(6, (aortic - arteriolarDrop) * 0.45),
    Math.max(3.5, (aortic - arteriolarDrop) * 0.28),
    Math.max(0.5, (aortic - arteriolarDrop) * 0.1),
  ]
  const labels = ['Aorta', 'Arteries', 'Arterioles', 'Capillaries', 'Venules', 'Veins', 'R. atrium']
  return { labels, mean: mean.map((m) => Math.round(m)), map: Math.round(aortic) }
}

/* ---------- nephron transport: filtered load remaining ---------- */
export interface NephronParams {
  /** GFR multiplier (0.4–1.8, 1 ≈ 125 mL/min) */
  gfr: number
  /** aldosterone tone (0–2, 1 = normal Na+ reabsorption in DCT/CD) */
  aldosterone: number
  /** ADH tone (0–2, 1 = normal water reabsorption in CD) */
  adh: number
}

/**
 * Percentage of the filtered sodium and water still inside the tubule at
 * each nephron station. PCT reclaims ~65 % regardless of volume status,
 * the loop another ~25 %, and the DCT/collecting duct does the fine
 * tuning that aldosterone (Na+) and ADH (water) control.
 */
export function nephronLoad(p: NephronParams) {
  const seg = ['Bowman', 'PCT', 'Loop', 'DCT', 'Collecting duct', 'Urine']
  const pctNa = [100, 35, 10, Math.max(0.3, 6 - p.aldosterone * 2), Math.max(0.1, 3 - p.aldosterone * 1.4), Math.max(0.05, 1.5 - p.aldosterone * 0.7)]
  const pctH2o = [100, 35, 12, Math.max(2, 8 - p.aldosterone), Math.max(0.6, 6 - p.adh * 2.6), Math.max(0.3, 2.4 - p.adh)]
  // urine flow scales with what escapes reabsorption × GFR
  const urineMlMin = +(pctH2o[5]! * 0.01 * 125 * p.gfr).toFixed(2)
  return { seg, na: pctNa.map((v) => +v.toFixed(1)), h2o: pctH2o.map((v) => +v.toFixed(1)), urineMlMin }
}

/* ---------- immune response: pathogen vs antibody over days ---------- */
export interface ImmuneParams {
  /** inoculum size multiplier (0.2–3, 1 = moderate exposure) */
  dose: number
  /** innate clearance rate multiplier (0.3–2) */
  innate: number
  /** adaptive response latency in days (2–10) */
  latency: number
}

/**
 * Pathogen load (arbitrary units) and antibody titer over three weeks.
 * Innate mechanisms hold the line early; the adaptive clonal expansion
 * kicks in after `latency` days, switches on exponential pathogen kill,
 * and leaves behind elevated antibody plus memory (the second-exposure
 * advantage — compare with the ghost baseline run).
 */
export function immuneSim(p: ImmuneParams, days = 21, dt = 0.05) {
  const n = Math.round(days / dt) + 1
  const t: number[] = []
  const pathogen: number[] = []
  const antibody: number[] = []
  let path = 100 * p.dose
  let ab = 2
  for (let i = 0; i < n; i++) {
    const d = i * dt
    const innateKill = 0.06 * p.innate * path
    const growth = 0.16 * path * (1 - path / (900 * p.dose))
    // adaptive branch: clonal expansion after latency, sigmoid ramp
    const adaptiveOn = 1 / (1 + Math.exp(-(d - p.latency) * 1.6))
    const abProduction = 0.05 + 1.15 * adaptiveOn
    const adaptiveKill = 0.09 * ab * path * adaptiveOn
    path += (growth - innateKill - adaptiveKill) * dt
    path = Math.max(0, path)
    ab += (abProduction - 0.045 * ab) * dt
    t.push(+d.toFixed(2))
    pathogen.push(Math.round(path))
    antibody.push(+ab.toFixed(1))
  }
  const peak = Math.max(...pathogen)
  const peakDay = t[pathogen.indexOf(peak)] ?? 0
  const clearedDay = t.find((d, i) => d > p.latency && pathogen[i]! < 1) ?? days
  return { t, pathogen, antibody, peak: Math.round(peak), peakDay: +peakDay.toFixed(1), clearedDay: +clearedDay.toFixed(1) }
}

/* ---------- thermoregulation: heat balance and core temperature ---------- */
export interface ThermoParams {
  /** metabolic heat production multiplier (0.6–2.5, 1 = resting ~100 W) */
  metabolic: number
  /** ambient temperature, °C (5–45) */
  envTemp: number
  /** sweating capacity multiplier (0.2–2, 1 = normal) */
  sweat: number
}

/**
 * Core temperature over 90 minutes of exposure. Production = metabolism +
 * shivering (kicks in below ~36 °C); loss = radiation/conduction driven by
 * the core→ambient gradient plus evaporative sweating (which loses power
 * when sweat is low). The body defends ≈ 37 °C — watch how far each
 * disturbance pushes the defended value.
 */
export function thermoSim(p: ThermoParams, minutes = 90, dt = 0.25) {
  const n = Math.round(minutes / dt) + 1
  const t: number[] = []
  const core: number[] = []
  const prod: number[] = []
  const loss: number[] = []
  let temp = 37
  for (let i = 0; i < n; i++) {
    const m = i * dt
    // metabolic heat (W): resting ~100 W; exercise multiplies it
    const metW = 100 * p.metabolic
    // shivering adds heat when core falls below 36.5
    const shiver = Math.max(0, (36.5 - temp) * 90)
    // radiation/conduction ~ proportional to core-ambient gradient
    const gradLoss = Math.max(0, (temp - p.envTemp) * 5.6)
    // sweating: evaporative cooling ramps steeply above 37 °C
    const sweatLoss = Math.max(0, (temp - 36.9) * 240 * p.sweat)
    const production = metW + shiver
    const total = gradLoss + sweatLoss
    // thermal capacity of a 70 kg body ≈ 245 kJ/°C → °C per W·min
    temp += ((production - total) * dt * 60) / 245000
    temp = Math.max(30, Math.min(43, temp))
    t.push(+m.toFixed(1))
    core.push(+temp.toFixed(2))
    prod.push(Math.round(production))
    loss.push(Math.round(total))
  }
  return { t, core, prod, loss, final: +temp.toFixed(1), stable: Math.abs(temp - core[Math.round(n / 3)]!) < 0.15 }
}

/* ---------- calcium homeostasis: PTH/vitamin-D servo loop ---------- */
export interface CalciumParams {
  /** dietary calcium intake multiplier (0.3–2.5, 1 = normal) */
  intake: number
  /** PTH gain multiplier (0–2, 1 = normal response) */
  pth: number
  /** vitamin D activation multiplier (0–2, 1 = normal absorption) */
  vitD: number
}

/**
 * Plasma [Ca²⁺] over 12 hours after a disturbance at t = 2 h (e.g. a
 * calcium-poor meal or an infusion). The PTH servo reacts within minutes
 * (bone resorption + renal reabsorption), the vitamin-D arm restores gut
 * absorption over hours. Normal 8.5–10.5 mg/dL — the flatness of the
 * trace *is* the lesson.
 */
export function calciumSim(p: CalciumParams, hours = 12, dt = 0.02) {
  const n = Math.round(hours / dt) + 1
  const t: number[] = []
  const ca: number[] = []
  const pth: number[] = []
  let c = 9.4
  for (let i = 0; i < n; i++) {
    const h = i * dt
    // disturbance: sudden drop in gut uptake between t = 2–3 h when intake is low
    const dip = h > 2 && h < 3 ? -(1.2 * (1.6 - Math.min(1.6, p.intake * p.vitD))) : 0
    const pthLevel = p.pth * clamp((9.4 - c) * 3.2 + 1, 0, 2.6) // mg/dL error → PTH
    // PTH: fast bone resorption + renal retention; vitD: gut absorption
    const restore = pthLevel * 0.55 + 0.5 * p.vitD * p.intake * 0.25
    const drift = dip + (restore - 1.1) * 0.06
    c += drift * dt
    c = Math.max(5.5, Math.min(13.5, c))
    t.push(+h.toFixed(2))
    ca.push(+c.toFixed(2))
    pth.push(+pthLevel.toFixed(2))
  }
  const min = Math.min(...ca)
  const max = Math.max(...ca)
  return { t, ca, pth, min: +min.toFixed(1), max: +max.toFixed(1), inRange: min >= 8.5 && max <= 10.5 }
}

/* ============================================================
 * New lab engines — acid-base, autonomic, synaptic, gas exchange
 * ============================================================ */

export interface AcidBaseParams {
  hco3: number
  pco2: number
}

/** Henderson–Hasselbalch pH from bicarbonate and carbon dioxide tension. */
export function acidBasePh(p: AcidBaseParams): number {
  return 6.1 + Math.log10(p.hco3 / (0.03 * p.pco2))
}

/** Classify the four primary disorders (+ compensation sanity) from the panel. */
export function acidBaseClassify(p: AcidBaseParams): { label: string; ph: number; compensated: boolean } {
  const ph = acidBasePh(p)
  const met = p.hco3 < 22 ? 'met-acid' : p.hco3 > 26 ? 'met-alk' : 'met-norm'
  const resp = p.pco2 > 45 ? 'resp-acid' : p.pco2 < 35 ? 'resp-alk' : 'resp-norm'
  let label = 'normal'
  if (met === 'met-acid' && resp === 'resp-norm') label = 'metabolic acidosis'
  else if (met === 'met-alk' && resp === 'resp-norm') label = 'metabolic alkalosis'
  else if (resp === 'resp-acid' && met === 'met-norm') label = 'respiratory acidosis'
  else if (resp === 'resp-alk' && met === 'met-norm') label = 'respiratory alkalosis'
  else if (met === 'met-acid' && resp === 'resp-acid') label = 'mixed acidosis'
  else if (met === 'met-alk' && resp === 'resp-alk') label = 'mixed alkalosis'
  else if (met === 'met-acid' && resp === 'resp-alk') label = 'metabolic acidosis with respiratory compensation'
  else if (met === 'met-alk' && resp === 'resp-acid') label = 'metabolic alkalosis with respiratory compensation'
  // a "normal" pH with one clearly deranged component = compensation at work
  const compensated = ph >= 7.35 && ph <= 7.45 && (met !== 'met-norm' || resp !== 'resp-norm')
  return { label, ph, compensated }
}

/** The Davenport map: pH vs [HCO3-] iso-PCO2 lines + the operating point. */
export function acidBaseMap(p: AcidBaseParams): {
  hco3Axis: number[]
  phAtCurrent: number[]
  phAt20: number[]
  phAt60: number[]
  point: { hco3: number; ph: number }
  normal: [number, number, number, number]
} {
  const hco3Axis: number[] = []
  const phAtCurrent: number[] = []
  const phAt20: number[] = []
  const phAt60: number[] = []
  for (let h = 8; h <= 44; h += 1) {
    hco3Axis.push(h)
    phAtCurrent.push(+(6.1 + Math.log10(h / (0.03 * p.pco2))).toFixed(3))
    phAt20.push(+(6.1 + Math.log10(h / (0.03 * 20))).toFixed(3))
    phAt60.push(+(6.1 + Math.log10(h / (0.03 * 60))).toFixed(3))
  }
  return {
    hco3Axis,
    phAtCurrent,
    phAt20,
    phAt60,
    point: { hco3: p.hco3, ph: +acidBasePh(p).toFixed(3) },
    normal: [22, 26, 7.35, 7.45],
  }
}

export interface AutonomicParams {
  sympTone: number
  paraTone: number
  reflexGain: number
}

/** Autonomic steady states: HR, MAP and pupil from the two tone sliders. */
export function autonomicState(p: AutonomicParams) {
  const hr = 100 + 0.55 * p.sympTone - 0.62 * p.paraTone
  const map = 90 + (p.sympTone - p.paraTone) * 0.32
  const pupil = 2 + 6 * (p.sympTone / 100)
  return { hr: +hr.toFixed(1), map: +map.toFixed(1), pupil: +pupil.toFixed(1) }
}

/**
 * Baroreflex step response: at t = 3 s the patient stands up (MAP suddenly
 * drops ~18 mmHg); the reflex (gain = reflexGain) restores pressure with a
 * damped, first-order trajectory. Low gain → slow, oscillatory recovery —
 * exactly the orthostatic story.
 */
export function baroreflexSim(p: AutonomicParams, seconds = 14, dt = 0.05) {
  const n = Math.round(seconds / dt) + 1
  const t: number[] = []
  const map: number[] = []
  const hr: number[] = []
  const base = autonomicState(p)
  let v = base.map
  let w = 0
  for (let i = 0; i < n; i++) {
    const s = i * dt
    // the orthostatic dip: a step at t = 3 held for the rest of the run
    const dip = s >= 3 ? -18 : 0
    // reflex drives MAP back toward the (dipped) target with the given gain
    const target = base.map + dip
    const k = 0.25 + p.reflexGain * 0.55
    const err = target - v
    const acc = err * k - w * (0.55 + p.reflexGain * 0.12)
    w += acc * dt
    v += w * dt
    v = Math.max(30, Math.min(190, v))
    const hrNow = base.hr + (base.map - v) * (0.6 + p.reflexGain * 0.12)
    t.push(+s.toFixed(2))
    map.push(+v.toFixed(1))
    hr.push(+hrNow.toFixed(1))
  }
  return { t, map, hr, base, min: Math.min(...map) }
}

export interface SynapseParams {
  caInflux: number
  vesiclePool: number
  receptorDensity: number
  achE: number
}

/** Quantal content: release scales with roughly the 4th power of Ca²⁺ entry. */
export function quantalContent(p: SynapseParams): number {
  return p.vesiclePool * Math.pow(p.caInflux / 100, 4)
}

/** End-plate potential amplitude in mV for the current release + receptors. */
export function eppAmplitude(p: SynapseParams): number {
  return 0.4 * quantalContent(p) * (p.receptorDensity / 100)
}

/** Clearance half-time of transmitter from the cleft, in ms. */
export function clearanceHalfMs(p: SynapseParams): number {
  return 1200 / p.achE
}

/**
 * A train of three stimuli (t = 5, 25, 45 ms): each releases one EPP-sized
 * quantum of current; decay follows the enzymatic clearance half-time. With
 * slow clearance (AChE inhibited) the traces summate toward threshold —
 * the physiology behind nerve agent toxicity and pyridostigmine therapy.
 */
export function synapseTrain(p: SynapseParams, ms = 70, dt = 0.25) {
  const n = Math.round(ms / dt) + 1
  const t: number[] = []
  const epsp: number[] = []
  const amp = eppAmplitude(p)
  const half = clearanceHalfMs(p)
  let v = 0
  for (let i = 0; i < n; i++) {
    const s = i * dt
    if (s === 5 || s === 25 || s === 45) v += amp
    // exponential decay at the clearance rate
    v *= Math.pow(0.5, dt / half)
    t.push(+s.toFixed(2))
    epsp.push(+v.toFixed(3))
  }
  // release dose-response: EPP vs calcium influx (the steep power law)
  const caAxis: number[] = []
  const release: number[] = []
  for (let ca = 10; ca <= 100; ca += 5) {
    caAxis.push(ca)
    release.push(+eppAmplitude({ ...p, caInflux: ca }).toFixed(2))
  }
  return { t, epsp, caAxis, release, peak: +Math.max(...epsp).toFixed(2), amp: +amp.toFixed(2) }
}

export interface GasExchangeParams {
  fio2: number
  va: number
  hb: number
  p50: number
}

/** Alveolar gas equation: PAO2 from inspired fraction and ventilation. */
export function alveolarPo2(p: GasExchangeParams): number {
  return (p.fio2 / 100) * (760 - 47) - (40 * 4.8) / p.va / 0.8
}

/** Hemoglobin saturation at a given PO2 via the Hill equation (n ≈ 2.7). */
export function saturationAt(po2: number, p50: number): number {
  return 100 / (1 + Math.pow(p50 / (0.9 * Math.max(po2, 0.01)), 2.7))
}

/** Arterial oxygen content (mL/dL): bound to Hb + dissolved fraction. */
export function oxygenContent(p: GasExchangeParams): number {
  const pao2 = alveolarPo2(p)
  const sat = saturationAt(pao2, p.p50)
  return 1.34 * p.hb * (sat / 100) + 0.003 * pao2
}

/**
 * The O2–Hb dissociation family: saturation curves at the current P50 and
 * at the normal P50 (ghost), plus the operating point and tissue-unloading
 * marks — the sigmoid plateau and steep shoulder made visible.
 */
export function dissociationCurves(p: GasExchangeParams) {
  const po2Axis: number[] = []
  const satCurrent: number[] = []
  const satNormal: number[] = []
  for (let po2 = 0; po2 <= 110; po2 += 2) {
    po2Axis.push(po2)
    satCurrent.push(+saturationAt(po2, p.p50).toFixed(1))
    satNormal.push(+saturationAt(po2, 27).toFixed(1))
  }
  const pao2 = alveolarPo2(p)
  return {
    po2Axis,
    satCurrent,
    satNormal,
    point: { po2: +pao2.toFixed(1), sat: +saturationAt(pao2, p.p50).toFixed(1) },
    cao2: +oxygenContent(p).toFixed(1),
  }
}
