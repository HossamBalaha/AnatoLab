/**
 * Mammalian vs squid action potentials — two classic membrane models on one
 * bench. This closes the app's known "squid-axon-only action potential model"
 * gap (known issue #7): the action-potential lab previously modelled the
 * squid giant axon alone, while every human neuron fires the faster, narrower
 * mammalian spike.
 *
 *  - MammalianAp: the Wang–Buzsáki (1996) fast-spiking cortical interneuron —
 *    published coefficients (gNa 35, gK 9, gL 0.1 mS/cm²; ENa 55, EK −90,
 *    EL −65 mV; C 1 µF/cm²) with the published rate functions (the K
 *    activation is hyperpolarized-shifted ~21 mV vs the squid axon — the
 *    fast-spiking signature). The published kinetics are 23 °C; the gates
 *    run at body temperature via the Q10 = 2 correction,
 *    φ = 2^((37−23)/10) ≈ 2.64 (the paper's own φ = 5 sits at 35 °C — the
 *    Q10 route is the honest, conservative correction, and it is the one
 *    applied here).
 *  - SquidAp: the classic Hodgkin–Huxley squid giant axon at 6.3 °C
 *    (gNa 120, gK 36, gL 0.3 mS/cm²; ENa 50, EK −77, EL −54.4 mV, C 1).
 *
 * Both integrate with fixed-step RK4 (dt = 0.01 ms) so the narrowest
 * mammalian upstroke (~0.3 ms) is resolved by ~30 steps. Pure functions,
 * no DOM — unit-testable and chart-consumable.
 */

export const DT_MS = 0.01

/** The gating-rate temperature factor: Q10 = 2 from the published 23 °C
 *  kinetics up to mammalian body temperature. */
export const MAMMALIAN_PHI = Math.pow(2, (37 - 23) / 10)

/** WB96 conductances (mS/cm²) and reversal potentials (mV). */
const G_NA = 35
const G_K = 9
const G_L = 0.1
const E_NA = 55
const E_K = -90
const E_L = -65

/** Squid HH conductances and reversals. */
const S_NA = 120
const S_K = 36
const S_L = 0.3
const S_ENA = 50
const s_EK = -77
const S_EL = -54.4

/* ——— Wang–Buzsáki 1996 rate functions (mV, 23 °C kinetics) ——— */

function wbAlphaM(v: number): number {
  return (-0.1 * (v + 35)) / (Math.exp(-0.1 * (v + 35)) - 1)
}

function wbBetaM(v: number): number {
  return 4 * Math.exp(-(v + 60) / 18)
}

function wbMinf(v: number): number {
  const a = wbAlphaM(v)
  return a / (a + wbBetaM(v))
}

function wbAlphaH(v: number): number {
  return 0.07 * Math.exp(-(v + 58) / 20)
}

function wbBetaH(v: number): number {
  return 1 / (Math.exp(-0.1 * (v + 28)) + 1)
}

function wbHinf(v: number): number {
  return wbAlphaH(v) / (wbAlphaH(v) + wbBetaH(v))
}

function wbTauH(v: number): number {
  return 1 / (wbAlphaH(v) + wbBetaH(v))
}

function wbAlphaN(v: number): number {
  // the exp carries the classic-HH 0.1 scale (the 0.01 scale in the
  // numerator is what makes this the hyperpolarized-shifted K activation)
  return (-0.01 * (v + 34)) / (Math.exp(-0.1 * (v + 34)) - 1)
}

function wbBetaN(v: number): number {
  return 0.125 * Math.exp(-(v + 44) / 80)
}

function wbNinf(v: number): number {
  return wbAlphaN(v) / (wbAlphaN(v) + wbBetaN(v))
}

function wbTauN(v: number): number {
  return 1 / (wbAlphaN(v) + wbBetaN(v))
}

