import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, Boxes, Calculator, ChevronDown, Columns2, Columns3, Crosshair, Dices, Eye, EyeOff, FileText, FlaskConical, HeartPulse, Home, ListChecks, NotebookPen, Play, RotateCcw, Sigma, Square, Stethoscope, Trophy, Upload, Waves } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Viewer3D } from '@/components/common/Viewer3D'
import { PagePrintButton } from '@/components/common/PagePrint'
import { usePrintScope } from '@/lib/printScope'
import { AtlasControls } from '@/features/atlas/components/AtlasControls'
import { DiagramViewer } from '@/components/common/DiagramViewer'
import { SpeakButton } from '@/components/common/SpeakButton'
import { SkeletonCard } from '@/components/common/skeleton/SkeletonLoader'
import { StepRail } from './components/StepRail'
import { MiniPlayer } from './components/MiniPlayer'
import { ParamSlider } from './components/ParamSlider'
import { Measurements } from './components/Measurements'
import { ScenarioPanel } from './components/ScenarioPanel'
import { LabCasePanel } from './components/LabCasePanel'
import { Calculators } from './components/Calculators'
import { EquationCard } from './components/EquationCard'
import { GraphCard } from './components/GraphCard'
import { Lab3DOverlay } from './components/Lab3DOverlay'
import { DavenportNomogram } from './components/DavenportNomogram'
import { SpeciesCompare } from './components/SpeciesCompare'
import { MuuriGrid } from '@/components/common/MuuriGrid'
import { NotebookPanel } from './components/NotebookDrawer'
import { WorksheetDialog } from './WorksheetDialog'
import { worksheetLabFromPhysiologyFile } from '@/lib/worksheet'
import { SelfCheck } from './components/SelfCheck'
import { StudioRail, StudioSectionHeader, type StudioSectionId, type StudioSectionSpec } from './components/StudioRail'
import { paramAnnotation } from './formulaMeta'
import { loadPhysio, structureByIdGlobal } from '@/content/loader'
import { isSystemId, type SystemId } from '@/lib/utils'
import { labAllowedByAge, useAgeGateRedirect, useAgeGateStore } from "@/stores/ageGate"
import { SimRunner } from '@/physiology-engine/runner'
import { toast } from 'sonner'
import { ParticleFlow, FlowClock, type FlowOptions } from '@/physiology-engine/flows'
import {
  acidBaseGraphs, apGraphs, autonomicGraphs, cardiacGraphs, digestionGraphs,
  endoGraphs, gasExchangeGraphs, gfrGraphs, chemoGraphs, hearingGraphs,
  hemostasisGraphs, hemoGraphs, muscleGraphs, ovarianGraphs, respGraphs,
  synapticGraphs, visionGraphs, type GraphSpec,
  circulationGraphs, nephronGraphs, immuneGraphs, thermoGraphs, calciumGraphs,
  multiOrganGraphs, pkInteractionGraphs,
} from '@/physiology-engine/graphs'
import { wiggerSeries, cardiacPhases, cardiacStepWindow } from '@/physiology-engine/curves'
import { InteractionVerdict, type PkInteractionParams } from '@/physiology-engine/pkInteractions'
import { MultiOrganState } from '@/physiology-engine/multiOrgan'
import {
  ApplyScenario,
  RandomScenarioForLab,
  StabilizationOffenders,
  type StressScenario,
} from '@/physiology-engine/scenarioRandomizer'
import { ReadBiometricFile, type BiometricSummary } from '@/lib/biometrics'
import { cloneIdOf, loadStudentCloneAsPhysiologyFile, studentCloneSource } from './labAuthoring'
import { buildSystem } from '@/three/registry'
import { nihTitleOf, NIH_FALLBACK_MODELS } from '@/three/loaders/nih'
import { NIH_SYSTEM_BY_GROUP } from '@/features/atlas/components/ModelSourceSwitcher'
import type { SceneManager } from '@/three/scene/SceneManager'
import type { PhysiologyFile, SimCalc, SimParam, SimScenario } from '@/types/content'
import { speak, speechSupported, stopSpeech } from '@/lib/speech'
import { swalConfirm } from '@/lib/swal'
import { newCard, review } from '@/quiz-engine/sm2'
import { runCalc, fmtVal } from './calc'
import { useProgressStore } from '@/stores/progress'
import { labScenarioCardId } from '@/features/physiology/labCards'
import { useNotebookStore } from '@/stores/notebook'
import { useThemeStore } from '@/stores/theme'
import { useSurfaceScope, useViewerStore } from '@/stores/viewer'
import { useNihModelStore } from '@/stores/nihModel'
import { cn } from '@/lib/utils'

/** topic -> 3D scene system — every shipped topic maps to the anatomical
 *  system its own data file declares (source of truth:
 *  public/data/physiology/index.json + each topic's `system` field), so a
 *  lab always animates its own anatomy instead of defaulting to a heart. */
const TOPIC_SCENE: Record<string, SystemId> = {
  // cardiovascular (10)
  'systemic-circulation': 'cardiovascular',
  'cardiac-cycle': 'cardiovascular',
  'hemodynamics-lab': 'cardiovascular',
  hemostasis: 'cardiovascular',
  'baroreflex-bp-control': 'cardiovascular',
  'blood-oxygen-content': 'cardiovascular',
  'blood-typing': 'cardiovascular',
  'exercise-integration': 'cardiovascular',
  'fetal-circulation': 'cardiovascular',
  'iron-erythropoiesis': 'cardiovascular',
  // urinary (7) + the whole-body fluid topic tonicity-osmosis
  'gfr-control': 'urinary',
  'nephron-transport': 'urinary',
  'acid-base-balance': 'urinary',
  'fluid-compartments': 'urinary',
  'electrolyte-balance': 'urinary',
  'renal-clearance': 'urinary',
  'micturition-control': 'urinary',
  'tonicity-osmosis': 'urinary',
  // respiratory (5)
  'respiratory-mechanics': 'respiratory',
  'gas-exchange-transport': 'respiratory',
  'altitude-acclimatisation': 'respiratory',
  'surfactant-compliance': 'respiratory',
  'diving-hyperbaric-physiology': 'respiratory',
  // nervous (13)
  'action-potential': 'nervous',
  'synaptic-transmission': 'nervous',
  'autonomic-nervous-system': 'nervous',
  'somatic-senses': 'nervous',
  'vision-optics': 'nervous',
  'hearing-cochlea': 'nervous',
  chemoreception: 'nervous',
  'pain-gate-control': 'nervous',
  'vestibular-balance': 'nervous',
  'csf-brain-barriers': 'nervous',
  'sleep-circadian': 'nervous',
  'cranial-nerves-exam': 'nervous',
  'ans-pharmacology': 'nervous',
  // muscular (4)
  'muscle-contraction': 'muscular',
  'motor-unit-recruitment': 'muscular',
  'sarcomere-length-tension': 'muscular',
  'force-velocity-power': 'muscular',
  // skeletal (6)
  'bone-remodeling': 'skeletal',
  'growth-plate-ossification': 'skeletal',
  'calcium-homeostasis': 'skeletal',
  'lever-biomechanics': 'skeletal',
  'fracture-healing-phases': 'skeletal',
  'joint-kinematics-lubrication': 'skeletal',
  // endocrine (6) + the metabolism overview topic
  'endocrine-feedback': 'endocrine',
  'thyroid-axis': 'endocrine',
  'glucose-insulin': 'endocrine',
  'glucagon-counterregulation': 'endocrine',
  'growth-hormone-axis': 'endocrine',
  'adrenal-stress': 'endocrine',
  'metabolic-rate': 'endocrine',
  // digestive (6)
  'digestion-transit': 'digestive',
  'gastric-acid': 'digestive',
  'pancreatic-enzymes': 'digestive',
  'bile-liver-transport': 'digestive',
  'protein-nitrogen': 'digestive',
  'lipid-transport': 'digestive',
  // lymphatic / immune (5)
  'immune-response': 'lymphatic',
  'leukocyte-response': 'lymphatic',
  'inflammation-response': 'lymphatic',
  'wound-healing': 'lymphatic',
  'lymph-flow-drainage': 'lymphatic',
  // integumentary (4)
  thermoregulation: 'integumentary',
  'sweat-thermolysis': 'integumentary',
  'cutaneous-barrier-function': 'integumentary',
  'vitamin-d-synthesis': 'integumentary',
  // reproductive (4)
  'ovarian-cycle': 'reproductive',
  'pregnancy-hcg': 'reproductive',
  'spermatogenesis-axis': 'reproductive',
  'lactation-milk-letdown': 'reproductive',
  // the 9-lab final expansion: neural reflex arcs & special senses, the
  // spirometry bench, the Starling capillary, the membrane, the immune
  // memory bank and the muscle energy budget
  'stretch-reflex-arc': 'nervous',
  'pupillary-light-reflex': 'nervous',
  'gustation-taste-buds': 'nervous',
  'olfaction-smell': 'nervous',
  'spirometry-lung-volumes': 'respiratory',
  'capillary-starling-edema': 'cardiovascular',
  'membrane-transport': 'urinary',
  'immune-memory-vaccination': 'lymphatic',
  'muscle-fatigue-metabolism': 'muscular',
  // the multi-organ integration bench rides the whole-body cardiovascular
  // stage — the perfusion loop its chain lands on (the general labs route to
  // their own dominant anatomy: membrane-transport → urinary etc.)
  'multi-system-integration': 'cardiovascular',
}

/** The labs whose bench offers the local biometric import (BIO-IMP): the
 *  cardio benches carrying an hr slider — the resting heart rate sets it. */
const BIO_TOPICS = ['cardiac-cycle', 'hemodynamics-lab']

/** The labs the random-scenario card deals on (RAND-SCEN): the multi-organ
 *  bench and the cardio benches whose sliders the stress deck's deltas reach. */
const RANDOM_TOPICS = ['multi-system-integration', 'hemodynamics-lab', 'cardiac-cycle']

const FLOW_ICON: Record<string, string> = {
  'venous-to-heart': '→ ♡', pulmonary: '♡ → ♡', systemic: '♡ → body',
  filtrate: '↓ filtrate', air: '≈ air', impulse: '⚡', chyme: '→ chyme',
}

type LabView = 'watch' | 'studio'

/** The two lab workflow stages as an icon-led segmented control — the same
 *  chip language the atlas toolbar uses, so the two studios read as one app:
 *  Watch (1 — play the narrated walkthrough) and the Lab studio (2 — the
 *  merged Experiment + Reference workbench: bench, scenarios, measurements,
 *  graphs, formulas, calculators, notebook, self-check — one rail, one
 *  shared parameter state, zero duplicated calculators). The numbered chips
 *  read as a workflow bar: watch first, then experiment. */
const LAB_VIEWS: { id: LabView; icon: LucideIcon; step: number }[] = [
  { id: 'watch', icon: Play, step: 1 },
  { id: 'studio', icon: FlaskConical, step: 2 },
]

/** The minimum time the topic-loading skeleton holds (SKL-24): a cached
 *  loadPhysio resolves in ~0 ms and would otherwise flash the skeleton for a
 *  single frame — 300 ms reads as an intentional transition instead. */
const MIN_LAB_HOLD_MS = 300

/** Topics whose labs carry no parameter-bound calculator: the scenario map
 *  plots the file's own authored scenario bundles on the two parameters that
 *  define the topic's diagnostic space. */
const SCENARIO_PAIR: Record<string, [string, string]> = {
  'thyroid-axis': ['tsh', 'ft4'],
  'iron-erythropoiesis': ['iron-store', 'epo'],
}

/** Chart baseline for the generic graphs — mirrors the private BASE opts of
 *  physiology-engine/graphs.ts so the fallback charts render identically, at
 *  the same taller 260px the shelf figures now use (the user asked for
 *  taller figures — the generic fallbacks follow the dedicated curves). */
const GENERIC_BASE: Record<string, unknown> = {
  height: 260,
  cursor: { drag: { x: true, y: false } },
  scales: { x: { time: false } },
}

/** Unit suffix helper — the bare multipliers ("×"/"x") render without one. */
function unitSuffix(unit: string): string {
  return unit === '×' || unit === 'x' || unit === '' ? '' : ` ${unit}`
}

/** One honest response curve for a topic without a dedicated model: the
 *  topic's OWN calculator expression, swept across its driving parameter's
 *  declared range while the other sliders hold their live values — every
 *  number on the chart comes from the topic file itself. */
function calcSweepGraph(
  calc: SimCalc,
  sweepParam: SimParam,
  vals: Record<string, number>,
): GraphSpec | null {
  if (!Number.isFinite(sweepParam.min) || sweepParam.max <= sweepParam.min) return null
  const atLive = runCalc(calc, vals)
  if (atLive == null || !Number.isFinite(atLive)) return null
  const samples = 48
  const xs: number[] = []
  const ys: number[] = []
  for (let i = 0; i <= samples; i++) {
    const x = sweepParam.min + ((sweepParam.max - sweepParam.min) * i) / samples
    const y = runCalc(calc, { ...vals, [sweepParam.id]: x })
    if (y == null || !Number.isFinite(y)) return null
    xs.push(+(x.toFixed(4)))
    ys.push(Math.round(y * 10000) / 10000)
  }
  const digits = calc.digits ?? 2
  return {
    title: `${calc.result} vs ${sweepParam.label.en} — now ${fmtVal(atLive, digits)}${unitSuffix(calc.unit)} at ${sweepParam.label.en} ${fmtVal(vals[sweepParam.id] ?? sweepParam.default, 2)}`,
    data: [xs, ys, xs.map(() => Math.round(atLive * 10000) / 10000)],
    // shade the parameter's own declared reference interval on the x axis
    phases: sweepParam.normal
      ? [{ from: sweepParam.normal[0], to: sweepParam.normal[1], color: 'rgba(14, 143, 134, 0.09)' }]
      : undefined,
    opts: {
      ...GENERIC_BASE,
      series: [
        { label: `${sweepParam.label.en}${unitSuffix(sweepParam.unit)}` },
        { label: `${calc.result}${unitSuffix(calc.unit)}`, stroke: '#0e8f86', width: 2.4 },
        { label: 'current setting', stroke: '#e8604c', width: 1.4, dash: [5, 4] },
      ],
      axes: [{}, { label: `${calc.result} (${calc.unit})` }],
    },
  }
}

