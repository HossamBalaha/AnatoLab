/**
 * localAi.ts — the local AI study desk's engine (pure functions + fetches).
 *
 * TWO tools, ONE endpoint config:
 *
 *  - VIGNETTES: clinical vignettes generated from REAL structure cards.
 *    When the user configures an Ollama-compatible endpoint (default
 *    http://127.0.0.1:11434), the app POSTs a grounded /api/chat request
 *    embedding 1–2 real structure cards (name, summary, clinical notes)
 *    and asks for a strict JSON vignette; the response is parsed
 *    defensively and any hallucinated shape is rejected. Without an
 *    endpoint, the deterministic TemplateVignette composes the vignette
 *    from the structure's OWN clinical notes — real facts only, no
 *    invented medicine — and the source is labelled honestly.
 *
 *  - ASK-THE-ATLAS: local retrieval over the structure cards — a pure
 *    scored search (name/latin/summary/function/clinical overlap +
 *    relatedIds expansion). With an endpoint, the top cards' summaries
 *    are also streamed to the local model for a synthesized answer;
 *    without one, the ranked cards themselves are the answer.
 *
 * PRIVACY: every request goes to the base URL the user configured — their
 * own machine. Nothing is sent to any cloud, and when no endpoint is
 * configured the fallbacks are fully local.
 */
import type { Structure } from "@/types/content"

/** The persisted endpoint config (localStorage "al-local-ai"). */
export interface LocalAiConfig {
  /** Ollama-compatible base URL, e.g. http://127.0.0.1:11434. */
  baseUrl: string
  /** the model name the endpoint serves, e.g. llama3.2. */
  model: string
}

/** The localStorage key (the app's al- namespace). */
const LS_KEY = "al-local-ai"

/** The endpoint defaults (also the reset target). */
export const LOCAL_AI_DEFAULTS: LocalAiConfig = {
  baseUrl: "http://127.0.0.1:11434",
  model: "llama3.2",
}

/** Load the stored config (null when none was ever saved). */
export function loadLocalAiConfig(): LocalAiConfig | null {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<LocalAiConfig>
    if (typeof parsed.baseUrl !== "string" || typeof parsed.model !== "string") return null
    return { baseUrl: parsed.baseUrl, model: parsed.model }
  } catch {
    return null
  }
}

/** Persist the config (best-effort: private mode simply fails silently). */
export function saveLocalAiConfig(cfg: LocalAiConfig): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(cfg))
  } catch {
    /* private mode / quota — the session copy still works */
  }
}

/** The fetch timeout every endpoint call uses (a slow local model must
 *  not hang the study desk). */
export const LOCAL_AI_TIMEOUT_MS = 5000

/** One timed fetch helper — aborts after the timeout and throws honestly. */
async function timedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), LOCAL_AI_TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

