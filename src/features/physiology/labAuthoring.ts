/**
 * labAuthoring.ts — the instructor's local physiology-lab authoring (the
 * authored-lab model + persistence, mirroring the authored-cases pattern of
 * src/features/atlas/authoredCases.ts).
 *
 * Instructors write their own labs on a compact teaching schema — title /
 * topic / system, objectives, background, steps with an optional numeric
 * parameter, and questions with answers + points — stored under a single
 * localStorage key (nothing leaves the browser). The authored labs feed the
 * print-ready worksheet generator (src/lib/worksheet.ts) and surface in the
 * physiology hub's authored-labs section with Edit / Worksheet / Delete
 * actions. Every string is trimmed and length-capped on the way in, every
 * number is finite-clamped, and a corrupted store never bricks the app.
 *
 * LAB-CLONE — the student extension: any student (any age, no account) clones
 * a SHIPPED lab into their own copy, retunes the parameter slider ranges and
 * defaults, and rewords the scenario texts. A clone gains sourceTopic /
 * studentOwned / paramOverrides / scenarioCustom on the same storage key,
 * opens in the full lab bench as its own topic ("clone-<id>"), and logs a
 * notebook entry when saved. Only studentOwned clones are deletable from
 * the hub's My-labs section; instructor labs keep their permissions.
 */
import { SYSTEMS } from "@/lib/utils"
import { loadPhysio } from "@/content/loader"
import type { PhysiologyFile, SimParam } from "@/types/content"

/** The localStorage key the authored labs persist under. */
const KEY = "al-authored-labs"

/** Field length caps — generous for teaching text, hostile to abuse. */
const CAPS = {
  id: 64,
  title: 120,
  topic: 60,
  summary: 600,
  objective: 200,
  background: 4000,
  stepTitle: 120,
  stepBody: 2000,
  paramName: 60,
  paramUnit: 20,
  stem: 500,
  answer: 1000,
  /** a student clone's reworded scenario texts */
  scenarioText: 600,
} as const

/** Array caps — an authored lab stays a printable handout, not a textbook. */
const MAX_OBJECTIVES = 12
const MAX_STEPS = 24
const MAX_QUESTIONS = 30
const MAX_POINTS = 100
/** A student clone's own caps — the overrides track the source lab's schema. */
const MAX_PARAM_OVERRIDES = 48
const MAX_SCENARIO_CUSTOM = 12

/** The numeric parameter one lab step may carry — the value the worksheet
 *  generator draws from min..max with a seeded PRNG per printed variant. */
export interface AuthoredLabParameter {
  name: string
  unit: string
  defaultValue: number
  min: number
  max: number
}

/** One procedure step, optionally parameterized. */
export interface AuthoredLabStep {
  title: string
  body: string
  parameter?: AuthoredLabParameter
}

/** One worksheet question with its answer-key text and point value. */
export interface AuthoredLabQuestion {
  stem: string
  answer: string
  points: number
}

/** A student's per-parameter override against the source lab's own slider —
 *  the same schema SimParam carries, retuned locally. */
export interface StudentParamOverride {
  min: number
  max: number
  step: number
  default: number
  /** optional display-label replacement for the parameter */
  label?: string
}

/** A student's reworded scenario text — the numeric values, options and
 *  answer stay exactly as the source lab authored them. */
export interface StudentScenarioCustom {
  /** the source scenario's id this text replaces */
  id: string
  label: string
  question: string
  explanation: string
}

/** An instructor-authored physiology lab (the whole local schema). */
export interface AuthoredLab {
  id: string
  title: string
  /** kebab-case slug identifying the lab in lists and filenames. */
  topic: string
  /** one of the eleven system ids (src/lib/utils SYSTEMS). */
  system: string
  summary: string
  objectives: string[]
  background: string
  steps: AuthoredLabStep[]
  questions: AuthoredLabQuestion[]
  createdAt: string
  updatedAt: string
  /* ——— the student-clone extension (LAB-CLONE) ——— */
  /** the shipped lab this clone grew from (student clones only). */
  sourceTopic?: string
  /** true = a student's own clone (My-labs section, any age, no account). */
  studentOwned?: boolean
  /** per-parameter slider overrides against the source lab's params. */
  paramOverrides?: Record<string, StudentParamOverride>
  /** reworded scenario texts keyed by the source scenario's id. */
  scenarioCustom?: StudentScenarioCustom[]
}

/** Kebab-case slug: lowercase, runs of non-alphanumerics fold to one dash. */
export function slugify(text: string, max = CAPS.topic): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "")
  return slug || "lab"
}

/** Trim + cap one free-text field (missing values become the empty string). */
function capText(v: unknown, max: number): string {
  if (typeof v !== "string") return ""
  return v.trim().slice(0, max)
}