/** The WB96 dV/dt (mV/ms): Na activation is instantaneous (m = m∞). */
function wbDv(v: number, h: number, n: number, i: number): number {
  const ina = G_NA * wbMinf(v) ** 3 * h * (v - E_NA)
  const ik = G_K * n ** 4 * (v - E_K)
  const il = G_L * (v - E_L)
  return i - ina - ik - il
}

/* ——— classic squid Hodgkin–Huxley rates (mV, 6.3 °C) ——— */

function hhAlphaN(v: number): number {
  return (0.01 * (v + 55)) / (1 - Math.exp(-(v + 55) / 10))
}

function hhBetaN(v: number): number {
  return 0.125 * Math.exp(-(v + 65) / 80)
}

function hhAlphaM(v: number): number {
  return (0.1 * (v + 40)) / (1 - Math.exp(-(v + 40) / 10))
}

function hhBetaM(v: number): number {
  return 4 * Math.exp(-(v + 65) / 18)
}

function hhAlphaH(v: number): number {
  return 0.07 * Math.exp(-(v + 65) / 20)
}

function hhBetaH(v: number): number {
  return 1 / (Math.exp(-(v + 35) / 10) + 1)
}

function hhDv(v: number, m: number, h: number, n: number, i: number): number {
  const ina = S_NA * m ** 3 * h * (v - S_ENA)
  const ik = S_K * n ** 4 * (v - s_EK)
  const il = S_L * (v - S_EL)
  return i - ina - ik - il
}

/** The injected-current profile both models share: a square pulse delivered
 *  between 5 and 6 ms — a single, cleanly isolated spike. */
function pulseCurrent(t: number, stim: number): number {
  return t >= 5 && t < 6 ? stim : 0
}

/** One full WB96 derivative — the RK4 driver calls it at the four nodes. */
function wbDeriv(v: number, h: number, n: number, i: number): { dv: number; dh: number; dn: number } {
  return {
    dv: wbDv(v, h, n, i),
    dh: (wbHinf(v) - h) / wbTauH(v),
    dn: (wbNinf(v) - n) / wbTauN(v),
  }
}

/** One full squid HH derivative. */
function hhDeriv(v: number, m: number, h: number, n: number, i: number): { dv: number; dm: number; dh: number; dn: number } {
  return {
    dv: hhDv(v, m, h, n, i),
    dm: hhAlphaM(v) * (1 - m) - hhBetaM(v) * m,
    dh: hhAlphaH(v) * (1 - h) - hhBetaH(v) * h,
    dn: hhAlphaN(v) * (1 - n) - hhBetaN(v) * n,
  }
}

/**
 * One mammalian fast-spiking action potential (Wang–Buzsáki 1996 at 37 °C):
 * a square current pulse of `stim` µA/cm² between 5–6 ms, integrated with
 * fixed-step RK4 for `steps` steps of 0.01 ms (default 10000 → 100 ms).
 */
export function MammalianAp(stim: number, steps = 10000): { t: number[]; vm: number[] } {
  const dt = DT_MS
  // rest state: v = −65 with h, n at their exact −65 steady states
  let v = -65
  let h = wbHinf(-65)
  let n = wbNinf(-65)
  const t: number[] = []
  const vm: number[] = []
  for (let i = 0; i < steps; i++) {
    const time = i * dt
    t.push(+(time.toFixed(4)))
    vm.push(v)
    const iApp = pulseCurrent(time, stim)
    // RK4 over (v, h, n) — the temperature factor runs the two gates faster
    const k1 = wbDeriv(v, h, n, iApp)
    const k2 = wbDeriv(v + (k1.dv * dt) / 2, h + (k1.dh * dt * MAMMALIAN_PHI) / 2, n + (k1.dn * dt * MAMMALIAN_PHI) / 2, iApp)
    const k3 = wbDeriv(v + (k2.dv * dt) / 2, h + (k2.dh * dt * MAMMALIAN_PHI) / 2, n + (k2.dn * dt * MAMMALIAN_PHI) / 2, iApp)
    const k4 = wbDeriv(v + k3.dv * dt, h + k3.dh * dt * MAMMALIAN_PHI, n + k3.dn * dt * MAMMALIAN_PHI, iApp)
    v += (dt / 6) * (k1.dv + 2 * k2.dv + 2 * k3.dv + k4.dv)
    h += ((dt * MAMMALIAN_PHI) / 6) * (k1.dh + 2 * k2.dh + 2 * k3.dh + k4.dh)
    n += ((dt * MAMMALIAN_PHI) / 6) * (k1.dn + 2 * k2.dn + 2 * k3.dn + k4.dn)
  }
  return { t, vm }
}