/** Trim the trailing slash of a base URL. */
function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}${path}`
}

/** Test the endpoint connection — resolves with the models it serves,
 *  rejects with an honest error on timeout/refusal. */
export async function testLocalAiConnection(
  cfg: LocalAiConfig,
): Promise<{ models: string[] }> {
  const res = await timedFetch(joinUrl(cfg.baseUrl, "/api/tags"), { method: "GET" })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const body = (await res.json()) as { models?: { name?: string }[] }
  const models = (body.models ?? []).map((m) => m.name ?? "").filter(Boolean)
  return { models }
}

// ——— (a) vignettes —————————————————————————————————————————————————————

/** One clinical vignette — plays as a normal MCQ round. */
export interface Vignette {
  /** the patient presentation (stem). */
  presentation: string
  /** the question asked. */
  question: string
  /** exactly four answer options. */
  options: string[]
  /** the index of the correct option. */
  answerIndex: number
  /** the teaching explanation. */
  explanation: string
  /** where this vignette came from — labelled honestly in the UI. */
  source: "model" | "notes"
}

/** The vignette's framing tier: "foundational" and "intermediate" read as
 *  board-style basic science (the underlying mechanism decides the answer),
 *  while "advanced" reads as board-style clinical management (the patient's
 *  workup and care hinge on the structure). */
export type VignetteTier = "foundational" | "intermediate" | "advanced"

/** The retrieval stopwords (shared by the vignette tokenizer). */
const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "from",
  "has", "have", "in", "into", "is", "it", "its", "of", "on", "or", "that",
  "the", "their", "there", "this", "to", "was", "were", "which", "with", "via",
])

/** Tokenize text for scoring (lowercase, alphanumeric words, no stopwords). */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
}

/** The first N sentences of prose (shared by the ladder + the tiers). */
function firstSentences(text: string, max = 1): string {
  const parts = text.split(/(?<=[.!?])\s/)
  const out: string[] = []
  for (const p of parts) {
    if (p.trim().length === 0) continue
    out.push(p.trim())
    if (out.length >= max) break
  }
  return out.join(" ")
}

/** Escape a literal for embedding in a RegExp. */
function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** Rewrite a teaching sentence so it never carries the answer's own name:
 *  the structure name and its Latin render as the pronoun "it", common
 *  grammar fallout ("the it", "it's" → "its") is repaired, and whitespace
 *  re-collapses. Imperfect by design — derived forms ("femoral" from
 *  "femur") survive — but the literal name never rides a hint. */
function stripAnswerName(text: string, structure: Structure): string {
  let out = text
  for (const phrase of [structure.name.en, structure.latin.en]) {
    if (!phrase) continue
    out = out.replace(new RegExp(`\\b${escapeRegExp(phrase)}\\b`, "gi"), "it")
  }
  out = out
    .replace(/\b[Tt]he it\b/g, (m) => (m[0] === "T" ? "It" : "it"))
    .replace(/\b[Tt]his it\b/g, (m) => (m[0] === "T" ? "It" : "it"))
    // "The femur's neck" → "it's neck” → the possessive reads "its neck"
    .replace(/\bit's\b/g, "its")
    .replace(/\s+/g, " ")
    .trim()
  return out
}

/** A kebab id read as plain words ("hip-bone” → “hip bone”). */
function prettifyId(id: string): string {
  return id.replace(/-/g, " ")
}

/** Order the distractor pool for a tier: the basic-science tiers push the
 *  look-alike neighbours (shared tags) to the back so wrong options are
 *  easier to eliminate; the clinical-management tier leads with them, so
 *  every option plausibly belongs to the same conversation. */
function orderDistractors(distractors: Structure[], structure: Structure, tier: VignetteTier): Structure[] {
  const tags = new Set(structure.tags ?? [])
  const shared = (d: Structure) => (d.tags ?? []).filter((t) => tags.has(t)).length
  const ranked = [...distractors].sort(
    (a, b) =>
      shared(a) - shared(b) ||
      a.name.en.length - b.name.en.length ||
      a.name.en.localeCompare(b.name.en),
  )
  return tier === "advanced" ? ranked.reverse().slice(0, 3) : ranked.slice(0, 3)
}

/** The deterministic OFFLINE vignette builder — composes the presentation
 *  from the structure's OWN clinical notes and summary, the options from
 *  three same-system distractors plus the structure itself, and the
 *  explanation from its real content. No invented medicine: every sentence
 *  quotes or closely paraphrases the structure card. The tier varies the
 *  framing — mechanism-flavoured basic science vs management-flavoured
 *  clinical decision — and the distractor mix as above. */
export function TemplateVignette(
  structure: Structure,
  distractors: Structure[],
  seed = 7,
  tier: VignetteTier = "foundational",
): Vignette {
  const clinical = structure.clinical.en[0] ?? structure.summary.en
  const presentation =
    tier === "advanced"
      ? `A patient presents for evaluation and management. ${clinical} The team must decide what this case hinges on.`
      : tier === "intermediate"
        ? `${clinical} The finding has a structural explanation.`
        : clinical
  const question =
    tier === "advanced"
      ? `Which structure does this patient's management depend on?`
      : tier === "intermediate"
        ? `Which structure's normal function explains this presentation?`
        : `Which structure is most likely involved?`
  const options = [
    structure.name.en,
    ...orderDistractors(distractors, structure, tier).map((d) => d.name.en),
  ]
  // a small deterministic shuffle over the four options
  const order = [0, 1, 2, 3].slice(0, options.length)
  for (let i = order.length - 1; i > 0; i--) {
    const j = (seed * (i + 3)) % (i + 1)
    ;[order[i], order[j]] = [order[j]!, order[i]!]
  }
  const shuffled = order.map((i) => options[i]!)
  const explanation = [
    structure.summary.en,
    structure.function?.en ? `Function: ${structure.function.en}` : "",
  ]
    .filter(Boolean)
    .join(" ")
  return {
    presentation,
    question,
    options: shuffled,
    answerIndex: shuffled.indexOf(structure.name.en),
    explanation,
    source: "notes",
  }
}

/** Strip markdown code fences some models wrap JSON in. */
function stripCodeFences(text: string): string {
  return text
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim()
}

/** Defensively parse a model answer into a vignette — strips code fences,
 *  JSON.parses in a try/catch, validates the shape (a question, exactly
 *  four options, a legal answer index, non-empty texts) and returns null
 *  on ANY deviation so the caller can fall back to the template honestly. */