/** Coerce to a finite number, falling back when absent or not-a-number. */
function toFinite(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN
  return Number.isFinite(n) ? n : fallback
}

/** A fresh lab id — crypto.randomUUID when available, else a slug + stamp. */
export function newLabId(seed = "lab"): string {
  const cryptoRef = globalThis.crypto as Crypto | undefined
  if (cryptoRef && typeof cryptoRef.randomUUID === "function") {
    return cryptoRef.randomUUID()
  }
  return `${slugify(seed)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`.slice(0, CAPS.id)
}

/** A blank draft for the editor: one empty objective, step and question so
 *  the form paints its first row immediately. */
export function newAuthoredLabDraft(): AuthoredLab {
  const now = new Date().toISOString()
  return {
    id: "",
    title: "",
    topic: "",
    system: "cardiovascular",
    summary: "",
    objectives: [""],
    background: "",
    steps: [{ title: "", body: "" }],
    questions: [{ stem: "", answer: "", points: 1 }],
    createdAt: now,
    updatedAt: now,
  }
}

/** Normalize one parameter: name/unit capped, numbers finite, min ≤ max and
 *  the default clamped into the range. */
function sanitizeParameter(raw: unknown): AuthoredLabParameter {
  const o = (raw ?? {}) as Record<string, unknown>
  let min = toFinite(o.min, 0)
  let max = toFinite(o.max, 10)
  if (min > max) {
    const t = min
    min = max
    max = t
  }
  const defaultValue = Math.min(max, Math.max(min, toFinite(o.defaultValue, min)))
  return {
    name: capText(o.name, CAPS.paramName),
    unit: capText(o.unit, CAPS.paramUnit),
    defaultValue,
    min,
    max,
  }
}

/** Normalize one student scenario text: id required, texts trimmed + capped.
 *  Entries without an id cannot map back to a source scenario and drop. */
function sanitizeScenarioCustom(raw: unknown): StudentScenarioCustom | null {
  const o = (raw ?? {}) as Record<string, unknown>
  const id = capText(o.id, CAPS.topic)
  if (!id) return null
  return {
    id,
    label: capText(o.label, CAPS.objective) || "…",
    question: capText(o.question, CAPS.scenarioText),
    explanation: capText(o.explanation, CAPS.scenarioText),
  }
}

/** Normalize one student parameter override into a legal slider: min < max
 *  (swapped when inverted), a positive step, the default clamped into the
 *  range — defensive, so a hand-edited store never breaks the bench. */
function sanitizeParamOverride(raw: unknown): StudentParamOverride {
  const o = (raw ?? {}) as Record<string, unknown>
  let min = toFinite(o.min, 0)
  let max = toFinite(o.max, 10)
  if (min > max) {
    const t = min
    min = max
    max = t
  }
  const step = Math.max(1e-6, toFinite(o.step, 1))
  const def = Math.min(max, Math.max(min, toFinite(o.default, min)))
  const label = capText(o.label, CAPS.paramName)
  const out: StudentParamOverride = { min, max, step, default: def }
  if (label) out.label = label
  return out
}

/** Normalize a clone's whole override map (capped; the ids stay whatever the
 *  clone carried — the source lab filters them at build time). */
function sanitizeParamOverrides(raw: unknown): Record<string, StudentParamOverride> {
  const o = (raw ?? {}) as Record<string, unknown>
  const out: Record<string, StudentParamOverride> = {}
  if (o == null || typeof o !== "object") return out
  let count = 0
  for (const [pid, entry] of Object.entries(o)) {
    if (count >= MAX_PARAM_OVERRIDES) break
    out[pid] = sanitizeParamOverride(entry)
    count++
  }
  return out
}

/**
 * The single normalizer every lab passes through before it is trusted:
 * trims + caps all strings, clamps all numbers, caps array sizes, and drops
 * fully-empty rows. Returns null when the lab has no id or no title — those
 * two fields are the non-negotiable identity of an authored lab. A student
 * clone additionally keeps its sourceTopic / paramOverrides / scenarioCustom
 * (sanitized defensively); a non-student lab never carries them.
 */