/** Fallback graph for topics whose calculators never bind a live parameter:
 *  the authored scenario bundles plotted on the defining parameter pair,
 *  next to the current settings — a labeled diagnostic map straight from
 *  the file.
 *
 *  SCENARIO-MAP-V2 (the "Erythropoietin vs Iron stores (ferritin)"
 *  revision): the old figure was three anonymous blue dots plus one red —
 *  no way to tell WHICH scenario was which, no reference corridor, and
 *  nothing to read. The revised map:
 *   - names every authored point (the scenario's own short `name`, or its
 *     label when no name was authored);
 *   - shades the pair's own declared reference intervals on BOTH axes
 *     (the normal ferritin band on x, the normal EPO band on y), so the
 *     healthy corner reads at a glance and each scenario's deviation from
 *     it tells its mechanism (deficiency: low stores, high EPO; chronic
 *     disease: full stores, EPO blunted);
 *   - keeps the current settings as the prominent red point, labelled
 *     with its own values.
 */
function scenarioMapGraph(
  file: PhysiologyFile,
  xId: string,
  yId: string,
  vals: Record<string, number>,
): GraphSpec | null {
  const xParam = file.params.find((p) => p.id === xId)
  const yParam = file.params.find((p) => p.id === yId)
  if (!xParam || !yParam) return null
  const named = (file.scenarios ?? [])
    .map((s) => ({
      x: s.values[xId],
      y: s.values[yId],
      name: (s.name?.en ?? s.label.en) || s.id,
    }))
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
  if (named.length === 0) return null
  const liveX = vals[xId] ?? xParam.default
  const liveY = vals[yId] ?? yParam.default
  // ——— the sorted-rows contract ————————————————————————————————
  // uPlot requires the x column sorted ascending: its x-scale reads the
  // FIRST and LAST samples (not min/max) and its visible-window binary
  // search assumes ordered data. The authored scenarios arrive in FILE
  // order with the live value appended last (e.g. iron stores
  // [4, 340, 120, 100]), which collapsed the scale window and left the
  // "Erythropoietin vs Iron stores (ferritin)" figure blank except a dot.
  // Every sample is assembled into one row list, sorted by x, and split
  // back into the three null-padded columns — a duplicated x (the live
  // value landing on an authored point) is legal for uPlot.
  const rows = [
    ...named.map((p) => ({ x: p.x, s: p.y as number | null, l: null as number | null, t: p.name })),
    { x: liveX, s: null as number | null, l: liveY as number | null, t: null as string | null },
  ].sort((a, b) => a.x - b.x)
  const xs = rows.map((r) => r.x)
  const scenarioYs: (number | null)[] = rows.map((r) => r.s)
  const liveYs: (number | null)[] = rows.map((r) => r.l)
  // the per-point scenario names (aligned with the sorted rows; the live
  // row carries no name — the red point reads through the tooltip)
  const scenarioNames: (string | null)[] = rows.map((r) => r.t)
  const fmt = (v: number, digits: number) =>
    Number.isFinite(v) ? String(Math.round(v * 10 ** digits) / 10 ** digits) : '—'
  return {
    title: `${yParam.label.en} vs ${xParam.label.en} — authored scenarios vs current settings`,
    data: [xs, scenarioYs, liveYs],
    // the pair's own declared reference intervals as soft bands: the
    // healthy corridor where both parameters sit inside `normal`
    phases: xParam.normal
      ? [{ from: xParam.normal[0], to: xParam.normal[1], color: 'rgba(14, 143, 134, 0.08)' }]
      : undefined,
    yPhases: yParam.normal
      ? [{ from: yParam.normal[0], to: yParam.normal[1], color: 'rgba(14, 143, 134, 0.08)' }]
      : undefined,
    pointLabels: [{ series: 1, texts: scenarioNames }],
    opts: {
      ...GENERIC_BASE,
      // PADDED-RANGE: the plain auto-range hugs the extreme data points,
      // pinning the leftmost scenario ON the plot's edge (its circle half
      // clipped by the axis and its label squeezed under it) — 6 % of
      // breathing room on each side reads every point whole
      scales: {
        x: {
          time: false,
          range: (_u: unknown, min: number, max: number): [number, number] => {
            const pad = (max - min) * 0.06
            return [min - pad, max + pad]
          },
        },
      },
      series: [
        { label: `${xParam.label.en} (${xParam.unit})` },
        { label: 'authored scenarios', stroke: '#6f8fd8', width: 0, points: { show: true, size: 7 } },
        {
          label: `current settings — ${fmt(liveX, 2)} ${xParam.unit} / ${fmt(liveY, 2)} ${yParam.unit}`,
          stroke: '#e8604c',
          width: 0,
          points: { show: true, size: 9 },
        },
      ],
    },
  }
}

/** The first two parameters that the topic's own scenarios actually set. */
function firstScenarioPair(file: PhysiologyFile): [string, string] | null {
  const used = file.params
    .map((p) => p.id)
    .filter((id) => (file.scenarios ?? []).some((s) => Number.isFinite(s.values[id])))
  return used.length >= 2 ? [used[0]!, used[1]!] : null
}

/** Lab graphs for any topic without a dedicated model curve: derived purely
 *  from the topic's own declared data (its calculator expressions, parameter
 *  ranges and authored scenarios) — never invented physiology numbers. */
function genericLabGraphs(file: PhysiologyFile, vals: Record<string, number>): GraphSpec[] {
  for (const f of file.formulas) {
    const calc = f.calc
    if (!calc) continue
    // the driving input: the calculator's first live-parameter binding
    const binding = Object.entries(calc.inputs).find(
      ([, raw]) => typeof raw === 'string' && raw.startsWith('@'),
    )
    if (!binding) continue
    const sweepParam = file.params.find((p) => p.id === (binding[1] as string).slice(1))
    if (!sweepParam) continue
    // an identity calculator (result = its own input) draws a meaningless y = x
    if (calc.expr.replace(/\s+/g, '') === binding[0]) continue
    const spec = calcSweepGraph(calc, sweepParam, vals)
    if (spec) return [spec]
  }
  // no usable parameter-bound calculator: plot the authored scenario bundles
  const pair = SCENARIO_PAIR[file.topic] ?? firstScenarioPair(file)
  const spec = pair ? scenarioMapGraph(file, pair[0], pair[1], vals) : null
  return spec ? [spec] : []
}

/** The cardiac-cycle phase the runner has actually reached: the current
 *  step's authored id maps onto its anatomical window of the beat (the SAME
 *  phase model the Wiggers traces use), and the step's own progress eases
 *  through that window. Topics without a step mapping fall back to the
 *  whole-timeline fraction (the previous behaviour). */
function cardiacPhaseOfRunner(
  r: SimRunner,
  file: PhysiologyFile,
  values: Record<string, number>,
): number {
  const hr = values['hr'] ?? 72
  const step = file.steps[Math.min(r.state.idx, file.steps.length - 1)]
  const win = step ? cardiacStepWindow(step.id, hr) : null
  if (!win) return r.progressTotal
  return win[0] + (win[1] - win[0]) * clamp01(r.progressInStep)
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v))
}

/** The ans-pharmacology bench → the interaction model's parameters — the
 *  SAME mapping the 3D overlay runs: dose = 40 × ne-reuptake (mg-equivalent,
 *  the synaptic transmitter load), keBase = 0.35 × ache-activity per hour
 *  (an inhibited AChE clears slower), ka 1.2/h, k12/k21 0.25/0.5, vd 40 L. */
function pkParamsOf(v: Record<string, number>): PkInteractionParams {
  return {
    dose: 40 * (v['ne-reuptake'] ?? 1),
    ka: 1.2,
    keBase: 0.35 * Math.max(0.01, v['ache-activity'] ?? 1),
    k12: 0.25,
    k21: 0.5,
    inhibitorKi: v['enzyme-inhibitor-ki'] ?? 0,
    inhibitorConc: v['inhibitor-conc'] ?? 0,
    inducerFactor: v['enzyme-induction'] ?? 1,
    vd: 40,
  }
}

/** Map a cardiac phase (0..1 of one beat) back onto the runner's timeline
 *  seconds: find the step whose anatomical window contains the phase, then
 *  place the playhead at the matching relative progress inside that step.
 *  A phase past the last window has no timeline home — null leaves the
 *  runner where it is. */
function phaseToTimelineSeconds(
  phase: number,
  r: SimRunner,
  file: PhysiologyFile,
  hr: number,
): number | null {
  const steps = file.steps
  const n = steps.length
  if (n === 0) return null
  // find the owning step (a phase exactly at a boundary belongs to the later
  // step because the windows partition [0,1] half-open)
  for (let i = 0; i < n; i++) {
    const win = cardiacStepWindow(steps[i]!.id, hr)
    if (!win) continue
    if (phase >= win[0] && phase < win[1]) {
      const rel = clamp01((phase - win[0]) / Math.max(1e-6, win[1] - win[0]))
      let t = 0
      for (let k = 0; k < i; k++) t += r.durationOf(steps[k]!, k)
      return t + rel * r.durationOf(steps[i]!, i)
    }
  }
  return null
}

/** which parameter drives the timeline of each lab (duration + flow coupling) */
function timelineCoupling(file: PhysiologyFile, values: Record<string, number>, topicKey?: string): number {
  const v = (id: string, fallback: number) => values[id] ?? fallback
  switch (topicKey ?? file.topic) {
    case 'cardiac-cycle':
    case 'hemodynamics-lab':
      return 72 / Math.max(30, v('hr', 72))
    case 'respiratory-mechanics':
      return 14 / Math.max(4, v('rate', 14))
    case 'multi-system-integration':
      return 14 / Math.max(4, v('resp-rate', 14))
    case 'ovarian-cycle':
      return v('cycle-days', 28) / 28
    case 'muscle-contraction':
      return Math.max(0.25, Math.min(3, v('load', 0.3) / 0.3))
    case 'somatic-senses':
      return 8 / Math.max(1, v('stim-hz', 8))
    case 'digestion-transit':
      return v('meal-grams', 500) / 500
    case 'nephron-transport':
      return 1 / Math.max(0.3, v('gfr', 1))
    case 'acid-base-balance':
      return 1
    case 'gas-exchange-transport':
      return 4.8 / Math.max(2, v('va', 4.8))
    case 'synaptic-transmission':
      return Math.max(0.4, Math.min(2.5, 24 / Math.max(10, v('ach-e', 100))))
    case 'autonomic-nervous-system': {
      const Hr = 100 + 0.55 * v('symp-tone', 30) - 0.62 * v('para-tone', 40)
      return 72 / Math.max(40, Hr)
    }
    case 'systemic-circulation':
      return 5 / Math.max(2, v('co', 5))
    default:
      return 1
  }
}

