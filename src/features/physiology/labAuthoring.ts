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
 */
import { SYSTEMS } from "@/lib/utils"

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
} as const

/** Array caps — an authored lab stays a printable handout, not a textbook. */
const MAX_OBJECTIVES = 12
const MAX_STEPS = 24
const MAX_QUESTIONS = 30
const MAX_POINTS = 100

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

/**
 * The single normalizer every lab passes through before it is trusted:
 * trims + caps all strings, clamps all numbers, caps array sizes, and drops
 * fully-empty rows. Returns null when the lab has no id or no title — those
 * two fields are the non-negotiable identity of an authored lab.
 */
export function sanitizeAuthoredLab(raw: unknown): AuthoredLab | null {
  if (raw == null || typeof raw !== "object") return null
  const o = raw as Record<string, unknown>
  const id = capText(o.id, CAPS.id)
  const title = capText(o.title, CAPS.title)
  if (!id || !title) return null
  const system = typeof o.system === "string" && SYSTEMS.includes(o.system as (typeof SYSTEMS)[number]) ? o.system : "cardiovascular"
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
  return {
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