export function ParseVignette(raw: string): Vignette | null {
  const text = stripCodeFences(raw)
  // the model may wrap prose around the JSON — take the outermost braces
  const start = text.indexOf("{")
  const end = text.lastIndexOf("}")
  if (start < 0 || end <= start) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
  const v = parsed as Partial<Vignette> & { options?: unknown; answerIndex?: unknown }
  if (typeof v.presentation !== "string" || v.presentation.trim().length < 20) return null
  if (typeof v.question !== "string" || v.question.trim().length === 0) return null
  if (typeof v.explanation !== "string" || v.explanation.trim().length === 0) return null
  if (!Array.isArray(v.options)) return null
  // exactly four non-empty options — reject hallucinated option counts
  if (v.options.length !== 4) return null
  const options: string[] = []
  for (const o of v.options) {
    if (typeof o !== "string" || o.trim().length === 0) return null
    options.push(o.trim())
  }
  const idx = v.answerIndex
  if (typeof idx !== "number" || !Number.isInteger(idx) || idx < 0 || idx > 3) return null
  return {
    presentation: v.presentation.trim(),
    question: v.question.trim(),
    options,
    answerIndex: idx,
    explanation: v.explanation.trim(),
    source: "model",
  }
}

/** The grounded system prompt sent with every vignette request — the real
 *  structure cards are embedded so the model cannot invent anatomy. The
 *  tier picks the framing the item writer must follow: mechanism-first for
 *  the basic-science tiers, management-first for the clinical one. */
export function vignetteSystemPrompt(structures: Structure[], tier: VignetteTier = "foundational"): string {
  const cards = structures
    .slice(0, 2)
    .map(
      (s) =>
        `Structure: ${s.name.en} (${s.latin.en}). Summary: ${s.summary.en}` +
        (s.clinical.en[0] ? ` Clinical note: ${s.clinical.en[0]}` : ""),
    )
    .join("\n")
  const framing =
    tier === "advanced"
      ? "Frame the item as board-style clinical management: the presentation must describe a patient whose workup and care hinge on this structure."
      : "Frame the item as board-style basic science: the presentation must hinge on the structure's underlying mechanism."
  return (
    "You are a medical-education item writer. Use ONLY the structure cards below; " +
    "never invent anatomy, drug names or numbers that are not in them.\n" +
    framing +
    "\n" +
    cards
  )
}

/** The user prompt asking for the strict JSON vignette shape. */
export function vignetteUserPrompt(structure: Structure): string {
  return (
    `Write ONE clinical vignette about the structure "${structure.name.en}". ` +
    "Reply with ONLY a JSON object of the shape " +
    '{"presentation": string, "question": string, "options": string[4], ' +
    '"answerIndex": 0-3, "explanation": string} — the presentation must be a ' +
    "short patient story grounded in the clinical note, options must be exactly " +
    "four structure names, answerIndex must index the correct option."
  )
}

/** Generate a vignette through the configured endpoint (throws honest
 *  errors on timeout/refusal/bad shape — the caller falls back). */
export async function generateVignette(
  cfg: LocalAiConfig,
  structures: Structure[],
  tier: VignetteTier = "foundational",
): Promise<Vignette> {
  if (structures.length === 0) throw new Error("no structures selected")
  const res = await timedFetch(joinUrl(cfg.baseUrl, "/api/chat"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: cfg.model,
      stream: false,
      messages: [
        { role: "system", content: vignetteSystemPrompt(structures, tier) },
        { role: "user", content: vignetteUserPrompt(structures[0]!) },
      ],
    }),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const body = (await res.json()) as { message?: { content?: string } }
  const parsed = ParseVignette(body.message?.content ?? "")
  if (parsed == null) throw new Error("the model reply was not a valid vignette")
  return parsed
}

// ——— (b) ask-the-atlas (local retrieval) ————————————————————————————

/** One retrieval hit — the structure plus its relevance score. */
export interface ScoredStructure {
  structure: Structure
  score: number
}

/** The pure local retrieval over the structure cards: tokenize the query,
 *  score by term overlap on the name (+5), latin (+4), summary (+1),
 *  function (+1) and clinical (+1) fields, then boost related structures
 *  of the hits (+1 per mention) — the relatedIds expansion. Returns the
 *  top k, ties broken stably by name. */