export function SimPage() {
  const { t, i18n } = useTranslation()
  const { topic: raw } = useParams()
  const location = useLocation()
  const topic = raw ?? 'cardiac-cycle'
  // LAB-CLONE: a "clone-<id>" topic is a student's stored clone — it renders
  // as its SOURCE lab's bench (the clone only names the storage slot), so
  // every topic-keyed dispatch below (age gate, graphs, overlays, couplings)
  // reads the resolved source topic
  const cloneId = cloneIdOf(topic)
  const topicKey = cloneId != null ? (studentCloneSource(topic) ?? topic) : topic
  // the age gate: a clone inherits its source lab's sensitivity (a minor can
  // never open a clone of an age-gated lab even by typing the route)
  useAgeGateRedirect(labAllowedByAge(topicKey, useAgeGateStore.getState().age), '/physiology')
  const [file, setFile] = useState<PhysiologyFile | null>(null)
  // ——— WS-LAB: the per-lab worksheet generator — any shipped lab can print
  // its worksheet + answer key (the same WorksheetDialog the editor and the
  // authored labs carry, driven from the live lab file) ———
  const [worksheetOpen, setWorksheetOpen] = useState(false)
  // PRINT-V2: the page's live element — the print scope anchor (the lab's
  // own document: hero + objectives + the running step / studio section,
  // with the instrument chrome stripped by data-print-hide at clone time)
  const sectionRef = useRef<HTMLElement | null>(null)
  // the per-lab print scope — Ctrl+P and the Print button both flow through
  // beforeprint, so the lab prints itself, never the whole hub page
  usePrintScope(
    () => sectionRef.current,
    file != null ? file.title.en : t('physio.title'),
    file != null ? `${t('physio.hub')} · ${file.system}` : undefined,
  )
  const [values, setValues] = useState<Record<string, number>>({})
  const [defaults, setDefaults] = useState<Record<string, number>>({})
  const [playing, setPlaying] = useState(false)
  const [stepIdx, setStepIdx] = useState(0)
  const [ended, setEnded] = useState(false)
  const [tick, setTick] = useState(0)
  const [graphs, setGraphs] = useState<GraphSpec[]>([])
  const [view, setView] = useState<LabView>('watch')
  // the active section of the merged Lab studio (bench → formulas rail)
  const [studioSection, setStudioSection] = useState<StudioSectionId>('bench')
  // bumped when the SceneManager attaches — re-renders the model control bar
  // so its buttons bind to the live manager instead of a stale null
  const [mgrVersion, setMgrVersion] = useState(0)
  // a failed topic fetch lands here so the lab can offer a retry instead of
  // sitting on a bare text line forever (the loader itself swallows to null)
  const [loadError, setLoadError] = useState(false)
  // bumping this re-runs the topic load (the Retry button)
  const [retryToken, setRetryToken] = useState(0)
  // the playback speed starts from the global sim-speed preference so the
  // Animations setting actually reaches every lab (Task 10 dead-setting fix)
  const [speed, setSpeed] = useState(() => useThemeStore.getState().simSpeed)
  const [narrate, setNarrate] = useState(false)
  const [pinBaseline, setPinBaseline] = useState(false)
  const runner = useRef<SimRunner | null>(null)
  const clock = useRef<FlowClock | null>(null)
  const flow = useRef<ParticleFlow | null>(null)
  /** the flow kind the CURRENT particle train rides — a step whose kind
   *  differs rebuilds the train so ejection rides the arterial loop and
   *  filling rides the venous return instead of one path for every step */
  const flowKindRef = useRef<FlowOptions['kind'] | null>(null)
  const mgr = useRef<SceneManager | null>(null)
  const narrateRef = useRef(false)
  const completeLab = useProgressStore((s) => s.completeLab)
  const completedLabs = useProgressStore((s) => s.completedLabs)
  const addNote = useNotebookStore((s) => s.add)
  // the notebook entry count — drives the Reference tab's badge on the
  // Notebooks trigger
  const notebookCount = useNotebookStore((s) => (file ? (s.books[file.topic]?.length ?? 0) : 0))
  const addResult = useProgressStore((s) => s.addResult)
  const setFlashcard = useProgressStore((s) => s.setFlashcard)
  const getFlashcard = useProgressStore((s) => s.getFlashcard)
  // expand / collapse ALL equation cards of the Formulas section — bumping the
  // token remounts the card list so every card re-opens in the new state
  const [expandAll, setExpandAll] = useState(false)
  const [expandToken, setExpandToken] = useState(0)
  // the equation-card grid density (1 / 2 / 3 per row) — a persisted studio
  // preference from the theme store, defaulted to 3 per row
  const eqDensity = useThemeStore((s) => s.eqDensity)
  const setPref = useThemeStore((s) => s.setPref)

  useEffect(() => {
    narrateRef.current = narrate
    if (!narrate) stopSpeech()
  }, [narrate])

  useEffect(() => {
    let alive = true
    // reset the lab to its skeleton phase on EVERY topic change (SKL-24):
    // navigating lab → lab must never keep rendering the previous topic's
    // hero, steps and graphs while the new file streams in — the loading
    // skeleton owns the page from the navigation frame until the fresh file
    // lands (the quiz pages already followed this contract; SimPage was the
    // outlier showing stale content)
    setLoadError(false)
    setFile(null)
    setValues({})
    setDefaults({})
    setGraphs([])
    setStepIdx(0)
    setEnded(false)
    setPlaying(false)
    // the studio returns to its workbench on every topic change — a stale
    // section (e.g. Formulas) must never follow the user into the next lab
    setStudioSection('bench')
    // the skeleton holds a minimum 300 ms so a cached load never flashes
    const startedAt = performance.now()
    const reveal = (f: PhysiologyFile | null) => {
      if (!alive) return
      if (!f) {
        // the loader resolves null on fetch/validation failure — surface it
        setLoadError(true)
        return
      }
      setFile(f)
      const init: Record<string, number> = {}
      for (const p of f.params) init[p.id] = p.default
      setValues(init)
      setDefaults({ ...init })
    }
    // LAB-CLONE: a clone topic resolves through the authored-labs store (its
    // stored overrides applied over its shipped source); everything else is a
    // plain topic fetch. Both resolve the same PhysiologyFile shape.
    const load = cloneId != null ? loadStudentCloneAsPhysiologyFile(topic) : loadPhysio(topic)
    load
      .then((f) => {
        // honor the minimum hold before the content reveals
        const wait = Math.max(0, MIN_LAB_HOLD_MS - (performance.now() - startedAt))
        window.setTimeout(() => reveal(f), wait)
      })
      .catch(() => {
        if (alive) setLoadError(true)
      })
    return () => {
      alive = false
    }
  }, [topic, cloneId, retryToken])
  // keep the latest query string reachable from effects that must not
  // re-run on navigation (the runner-creation effect reads it once below)
  const searchRef = useRef(location.search)
  searchRef.current = location.search

  /** jump to a deep-linked step (?step=<stepId>) when a runner is attached */
  const applyDeepLink = useCallback((r: SimRunner, f: PhysiologyFile) => {
    const q = new URLSearchParams(searchRef.current)
    const stepId = q.get('step')
    if (!stepId) return
    const idx = f.steps.findIndex((s) => s.id === stepId)
    if (idx >= 0) {
      r.goto(idx)
      setStepIdx(idx)
    }
  }, [])

  // deep link: /physiology/:topic?step=<stepId> (the "see it in action" links)
  // handles later ?step changes while the page stays mounted
  useEffect(() => {
    if (!file || !runner.current) return
    applyDeepLink(runner.current, file)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search])

  /** Arm the flow's live physiology couplings — the pulsatile cardiac
   *  modulation (bpm + stroke-volume strength from the lab's own sliders)
   *  for cardiovascular topics, and the pH-dependent enzyme activation for
   *  the pancreatic labs — re-applied on every step AND every slider move. */
  const applyCardiacAndActivation = useCallback(() => {
    const f = flow.current
    if (!f || !file) return
    const v = (id: string, fallback: number) => valuesRef.current[id] ?? fallback
    // cardiovascular rhythm: labs that own an HR param pulse the flow; the
    // ejection strength follows stroke volume (a thin bleed thins the wave)
    const hr = v('hr', 0)
    if (hr > 0) {
      const svRef = 70
      const sv = v('sv', svRef)
      f.setCardiac(hr, 0.7 + 0.45 * Math.max(0, Math.min(1.6, sv / svRef)))
    } else {
      f.setCardiac(null)
    }
    // the pancreatic zymogen gate: activation rises with duodenal pH from
    // the gastric-acid floor (4.5) toward the enzyme optimum (~7.5)
    if (file.topic === 'pancreatic-enzymes') {
      const ph = v('duodenal-ph', 6.5)
      f.setActivation(Math.max(0, Math.min(1, (ph - 4.5) / 3)))
    }
  }, [file])

  // runner wiring — step pulses, flows, narration, ending
  useEffect(() => {
    if (!file) return
    const r = new SimRunner(file, {
      onStep: (step, idx) => {
        setStepIdx(idx)
        setEnded(false)
        // couple the 3D pulse rate to the driving parameter (e.g. HR)
        const coupling = timelineCoupling(file, valuesRef.current, topicKeyRef.current)
        const ms = Math.max(420, Math.min(1500, 650 / Math.max(0.4, Math.min(2, 1 / coupling))))
        for (const sid of step.highlight) mgr.current?.pulse(sid, ms)
        // particle flow speed follows the same coupling
        if (step.flow !== 'none') {
          // the pancreatic labs ride the ENZYME flow: zymogen granules
          // along the duct → duodenum path with pH-dependent activation
          const flowKind: FlowOptions['kind'] =
            step.flow === 'chyme' && file.topic === 'pancreatic-enzymes' ? 'enzyme' : step.flow
          if (!flow.current || flowKindRef.current !== flowKind) {
            // retire the outgoing train when the step's flow kind changes (the
            // old code kept the FIRST step's flow forever — the ejection step
            // still rode the venous-return path instead of the arterial loop)
            if (flow.current) {
              flow.current.setActive(false)
              clock.current?.remove(flow.current)
              flow.current.object3d.parent?.remove(flow.current.object3d)
            }
            const spec: FlowOptions = {
              kind: flowKind,
              color:
                flowKind === 'venous-to-heart'
                  ? 'venous'
                  : flowKind === 'pulmonary'
                    ? 'mixed'
                    : flowKind === 'systemic'
                      ? 'arterial'
                      : flowKind === 'filtrate'
                        ? 'filtrate'
                        : flowKind === 'air'
                          ? 'air'
                          : flowKind === 'enzyme'
                            ? 'enzyme'
                            : 'impulse',
              // the bead count and size ride the flow's own anatomy scale
              // (WIG-02): whole-body circuits densify to ~60 visible beads
              // while a nephron-scale flow keeps its compact train
            }
            // the curves come from the LIVE scene's own meshes — the flow
            // threads the real vessels at their true coordinates, and the
            // provider re-arms them when the procedural build upgrades to the
            // real-mesh anatomy (the old hardcoded procedural paths landed
            // near the feet once the mm-space mesh owned the stage)
            const live = mgr.current?.buildFlowCurves(flowKind)
            if (live) spec.curves = live
            spec.curveProvider = () => mgr.current?.buildFlowCurves(flowKind) ?? null
            flow.current = new ParticleFlow(spec)
            flowKindRef.current = flowKind
            mgr.current?.attach(flow.current.object3d)
            if (clock.current) {
              clock.current.add(flow.current)
            } else {
              clock.current = new FlowClock().add(flow.current)
              clock.current.start()
            }
          }
          flow.current.setActive(true)
          flow.current.setSpeed(step.flowRate * (valuesRef.current['flow-speed'] ?? 1) * 0.35 * coupling)
          applyCardiacAndActivation()
        } else if (flow.current) {
          flow.current.setActive(false)
        }
        // auto voice-over: speak the narration of the step that just activated
        if (narrateRef.current && speechSupported()) {
          speak(`step-${step.id}`, `${step.label.en}. ${step.narration.en}`)
        }
      },
      onTick: (() => {
        // throttle React updates to ~12 fps — the runner ticks at rAF rate,
        // but the scrub head / step bar / PV marker don't need 60 fps, and
        // re-rendering this page's tree every frame is what made playback
        // feel janky on low-end machines.
        let lastUi = 0
        return (state) => {
          const now = performance.now()
          // paused seeks always paint immediately; playback repaints at ~12 fps
          if (!state.playing || now - lastUi >= 80) {
            lastUi = now
            setTick((n) => n + 1)
          }
        }
      })(),
      onPlayState: (p) => {
        setPlaying(p)
        // the particle train holds with the timeline — Pause freezes the
        // flow mid-beat; Resume continues from the frozen instant (no reset)
        if (p) clock.current?.resume()
        else clock.current?.pause()
        if (!p && narrateRef.current) stopSpeech()
      },
      onEnd: () => {
        setEnded(true)
        if (narrateRef.current) stopSpeech()
        addNote(file.topic, {
          kind: 'complete',
          label: t('notebook.labelComplete'),
          detail: `${file.steps.length} steps at ${speedRef.current}× speed`,
        })
      },
      onReplay: () => setEnded(false),
    })
    runner.current = r
    // deep link (?step=) — applied after creation so the initial goto is not
    // overwritten by the runner's own step-0 emit
    applyDeepLink(r, file)
    return () => {
      r.dispose()
      clock.current?.stop()
      clock.current = null
      flow.current = null
      flowKindRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file])

  const valuesRef = useRef(values)
  valuesRef.current = values
  const speedRef = useRef(speed)
  speedRef.current = speed
  // the resolved topic key reachable from effects that must not re-run on
  // navigation (the runner wiring reads it once below)
  const topicKeyRef = useRef(topicKey)
  topicKeyRef.current = topicKey

  // couple step durations to the driving parameter (HR etc.) — live
  useEffect(() => {
    if (!file || !runner.current) return
    runner.current.scale = () => timelineCoupling(file, valuesRef.current, topicKeyRef.current)
    setTick((n) => n + 1)
  }, [file, values])

  // the 3D pulse rate and particle speed also follow the driving parameter —
  // re-applied the moment a slider moves (not only at the next step boundary)
  useEffect(() => {
    if (!file) return
    const step = file.steps[Math.min(stepIdx, file.steps.length - 1)]
    if (!step) return
    const coupling = timelineCoupling(file, values)
    const ms = Math.max(420, Math.min(1500, 650 / Math.max(0.4, Math.min(2, 1 / coupling))))
    for (const sid of step.highlight) mgr.current?.pulse(sid, ms)
    if (step.flow !== 'none' && flow.current) {
      flow.current.setSpeed(step.flowRate * (values['flow-speed'] ?? 1) * 0.35 * coupling)
      // the beat and the enzyme gate follow the sliders the moment they move
      applyCardiacAndActivation()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, file])

  useEffect(() => {
    if (runner.current) runner.current.speed = speed
  }, [speed, playing])

  // the global sim-speed preference drives the labs live: when the setting
  // changes the runner follows it immediately (no reload), and the local
  // override UI keeps whatever the user last chose per session (Task 10)
  const simSpeedPref = useThemeStore((s) => s.simSpeed)
  useEffect(() => {
    setSpeed(simSpeedPref)
  }, [simSpeedPref])

  // one-time completion credit
  useEffect(() => {
    if (ended && file) completeLab(file.topic)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended])

  const sceneSystem: SystemId = useMemo(() => {
    // the explicit map covers every shipped topic; a future topic falls back
    // to its own declared system before the cardiovascular last resort
    if (TOPIC_SCENE[topicKey]) return TOPIC_SCENE[topicKey]!
    if (file && file.system !== 'overview' && isSystemId(file.system)) return file.system
    return 'cardiovascular'
  }, [topicKey, file])
  const sceneBuild = useMemo(() => () => buildSystem(sceneSystem), [sceneSystem])

  const nameOf = (sid: string) => structureByIdGlobal(sid)?.structure.name.en ?? sid
  const step = file?.steps[stepIdx] ?? null

  const diagramHot = step ? (step.diagram[0] ?? null) : null

  // the lab claims its OWN 3D surface — an organ picked in the atlas or the
  // explorer never bleeds into the physiology bench, and the lab's own pick
  // survives the round trip (the per-view history contract)
  useSurfaceScope("physiology")
  // the lab's live selection — the SAME contract as an atlas pick: the store
  // selection drives the callout label (the name on the organ), the toolbar's
  // "Selected: …" chip and the Isolate control, so clicking an organ in the
  // lab reads exactly like clicking it in the atlas.
  const labSelected = useViewerStore((s) => s.selected)
  // a live selection forces the callout label on — the atlas' labels contract
  const labLabels = labSelected != null ? true : undefined
  // the active NIH 3D specimen (the lab's model-source catalog) — while one
  // owns the canvas its badge rides the stage with the one-tap return
  const labNihActive = useNihModelStore((s) => s.active)
  const labNihSetActive = useNihModelStore((s) => s.setActive)
  const labNihName = labNihActive != null
    ? (nihTitleOf(`nih-${labNihActive}`) ?? NIH_FALLBACK_MODELS.find((m) => m.id === labNihActive)?.title ?? null)
    : null

  // the specimen follows the lab, exactly like the atlas route: a picked
  // NIH specimen meshes ONE system, so switching to a lab whose system its
  // group does not back releases it — the lab's own anatomy returns instead
  // of a heart specimen hijacking, say, the respiratory bench
  useEffect(() => {
    if (labNihActive == null) return
    const modelSystem = NIH_FALLBACK_MODELS.find((m) => m.id === labNihActive)?.group
    const covers = modelSystem != null ? NIH_SYSTEM_BY_GROUP[modelSystem] : undefined
    if (covers !== sceneSystem) labNihSetActive(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneSystem])

  const focusStructure = (sid: string) => {
    // the unified selection contract: the store selection shows the name
    // callout + the Selected chip (Viewer3D pipes it into the manager), the
    // focus flight and the small-structure pulse keep the lab's emphasis
    useViewerStore.getState().select(sid)
    mgr.current?.focusOn(sid)
    mgr.current?.pulse(sid, 650)
  }

  const clearStructureFocus = () => {
    // a background click deselects — the callout and the chip drop together
    if (useViewerStore.getState().selected == null) return
    useViewerStore.getState().select(null)
  }

  // ---------- graphs: live params + baseline ghost + playhead marker ----------
  const buildGraphsFor = useCallback(
    (vals: Record<string, number>): GraphSpec[] => {
      if (!file) return []
      const v = vals
      // LAB-CLONE: the dispatch keys on the resolved SOURCE topic so a clone
      // draws its source lab's dedicated model curves, not the generic
      // fallback (its own parameter/scenario data still drives them)
      switch (topicKey) {
        case 'cardiac-cycle': {
          const gs = cardiacGraphs({ hr: v['hr'] ?? 72, inotropy: v['inotropy'] ?? 1, preloadMl: v['preload-ml'] ?? 120 })
          // plant the "you are here" operating-point marker on the PV loop
          // (graph 0): the series exists from chart CREATION, so per-tick
          // mutations of its arrays render via refreshKey → setData.
          const pv = gs[0]!
          const markerVol: number[] = [Number.NaN]
          const markerPres: number[] = [Number.NaN]
          pv.data = [...pv.data, markerVol, markerPres]
          pv.opts.series = [
            ...(pv.opts.series as unknown[]),
            { label: 'you are here', stroke: '#e8604c', width: 0, points: { show: true, size: 8 } },
          ]
          return gs
        }
        case 'hemodynamics-lab':
          return hemoGraphs({ hr: v['hr'] ?? 72, sv: v['sv'] ?? 70, svr: v['svr'] ?? 1 })
        case 'gfr-control':
          return gfrGraphs({ ra: v['ra'] ?? 2, re: v['re'] ?? 2, pa: v['pa'] ?? 100, tgf: (v['tgf'] ?? 1) >= 0.5 })
        case 'respiratory-mechanics':
          return respGraphs({ rate: v['rate'] ?? 14, compliance: v['compliance'] ?? 0.06, raw: v['raw'] ?? 2 })
        case 'action-potential':
          return apGraphs({ stim: v['stim'] ?? 1.4, gk: v['gk'] ?? 1 })
        case 'muscle-contraction':
          return muscleGraphs(v['load'] ?? 0.3)
        case 'endocrine-feedback':
          return endoGraphs({ setpoint: v['setpoint'] ?? 15, gain: v['gain'] ?? 1.2, disturbance: v['disturbance'] ?? 1.5 })
        case 'digestion-transit':
          return digestionGraphs({ mealGrams: v['meal-grams'] ?? 500, fiber: v['fiber'] ?? 0.4 })
        case 'hemostasis':
          return hemostasisGraphs({ platelets: v['platelets'] ?? 250, injuryMm: v['injury-mm'] ?? 2 })
        case 'vision-optics':
          return visionGraphs({ objectDistanceCm: v['object-distance-cm'] ?? 25 })
        case 'hearing-cochlea':
          return hearingGraphs({ freqHz: v['frequency-hz'] ?? 440 })
        case 'ovarian-cycle':
          return ovarianGraphs({ cycleDays: v['cycle-days'] ?? 28 })
        case 'chemoreception':
          return chemoGraphs({ stimulusMin: v['stimulus-min'] ?? 0.5 })
        case 'systemic-circulation':
          return circulationGraphs({ svr: v['svr'] ?? 1, co: v['co'] ?? 5 })
        case 'nephron-transport':
          return nephronGraphs({ gfr: v['gfr'] ?? 1, aldosterone: v['aldosterone'] ?? 1, adh: v['adh'] ?? 0.5 })
        case 'acid-base-balance':
          return acidBaseGraphs({ hco3: v['hco3'] ?? 24, pco2: v['pco2'] ?? 40 })
        case 'autonomic-nervous-system':
          return autonomicGraphs({ sympTone: v['symp-tone'] ?? 30, paraTone: v['para-tone'] ?? 40, reflexGain: v['reflex-gain'] ?? 4 })
        case 'synaptic-transmission':
          return synapticGraphs({ caInflux: v['ca-influx'] ?? 60, vesiclePool: v['vesicle-pool'] ?? 100, receptorDensity: v['receptor-density'] ?? 70, achE: v['ach-e'] ?? 100 })
        case 'gas-exchange-transport':
          return gasExchangeGraphs({ fio2: v['fio2'] ?? 21, va: v['va'] ?? 4.8, hb: v['hb'] ?? 15, p50: v['p50'] ?? 27 })
        case 'immune-response':
          return immuneGraphs({ dose: v['dose'] ?? 1, innate: v['innate'] ?? 1, latency: v['latency'] ?? 6 })
        case 'thermoregulation':
          return thermoGraphs({ metabolic: v['metabolic'] ?? 1, envTemp: v['env-temp'] ?? 22, sweat: v['sweat'] ?? 1 })
        case 'calcium-homeostasis':
          return calciumGraphs({ intake: v['intake'] ?? 1, pth: v['pth'] ?? 1, vitD: v['vitd'] ?? 1 })
        case 'ans-pharmacology':
          // the drug–drug interaction figure — the bench sliders speak through
          // EffectiveKe inside the model (see pkParamsOf for the honest mapping)
          return pkInteractionGraphs(pkParamsOf(v))
        case 'multi-system-integration':
          return multiOrganGraphs({
            respRate: v['resp-rate'] ?? 14,
            tidalVolume: v['tidal-volume'] ?? 500,
            fio2: v['fio2'] ?? 21,
            svrFactor: v['svr'] ?? 1,
            coFactor: v['co'] ?? 1,
            mapTarget: v['map-target'] ?? 90,
          })
        default:
          // every remaining lab still gets honest graphs derived from its
          // own declared calculators, parameter ranges and scenarios
          return genericLabGraphs(file, v)
      }
    },
    [file, topicKey],
  )

  useEffect(() => {
    if (!file) return
    const current = buildGraphsFor(values)
    if (!pinBaseline) {
      setGraphs(current)
      return
    }
    // baseline ghost: overlay the default-parameter curves as dashed series.
    // uPlot has ONE x column, so each ghost keeps its own x samples by
    // concatenating both x arrays and null-padding the foreign span — the
    // ghost renders in its true coordinates (its own cycle length / volumes)
    // instead of being resampled onto the current axis.
    const ghost = buildGraphsFor(defaults)
    const merged = current.map((g, i) => {
      const gh = ghost[i]
      if (!gh || gh.data.length <= 1) return g
      // category-axis graphs (labels mapped onto numeric ticks) cannot be
      // meaningfully overlaid — the ghost would duplicate the tick indices
      if (g.category || gh.category) return g
      const firstX = g.data[0]?.[0]
      if (typeof firstX === 'string' || typeof gh.data[0]?.[0] === 'string') return g
      const gLen = (g.data[0] as unknown[]).length
      const ghLen = (gh.data[0] as unknown[]).length
      const nullsG = Array<number | null>(ghLen).fill(null)
      const nullsGh = Array<number | null>(gLen).fill(null)
      const data: (string | number | null)[][] = [
        [...(g.data[0] as (string | number)[]), ...(gh.data[0] as (string | number)[])],
      ]
      for (let c = 1; c < g.data.length; c++) {
        const col = g.data[c] as (string | number)[]
        data.push([...col, ...nullsG])
      }
      for (let c = 1; c < gh.data.length; c++) {
        const col = gh.data[c] as (string | number)[]
        data.push([...nullsGh, ...col])
      }
      const series = [
        ...(g.opts.series as unknown[]),
        ...(gh.opts.series as Record<string, unknown>[]).slice(1).map((s) => ({
          ...s,
          label: `${s.label} — baseline`,
          dash: [4, 4],
          width: 1.4,
          stroke:
            typeof s.stroke === 'string' && /^#[0-9a-f]{6}$/i.test(s.stroke)
              ? `${s.stroke}9a`
              : s.stroke,
          fill: undefined,
          points: { show: false },
        })),
      ]
      return { ...g, data, opts: { ...g.opts, series } }
    })
    setGraphs(merged)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, values, pinBaseline, buildGraphsFor])

  // PV-loop "you are here" marker — the marker series is baked into the spec
  // at build time (see buildGraphsFor), so the chart is CREATED with the
  // extra series present; per tick we only mutate its arrays in place and
  // refresh via refreshKey (no chart recreation, no series change).
  const pvMarker = useRef<{ vol: number[]; pres: number[] } | null>(null)
  useEffect(() => {
    if (!file || topicKey !== 'cardiac-cycle' || graphs.length === 0) return
    const g = graphs[0]!
    // adopt the LIVE marker arrays from the spec (found by series label, so
    // it also works when the baseline merge appended ghost columns after it)
    const series = g.opts.series as { label?: string }[]
    const idx = series.findIndex((s) => s.label === 'you are here')
    if (idx >= 1 && g.data.length > idx + 1) {
      pvMarker.current = { vol: g.data[idx]! as number[], pres: g.data[idx + 1]! as number[] }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graphs, topicKey, pinBaseline])

  // per-tick marker + playhead (throttled to ~8 fps — plenty for a cursor)
  const [playhead, setPlayhead] = useState<number | null>(null)
  useEffect(() => {
    if (!file || !runner.current) return
    if (topicKey !== 'cardiac-cycle') return
    const r = runner.current
    if (r.state.ended) return
    // the phase the story has actually reached: the CURRENT step maps onto
    // its anatomical window of the cardiac cycle (atrial-kick → the a-wave,
    // ivc → isovolumic contraction, …), and the playhead eases through the
    // window by the step's own progress — the chart cursor, the PV marker
    // and the narrated phase can never disagree again
    const phase = cardiacPhaseOfRunner(r, file, valuesRef.current)
    const hr = valuesRef.current['hr'] ?? 72
    setPlayhead(phase * cardiacPhases(hr).cycle)
    const m = pvMarker.current
    if (m) {
      const w = wiggerSeries(phase, {
        hr,
        inotropy: valuesRef.current['inotropy'] ?? 1,
        preloadMl: valuesRef.current['preload-ml'] ?? 120,
      })
      m.vol[0] = Math.round(w.volume)
      m.pres[0] = Math.round(w.lv)
    }
  }, [tick, file, topicKey])

  // seek from a graph cursor drag (bidirectional playhead) — only the
  // cardiac-cycle graphs carry one: the Wiggers plot maps time → phase, the
  // PV loop maps the dragged (x, y) point to the nearest loop sample. Other
  // graphs have non-time or category axes, so seeking from them is disabled
  // (it previously produced NaN and silently froze playback).
  const seekFromGraph = (x: number, y: number, graphIdx: number) => {
    if (!file || !runner.current || topicKey !== 'cardiac-cycle') return
    if (!Number.isFinite(x)) return
    const r = runner.current
    const hr = valuesRef.current['hr'] ?? 72
    const w = cardiacPhases(hr)
    let phase = -1
    if (graphIdx === 0) {
      // PV loop — nearest loop sample in (volume, pressure) space
      let bestDist = Infinity
      for (let i = 0; i <= 120; i++) {
        const ph = i / 120
        const s = wiggerSeries(ph, {
          hr,
          inotropy: valuesRef.current['inotropy'] ?? 1,
          preloadMl: valuesRef.current['preload-ml'] ?? 120,
        })
        const d = (s.volume - x) ** 2 + (s.lv - y) ** 2
        if (d < bestDist) {
          bestDist = d
          phase = ph
        }
      }
    } else {
      // Wiggers — x is seconds within the cycle, wrapped onto the phase
      phase = ((x / w.cycle) % 1 + 1) % 1
    }
    if (phase < 0) return
    // map the phase back onto the TIMELINE: the step whose anatomical window
    // contains it, at the matching relative progress
    const seekSeconds = phaseToTimelineSeconds(phase, r, file, hr)
    if (seekSeconds != null) r.seek(seekSeconds)
    if (narrateRef.current) stopSpeech()
  }

  // ---------- keyboard: space, ,/., arrows, n ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      switch (e.key) {
        case ' ':
          e.preventDefault()
          runner.current?.toggle()
          break
        case ',':
          runner.current?.nudge(-0.5)
          break
        case '.':
          runner.current?.nudge(0.5)
          break
        case 'ArrowLeft':
          runner.current?.prev()
          break
        case 'ArrowRight':
          runner.current?.next()
          break
        case 'n':
        case 'N':
          setNarrate((v) => !v)
          break
        default:
          return
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const logNote = (
    kind: 'scenario' | 'params' | 'measurement' | 'prediction' | 'selfcheck',
    label: string,
    detail?: string,
  ) => {
    if (file) addNote(file.topic, { kind, label, detail })
  }

  // auto-log bookkeeping — refs shared by armScenario / reset / the debouncer
  const skipAutoLog = useRef(false)
  const lastLoggedLine = useRef('')

  const armScenario = (s: SimScenario) => {
    // scenario arming logs its own entry — suppress the follow-up auto-log
    skipAutoLog.current = true
    setValues((v) => ({ ...v, ...s.values }))
    logNote('scenario', s.label.en, paramLine(file!, s.values))
  }

  // auto-log the bench: parameter values + computed readouts land in the
  // notebook (debounced) whenever the user settles on a new parameter mix —
  // the notebook becomes a passive lab journal, not a manual transcript.
  useEffect(() => {
    if (!file || file.params.length === 0) return
    const timer = window.setTimeout(() => {
      const line = paramLine(file, values)
      if (!line || line === lastLoggedLine.current) return
      if (skipAutoLog.current) {
        skipAutoLog.current = false
        lastLoggedLine.current = line
        return
      }
      lastLoggedLine.current = line
      const readouts = file.formulas
        .filter((f) => f.calc)
        .map((f) => {
          const v = runCalc(f.calc!, values)
          return v == null ? null : `${f.calc!.result} ${fmtVal(v, f.calc!.digits ?? 2)} ${f.calc!.unit}`
        })
        .filter(Boolean)
        .join(' · ')
      addNote(file.topic, {
        kind: 'params',
        label: t('notebook.labelBenchSet'),
        detail: readouts ? `${line} — ${readouts}` : line,
      })
    }, 1600)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, file])

  /** the lab's primary structure — the fallback SM-2 link for scenarios
   *  that don't name their own structure (most-highlighted across steps) */
  const primarySid = useMemo(() => {
    if (!file) return null
    const counts = new Map<string, number>()
    for (const st of file.steps) {
      for (const h of st.highlight) counts.set(h, (counts.get(h) ?? 0) + 1)
    }
    let best: string | null = null
    let bestN = 0
    for (const [sid, n] of counts) {
      if (n > bestN) {
        best = sid
        bestN = n
      }
    }
    return best
  }, [file])

  /** scenario verdict: notebook entry + mastery + SM-2 grade on the linked
   *  structure's card (correct = easy, wrong = again) — AND the scenario's
   *  own SR lab card (LAB-SR-01): every verdict schedules the scenario card
   *  itself into the daily-rounds queue, so the labs' clinical predictions
   *  resurface as flashcards on exactly the SM-2 cadence the quiz rides. */
  const answerScenario = (s: SimScenario, _chosen: number, ok: boolean) => {
    logNote(
      'prediction',
      `${s.label.en} — ${ok ? t('physio.predictionRight') : t('physio.predictionWrong')}`,
      s.explanation.en,
    )
    // a verdict can only fire while the lab is loaded — the guard satisfies
    // the type reader; the early return mirrors the structure path below
    if (!file) return
    // the scenario's own lab card always grades (the card id is stable and
    // shared with the flashcards session, so the history carries over)
    const cardId = labScenarioCardId(file.topic, s.id)
    setFlashcard(cardId, review(getFlashcard(cardId) ?? newCard(), ok ? 5 : 1))
    const sid = s.structure ?? primarySid
    if (!sid) return
    addResult(sid, ok)
    setFlashcard(sid, review(getFlashcard(sid) ?? newCard(), ok ? 5 : 1))
  }

  // ——— BIO-IMP: the local biometric import on the cardio benches ———
  // a small hidden file input + the honest summary chip: the file parses in
  // the browser (DOMParser / JSON / CSV), never leaves the device, and the
  // resting heart rate writes the hr slider through the same path every
  // slider change rides
  const [bioSummary, setBioSummary] = useState<BiometricSummary | null>(null)
  const [bioBusy, setBioBusy] = useState(false)
  const bioInputRef = useRef<HTMLInputElement | null>(null)
  const onBioFile = (picked: File | null) => {
    if (!picked) return
    setBioBusy(true)
    ReadBiometricFile(picked)
      .then((s) => {
        setBioSummary(s)
        toast.success(t('physioLabs.bioImported', { n: s.samples }))
        logNote(
          'measurement',
          t('physioLabs.importBiometrics'),
          `${t('physioLabs.bioChipRest')} ${s.restingHr} bpm · ${t('physioLabs.bioChipSpo2')} ${s.meanSpo2}%`,
        )
      })
      .catch(() => toast.error(t('physioLabs.bioParseError')))
      .finally(() => {
        setBioBusy(false)
        if (bioInputRef.current) bioInputRef.current.value = ''
      })
  }
  const applyRestingHr = () => {
    const p = file?.params.find((x) => x.id === 'hr')
    if (!p || !bioSummary || !(bioSummary.restingHr > 0)) {
      toast.error(t('physioLabs.bioNoRestHr'))
      return
    }
    // clamp into the parameter's own bounds and snap to its slider grid —
    // the rounded value ParamSlider renders for the same setting
    const snapped =
      p.min + Math.round((Math.min(p.max, Math.max(p.min, bioSummary.restingHr)) - p.min) / p.step) * p.step
    skipAutoLog.current = true
    setValues((old) => ({ ...old, hr: +snapped.toFixed(4) }))
    logNote(
      'params',
      t('physioLabs.useRestingHr'),
      `${t('physioLabs.bioChipRest')} ${Math.round(bioSummary.restingHr)} bpm → ${Math.round(snapped)} bpm`,
    )
  }

  // ——— RAND-SCEN: the hidden-diagnosis challenge card — a seeded deal drops
  // one of the eight stress states onto the sliders, the name stays hidden
  // until the reveal, and the grade reads the lab's own normal bands ———
  const [challenge, setChallenge] = useState<{ scenario: StressScenario; seed: number } | null>(null)
  const [challengeRevealed, setChallengeRevealed] = useState(false)
  const [challengeOffenders, setChallengeOffenders] = useState<string[] | null>(null)
  const dealChallenge = () => {
    if (!file) return
    // a fresh challenge number every deal — shown on the card, and the same
    // number always replays the same case (the deal is deterministic in it)
    const seed = (Math.floor(Date.now() / 1000) % 90000) + 1000
    const scenario = RandomScenarioForLab(file.params, seed)
    if (!scenario) return
    const applied = ApplyScenario(file.params, scenario)
    skipAutoLog.current = true
    setValues((old) => ({ ...old, ...applied }))
    setChallenge({ scenario, seed })
    setChallengeRevealed(false)
    setChallengeOffenders(null)
    logNote('scenario', t('physioLabs.scenarioDealt'), t('physioLabs.challengeSeed', { seed }))
  }
  const checkStability = () => {
    if (!file || !challenge) return
    const offenders = StabilizationOffenders(file.params, values)
    setChallengeOffenders(offenders)
    const ok = offenders.length === 0
    const names = offenders.map((pid) => file.params.find((p) => p.id === pid)?.label.en ?? pid)
    logNote(
      'scenario',
      `${challenge.scenario.title} — ${ok ? t('physioLabs.scenarioCheckOk') : t('physioLabs.scenarioCheckFail', { n: offenders.length })}`,
      ok ? undefined : t('physioLabs.scenarioOffenders', { list: names.join(', ') }),
    )
    if (ok) toast.success(t('physioLabs.scenarioCheckOk'))
  }
  const revealChallenge = () => {
    if (!challenge) return
    setChallengeRevealed(true)
    logNote(
      'scenario',
      `${t('physioLabs.revealDiagnosis')}: ${challenge.scenario.title}`,
      t(challenge.scenario.teachingNoteKey),
    )
  }
  // the live perfusion readout the challenge card shows on the multi-organ bench
  const challengeMap = useMemo(() => {
    if (topicKey !== 'multi-system-integration') return null
    return MultiOrganState({
      respRate: values['resp-rate'] ?? 14,
      tidalVolume: values['tidal-volume'] ?? 500,
      fio2: values['fio2'] ?? 21,
      svrFactor: values['svr'] ?? 1,
      coFactor: values['co'] ?? 1,
      mapTarget: values['map-target'] ?? 90,
    })
     
  }, [topicKey, values])
  // the honest exposure verdict chip on the ans-pharmacology bench — the same
  // EffectiveKe math the overlay and the figure run, summarized in words
  const pkVerdict = useMemo(() => {
    if (topicKey !== 'ans-pharmacology') return null
    return InteractionVerdict(pkParamsOf(values))
     
  }, [topicKey, values])

  if (loadError) {
    // retryable failure card — a broken fetch must never strand the lab on
    // a bare text line (icon + message + Retry re-running the load)
    return (
      <section className="mx-auto max-w-7xl px-4 py-5 sm:px-6 al-in al-lab-shell" role="alert">
        <div className="al-skel-error grid min-h-[420px] place-items-center rounded-2xl border border-danger/25 p-6 text-center">
          <div className="grid justify-center gap-3">
            <AlertTriangle className="mx-auto size-10 text-danger" aria-hidden />
            <div className="grid gap-1">
              <p className="text-lg font-black text-ink">{t('common.error')}</p>
              <p className="text-sm text-ink-soft">{t('common.loadSlow')}</p>
            </div>
            <Button onClick={() => setRetryToken((n) => n + 1)} className="mx-auto">
              <RotateCcw className="size-4" />
              {t('common.retry')}
            </Button>
            {/* screen readers hear the failure the moment it surfaces */}
            <span className="sr-only" role="status" aria-live="polite">
              {t('common.error')}
            </span>
          </div>
        </div>
      </section>
    )
  }

  if (!file) {
    // the loading branch announces itself to assistive tech and sketches the
    // lab layout with a skeleton card instead of a bare text line
    return (
      <section className="mx-auto max-w-7xl px-4 py-5 sm:px-6 al-in al-lab-shell" role="status" aria-busy="true">
        <span className="sr-only">{t('common.loading')}</span>
        <SkeletonCard rows={5} media mediaHeight={280} />
      </section>
    )
  }

  const hasLab = file.modes.includes('lab') && graphs.length > 0
  const doneBefore = completedLabs[file.topic] != null

  // ——— the merged Lab studio — its rail sections and the running one ———
  // the calculator count gates the measurements / calculators sections
  const calcCount = file.formulas.filter((f) => f.calc).length
  // the WORKBENCH gate: the bench section now carries the sliders, the live
  // measurements AND the response curves together — one shared parameter
  // state driving everything, which is the whole point of a lab bench
  const hasWorkbench = file.params.length > 0 || calcCount > 0 || hasLab
  const studioSections: StudioSectionSpec[] = []
  if (hasWorkbench) {
    studioSections.push({
      id: 'bench',
      label: file.params.length > 0 ? t('physio.labBenchTitle') : t('physio.measurementsTitle'),
      description: t('physio.labBenchDesc'),
      genIcon: 'lab-knob',
      count: file.params.length + graphs.length + calcCount || undefined,
    })
  }
  if ((file.scenarios?.length ?? 0) > 0) {
    studioSections.push({
      id: 'scenarios',
      label: t('physio.scenariosShort'),
      description: t('physio.scenariosHint'),
      icon: FlaskConical,
      count: file.scenarios!.length,
    })
    // the lab→case bridge (LAB-CASE-01): every scenario is also a PATIENT —
    // the clinical-case engine over the lab's own parameters
    studioSections.push({
      id: 'patients',
      label: t('physio.caseBridgeShort'),
      description: t('physio.caseBridgeHint'),
      icon: Stethoscope,
      count: file.scenarios!.length,
    })
  }
  studioSections.push({
    id: 'formulas',
    // the rail label is short; the section header + tooltip carry the full name
    label: t('physio.formulasShort'),
    description: t('physio.formulasDesc'),
    icon: Sigma,
    count: file.formulas.length,
  })
  if (calcCount > 0) {
    studioSections.push({
      id: 'calculators',
      label: t('physio.calculators'),
      description: t('physio.calcSectionDesc'),
      icon: Calculator,
      count: calcCount,
    })
  }
  studioSections.push({
    id: 'notebook',
    label: t('physio.notebook'),
    description: t('physio.notebookNote'),
    icon: NotebookPen,
    count: notebookCount,
  })
  if ((file.selfCheck?.length ?? 0) > 0) {
    studioSections.push({
      id: 'selfcheck',
      label: t('physio.selfCheck'),
      description: t('physio.selfCheckHint'),
      icon: ListChecks,
    })
  }
  // a hidden active section (fresh topic) falls back to the first entry
  const activeStudioSection = studioSections.some((s) => s.id === studioSection)
    ? studioSection
    : (studioSections[0]?.id ?? 'formulas')

  // the lab page stretches to the atlas' wide workspace container so the 3D
  // stage + step rail get real estate; the reading header below stays capped
  // at a comfortable measure
  return (
    <section
      ref={sectionRef}
      className="mx-auto max-w-[112rem] px-4 py-5 sm:px-6 al-in al-lab-shell"
    >
      {/* ——— reading header — breadcrumb + hero: the hero card spans the SAME
          width as the stage player below (one continuous workspace column —
          the old max-w-5xl cap left the header visibly narrower than the
          player and the blocks read as disconnected) (PAGE-TIMELINE anchor:
          stop 1) ——— */}
      <div id="sim-hero" className="scroll-mt-28">
        {/* ——— location line — the same breadcrumb language the 3D atlas
            carries, so both studios share one wayfinding pattern ——— */}
        <nav aria-label={t('physio.hub')} className="pb-3" data-print-hide>
          <ol className="breadcrumb mb-0 min-w-0 flex-wrap text-[0.6875rem] font-semibold">
            <li className="breadcrumb-item">
              <Link to="/" className="d-inline-flex align-items-center gap-1">
                <Home className="size-3 shrink-0" aria-hidden />
                {t('nav.home')}
              </Link>
            </li>
            <li className="breadcrumb-item whitespace-nowrap">
              <Link to="/physiology">{t('physio.hub')}</Link>
            </li>
            <li className="breadcrumb-item active" aria-current="page">
              <span className="max-w-[9rem] truncate sm:max-w-[16rem]" title={file.title.en}>
                {file.title.en}
              </span>
            </li>
          </ol>
        </nav>
        {/* ——— lab hero — an engraved instrument panel on the blueprint
            workbench (the al-lab-card chrome carries the hairline, hover
            lift and theme-true shadow) ——— */}
        <div className="al-lab-card relative overflow-hidden rounded-2xl">
          <span aria-hidden className="al-lab-ridge absolute inset-x-0 top-0" />
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 p-4 pt-5">
            {/* the hero text column — UNCASED (the old max-w-3xl left the
                summary wrapping at ~10 words per line on a wide stage while
                the card beside it stretched away); the paragraph owns the
                full hero width and wraps naturally to the edge */}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {/* the content-language notice (LAB-AR-01): the lab's study
                    content ships English (the .en fields render verbatim)
                    while the whole instrument UI speaks the chosen locale —
                    the honest label says so in EVERY non-English language,
                    not only Arabic, instead of leaving the mix unexplained */}
                {i18n.language !== 'en' && i18n.language != null && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Badge variant="outline" className="cursor-help gap-1" dir="ltr">
                        EN
                      </Badge>
                    </TooltipTrigger>
                    <TooltipContent>{t('physio.contentLanguageEN')}</TooltipContent>
                  </Tooltip>
                )}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Badge className="cursor-help capitalize">{file.system}</Badge>
                  </TooltipTrigger>
                  <TooltipContent>{t('physio.systemBadgeHint')}</TooltipContent>
                </Tooltip>
                {file.modes.map((m) => (
                  <Tooltip key={m}>
                    <TooltipTrigger asChild>
                      <Badge variant="outline" className="cursor-help">
                        {t(`physio.modes.${m}`)}
                      </Badge>
                    </TooltipTrigger>
                    <TooltipContent>{t(`physio.modes.${m}`)}</TooltipContent>
                  </Tooltip>
                ))}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Badge variant="amber" className="cursor-help">
                      {file.steps.length} {t('physio.stepsShort')}
                    </Badge>
                  </TooltipTrigger>
                  <TooltipContent>{t('physio.durationTip')}</TooltipContent>
                </Tooltip>
                {doneBefore && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Badge variant="outline" className="cursor-help border-primary/50 text-primary">
                        <Trophy className="mr-1 size-3" />
                        {t('physio.completedBefore')}
                      </Badge>
                    </TooltipTrigger>
                    <TooltipContent>{t('physio.completedBeforeHint')}</TooltipContent>
                  </Tooltip>
                )}
              </div>
              <h1 className="pt-2.5 text-2xl font-black leading-tight tracking-tight sm:text-3xl">
                {file.title.en}
              </h1>
              <div className="flex items-start gap-2 pt-2">
                <p className="min-w-0 flex-1 text-sm leading-relaxed text-ink-soft">
                  {file.summary.en}
                </p>
                <SpeakButton
                  id={`sum-${file.topic}`}
                  text={file.summary.en}
                  label={t('common.readAloud')}
                  className="-mt-0.5 shrink-0"
                />
              </div>
              {/* PRINT-V2: the lab's own action row — the print (browser →
                  Save as PDF, printing THIS lab's document through the
                  registered scope) and the worksheet PDF ride directly under
                  the summary they act on, replacing the far-corner stack */}
              <div className="flex flex-wrap items-center gap-2 pt-3" data-noprint>
                <PagePrintButton compact />
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => setWorksheetOpen(true)}
                    >
                      <FileText className="size-3.5" aria-hidden />
                      {t('physio.wsLabButton')}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t('physio.wsLabButtonHint')}</TooltipContent>
                </Tooltip>
              </div>
            </div>
            <div className="flex flex-col items-end gap-3" data-print-hide>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    to="/physiology"
                    className="text-sm font-semibold text-ink-soft hover:text-primary"
                  >
                    {t('physio.hub')} →
                  </Link>
                </TooltipTrigger>
                <TooltipContent>{t('physio.hubLinkHint')}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="grid w-44 cursor-help justify-items-end gap-1.5">
                    <span className="text-xs font-bold text-ink-faint">
                      {t('physio.topic')} {stepIdx + 1}/{file.steps.length}
                    </span>
                    <Progress value={((stepIdx + 1) / file.steps.length) * 100} />
                  </div>
                </TooltipTrigger>
                <TooltipContent>{t('physio.heroProgressHint')}</TooltipContent>
              </Tooltip>
            </div>
          </div>

          {/* learning objectives — a comfortable, CENTERED wrapping pill row:
              each objective is a self-sized chip (icon + text, vertically
              centered BOTH ways — the row centers the wrapped lines and each
              pill centers its own content) that flows and wraps at whatever
              width the viewport offers — few pills read as a centered strip,
              many wrap to fill. The row keeps its own margins off the pills
              (px-4 py-3 band, gap-2 gutters) so nothing ever touches. */}
          {file.objectives && file.objectives.en.length > 0 && (
            <div className="flex flex-wrap content-center items-center justify-center gap-2 border-t border-line bg-bg-soft/40 px-4 py-3">
              {file.objectives.en.map((o, i) => (
                <Tooltip key={i}>
                  <TooltipTrigger asChild>
                    <p
                      className="flex max-w-full cursor-help items-center gap-1.5 self-center rounded-full border border-line/70 bg-surface px-3 py-1.5 text-center text-[0.75rem] font-semibold leading-snug text-ink-soft"
                    >
                      <ListChecks className="size-3.5 shrink-0 self-center text-primary" aria-hidden />
                      <span className="min-w-0 text-balance">{o}</span>
                    </p>
                  </TooltipTrigger>
                  <TooltipContent>{o}</TooltipContent>
                </Tooltip>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ——— view switcher — the lab's two modes as one compact instrument
          switch: two self-sized pill triggers (icon + label) riding a sunken
          al-lab-switch bed, CENTERED as a group with a clear margin band
          around them (the bed hugs its items through its own padding, so the
          pills never stretch to fill the bar and always keep breathing room
          between each other and the bed's edges). The one-line description
          rides the tooltip, so the switch stays slim while teaching itself.
          A margin band above and below separates the hero above and the
          workspace below — the switch never glues to the content it governs. ——— */}
      <div className="flex flex-wrap items-center justify-center gap-3 py-4" data-print-hide>
        <Tabs value={view} onValueChange={(v) => setView(v as LabView)} className="min-w-0">
          <TabsList
            aria-label={t('physio.viewsLabel')}
            className="al-lab-switch h-auto w-auto flex-nowrap justify-center gap-1.5 rounded-2xl p-1.5"
          >
            {LAB_VIEWS.map(({ id, icon: Icon, step }) => (
              <Tooltip key={id}>
                <TooltipTrigger asChild>
                  <TabsTrigger
                    value={id}
                    className={cn(
                      'group h-9 min-w-0 shrink items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold capitalize shadow-none transition-all',
                      // the page renders its own view content (no TabsContent),
                      // so Radix never flips data-state to active here — the
                      // running view is styled EXPLICITLY by the live state
                      view === id
                        ? 'al-lab-switch-on bg-primary-soft text-primary shadow-sm'
                        : 'text-ink-soft',
                    )}
                  >
                    {/* the workflow step number — the workflow bar's ordered beat */}
                    <span
                      aria-hidden
                      className={cn(
                        'grid size-5 place-items-center rounded-full font-mono text-[0.625rem] font-black tabular-nums transition-colors',
                        view === id
                          ? 'bg-primary text-primary-ink'
                          : 'bg-surface-2 text-ink-faint group-hover:text-primary',
                      )}
                    >
                      {step}
                    </span>
                    <Icon className="size-4 shrink-0 transition-colors" aria-hidden />
                    <span className="truncate">{t(`physio.view_${id}`)}</span>
                  </TabsTrigger>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  <p className="font-bold">{t(`physio.view_${id}`)}</p>
                  <p className="text-[0.6875rem] opacity-80">{t(`physio.viewDesc_${id}`)}</p>
                </TooltipContent>
              </Tooltip>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {/* ——————— end-of-run card ——————— */}
      <AnimatePresence>
        {ended && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="al-lab-card relative mb-3 overflow-hidden rounded-2xl"
            aria-live="polite"
          >
            <span aria-hidden className="al-lab-ridge absolute inset-x-0 top-0" />
            <div className="grid gap-4 p-4 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center">
              <div className="grid size-14 place-items-center rounded-2xl bg-primary-soft">
                <Trophy className="size-7 text-primary" />
              </div>
              <div>
                <h2 className="text-lg font-black tracking-tight text-primary">
                  {t('physio.labComplete')}
                </h2>
                {file.takeaways && file.takeaways.en.length > 0 ? (
                  <ol className="grid gap-1 pt-2">
                    {file.takeaways.en.map((tk, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-ink-soft">
                        <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-primary-soft text-[0.5625rem] font-black text-primary">
                          {i + 1}
                        </span>
                        {tk}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="pt-1 text-sm text-ink-soft">{t('physio.runEndedBody')}</p>
                )}
              </div>
              <div className="grid gap-2" data-noprint>
                <Button onClick={() => runner.current?.replay()}>
                  <RotateCcw className="size-4" />
                  {t('physio.replay')}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    // jump straight into the studio's self-check section
                    setStudioSection('selfcheck')
                    setView('studio')
                  }}
                >
                  {t('physio.goSelfCheck')}
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ══════════════════ WATCH ══════════════════ */}
      {/* the two lab views crossfade through one keyed gate — the switch
          reads as a fluid instrument change, not a hard cut (framer's
          reduced-motion discipline keeps it instant under the switches) */}
      <AnimatePresence mode="wait" initial={false}>
      {view === 'watch' && (
        <motion.div
          key="view-watch"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="mt-0"
        >
          {/* below lg the stations ride as the horizontal track above the stage */}
          <div className="lg:hidden" data-print-hide>
            <StepRail file={file} stepIdx={stepIdx} onGoto={(i) => runner.current?.goto(i)} />
          </div>
          {/* the lab workspace — the atlas' left-sidebar pattern: a sticky step
              timeline on the LEFT, the wide 3D stage + step detail + diagram
              study card stacking in the right column (the tighter gap-3
              rhythm keeps the instrument column reading as one console) */}
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[17.5rem_minmax(0,1fr)]">
            <aside
              aria-label={t('physio.steps')}
              className="hidden min-w-0 lg:sticky lg:block lg:top-[11rem] xl:top-[8.5rem]"
              data-print-hide
            >
              <StepRail
                file={file}
                stepIdx={stepIdx}
                onGoto={(i) => runner.current?.goto(i)}
                orientation="vertical"
                className="lg:max-h-[calc(100vh-13rem)] xl:max-h-[calc(100vh-10.5rem)]"
              />
            </aside>
            <div className="grid min-w-0 gap-3">
              {/* the live 3D model and its control panel — the SAME design the
                  atlas uses (viewer stage on top, the full control bar
                  BENEATH it, never floating over the anatomy): layer
                  visibility, cross-section, transparency, quality, body
                  model, camera pad, isolate / rotate / x-ray / screenshot,
                  labels — one control language across both studios. The stage
                  carries the atlas' definite viewport-derived height directly
                  (a WebGL canvas needs one) so the model area is large and
                  stable, and the pane grows with the wrapped control rows
                  below instead of ever crushing them. The al-lab-stage class
                  draws the instrument bezel + corner reticles. */}
              {/* the lab stage — the live 3D model and its control panel
                  (PAGE-TIMELINE anchor: the stage is the timeline's 2nd stop) */}
              <div id="sim-stage" className="flex scroll-mt-28 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card" data-print-hide>
                <div className="al-lab-stage relative h-[648px] shrink-0 sm:h-[744px] lg:h-[max(50rem,calc(100vh-12rem))]">
                  <Viewer3D
                    build={sceneBuild}
                    onReady={(m) => {
                      mgr.current = m
                      setMgrVersion((n) => n + 1)
                    }}
                    onPick={(sid) => {
                      // picking a structure in the lab selects it — the name
                      // callout, the Selected chip and Isolate all engage,
                      // exactly like an atlas pick; a background click drops
                      // the selection again
                      if (sid) focusStructure(sid)
                      else clearStructureFocus()
                    }}
                    nameOf={nameOf}
                    fallbackDiagram={file.diagram}
                    realFor={sceneSystem}
                    labels={labLabels}
                    nih
                  />
                  {/* the per-topic 3D lab overlay — bead kinetics, dioramas and
                      body-space markers driven by the bench sliders (registry:
                      physiology-engine/bodyOverlays). Rides the SAME extra-group
                      channel the particle flows use, and rebuilds when the
                      real-mesh GLB takes the stage. */}
                  <Lab3DOverlay
                    mgr={mgr.current}
                    mgrVersion={mgrVersion}
                    topic={topicKey}
                    values={values}
                    system={sceneSystem}
                  />
                  {/* the stage badge — the live-model chip, or the NIH
                      specimen's provenance badge with the one-tap return to
                      the lab's own anatomy while a public-domain specimen
                      owns the canvas (the atlas' badge contract) */}
                  {labNihActive != null ? (
                    <span className="absolute left-3 top-3 z-10 d-inline-flex max-w-[min(24rem,80%)] items-center gap-1.5 rounded-full border border-primary/40 bg-surface/90 px-3 py-1 text-xs font-bold text-ink shadow-card backdrop-blur-sm">
                      <Boxes className="size-3.5 shrink-0 text-primary" aria-hidden />
                      <span className="min-w-0 truncate">NIH 3D · {labNihName ?? labNihActive}</span>
                      <button
                        type="button"
                        onClick={() => labNihSetActive(null)}
                        className="ml-1 shrink-0 rounded-full bg-primary px-2 py-0.5 text-[0.6875rem] font-bold text-primary-ink transition-transform hover:scale-105"
                      >
                        {t('atlas.source.backToAtlas')}
                      </button>
                    </span>
                  ) : (
                    <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-ink/80 px-3.5 py-1.5 text-xs font-bold text-bg backdrop-blur-sm">
                      {t('physio.liveModel')}
                    </span>
                  )}
                  {narrate && step && (
                    <div className="pointer-events-none absolute inset-x-3 top-14 rounded-xl bg-ink/85 px-4 py-2.5 backdrop-blur-sm">
                      <p className="line-clamp-3 text-xs font-semibold leading-relaxed text-bg">
                        {step.narration.en}
                      </p>
                    </div>
                  )}
                  {/* the floating glassmorphic playback HUD — the watch
                      view's transport console docked over the stage's bottom
                      edge: play, scrub, frame-step, narration and the
                      speed ladder in one collapsible glass island (compact
                      by default, chapter filmstrip on demand) */}
                  <MiniPlayer
                    file={file}
                    runner={runner.current}
                    playing={playing}
                    stepIdx={stepIdx}
                    ended={ended}
                    tick={tick}
                    speed={speed}
                    onSpeed={setSpeed}
                    narrate={narrate}
                    onNarrate={setNarrate}
                  />
                </div>
                {/* the atlas control panel — the exact bar the 3D atlas uses,
                    mounted below the live preview for better visualization
                    and handling (lab steps keep pulsing the highlighted
                    structures regardless of any control state). The system
                    prop keeps the model-source catalog's availability honest
                    (specimens that mesh this lab's system lead, the rest
                    disable), and the nih prop on the viewer above lets a
                    picked specimen actually take the canvas. */}
                <div className="shrink-0 border-t border-line bg-surface/92 p-2 backdrop-blur-md">
                  <AtlasControls
                    key={mgrVersion}
                    manager={mgr.current}
                    system={sceneSystem}
                    onScreenshot={() => toast.success(t('atlas.shotDone'))}
                  />
                </div>
              </div>

              {/* step detail card — reading-friendly narration with a
                  clearer typographic ladder: the step number in a rounded
                  badge, the title at 1.25rem/800, the narration at
                  0.9375rem on a relaxed leading, and the on-model chips
                  kept on one tight row (PAGE-TIMELINE anchor: stop 3) */}
              <Card id="sim-step" className="al-lab-card scroll-mt-28 overflow-hidden rounded-2xl">
                <div className="flex items-center justify-between gap-3 border-b border-line bg-bg-soft/50 px-4 py-2.5">
                  <span className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
                    <span className="grid size-7 place-items-center rounded-lg bg-primary text-sm font-black tabular-nums text-primary-ink shadow-sm">
                      {stepIdx + 1}
                    </span>
                    {t('physio.step')} {stepIdx + 1}/{file.steps.length}
                    {step?.duration ? (
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[0.6875rem] font-bold tabular-nums text-ink-soft">
                        {step.duration}s
                      </span>
                    ) : null}
                  </span>
                  <Progress value={((stepIdx + 1) / file.steps.length) * 100} className="w-28" />
                </div>
                <CardContent className="grid gap-3 p-4">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={step?.id ?? 'none'}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.22 }}
                      className="grid gap-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-xl font-extrabold leading-tight tracking-tight text-primary">
                          {step?.label.en ?? ''}
                        </p>
                        {step && (
                          <SpeakButton
                            id={`step-${step.id}`}
                            text={`${step.label.en}. ${step.narration.en}`}
                            className="-mt-1 shrink-0"
                          />
                        )}
                      </div>
                      {/* the narration — the FULL card width (the old
                          max-w-prose measure cut the line at ~10 words while
                          the card ran far wider); it wraps to the edge like
                          the summary above */}
                      <p className="text-[0.9375rem] leading-relaxed text-ink-soft">
                        {step?.narration.en ?? ''}
                      </p>

                      {step && step.highlight.length > 0 && (
                        <div className="grid gap-1.5">
                          <p className="flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                            <Crosshair className="size-3.5" />
                            {t('physio.onModel')}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {step.highlight.map((sid) => (
                              <Tooltip key={sid}>
                                <TooltipTrigger asChild>
                                  <button
                                    onClick={() => focusStructure(sid)}
                                    className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-bold text-ink-soft transition-all hover:border-primary hover:text-primary hover:shadow-sm"
                                  >
                                    {nameOf(sid)}
                                  </button>
                                </TooltipTrigger>
                                <TooltipContent>{t('physio.focusHint')}</TooltipContent>
                              </Tooltip>
                            ))}
                          </div>
                        </div>
                      )}

                      {step && step.flow !== 'none' && (
                        <p className="flex items-center gap-2 rounded-xl border border-primary/25 bg-primary-soft px-3.5 py-2.5 text-xs font-bold text-primary">
                          <Waves className="size-4 shrink-0" />
                          {t(`physio.flow.${step.flow}`)}
                          <span className="ml-auto font-mono text-[0.6875rem] opacity-80">
                            {FLOW_ICON[step.flow] ?? ''}
                          </span>
                        </p>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </CardContent>
              </Card>

              {/* the diagram study card — self-contained chrome (the viewer
                  owns its header row + zoom cluster) (PAGE-TIMELINE anchor:
                  stop 4, only when the lab carries a diagram) */}
              {file.modes.includes('diagram') && (
                <div id="sim-diagram" className="scroll-mt-28">
                  <DiagramViewer diagram={file.diagram} hotId={diagramHot} title={file.title.en} />
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {/* ══════════════════ LAB STUDIO (the merged Experiment + Reference) ══════════════════ */}
      {view === 'studio' && (
        <motion.div
          key="view-studio"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="mt-0 grid gap-3 lg:grid-cols-[13.75rem_minmax(0,1fr)]"
        >
          {/* the studio rail — a sticky vertical sidebar on desktop; the same
              entries as a chip scroller on mobile. Every section of the former
              Experiment and Reference tabs is one equal rail entry, and the
              calculators exist exactly ONCE (merged with the bench state). */}
          <aside className="min-w-0 self-start lg:sticky lg:top-[6.75rem]" data-print-hide>
            <StudioRail
              sections={studioSections}
              activeId={activeStudioSection}
              onSelect={(id) => setStudioSection(id)}
            />
          </aside>

          {/* the running section — its header card + content. The switch
              crossfades with a short rise (framer's reduced-motion discipline
              honours the app-wide switches — instant swaps under them) so the
              rail click reads as one fluid instrument change, not a hard cut */}
          <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeStudioSection}
            id="sim-studio-section"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="grid min-w-0 scroll-mt-28 content-start gap-3"
          >
            {/* ——— The WORKBENCH — bench + measurements + graphs, together ———
                the bench sliders DRIVE the graphs and the readouts, so they
                live on ONE surface: the sliders ride the left column (sticky
                on wide screens), the live measurements strip and the taller
                response curves stack in the reading column beside them. */}
            {activeStudioSection === 'bench' && hasWorkbench && (
              <>
                <StudioSectionHeader
                  genIcon="lab-knob"
                  title={file.params.length > 0 ? t('physio.labBenchTitle') : t('physio.measurementsTitle')}
                  description={t('physio.labBenchDesc')}
                  meta={
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[0.6875rem] font-bold text-ink-faint">
                      {file.params.length > 0 && `${file.params.length} ${t('physio.paramsShort')}`}
                      {file.params.length > 0 && hasLab ? ' · ' : ''}
                      {hasLab && `${graphs.length} ${t('physio.graphsShort')}`}
                    </span>
                  }
                  actions={
                    <>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            onClick={() => setPinBaseline((v) => !v)}
                            aria-pressed={pinBaseline}
                            className={cn(
                              'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[0.6875rem] font-bold transition-colors',
                              pinBaseline
                                ? 'border-primary bg-primary-soft text-primary'
                                : 'border-line text-ink-soft hover:border-primary hover:text-primary',
                            )}
                          >
                            {pinBaseline ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                            {t('physio.pinBaseline')}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>{t('physio.pinBaselineHint')}</TooltipContent>
                      </Tooltip>
                      {file.params.length > 0 && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={() => {
                                // the reset is a destructive-ish act on a live
                                // bench — confirm through the themed SweetAlert
                                void swalConfirm(
                                  t('physio.resetParams'),
                                  t('physio.resetParamsHint'),
                                  t('physio.resetParams'),
                                ).then((ok) => {
                                  if (!ok) return
                                  skipAutoLog.current = true
                                  setValues({ ...defaults })
                                  logNote('params', t('notebook.labelReset'))
                                })
                              }}
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[0.6875rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
                            >
                              <RotateCcw className="size-3.5" />
                              {t('physio.resetParams')}
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>{t('physio.resetParamsHint')}</TooltipContent>
                        </Tooltip>
                      )}
                    </>
                  }
                />
                <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
                  {/* the parameter bench — sticky beside its own readouts */}
                  {file.params.length > 0 && (
                    <Card className="al-lab-card self-start overflow-hidden rounded-2xl xl:sticky xl:top-[6.75rem]">
                      <CardContent className="al-lab-bench grid gap-3 p-3">
                        {file.params.map((p) => (
                          <ParamSlider
                            key={p.id}
                            param={p}
                            value={values[p.id] ?? p.default}
                            onChange={(v) => setValues((old) => ({ ...old, [p.id]: v }))}
                            annotation={paramAnnotation(file, p.id)}
                          />
                        ))}
                        <p className="text-[0.6875rem] leading-relaxed text-ink-faint">
                          {t('physio.benchAnnotationNote')}
                        </p>
                      </CardContent>
                    </Card>
                  )}
                  {/* the bench's live instruments — readouts + response curves */}
                  <div className="grid min-w-0 gap-3">
                    {/* ——— RAND-SCEN: the hidden-diagnosis challenge card ——— */}
                    {RANDOM_TOPICS.includes(topicKey) && file.params.length > 0 && (
                      <Card className="al-lab-card overflow-hidden rounded-2xl">
                        <CardContent className="grid gap-2.5 p-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                              <Dices className="size-4" aria-hidden />
                            </span>
                            <h3 className="text-sm font-black tracking-tight">{t('physioLabs.randomScenario')}</h3>
                            {challenge && (
                              <span className="ml-auto font-mono text-[0.6875rem] font-bold text-ink-faint">
                                {t('physioLabs.challengeSeed', { seed: challenge.seed })}
                              </span>
                            )}
                          </div>
                          {!challenge ? (
                            <>
                              <p className="m-0 text-xs leading-relaxed text-ink-soft">
                                {t('physioLabs.scenarioHiddenIntro')}
                              </p>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button size="sm" className="w-fit gap-1.5" onClick={dealChallenge}>
                                    <Dices className="size-3.5" aria-hidden />
                                    {t('physioLabs.randomScenario')}
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>{t('physioLabs.randomScenarioHint')}</TooltipContent>
                              </Tooltip>
                            </>
                          ) : (
                            <>
                              <p className="m-0 text-xs leading-relaxed text-ink-soft">
                                {challengeRevealed ? t(challenge.scenario.introKey) : t('physioLabs.scenarioHiddenIntro')}
                              </p>
                              <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">
                                {t('physioLabs.scenarioGoal')}
                              </p>
                              {challengeMap && (
                                <p className="m-0 flex items-center gap-1.5 text-xs font-bold text-primary">
                                  <HeartPulse className="size-3.5 shrink-0" aria-hidden />
                                  MAP {challengeMap.map.toFixed(0)} → {values['map-target'] ?? 90} mmHg
                                </p>
                              )}
                              {challengeRevealed && (
                                <div className="grid gap-1.5 rounded-xl border border-line bg-surface p-2.5">
                                  <p className="m-0 text-xs font-black tracking-tight text-primary">
                                    {challenge.scenario.title}
                                  </p>
                                  <ul className="m-0 grid list-disc gap-0.5 pl-5 text-[0.6875rem] leading-relaxed text-ink-soft">
                                    {challenge.scenario.expectedFindings.map((findingKey) => (
                                      <li key={findingKey}>{t(findingKey)}</li>
                                    ))}
                                  </ul>
                                  <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-soft">
                                    {t(challenge.scenario.teachingNoteKey)}
                                  </p>
                                </div>
                              )}
                              {challengeOffenders != null && (
                                <p
                                  className={cn(
                                    'm-0 text-xs font-bold',
                                    challengeOffenders.length === 0 ? 'text-primary' : 'text-danger',
                                  )}
                                >
                                  {challengeOffenders.length === 0
                                    ? t('physioLabs.scenarioCheckOk')
                                    : `${t('physioLabs.scenarioCheckFail', { n: challengeOffenders.length })} — ${t('physioLabs.scenarioOffenders', {
                                        list: challengeOffenders
                                          .map((pid) => file.params.find((p) => p.id === pid)?.label.en ?? pid)
                                          .join(', '),
                                      })}`}
                                </p>
                              )}
                              <div className="flex flex-wrap gap-2">
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button variant="outline" size="sm" onClick={checkStability}>
                                      {t('physioLabs.checkStability')}
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>{t('physioLabs.scenarioGoal')}</TooltipContent>
                                </Tooltip>
                                <Button variant="soft" size="sm" onClick={revealChallenge} disabled={challengeRevealed}>
                                  {t('physioLabs.revealDiagnosis')}
                                </Button>
                                <Button variant="outline" size="sm" onClick={dealChallenge}>
                                  {t('physioLabs.dealAnother')}
                                </Button>
                              </div>
                            </>
                          )}
                        </CardContent>
                      </Card>
                    )}
                    {/* ——— BIO-IMP: the local biometric import on the cardio
                        benches — parsed in the browser, never uploaded ——— */}
                    {BIO_TOPICS.includes(topicKey) && (
                      <Card className="al-lab-card overflow-hidden rounded-2xl">
                        <CardContent className="grid gap-2.5 p-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                              <Upload className="size-4" aria-hidden />
                            </span>
                            <h3 className="text-sm font-black tracking-tight">{t('physioLabs.importBiometrics')}</h3>
                          </div>
                          <input
                            ref={bioInputRef}
                            type="file"
                            accept=".xml,.json,.csv,.tsv"
                            className="hidden"
                            aria-label={t('physioLabs.importBiometrics')}
                            onChange={(e) => onBioFile(e.target.files?.[0] ?? null)}
                          />
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="outline"
                                size="sm"
                                className="w-fit gap-1.5"
                                disabled={bioBusy}
                                onClick={() => bioInputRef.current?.click()}
                              >
                                <Upload className="size-3.5" aria-hidden />
                                {bioBusy ? t('common.loading') : t('physioLabs.importBiometrics')}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>{t('physioLabs.importBiometricsHint')}</TooltipContent>
                          </Tooltip>
                          {bioSummary && (
                            <>
                              <div className="flex flex-wrap gap-1.5">
                                <span className="rounded-full bg-primary-soft px-2.5 py-1 text-[0.6875rem] font-bold text-primary">
                                  {t('physioLabs.bioChipRest')} {bioSummary.restingHr} bpm
                                </span>
                                <span className="rounded-full bg-primary-soft px-2.5 py-1 text-[0.6875rem] font-bold text-primary">
                                  {t('physioLabs.bioChipSpo2')} {bioSummary.meanSpo2}%
                                </span>
                                <span className="rounded-full bg-surface-2 px-2.5 py-1 text-[0.6875rem] font-bold text-ink-soft">
                                  {t('physioLabs.bioChipSamples', { n: bioSummary.samples })}
                                </span>
                                {bioSummary.window && (
                                  <span className="rounded-full bg-surface-2 px-2.5 py-1 text-[0.6875rem] font-bold text-ink-soft">
                                    {t('physioLabs.bioChipWindow', {
                                      from: new Date(bioSummary.window.from).toLocaleDateString(),
                                      to: new Date(bioSummary.window.to).toLocaleDateString(),
                                    })}
                                  </span>
                                )}
                              </div>
                              <p className="m-0 text-[0.6875rem] text-ink-faint">{t('physioLabs.bioLocalNote')}</p>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    size="sm"
                                    className="w-fit gap-1.5"
                                    onClick={applyRestingHr}
                                    disabled={!(bioSummary.restingHr > 0)}
                                  >
                                    <HeartPulse className="size-3.5" aria-hidden />
                                    {t('physioLabs.useRestingHr')}
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>{t('physioLabs.useRestingHrHint')}</TooltipContent>
                              </Tooltip>
                            </>
                          )}
                        </CardContent>
                      </Card>
                    )}
                    {/* ——— the exposure verdict chip on the interaction bench —
                        the same EffectiveKe math, summarized in words ——— */}
                    {topicKey === 'ans-pharmacology' && pkVerdict && (
                      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3 text-xs shadow-card">
                        <span className="font-black tracking-tight">{t('physioLabs.pkVerdictTitle')}</span>
                        <span
                          className={cn(
                            'rounded-full px-2.5 py-1 font-bold',
                            pkVerdict === 'no-material-interaction'
                              ? 'bg-primary-soft text-primary'
                              : 'bg-amber-soft text-amber',
                          )}
                        >
                          {t(`physioLabs.pkVerdict.${pkVerdict}`)}
                        </span>
                      </div>
                    )}
                    {calcCount > 0 && (
                      <Measurements
                        file={file}
                        values={values}
                        baseline={pinBaseline ? defaults : null}
                        onLog={(label, detail) => logNote('measurement', label, detail)}
                      />
                    )}
                    {hasLab &&
                      graphs.map((g, i) => (
                        <GraphCard
                          key={`${g.title}-${i}`}
                          spec={g}
                          index={i}
                          topic={file.topic}
                          playhead={topicKey === 'cardiac-cycle' && i === 1 ? playhead : null}
                          onSeek={
                            topicKey === 'cardiac-cycle' && i <= 1
                              ? (x, y) => seekFromGraph(x, y, i)
                              : undefined
                          }
                          refreshKey={topicKey === 'cardiac-cycle' && i === 0 ? tick : undefined}
                        />
                      ))}
                    {/* the acid–base Davenport nomogram — the interactive pH /
                        [HCO₃⁻] map whose draggable operating point writes the
                        lab's own hco3 + pco2 sliders back (the PCO₂ is derived
                        from the Henderson–Hasselbalch rearrangement so the
                        panel and the sliders can never disagree) */}
                    {topicKey === 'acid-base-balance' && (
                      <DavenportNomogram
                        values={values}
                        onPickParams={(ph, hco3) => {
                          const q = (x: number, min: number, max: number, step: number) =>
                            Math.max(min, Math.min(max, Math.round(x / step) * step))
                          setValues((old) => ({
                            ...old,
                            hco3: q(hco3, 10, 40, 0.5),
                            pco2: q(hco3 / (0.03 * Math.pow(10, ph - 6.1)), 15, 80, 1),
                          }))
                        }}
                      />
                    )}
                    {/* the species comparison card — the mammalian
                        fast-spiking interneuron against the squid axon (the
                        model pair physiology-engine/mammalianNeuron.ts carries) */}
                    {topicKey === 'action-potential' && <SpeciesCompare />}
                  </div>
                </div>
              </>
            )}

            {/* ——— Scenarios — predict, then observe ——— */}
            {activeStudioSection === 'scenarios' && (file.scenarios?.length ?? 0) > 0 && (
              <>
                <StudioSectionHeader
                  icon={FlaskConical}
                  title={t('physio.scenariosShort')}
                  description={t('physio.scenariosHint')}
                  meta={
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[0.6875rem] font-bold text-ink-faint">
                      {file.scenarios!.length}
                    </span>
                  }
                />
                <ScenarioPanel
                  scenarios={file.scenarios!}
                  onArm={armScenario}
                  linkName={(s) => nameOf(s.structure ?? primarySid ?? '')}
                  onAnswer={answerScenario}
                  bare
                />
              </>
            )}

            {/* ——— the lab→case bridge — the clinical-case engine over the
                    lab's own parameters (LAB-CASE-01) ——— */}
            {activeStudioSection === 'patients' && (file.scenarios?.length ?? 0) > 0 && (
              <>
                <StudioSectionHeader
                  icon={Stethoscope}
                  title={t('physio.caseBridgeTitle')}
                  description={t('physio.caseBridgeHint')}
                  meta={
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[0.6875rem] font-bold text-ink-faint">
                      {file.scenarios!.length} {t('physio.caseBridgeMeta')}
                    </span>
                  }
                />
                <LabCasePanel
                  file={file}
                  scenarios={file.scenarios!}
                  onArm={armScenario}
                  onAnswer={answerScenario}
                  onGoBench={() => setStudioSection('bench')}
                />
              </>
            )}

            {/* ——— Formulas & equations — collapsible study cards in the
                    density grid (1 / 2 / 3 per row, 3 by default) ——— */}
            {activeStudioSection === 'formulas' && (
              <>
                <StudioSectionHeader
                  icon={Sigma}
                  title={t('physio.formulas')}
                  description={t('physio.formulasDesc')}
                  meta={
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[0.6875rem] font-bold text-ink-faint">
                      {file.formulas.length} {t('physio.statsFormulas')} ·{' '}
                      {calcCount} {t('physio.eqCalculatorChip')}
                    </span>
                  }
                  actions={
                    <>
                      {/* the density selector — how many cards fit per row */}
                      <div
                        className="flex items-center gap-0.5 rounded-xl border border-line bg-surface p-1"
                        role="group"
                        aria-label={t('physio.eqDensityLabel')}
                      >
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={() => setPref('eqDensity', 1)}
                              aria-pressed={eqDensity === 1}
                              aria-label={t('physio.eqDensityOne')}
                              className={cn(
                                'grid size-7 place-items-center rounded-lg transition-colors',
                                eqDensity === 1
                                  ? 'bg-primary text-primary-ink shadow-sm'
                                  : 'text-ink-faint hover:text-primary',
                              )}
                            >
                              <Square className="size-3.5" aria-hidden />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>{t('physio.eqDensityOne')}</TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={() => setPref('eqDensity', 2)}
                              aria-pressed={eqDensity === 2}
                              aria-label={t('physio.eqDensityTwo')}
                              className={cn(
                                'grid size-7 place-items-center rounded-lg transition-colors',
                                eqDensity === 2
                                  ? 'bg-primary text-primary-ink shadow-sm'
                                  : 'text-ink-faint hover:text-primary',
                              )}
                            >
                              <Columns2 className="size-3.5" aria-hidden />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>{t('physio.eqDensityTwo')}</TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              onClick={() => setPref('eqDensity', 3)}
                              aria-pressed={eqDensity === 3}
                              aria-label={t('physio.eqDensityThree')}
                              className={cn(
                                'grid size-7 place-items-center rounded-lg transition-colors',
                                eqDensity === 3
                                  ? 'bg-primary text-primary-ink shadow-sm'
                                  : 'text-ink-faint hover:text-primary',
                              )}
                            >
                              <Columns3 className="size-3.5" aria-hidden />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent>{t('physio.eqDensityThree')}</TooltipContent>
                        </Tooltip>
                      </div>
                      {/* expand / collapse the whole shelf at once */}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            onClick={() => {
                              setExpandAll((v) => !v)
                              setExpandToken((n) => n + 1)
                            }}
                            aria-pressed={expandAll}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[0.6875rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
                          >
                            <ChevronDown
                              className={cn('size-3.5 transition-transform', expandAll && 'rotate-180')}
                              aria-hidden
                            />
                            {expandAll ? t('physio.collapseAll') : t('physio.expandAll')}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {expandAll ? t('physio.collapseAllHint') : t('physio.expandAllHint')}
                        </TooltipContent>
                      </Tooltip>
                    </>
                  }
                />
                {file.formulas.length === 0 ? (
                  <Card className="shadow-card">
                    <CardContent className="p-5 text-center text-sm text-ink-faint">
                      {t('physio.noFormulas')}
                    </CardContent>
                  </Card>
                ) : (
                  /* the token key remounts the cards so expand-all re-opens
                      every card in its new default state; the shelf rides a
                      MUURI grid: opening one card keeps its neighbours CLOSED
                      (their own height) while they glide around the opened
                      one into the freed space — a plain CSS grid would stretch
                      every card in the opened row to match, which read as
                      "opening the items next to it" */
                  <MuuriGrid
                    key={expandToken}
                    density={eqDensity}
                    className="min-w-0"
                  >
                    {file.formulas.map((f) => (
                      <EquationCard
                        key={f.id}
                        file={file}
                        formula={f}
                        defaults={defaults}
                        defaultOpen={expandAll}
                      />
                    ))}
                  </MuuriGrid>
                )}
              </>
            )}

            {/* ——— Calculators — the merged interactive instruments ——— */}
            {activeStudioSection === 'calculators' && calcCount > 0 && (
              <>
                <StudioSectionHeader
                  icon={Calculator}
                  title={t('physio.calcSectionTitle')}
                  description={t('physio.calcSectionDesc')}
                  meta={
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[0.6875rem] font-bold text-ink-faint">
                      {calcCount}
                    </span>
                  }
                />
                <Calculators
                  file={file}
                  values={values}
                  defaults={defaults}
                  onParam={(pid, v) => setValues((old) => ({ ...old, [pid]: v }))}
                />
              </>
            )}

            {/* ——— Notebook — the session record ——— */}
            {activeStudioSection === 'notebook' && (
              <>
                <StudioSectionHeader
                  icon={NotebookPen}
                  title={t('physio.notebook')}
                  description={t('physio.notebookNote')}
                  meta={
                    notebookCount > 0 ? (
                      <span className="rounded-full bg-primary px-2 py-0.5 text-[0.6875rem] font-bold text-primary-ink">
                        {notebookCount}
                      </span>
                    ) : null
                  }
                />
                <NotebookPanel file={file} />
              </>
            )}

            {/* ——— Self-check ——— */}
            {activeStudioSection === 'selfcheck' && (file.selfCheck?.length ?? 0) > 0 && (
              <>
                <StudioSectionHeader
                  icon={ListChecks}
                  title={t('physio.selfCheck')}
                  description={t('physio.selfCheckHint')}
                />
                <SelfCheck
                  topic={file.topic}
                  questions={file.selfCheck!}
                  onAnswer={(q, _chosen, ok) =>
                    logNote(
                      'selfcheck',
                      t('notebook.labelSelfCheck', { q: q.question.en }),
                      ok ? t('physio.predictionRight') : t('physio.predictionWrong'),
                    )
                  }
                />
              </>
            )}
          </motion.div>
          </AnimatePresence>
        </motion.div>
      )}
      </AnimatePresence>
      {/* WS-LAB: the worksheet generator — driven from the live lab file */}
      {file != null && (
        <WorksheetDialog
          lab={worksheetLabFromPhysiologyFile(file)}
          open={worksheetOpen}
          onOpenChange={setWorksheetOpen}
        />
      )}
    </section>
  )
}
function paramLine(file: PhysiologyFile, values: Record<string, number>): string {
  const parts: string[] = []
  for (const p of file.params) {
    const v = values[p.id]
    if (v != null) parts.push(`${p.label.en} = ${v}${p.unit === '×' ? '' : ' ' + p.unit}`)
  }
  return parts.join(' · ')
}