/**
 * One squid giant-axon action potential (classic Hodgkin–Huxley at 6.3 °C):
 * a square pulse of `stim` µA/cm² between 5–6 ms, RK4 at 0.01 ms.
 */
export function SquidAp(stim: number, steps = 10000): { t: number[]; vm: number[] } {
  const dt = DT_MS
  let v = -65
  let m = hhAlphaM(-65) / (hhAlphaM(-65) + hhBetaM(-65))
  let h = hhAlphaH(-65) / (hhAlphaH(-65) + hhBetaH(-65))
  let n = hhAlphaN(-65) / (hhAlphaN(-65) + hhBetaN(-65))
  const t: number[] = []
  const vm: number[] = []
  for (let i = 0; i < steps; i++) {
    const time = i * dt
    t.push(+(time.toFixed(4)))
    vm.push(v)
    const iApp = pulseCurrent(time, stim)
    const k1 = hhDeriv(v, m, h, n, iApp)
    const k2 = hhDeriv(v + (k1.dv * dt) / 2, m + (k1.dm * dt) / 2, h + (k1.dh * dt) / 2, n + (k1.dn * dt) / 2, iApp)
    const k3 = hhDeriv(v + (k2.dv * dt) / 2, m + (k2.dm * dt) / 2, h + (k2.dh * dt) / 2, n + (k2.dn * dt) / 2, iApp)
    const k4 = hhDeriv(v + k3.dv * dt, m + k3.dm * dt, h + k3.dh * dt, n + k3.dn * dt, iApp)
    v += (dt / 6) * (k1.dv + 2 * k2.dv + 2 * k3.dv + k4.dv)
    m += (dt / 6) * (k1.dm + 2 * k2.dm + 2 * k3.dm + k4.dm)
    h += (dt / 6) * (k1.dh + 2 * k2.dh + 2 * k3.dh + k4.dh)
    n += (dt / 6) * (k1.dn + 2 * k2.dn + 2 * k3.dn + k4.dn)
  }
  return { t, vm }
}

/**
 * Spike metrics from a Vm trace: peak potential, duration measured across
 * the 0 mV crossings (the narrow, honest "spike width" the species
 * comparison turns on) and the maximum upstroke rate.
 */
export function ApMetrics(t: number[], vm: number[]): { peakMv: number; durationMs: number; maxRiseRateMvMs: number } {
  let peak = -Infinity
  let rise = 0
  let upAt: number | null = null
  let durationMs = 0
  for (let i = 0; i < vm.length; i++) {
    if (vm[i]! > peak) peak = vm[i]!
    if (i > 0) {
      const rate = (vm[i]! - vm[i - 1]!) / Math.max(1e-9, t[i]! - t[i - 1]!)
      if (rate > rise) rise = rate
    }
    // the 0 mV crossing window: opens on the first upstroke crossing,
    // closes on the first repolarization crossing after it
    if (upAt == null && i > 0 && vm[i - 1]! < 0 && vm[i]! >= 0) upAt = t[i]!
    else if (upAt != null && vm[i - 1]! >= 0 && vm[i]! < 0) {
      durationMs = t[i]! - upAt
      upAt = null
    }
  }
  return { peakMv: +peak.toFixed(2), durationMs: +durationMs.toFixed(3), maxRiseRateMvMs: +rise.toFixed(1) }
}
