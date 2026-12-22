/**
 * scenarioRandomizer — the hidden-diagnosis stress-test deck: eight authored
 * deranged states (the classic whole-body stress responses), a seeded dealer
 * and a bounds-respecting applier for the lab bench.
 *
 * Each scenario carries plain multipliers on the BENCH's own parameter ids
 * — the same ids the multi-organ and cardio labs expose — plus localized
 * intro/teaching keys and mechanism findings phrased so they stay true on
 * every bench the scenario can reach (a finding never claims a readout a
 * bench lacks). The dealer is deterministic given the seed: the seeded
 * shuffle is the quiz engine's own (src/quiz-engine/scoring.ts), imported
 * read-only, so a challenge number always replays the same case.
 *
 * No invented physiology: every delta is the standard textbook direction
 * for the named state, and the reveal writes the expected findings the same
 * textbooks list.
 */
import { shuffle } from "@/quiz-engine/scoring"
import type { SimParam } from "@/types/content"

/** One authored stress state. `paramDeltas` values are MULTIPLIERS on the
 *  parameter's own default (0.35 = 35 % of default); ids the target lab
 *  doesn't carry are skipped by ApplyScenario, so one deck serves every
 *  compatible bench. */
export interface StressScenario {
  id: string
  /** the English display name (the lab-content convention) */
  title: string
  /** i18n key of the one-line patient introduction */
  introKey: string
  /** multipliers on parameter ids (applied to each param's default) */
  paramDeltas: Record<string, number>
  /** i18n keys of the expected findings (rendered on reveal) */
  expectedFindings: string[]
  /** i18n key of the one-paragraph teaching note (rendered on reveal) */
  teachingNoteKey: string
}

/** The eight authored stress states. */
export const STRESS_SCENARIOS: StressScenario[] = [
  {
    id: "hemorrhage",
    title: "Acute hemorrhage",
    introKey: "physioLabs.scenario.hemorrhage.intro",
    // −30 % blood volume: filling collapses, output falls, vessels clamp
    paramDeltas: { hr: 1.4, sv: 0.35, "preload-ml": 0.75, co: 0.4, svr: 1.6, "resp-rate": 1.1 },
    expectedFindings: [
      "physioLabs.finding.cardiacOutputFalls",
      "physioLabs.finding.vasoconstriction",
      "physioLabs.finding.coldPaleSkin",
      "physioLabs.finding.pressureSags",
    ],
    teachingNoteKey: "physioLabs.scenario.hemorrhage.teaching",
  },
  {
    id: "dehydration",
    title: "Dehydration",
    introKey: "physioLabs.scenario.dehydration.intro",
    // −plasma volume: less filling, faster clock, tighter vessels
    paramDeltas: { hr: 1.15, sv: 0.8, co: 0.55, svr: 1.35 },
    expectedFindings: [
      "physioLabs.finding.fillingFalls",
      "physioLabs.finding.tachycardiaRest",
      "physioLabs.finding.orthostaticDizzy",
    ],
    teachingNoteKey: "physioLabs.scenario.dehydration.teaching",
  },
  {
    id: "hyperthermia",
    title: "Hyperthermia",
    introKey: "physioLabs.scenario.hyperthermia.intro",
    // fever: the clock climbs ~10 bpm/°C, skin flow opens, breathing rises
    paramDeltas: { hr: 1.25, co: 1.2, "resp-rate": 1.15, svr: 0.8 },
    expectedFindings: [
      "physioLabs.finding.warmFlushedSkin",
      "physioLabs.finding.sweating",
      "physioLabs.finding.hrClimbsWithHeat",
      "physioLabs.finding.ventilationRises",
    ],
    teachingNoteKey: "physioLabs.scenario.hyperthermia.teaching",
  },
  {
    id: "hypoventilation",
    title: "Hypoventilation",
    introKey: "physioLabs.scenario.hypoventilation.intro",
    // shallow slow breathing: CO₂ is retained, pH slides, O₂ falls
    paramDeltas: { "resp-rate": 0.55, "tidal-volume": 0.8 },
    expectedFindings: [
      "physioLabs.finding.alveolarVentilationFalls",
      "physioLabs.finding.co2Retention",
      "physioLabs.finding.respiratoryAcidosis",
      "physioLabs.finding.saturationFalls",
    ],
    teachingNoteKey: "physioLabs.scenario.hypoventilation.teaching",
  },
  {
    id: "anemia",
    title: "Anemia",
    introKey: "physioLabs.scenario.anemia.intro",
    // less hemoglobin: carriage per litre falls, the heart runs faster to compensate
    paramDeltas: { hr: 1.15, co: 1.25 },
    expectedFindings: [
      "physioLabs.finding.carriageFalls",
      "physioLabs.finding.highOutputCompensation",
      "physioLabs.finding.pallorFatigue",
      "physioLabs.finding.normalSatMisleads",
    ],
    teachingNoteKey: "physioLabs.scenario.anemia.teaching",
  },
  {
    id: "thyrotoxicosis",
    title: "Thyrotoxicosis",
    introKey: "physioLabs.scenario.thyrotoxicosis.intro",
    // thyroid storm: the idle runs high — fast clock, high output, dilated bed
    paramDeltas: { hr: 1.35, co: 1.45, svr: 0.8, "resp-rate": 1.2 },
    expectedFindings: [
      "physioLabs.finding.restingTachycardia",
      "physioLabs.finding.highOutputWidePulse",
      "physioLabs.finding.heatIntolerance",
    ],
    teachingNoteKey: "physioLabs.scenario.thyrotoxicosis.teaching",
  },
  {
    id: "sepsis-vasodilation",
    title: "Sepsis-like vasodilation",
    introKey: "physioLabs.scenario.sepsis.intro",
    // distributive shock: the bed opens wide, pressure falls despite a racing pump
    paramDeltas: { svr: 0.45, hr: 1.3, co: 1.2 },
    expectedFindings: [
      "physioLabs.finding.vasodilationDropsAfterload",
      "physioLabs.finding.pressureFallsDespiteOutput",
      "physioLabs.finding.warmExtremities",
    ],
    teachingNoteKey: "physioLabs.scenario.sepsis.teaching",
  },
  {
    id: "exercise-demand",
    title: "Exercise demand",
    introKey: "physioLabs.scenario.exercise.intro",
    // whole-body demand: several-fold output, tracking ventilation, dilated muscle bed
    paramDeltas: { co: 2.4, hr: 1.6, svr: 0.75, "resp-rate": 1.35, "tidal-volume": 1.2 },
    expectedFindings: [
      "physioLabs.finding.outputRisesFold",
      "physioLabs.finding.ventilationTracksCo2",
      "physioLabs.finding.muscleBedDilates",
    ],
    teachingNoteKey: "physioLabs.scenario.exercise.teaching",
  },
]