export function RetrieveStructures(
  query: string,
  structures: Structure[],
  k = 8,
): ScoredStructure[] {
  const terms = tokenize(query)
  if (terms.length === 0) return []
  const byId = new Map(structures.map((s) => [s.id, s] as const))
  const scores = new Map<string, number>()
  for (const s of structures) {
    const name = tokenize(s.name.en)
    const latin = tokenize(s.latin.en)
    const summary = tokenize(s.summary.en)
    const fn = tokenize(s.function?.en ?? "")
    const clinical = tokenize(s.clinical.en.join(" "))
    let score = 0
    for (const term of terms) {
      if (name.includes(term)) score += 5
      if (latin.includes(term)) score += 4
      if (summary.includes(term)) score += 1
      if (fn.includes(term)) score += 1
      if (clinical.includes(term)) score += 1
    }
    if (score > 0) scores.set(s.id, score)
  }
  // the relatedIds expansion — a hit pulls its neighbours up
  for (const sid of scores.keys()) {
    for (const rel of byId.get(sid)?.relatedIds ?? []) {
      scores.set(rel, (scores.get(rel) ?? 0) + 1)
    }
  }
  return [...scores.entries()]
    .map(([sid, score]) => ({ structure: byId.get(sid)!, score }))
    .filter((x) => x.structure != null)
    .sort((a, b) => b.score - a.score || a.structure.name.en.localeCompare(b.structure.name.en))
    .slice(0, Math.max(0, k))
}

/** The system prompt for the synthesized answer — the top cards' summaries
 *  ride as the only context, so the answer stays grounded. */
export function askAtlasSystemPrompt(contexts: Structure[]): string {
  const cards = contexts
    .slice(0, 6)
    .map((s) => `${s.name.en} (${s.latin.en}): ${s.summary.en}`)
    .join("\n")
  return (
    "You answer anatomy study questions using ONLY the structure cards below. " +
    "If the cards do not cover the question, say so plainly.\n" + cards
  )
}

/** Ask the configured endpoint for a synthesized answer, STREAMED — the
 *  onChunk callback receives the growing text so the reader area types
 *  along. Resolves with the full text. */
export async function askAtlas(
  cfg: LocalAiConfig,
  query: string,
  contexts: Structure[],
  onChunk: (partial: string) => void,
): Promise<string> {
  const res = await timedFetch(joinUrl(cfg.baseUrl, "/api/chat"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: cfg.model,
      stream: true,
      messages: [
        { role: "system", content: askAtlasSystemPrompt(contexts) },
        { role: "user", content: query },
      ],
    }),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  if (res.body == null) throw new Error("the endpoint returned no stream")
  // Ollama streams newline-delimited JSON objects with message.content
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let full = ""
  let buffer = ""
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split("\n")
    buffer = lines.pop() ?? ""
    for (const line of lines) {
      const trimmed = line.trim()
      if (trimmed.length === 0) continue
      try {
        const chunk = JSON.parse(trimmed) as { message?: { content?: string }; done?: boolean }
        if (typeof chunk.message?.content === "string") {
          full += chunk.message.content
          onChunk(full)
        }
      } catch {
        /* a partial line rides the next read */
      }
    }
  }
  return full
}

// ——— (c) the Socratic hint ladder (grounded, three rungs) ———————————

/** Build the three-rung Socratic hint ladder for one structure — PURE, OFFLINE
 *  and grounded in the structure's own card only: rung 1 orients (its
 *  deepRef parts/landmarks), rung 2 points at relationships (its relatedIds
 *  neighbours, partOf fallback), rung 3 addresses the mechanism (its
 *  function, clinical fallback). Every rung is phrased as a question and
 *  sanitized so the structure's own name and Latin never appear — the
 *  student is steered, never told. The locale parameter rides for the day
 *  the content dictionaries carry more languages (every card field is
 *  { en: … } today, so non-English locales fall back to English honestly). */