export function sanitizeAuthoredLab(raw: unknown): AuthoredLab | null {
  if (raw == null || typeof raw !== "object") return null
  const o = raw as Record<string, unknown>
  const id = capText(o.id, CAPS.id)
  const title = capText(o.title, CAPS.title)
  if (!id || !title) return null
  const studentOwned = o.studentOwned === true
  const system =
    typeof o.system === "string" &&
    (SYSTEMS.includes(o.system as (typeof SYSTEMS)[number]) || (studentOwned && o.system.trim() !== ""))
      ? capText(o.system, 32)
      : "cardiovascular"
  const objectives = (Array.isArray(o.objectives) ? o.objectives : [])
    .map((x) => capText(x, CAPS.objective))
    .filter((x) => x.length > 0)
    .slice(0, MAX_OBJECTIVES)
  const steps = (Array.isArray(o.steps) ? o.steps : [])
    .map((s) => {
      const so = (s ?? {}) as Record<string, unknown>
      const step: AuthoredLabStep = {
        title: capText(so.title, CAPS.stepTitle),
        body: capText(so.body, CAPS.stepBody),
      }
      if (so.parameter != null && typeof so.parameter === "object") {
        step.parameter = sanitizeParameter(so.parameter)
      }
      return step
    })
    .filter((s) => s.title.length > 0 || s.body.length > 0)
    .slice(0, MAX_STEPS)
  const questions = (Array.isArray(o.questions) ? o.questions : [])
    .map((q) => {
      const qo = (q ?? {}) as Record<string, unknown>
      return {
        stem: capText(qo.stem, CAPS.stem),
        answer: capText(qo.answer, CAPS.answer),
        points: Math.max(0, Math.min(MAX_POINTS, Math.round(toFinite(qo.points, 1)))),
      }
    })
    .filter((q) => q.stem.length > 0)
    .slice(0, MAX_QUESTIONS)
  const now = new Date().toISOString()
  const lab: AuthoredLab = {
    id,
    title,
    topic: slugify(capText(o.topic, CAPS.topic) || title),
    system,
    summary: capText(o.summary, CAPS.summary),
    objectives,
    background: capText(o.background, CAPS.background),
    steps,
    questions,
    createdAt: capText(o.createdAt, 40) || now,
    updatedAt: capText(o.updatedAt, 40) || now,
  }
  if (studentOwned) {
    lab.studentOwned = true
    const sourceTopic = capText(o.sourceTopic, CAPS.topic)
    if (sourceTopic) lab.sourceTopic = sourceTopic
    lab.paramOverrides = sanitizeParamOverrides(o.paramOverrides)
    lab.scenarioCustom = (Array.isArray(o.scenarioCustom) ? o.scenarioCustom : [])
      .map(sanitizeScenarioCustom)
      .filter((s): s is StudentScenarioCustom => s != null)
      .slice(0, MAX_SCENARIO_CUSTOM)
  }
  return lab
}

/** Read every authored lab (parse failures fall back to an empty deck — a
 *  corrupted store must never brick the physiology hub). */
export function listAuthoredLabs(): AuthoredLab[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const labs: AuthoredLab[] = []
    for (const item of parsed) {
      const lab = sanitizeAuthoredLab(item)
      if (lab) labs.push(lab)
    }
    return labs
  } catch {
    return []
  }
}

/** Load one authored lab by id (null when absent or unreadable). */
export function loadAuthoredLab(id: string): AuthoredLab | null {
  const wanted = id.trim()
  if (!wanted) return null
  return listAuthoredLabs().find((l) => l.id === wanted) ?? null
}

/** Persist the whole authored deck (idempotent write, silent in private mode). */
function persist(labs: AuthoredLab[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(labs, null, 2))
  } catch {
    /* private mode — the authored deck lives for this session only */
  }
}

/** Create (or overwrite by id) one authored lab, stamped with fresh
 *  timestamps. Throws when the lab fails its identity validation (no id or
 *  no title after sanitization) — the editor catches and toasts. Returns the
 *  stored, sanitized lab. */
export function saveAuthoredLab(lab: AuthoredLab): AuthoredLab {
  const now = new Date().toISOString()
  const candidate = sanitizeAuthoredLab({
    ...lab,
    id: lab.id || newLabId(lab.topic || lab.title || "lab"),
    createdAt: lab.createdAt || now,
    updatedAt: now,
  })
  if (!candidate) {
    throw new Error("an authored lab needs at least an id and a title")
  }
  const deck = listAuthoredLabs().filter((x) => x.id !== candidate.id)
  deck.push(candidate)
  persist(deck)
  return candidate
}

/** Remove one authored lab by id. */
export function deleteAuthoredLab(id: string): void {
  persist(listAuthoredLabs().filter((x) => x.id !== id))
}

/** A detached copy of a lab for the "duplicate this lab" action: a fresh id,
 *  a suffixed title and topic, fresh timestamps — NOT saved (the caller
 *  persists it through saveAuthoredLab). */
export function duplicateAuthoredLab(lab: AuthoredLab): AuthoredLab {
  const now = new Date().toISOString()
  return {
    ...lab,
    id: newLabId(lab.topic || lab.title || "lab"),
    title: `${lab.title} (copy)`.slice(0, CAPS.title).trim(),
    topic: slugify(`${lab.topic || lab.title}-copy`),
    createdAt: now,
    updatedAt: now,
  }
}

/* ============================================================
 * LAB-CLONE — the student's local clone of a shipped lab
 * ============================================================ */

/** The route-topic prefix a student clone opens the lab bench under. */
export const CLONE_TOPIC_PREFIX = "clone-"

