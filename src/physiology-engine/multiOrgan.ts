/**
 * multiOrgan — the multi-organ system interaction model: one steady-state
 * bench chaining the lungs, the blood and the cardiovascular loop through
 * the EXISTING pure functions of physiology-engine/curves.ts. No invented
 * formulas: every relationship below is the standard textbook chain, and
 * each step names the function that owns it.
 *
 * The chain (the classical cardiopulmonary sequence every physiology course
 * walks):
 *   1. ventilation  — alveolar ventilation VA = RR × (Vt − Vd)/1000 with the
 *      150 mL anatomic dead space (the alveolar ventilation equation).
 *      curves.respWave owns the per-breath waveform version of the same
 *      story in the respiratory-mechanics lab; this steady-state bench
 *      enters at the closed-form ventilation step instead.
 *   2. gas exchange  — the alveolar gas equation PAO₂ = FIO₂·(PB − PH₂O) −
 *      PACO₂/R (curves.alveolarPo2), with PaO₂ ≈ PAO₂ at rest (the small
 *      A–a gradient is neglected — documented honestly).
 *   3. CO₂ tension   — PCO₂ scales inversely with alveolar ventilation at a
 *      fixed resting CO₂ production (40 mmHg at 4.8 L/min, the same
 *      constant curves.alveolarPo2 bakes in).
 *   4. acid–base     — Henderson–Hasselbalch pH from (HCO₃⁻ = 24, PCO₂)
 *      (curves.acidBasePh) with the acute, uncompensated bicarbonate (renal
 *      compensation takes hours–days) and the four-disorder classification
 *      (curves.acidBaseClassify).
 *   5. O₂ carriage   — the Hill saturation curve at P50 27 mmHg
 *      (curves.saturationAt) and the arterial O₂ content at Hb 15 g/dL
 *      (curves.oxygenContent).
 *   6. cardiac response — the cardiac-output demand (co × 5 L/min) sets
 *      heart rate through a held stroke volume of 70 mL (CO = HR × SV),
 *      plus the hypoxic-drive term: arterial chemoreflex tachycardia as
 *      saturation falls below 92 % (≈0.9 bpm per percentage point — the
 *      standard sympathetic response to hypoxemia).
 *   7. perfusion     — MAP through the Ohm's-law hemodynamic coupling the
 *      hemodynamics lab teaches (curves.hemoNumbers: MAP ≈ CO × SVR).
 *
 * The chain is closed-form (ventilation never feeds back into itself), so
 * no iteration is needed — every value is honest algebra, not a solver.
 */
import {
  acidBaseClassify,
  acidBasePh,
  alveolarPo2,
  clamp,
  hemoNumbers,
  oxygenContent,
  saturationAt,
} from "./curves"

/** The multi-organ bench parameters (the multi-system-integration lab's own
 *  sliders feed this shape). */
export interface MultiOrganParams {
  /** respiratory rate, breaths/min */
  respRate: number
  /** tidal volume, mL */
  tidalVolume: number
  /** inspired oxygen fraction, % */
  fio2: number
  /** systemic vascular resistance, × (1 = normal) */
  svrFactor: number
  /** cardiac output demand, × (1 = 5 L/min) */
  coFactor: number
  /** the mean arterial pressure the perfusion must hold, mmHg */
  mapTarget: number
}

/** The steady-state readouts. The first eight fields are the classical
 *  panel; cao2 and va ride along for the graphs and the perfusion verdicts. */
export interface MultiOrganStateValues {
  /** arterial PO₂, mmHg (≈ PAO₂ at rest) */
  po2: number
  /** arterial PCO₂, mmHg */
  pco2: number
  /** arterial pH (acute, uncompensated HCO₃⁻ = 24) */
  ph: number
  /** the acid–base classification label (curves.acidBaseClassify) */
  phClass: string
  /** mean arterial pressure, mmHg (curves.hemoNumbers) */
  map: number
  /** heart rate, bpm (CO demand + the hypoxic-drive term) */
  hr: number
  /** stroke volume, mL (held at the model's 70 mL reference) */
  sv: number
  /** arterial O₂ saturation, % (curves.saturationAt at P50 27) */
  saturation: number
  /** arterial oxygen content, mL/dL (curves.oxygenContent at Hb 15) */
  cao2: number
  /** alveolar ventilation, L/min */
  va: number
}

