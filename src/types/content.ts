import type { SystemId } from '@/lib/utils'

export type { SystemId }

/** A localized text value. Today: en only. Tomorrow: add keys, zero code changes. */
export interface L10n {
  en: string
}

export interface DeepRefItem {
  k: string
  v: string
}

export interface Structure {
  id: string
  name: L10n
  latin: L10n
  region: string
  /** 0 skin · 1 superficial · 2 intermediate · 3 deep · 4 visceral */
  layer: 0 | 1 | 2 | 3 | 4
  paired: boolean
  summary: L10n
  function: L10n
  deepRef: { en: DeepRefItem[] }
  clinical: { en: string[] }
  tags: string[]
  relatedIds: string[]
  diagram: string
  /** the parent structure this entry is a PART of — structures sharing a
   *  partOf merge under the parent in the tree's sub-sub-section tier, and
   *  selecting the parent highlights the whole entity on the 3D canvas
   *  (the manubrium and xiphoid process under the sternum, the chambers
   *  and valves under the heart, the histology under its tissue). */
  partOf?: string
  /** provenance of the entry — which reference material it was distilled from */
  source?: McqSource
  /** editorial state of the card — the correctness-review pipeline's
   *  marker. "generated": authored in-repo from reference material but not
   *  yet expert-reviewed (the honest default for the whole bank);
   *  "draft": known-stub, pending content; "reviewed": a qualified
   *  reviewer signed off on the medical content. Tracked by the content
   *  validator and surfaced in the About disclosure. */
  reviewStatus?: 'generated' | 'draft' | 'reviewed'
}

export interface AnatomyFile {
  system: SystemId
  structures: Structure[]
}

export interface McqSource {
  file: string
  chapter?: string
  topic?: string
}

export type McqKind = 'mcq' | 'truefalse' | 'clinical' | 'calculation'

export interface Mcq {
  id: string
  /** question format; absent = plain single-best-answer MCQ */
  kind?: McqKind
  stem: L10n
  options: { en: string[] }
  answer: number
  explanation: L10n
  difficulty: 1 | 2 | 3
  tags: string[]
  /** provenance of the item — which reference material it was distilled from */
  source?: McqSource
}

export interface QuizFile {
  system: SystemId
  mcq: Mcq[]
}

export type SimMode = 'narrated' | 'lab' | 'flow3d' | 'diagram'
export type FlowKind = 'none' | 'venous-to-heart' | 'pulmonary' | 'systemic' | 'filtrate' | 'air' | 'chyme' | 'impulse' | 'enzyme'

export interface SimParam {
  id: string
  label: L10n
  unit: string
  min: number
  max: number
  step: number
  default: number
  /** physiological reference interval [lo, hi] — shaded on the slider track;
   *  values outside it tint amber/red so normal vs pathological is visible */
  normal?: [number, number]
}

export interface SimStep {
  id: string
  label: L10n
  narration: L10n
  duration: number
  highlight: string[]
  diagram: string[]
  flow: FlowKind
  flowRate: number
}

export interface SimFormulaVar {
  /** symbol as written in the equation, e.g. "CO" */
  k: string
  /** plain-language meaning, e.g. "cardiac output" */
  v: L10n
  /** unit of the symbol ( e.g. "L/min" ); when absent it is derived from
   *  the meaning's parenthetical or the var's calc-input binding */
  unit?: string
}

export interface SimFormula {
  id: string
  /** display name of the equation ( e.g. "Fick equation" ); when absent
   *  it is derived from the note's own name or the id, acronyms preserved */
  name?: L10n
  expr: L10n
  note?: L10n
  /** where-legend: each variable of the equation in plain words */
  vars?: SimFormulaVar[]
  /** when present this formula doubles as a live calculator: the expression
   *  is evaluated against the inputs below and the result is reflected
   *  against the reference interval with an auto-generated discussion */
  calc?: SimCalc
}

/** Calculator wiring for a formula. `inputs` maps variable names to either a
 *  lab parameter id ("@hr" reads the live slider) or a fixed default number.
 *  `expr` is evaluated with those values bound to their names. */
export interface SimCalc {
  /** variable name the result is shown under, e.g. "CO" */
  result: string
  /** e.g. ["@hr", "sv"] — "@" prefix = live param id, plain = constant */
  inputs: Record<string, string | number>
  /** arithmetic expression over the input variable names, e.g. "HR * SV / 1000" */
  expr: string
  /** result unit shown next to the number, e.g. "L/min" */
  unit: string
  /** reference interval for the RESULT; drives the in/out-of-range reflection */
  normal?: [number, number]
  /** how many decimals to display */
  digits?: number
}

/** Authored scenario: a param bundle + a predict → observe → explain cycle. */
export interface SimScenario {
  id: string
  label: L10n
  /** short display name (the figure's point label, the scenario chips);
   *  falls back to `label` when absent */
  name?: L10n
  /** param bundle applied when the scenario is armed */
  values: Record<string, number>
  question: L10n
  /** 2–4 answer options; `answer` indexes the correct one */
  options: { en: string[] }
  answer: number
  explanation: L10n
  /** structure whose SM-2 card a prediction verdict grades (optional;
   *  falls back to the lab's most-highlighted structure) */
  structure?: string
}

export interface SimObjective {
  en: string[]
}

export interface SimSelfCheck {
  id: string
  question: L10n
  options: { en: string[] }
  answer: number
  explanation: L10n
}

export interface PhysiologyFile {
  topic: string
  title: L10n
  system: SystemId | 'overview'
  modes: SimMode[]
  diagram: string
  summary: L10n
  /** 3 learning objectives shown at the top of the lab */
  objectives?: { en: string[] }
  params: SimParam[]
  steps: SimStep[]
  formulas: SimFormula[]
  /** predict → observe → explain scenario presets */
  scenarios?: SimScenario[]
  /** 2–3 parameter-linked questions at the end of the lab */
  selfCheck?: SimSelfCheck[]
  /** 3 key takeaways revealed at the end of a full run */
  takeaways?: { en: string[] }
  /** provenance of the lab content */
  source?: McqSource
}

/** Runtime shape of an anatomy system with its quiz bank, once loaded. */
export interface SystemBundle {
  system: SystemId
  anatomy: AnatomyFile
  quiz: QuizFile
}