export function SocraticHints(structure: Structure, locale = "en"): string[] {
  void locale
  // ——— rung 1: orientation, from the deep reference ————————————————
  const deep = structure.deepRef?.en?.[0]
  const orientationBody = deep
    ? stripAnswerName(`${deep.k.toLowerCase()} — ${firstSentences(deep.v, 1)}`, structure)
    : `${structure.region} region`
  const hint1 = deep
    ? `Can you orient yourself first — what do you recall about its ${orientationBody}? Which option fits that arrangement?`
    : `Can you place it first — in which region of the body would you look for it? Which option lives in the ${orientationBody}?`
  // ——— rung 2: relationships, from the card's own connections ————————
  const related = (structure.relatedIds ?? []).filter((r) => r !== structure.id).slice(0, 3)
  const partOf = structure.partOf
  let hint2: string
  if (related.length > 0) {
    // up to three neighbours ride, joined as a readable list — the reader
    // gets the full local neighborhood, not just the first two ids
    const names = related.map((r) => prettifyId(r))
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", the ")}, and the ${names[names.length - 1]}`
    hint2 = `Which option sits right beside the ${list} — how do the parts connect anatomically?`
  } else if (partOf) {
    hint2 = `Which option belongs to the same unit as the ${prettifyId(partOf)} — what does that family share?`
  } else {
    const tags = (structure.tags ?? []).slice(0, 2).map((t) => prettifyId(t))
    hint2 =
      tags.length > 0
        ? `Which option shares the ${tags.join(" and ")} theme with it — what links the pair?`
        : `Which option would you find next to it in a dissection — and why that one?`
  }
  // ——— rung 3: mechanism, from the function (clinical fallback) ———————
  const mechanismSource = structure.function?.en || structure.clinical.en[0] || structure.summary.en
  // two sentences of function: the mechanism usually lives in the second
  // (the first states what the structure is, the next how it behaves)
  const mechanism = stripAnswerName(firstSentences(mechanismSource, 2), structure)
  const hint3 = `Reason from what it does — ${mechanism} Which option carries out that role?`
  return [hint1, hint2, hint3]
}

/** Defensively parse a model's hint reply into 1–3 sanitized strings —
 *  accepts {"hints": [...]} or a bare JSON array, rejects everything else
 *  so the caller can fall back to the local ladder honestly. */
export function ParseSocraticHints(raw: string, structure: Structure): string[] | null {
  const text = stripCodeFences(raw)
  const start = text.indexOf("{") >= 0 ? text.indexOf("{") : text.indexOf("[")
  const end = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"))
  if (start < 0 || end <= start) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
  const holder = parsed as { hints?: unknown }
  const list = Array.isArray(parsed) ? parsed : Array.isArray(holder.hints) ? holder.hints : null
  if (list == null) return null
  const out: string[] = []
  for (const item of list.slice(0, 3)) {
    if (typeof item !== "string" || item.trim().length === 0) continue
    out.push(stripAnswerName(item.trim(), structure))
  }
  return out.length > 0 ? out : null
}

/** The Socratic tutor prompt for the model path — the card is embedded so
 *  the hints stay grounded, and the answer's name is named ONLY to forbid it. */
function socraticSystemPrompt(structure: Structure): string {
  const card = `Structure card: ${structure.name.en} (${structure.latin.en}). Summary: ${structure.summary.en}`
  return (
    "You are a Socratic anatomy tutor. Use ONLY the structure card below; " +
    "never invent anatomy. Write THREE one-sentence hints that steer a student " +
    "toward the answer without ever stating it: hint 1 orients (location, parts), " +
    "hint 2 points at anatomical relationships (neighbours, connections), hint 3 " +
    "addresses the mechanism (function or clinical consequence). " +
    `NEVER write the structure's own name ("${structure.name.en}" or "${structure.latin.en}") ` +
    'in any hint. Reply with ONLY a JSON object: {"hints": ["...", "...", "..."]}.\n' +
    card
  )
}

/** The user prompt carrying the actual question the hints serve. */
function socraticUserPrompt(structure: Structure, questionStem: string): string {
  return (
    `The student is facing this question: "${questionStem}". ` +
    `Write the three hints about "${structure.name.en}" now, remembering to never name it.`
  )
}

/** Generate the three hints through the configured endpoint — the same
 *  5-second timeout and honest error contract as the vignette path, with the
 *  local ladder as the fallback on timeout, refusal, absence of a config or
 *  any malformed reply (fewer model hints than three are padded from the
 *  local ladder so the caller always receives exactly three rungs). */
export async function SocraticHintsAsync(
  structure: Structure,
  questionStem: string,
  cfg: LocalAiConfig,
): Promise<string[]> {
  const fallback = SocraticHints(structure)
  try {
    const res = await timedFetch(joinUrl(cfg.baseUrl, "/api/chat"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: cfg.model,
        stream: false,
        messages: [
          { role: "system", content: socraticSystemPrompt(structure) },
          { role: "user", content: socraticUserPrompt(structure, questionStem) },
        ],
      }),
    })
    if (!res.ok) return fallback
    const body = (await res.json()) as { message?: { content?: string } }
    const parsed = ParseSocraticHints(body.message?.content ?? "", structure)
    if (parsed == null) return fallback
    return [...parsed, ...fallback.slice(parsed.length, 3)].slice(0, 3)
  } catch {
    // timeout, offline, malformed — the local ladder is the honest answer
    return fallback
  }
}