// ——— the held textbook constants (documented, shared with the lab's own
//     calculator cards so the bench and the readouts can never disagree) ———.

/** anatomic dead space, mL (the classic 150 mL) */
const DEAD_SPACE_ML = 150
/** resting-metabolic HCO₃⁻, mEq/L — acute, before renal compensation */
const HCO3 = 24
/** hemoglobin, g/dL (the lab carries no Hb slider — the carriage step holds
 *  the normal 15) */
const HB = 15
/** the O₂–Hb P50, mmHg */
const P50 = 27
/** held stroke volume, mL (CO = HR × SV with SV fixed at 70) */
const SV = 70
/** the reference cardiac output the coFactor scales, L/min */
const CO_REF = 5
/** saturation threshold for the arterial-chemoreflex drive, % */
const SAT_THRESHOLD = 92
/** the hypoxic-drive tachycardia slope, bpm per percentage point below the threshold */
const HYPOXIA_BPM_PER_PCT = 0.9

/** The steady state of the coupled machine at the given bench settings. */
export function MultiOrganState(p: MultiOrganParams): MultiOrganStateValues {
  // 1 — alveolar ventilation: every breath moves the tidal volume minus the
  //     anatomic dead space (floored well above zero so the downstream
  //     divisions stay finite in the deepest hypoventilation corner).
  const va = Math.max(0.25, (p.respRate * Math.max(0, p.tidalVolume - DEAD_SPACE_ML)) / 1000)
  // 2 + 3 — the alveolar gas equation (curves.alveolarPo2 carries the same
  //     expression the lab's own PAO₂ calculator card runs) floored at zero,
  //     with PaO₂ ≈ PAO₂ (the resting A–a gradient is neglected).
  const pao2 = Math.max(0, alveolarPo2({ fio2: p.fio2, va, hb: HB, p50: P50 }))
  // the CO₂ tension: inversely proportional to alveolar ventilation at the
  // resting CO₂ production, clamped to a survivable display window.
  const pco2 = clamp((40 * 4.8) / va, 10, 120)
  // 4 — Henderson–Hasselbalch + the four-disorder classification.
  const ph = acidBasePh({ hco3: HCO3, pco2 })
  const phClass = acidBaseClassify({ hco3: HCO3, pco2 }).label
  // 5 — the O₂ carriage: Hill saturation at P50 27 and the content at Hb 15.
  const saturation = saturationAt(pao2, P50)
  const cao2 = oxygenContent({ fio2: p.fio2, va, hb: HB, p50: P50 })
  // 6 — cardiac response: the CO demand sets the pacing rate through the
  //     held stroke volume, and the arterial chemoreflex adds the hypoxic
  //     drive below 92 % saturation (clamped to a physiologic HR window).
  const hrDemand = (CO_REF * 1000 * p.coFactor) / SV
  const hypoxicDrive = Math.max(0, (SAT_THRESHOLD - saturation) * HYPOXIA_BPM_PER_PCT)
  const hr = clamp(hrDemand + hypoxicDrive, 40, 180)
  // 7 — perfusion pressure through the Ohm's-law coupling (curves.hemoNumbers).
  const { map } = hemoNumbers({ hr, sv: SV, svr: p.svrFactor })
  return {
    po2: +pao2.toFixed(1),
    pco2: +pco2.toFixed(1),
    ph: +ph.toFixed(3),
    phClass,
    map: +map.toFixed(1),
    hr: +hr.toFixed(1),
    sv: SV,
    saturation: +saturation.toFixed(1),
    cao2: +cao2.toFixed(1),
    va: +va.toFixed(2),
  }
}

/** True when the achieved MAP holds the bench's own perfusion target — the
 *  honest organ-perfusion verdict (a target met by a vasoconstricted,
 *  low-flow state still perfuses the core; the full panel tells that story). */
export function MeetsMapTarget(p: MultiOrganParams, map: number): boolean {
  return map >= p.mapTarget
}
