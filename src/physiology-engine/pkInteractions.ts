/**
 * pkInteractions — the drug–drug interaction extension of the one-compartment
 * (+ optional tissue compartment) ADME model bodyOverlays.PkModel runs.
 *
 * Two classic hepatic-enzyme mechanisms, both standard textbook pharmacology:
 *  - competitive inhibition: a co-administered inhibitor occupying the
 *    metabolizing enzyme slows elimination by the factor 1 / (1 + [I]/Ki)
 *    (the Michaelis–Menten competitive term — at [I] = Ki the elimination
 *    rate halves, so exposure roughly doubles);
 *  - enzyme induction: chronic inducer exposure raises the enzyme's
 *    expression, scaling the elimination rate linearly (× inducerFactor).
 *
 * Both mechanisms act ONLY on the elimination constant ke — absorption
 * (ka) and the compartment exchanges (k12/k21) are untouched, which is the
 * honest first-order teaching model. Mass balance stays exact through the
 * same RK4 scheme PkModel uses: gut + plasma + tissue + eliminated = dose
 * at every step, and the plasma AUC integrates the CONCENTRATION (amount /
 * volume of distribution) so Cmax/Tmax/AUC read in real units.
 */

/** The full interaction-model parameter set (mirrors the ans-pharmacology
 *  bench: dose and keBase come from that lab's own sliders). */
export interface PkInteractionParams {
  /** oral dose, mg-equivalent */
  dose: number
  /** first-order absorption rate, 1/h */
  ka: number
  /** UNINHIBITED elimination rate, 1/h (the off-interaction baseline) */
  keBase: number
  /** plasma → tissue exchange, 1/h */
  k12: number
  /** tissue → plasma exchange, 1/h */
  k21: number
  /** competitive inhibition constant Ki, µM — 0 means no inhibitor chosen */
  inhibitorKi: number
  /** inhibitor concentration at the enzyme [I], µM — 0 means none present */
  inhibitorConc: number
  /** hepatic enzyme induction factor, × (1 = no induction) */
  inducerFactor: number
  /** apparent volume of distribution, L (plasma amount → concentration) */
  vd: number
}

/** The interaction state at time t: the four mass-balance compartments plus
 *  the exposure readouts the UI graphs as chips. */
export interface PkInteractionState {
  /** gut residue, mg */
  gut: number
  /** plasma amount, mg */
  plasma: number
  /** tissue compartment amount, mg */
  tissue: number
  /** cumulatively eliminated amount, mg */
  eliminated: number
  /** plasma CONCENTRATION at t, mg/L (amount / vd) */
  concentration: number
  /** peak plasma concentration over 0..t, mg/L */
  cMax: number
  /** time of the peak concentration, h */
  cMaxT: number
  /** concentration-time area under the curve 0..t, mg·h/L */
  auc: number
}

/** The effective elimination rate under both interaction mechanisms.
 *
 * Competitive inhibition applies the Michaelis–Menten term 1/(1 + [I]/Ki):
 * at [I] = Ki the elimination rate honestly HALVES (exposure doubles). A
 * missing inhibitor (Ki ≤ 0 or [I] ≤ 0) means the factor is exactly 1 —
 * the bench defaults carry no interaction at all. Induction scales linearly
 * and is floored at zero (a nonsensical negative induction cannot speed
 * elimination backwards). */
export function EffectiveKe(p: {
  keBase: number
  inhibitorKi: number
  inhibitorConc: number
  inducerFactor: number
}): number {
  const inhibited = p.inhibitorKi > 0 && p.inhibitorConc > 0
  const inhibitionFactor = inhibited ? 1 / (1 + p.inhibitorConc / p.inhibitorKi) : 1
  const inductionFactor = Math.max(0, p.inducerFactor)
  return p.keBase * inhibitionFactor * inductionFactor
}

/** The interaction state at time t — the SAME RK4 integrator bodyOverlays
 *  PkModel runs (dt 0.01 h, gut → plasma → tissue ↔, elimination sink, exact
 *  mass balance), extended with the concentration integrals:
 *  the plasma concentration c = plasma/vd drives the AUC (dc_auc = c) and
 *  the running Cmax/Tmax pair. Returns rounded readouts like PkModel. */
export function PkInteractionState(p: PkInteractionParams, t: number): PkInteractionState {
  const ke = EffectiveKe(p)
  const dt = 0.01
  let gut = p.dose
  let plas = 0
  let tis = 0
  let elim = 0
  let auc = 0
  let cMax = 0
  let cMaxT = 0
  const vd = p.vd > 0 ? p.vd : 1
  const steps = Math.max(0, Math.round(t / dt))
  const deriv = (g: number, c: number, s: number) => ({
    dg: -p.ka * g,
    dc: p.ka * g - ke * c - p.k12 * c + p.k21 * s,
    ds: p.k12 * c - p.k21 * s,
    de: ke * c,
    da: c / vd,
  })
  for (let i = 0; i < steps; i++) {
    const a = deriv(gut, plas, tis)
    const b = deriv(gut + (a.dg * dt) / 2, plas + (a.dc * dt) / 2, tis + (a.ds * dt) / 2)
    const c = deriv(gut + (b.dg * dt) / 2, plas + (b.dc * dt) / 2, tis + (b.ds * dt) / 2)
    const d = deriv(gut + c.dg * dt, plas + c.dc * dt, tis + c.ds * dt)
    gut += (dt / 6) * (a.dg + 2 * b.dg + 2 * c.dg + d.dg)
    plas += (dt / 6) * (a.dc + 2 * b.dc + 2 * c.dc + d.dc)
    tis += (dt / 6) * (a.ds + 2 * b.ds + 2 * c.ds + d.ds)
    elim += (dt / 6) * (a.de + 2 * b.de + 2 * c.de + d.de)
    auc += (dt / 6) * (a.da + 2 * b.da + 2 * c.da + d.da)
    // the running peak: the RK4 end-of-step concentration against the record
    const conc = plas / vd
    if (conc > cMax) {
      cMax = conc
      cMaxT = (i + 1) * dt
    }
  }
  return {
    gut: +gut.toFixed(3),
    plasma: +plas.toFixed(3),
    tissue: +tis.toFixed(3),
    eliminated: +elim.toFixed(3),
    concentration: +(plas / vd).toFixed(4),
    cMax: +cMax.toFixed(4),
    cMaxT: +cMaxT.toFixed(2),
    auc: +auc.toFixed(3),
  }
}

/** The qualitative verdict id for the UI (rendered through the physioLabs.pkVerdict.*
 *  keys): compares the 24 h exposure WITH the live interaction against the
 *  same bench with the interaction switched off. The bands are deliberately
 *  conservative — a 25 % AUC change is the usual clinical-alert threshold,
 *  a near-doubling reads as the headline "concentration-doubled" state, and
 *  induction below 0.7 reads as meaningfully lowered exposure. */
export function InteractionVerdict(p: PkInteractionParams): string {
  const horizonH = 24
  const aucBase = PkInteractionState(
    { ...p, inhibitorKi: 0, inhibitorConc: 0, inducerFactor: 1 },
    horizonH,
  ).auc
  const aucNow = PkInteractionState(p, horizonH).auc
  if (aucBase <= 0) return "no-material-interaction"
  const ratio = aucNow / aucBase
  if (ratio >= 1.8) return "concentration-doubled"
  if (ratio >= 1.25) return "exposure-raised"
  if (ratio <= 0.7) return "exposure-lowered"
  return "no-material-interaction"
}