/** The bench topic of one clone id: "clone-<id>". */
export function cloneTopicOf(id: string): string {
  return `${CLONE_TOPIC_PREFIX}${id}`
}

/** The clone id a bench topic carries (null when the topic is not a clone). */
export function cloneIdOf(topic: string): string | null {
  if (!topic.startsWith(CLONE_TOPIC_PREFIX)) return null
  const id = topic.slice(CLONE_TOPIC_PREFIX.length).trim()
  return id === "" ? null : id
}

/** The source topic behind a clone topic (null when absent or not a clone) —
 *  the sync lookup SimPage's age gate reads before the file ever loads. */
export function studentCloneSource(topic: string): string | null {
  const id = cloneIdOf(topic)
  if (!id) return null
  const clone = loadAuthoredLab(id)
  return clone?.studentOwned === true ? (clone.sourceTopic ?? null) : null
}

/** A fresh student draft cloned from a shipped lab: the source's own params
 *  seed the override map verbatim, the scenario texts seed the rewordable
 *  copies — the student then tunes ranges and words. NOT saved (the editor
 *  persists it through saveAuthoredLab). */
export function newStudentCloneDraft(source: PhysiologyFile, customTitle?: string): AuthoredLab {
  const now = new Date().toISOString()
  const paramOverrides: Record<string, StudentParamOverride> = {}
  for (const p of source.params) {
    paramOverrides[p.id] = { min: p.min, max: p.max, step: p.step, default: p.default }
  }
  const scenarioCustom: StudentScenarioCustom[] = (source.scenarios ?? []).map((s) => ({
    id: s.id,
    label: s.label.en,
    question: s.question.en,
    explanation: s.explanation.en,
  }))
  return {
    id: "",
    title: (customTitle?.trim() || `${source.title.en} — my lab`).slice(0, CAPS.title).trim(),
    topic: slugify(`my-${source.topic}`),
    system: source.system,
    summary: source.summary.en,
    objectives: (source.objectives?.en ?? []).slice(0, MAX_OBJECTIVES),
    background: "",
    steps: [],
    questions: [],
    createdAt: now,
    updatedAt: now,
    studentOwned: true,
    sourceTopic: source.topic,
    paramOverrides,
    scenarioCustom,
  }
}

/** Build the lab-bench file of a saved clone: the shipped source lab with the
 *  clone's own overrides applied — its topic becomes the clone route id (so
 *  notebook, progress and graphs live under the clone), the title and summary
 *  are the student's, the parameter sliders carry the retuned ranges, and the
 *  reworded scenario texts replace their sources' (the numeric bundles,
 *  options and answers stay exactly as the source authored them). Everything
 *  else — steps, formulas, calculators, self-check — is the source lab's own
 *  reviewed content. Returns null for a non-clone or missing source. */
export function applyStudentCloneToPhysiologyFile(
  source: PhysiologyFile,
  clone: AuthoredLab,
  cloneTopic: string,
): PhysiologyFile | null {
  if (clone.studentOwned !== true || !clone.sourceTopic || cloneTopic === "") return null
  const params: SimParam[] = source.params.map((p) => {
    const o = clone.paramOverrides?.[p.id]
    if (!o) return { ...p }
    const min = Math.min(o.min, o.max)
    const max = Math.max(o.min, o.max)
    const step = Math.max(1e-6, o.step)
    const def = Math.min(max, Math.max(min, o.default))
    return {
      ...p,
      min,
      max,
      step,
      default: def,
      label: o.label && o.label.trim() !== "" ? { en: o.label } : p.label,
    }
  })
  const scenarios = source.scenarios?.map((s) => {
    const c = clone.scenarioCustom?.find((x) => x.id === s.id)
    if (!c) return s
    return {
      ...s,
      label: { en: c.label || s.label.en },
      question: { en: c.question || s.question.en },
      explanation: { en: c.explanation || s.explanation.en },
    }
  })
  return {
    ...source,
    topic: cloneTopic,
    title: { en: clone.title },
    summary: { en: clone.summary || source.summary.en },
    params,
    scenarios,
  }
}

/** Load a clone's bench file from its route topic ("clone-<id>"): resolves the
 *  stored clone, loads its shipped source, applies the overrides. Null when
 *  anything on that chain is missing — the caller surfaces the retry state. */
export async function loadStudentCloneAsPhysiologyFile(cloneTopic: string): Promise<PhysiologyFile | null> {
  const id = cloneIdOf(cloneTopic)
  if (!id) return null
  const clone = loadAuthoredLab(id)
  if (!clone || clone.studentOwned !== true || !clone.sourceTopic) return null
  const source = await loadPhysio(clone.sourceTopic)
  if (!source) return null
  return applyStudentCloneToPhysiologyFile(source, clone, cloneTopic)
}