/** Deterministic deal: the quiz engine's seeded shuffle over the deck, first
 *  card wins — the same seed always deals the same scenario. */
export function RandomScenario(seed: number): StressScenario {
  return shuffle(STRESS_SCENARIOS, seed)[0] ?? STRESS_SCENARIOS[0]!
}

/** Deterministic deal for ONE lab: the seeded shuffle over the scenarios that
 *  can actually land on and destabilize this bench (ScenariosForLab), or
 *  null when no scenario of the deck can reach it. */
export function RandomScenarioForLab(params: SimParam[], seed: number): StressScenario | null {
  const pool = ScenariosForLab(params)
  if (pool.length === 0) return null
  return shuffle(pool, seed)[0] ?? null
}

/** Snap one value onto the parameter's own slider grid (min-anchored), the
 *  exact snapping ParamSlider's step contract implies. */
function snapToStep(v: number, min: number, step: number): number {
  const grid = Math.max(1e-9, step)
  return min + Math.round((v - min) / grid) * grid
}

/** Apply one scenario to a lab's parameter list: every delta whose id the
 *  lab carries multiplies that parameter's DEFAULT, clamps to the param's
 *  own bounds and re-snaps to its slider grid. Ids the lab doesn't carry
 *  are skipped, so the same deck serves every compatible bench. Deterministic
 *  in the scenario and the parameter list alone. */
export function ApplyScenario(params: SimParam[], scenario: StressScenario): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of params) {
    const mult = scenario.paramDeltas[p.id]
    if (mult == null || !Number.isFinite(mult)) continue
    const raw = p.default * mult
    const clamped = Math.max(p.min, Math.min(p.max, raw))
    out[p.id] = +snapToStep(clamped, p.min, p.step).toFixed(6)
  }
  return out
}

/** The scenarios that can actually land on this bench: a candidate must
 *  touch at least one of the lab's own parameters and its applied values
 *  must push at least one NORMAL-BANDED parameter out of its band (an
 *  already-stable bench would make a pointless challenge). This filter is
 *  what the deal button deals from — honest per-lab difficulty. */
export function ScenariosForLab(params: SimParam[]): StressScenario[] {
  const usable = STRESS_SCENARIOS.filter((s) =>
    params.some((p) => Number.isFinite(s.paramDeltas[p.id])),
  )
  return usable.filter((s) => {
    const applied = ApplyScenario(params, s)
    return params.some(
      (p) =>
        p.normal != null &&
        applied[p.id] != null &&
        (applied[p.id]! < p.normal[0] || applied[p.id]! > p.normal[1]),
    )
  })
}

/** The stabilization grade: every parameter that carries a normal band must
 *  sit inside it (the MAP 65–110 goal the multi-organ bench states is its
 *  own parameter's band — the grade reads the lab's declared bands, never an
 *  invented threshold). Returns the offending parameter ids, if any. */
export function StabilizationOffenders(params: SimParam[], values: Record<string, number>): string[] {
  const out: string[] = []
  for (const p of params) {
    if (p.normal == null) continue
    const v = values[p.id]
    if (v == null || !Number.isFinite(v)) continue
    if (v < p.normal[0] || v > p.normal[1]) out.push(p.id)
  }
  return out
}
