/**
 * worksheet.ts — the print-ready lab worksheet generator (the authored-lab
 * teaching artifact): a PURE data builder (buildWorksheet) that turns a lab
 * into a block-structured WorksheetDoc, plus the jsPDF renderer and the
 * download entrypoint that follow src/lib/reportPdf.ts idioms — the same
 * A4 page geometry, brand band, section rules and stamped page frames —
 * with jsPDF dynamically imported so the ~350 kB PDF engine never touches
 * the main bundle until a download actually starts.
 *
 * Parameterized blanks: each step's optional numeric parameter is drawn
 * from its min..max range with a seeded PRNG (mulberry32), so one lab can
 * print N unique variants — every sheet carries its own given values and
 * its own "____ (unit)" response blanks, and the instructor key repeats
 * those givens with the full answers and point values.
 */
import type { AuthoredLab } from "@/features/physiology/labAuthoring"
import type { PhysiologyFile } from "@/types/content"
import { pdfSafeText, pdfTextsFallback } from "@/lib/pdfText"

/** The jsPDF document type (type-only — the engine itself loads lazily). */
type Doc = import("jspdf").jsPDF

/** The supported paper sizes (portrait, mm). */
export type WorksheetPaper = "a4" | "letter"

/** The base font scale tiers — compact packs more per page, large reads
 * bigger in class (the dialog's font-size option). */
export type WorksheetFontScale = "compact" | "normal" | "large"

/** The worksheet page geometry (A4 portrait, mm — the reportPdf PAGE shape).
 * Mutable per document: the paper option re-points it before a render (the
 * render is synchronous, so the module-level geometry is race-free). */
interface PageGeo {
  w: number
  h: number
  margin: number
}
const A4_PAGE: PageGeo = { w: 210, h: 297, margin: 16 }
const LETTER_PAGE: PageGeo = { w: 215.9, h: 279.4, margin: 16 }
let PAGE: PageGeo = A4_PAGE

/** The font-scale multiplier the size helpers read (1 = normal). */
let FS = 1

/** Apply the document's paper + font tier to the module geometry — call
 *  before a render pass (synchronous, race-free by construction). */
function applyWorksheetPageSetup(paper?: WorksheetPaper, fontScale?: WorksheetFontScale): void {
  PAGE = paper === "letter" ? LETTER_PAGE : A4_PAGE
  FS = fontScale === "compact" ? 0.88 : fontScale === "large" ? 1.15 : 1
}

/** The print-safe worksheet palette (a subset of the reportPdf PALETTE). */
const PALETTE = {
  primary: "#0e8f86",
  ink: "#20261f",
  soft: "#56615a",
  line: "#dfe6e2",
  well: "#f2f6f4",
} as const

/** The most response blanks one step prints (the dialog slider's maximum). */
export const WORKSHEET_BLANKS_MAX = 4

/** The most student copies one multi-variant PDF prints. */
export const WORKSHEET_VARIANT_MAX = 30

/** The literal every response blank renders as — "____" plus its unit. */
const BLANK = "____"

/** The parameter tokens a step body may embed; the generator replaces them
 *  with the drawn value ("{value}", "{{value}}", "{param}", "{{param}}"). */
const PARAM_TOKEN = /\{\{\s*(?:value|param)\s*\}\}|\{\s*(?:value|param)\s*\}/gi

/**
 * mulberry32 — the tiny seeded PRNG the parameter values ride (deterministic
 * per seed, so re-printing a variant number reproduces the same sheet).
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The per-variant seed ladder — variant i of n rides seed base + i·k with
 *  k odd (coprime with 2³²), so every variant's seed is distinct yet the
 *  whole ladder is reproducible from the one base seed. */
export function worksheetVariantSeeds(seed: number, count: number): number[] {
  const n = Math.max(1, Math.min(WORKSHEET_VARIANT_MAX, Math.floor(count) || 1))
  const base = Math.abs(Math.floor(seed)) % 4294967296 || 1
  const seeds: number[] = []
  for (let i = 0; i < n; i++) {
    seeds.push((base + i * 2654435761) % 4294967296)
  }
  return seeds
}

/** The numeric parameter one worksheet step may carry. */
export interface WorksheetParameter {
  name: string
  unit: string
  defaultValue: number
  min: number
  max: number
}

/** One worksheet procedure step, optionally parameterized. */
export interface WorksheetStep {
  title: string
  body: string
  parameter?: WorksheetParameter
}

/** One worksheet question with its answer-key text and point value. */
export interface WorksheetQuestion {
  stem: string
  answer: string
  points: number
}

/** The lab metadata the generator consumes — AuthoredLab is structurally a
 *  superset of this shape, so authored labs pass straight through. */
export interface PhysiologyLabMeta {
  topic: string
  system: string
  title: string
  summary: string
  objectives: string[]
  background: string
  steps: WorksheetStep[]
  questions: WorksheetQuestion[]
}

/** The pre-translated label bundle the PDF and the preview render with —
 *  the caller may override any field (the dialog passes its t() strings);
 *  the defaults keep the generator honest standalone. */
export interface WorksheetTexts {
  worksheet: string
  course: string
  date: string
  name: string
  objectives: string
  background: string
  procedure: string
  questions: string
  answer: string
  pointsShort: string
  variant: string
  keyLabel: string
  given: string
  total: string
  pageOf: string
  footer: string
}

/** The English default labels (worksheet.ts stays i18n-free, like the
 *  reportPdf builders — callers pre-translate). */
export const WORKSHEET_TEXTS: WorksheetTexts = {
  worksheet: "Lab worksheet",
  course: "Course",
  date: "Date",
  name: "Name",
  objectives: "Objectives",
  background: "Background",
  procedure: "Procedure",
  questions: "Questions",
  answer: "Answer",
  pointsShort: "pts",
  variant: "Variant",
  keyLabel: "Instructor answer key",
  given: "Given",
  total: "Total",
  pageOf: "Page {x} of {y}",
  footer: "AnatoLab — generated lab worksheet; teaching material, not a medical record.",
}

/** Fill an i18next-style "{x}" template. */
function fill(text: string, vars: Record<string, string | number>): string {
  let out = text
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{${k}}`, String(v))
  }
  return out
}

/** The one fill-in line the title block prints (course / date / name). */
export interface WorksheetMetaLine {
  label: string
}

/** The block union a WorksheetDoc is built from — a pure, renderable data
 *  structure drawn by the PDF renderer and mirrored as simple HTML by the
 *  dialog preview. */
export type WorksheetBlock =
  | { kind: "title"; text: string; subtitle?: string; badge?: string }
  | { kind: "meta"; lines: WorksheetMetaLine[] }
  | { kind: "heading"; text: string }
  | { kind: "para"; text: string }
  | { kind: "list"; items: string[] }
  | {
      kind: "step"
      index: number
      title: string
      body: string
      given?: { name: string; value: number; unit: string }
      blanks: string[]
    }
  | {
      kind: "question"
      index: number
      stem: string
      points: number
      answer?: string
      answerLines: number
    }
  | { kind: "total"; points: number }

/** The built worksheet: which variant it is, the seed it rode, the label
 *  bundle it was built with, and the block list in print order. */
export interface WorksheetDoc {
  variant: "student" | "instructor"
  variantIndex: number
  variantCount: number
  seed: number
  blanks: number
  title: string
  texts: WorksheetTexts
  blocks: WorksheetBlock[]
  /** the paper + font tier this doc was built for (the preview echoes them) */
  paper: WorksheetPaper
  fontScale: WorksheetFontScale
}

/** The build options — variant, base seed, blank density (0..4 response
 *  blanks per step), the optional multi-variant numbering and the optional
 *  pre-translated labels. */
export interface WorksheetOptions {
  variant: "student" | "instructor"
  seed: number
  blanks: number
  variantIndex?: number
  variantCount?: number
  texts?: Partial<WorksheetTexts>
  /** the paper size the PDF prints on (A4 default, US Letter supported) */
  paper?: WorksheetPaper
  /** the base font tier (compact packs more per page, large reads bigger) */
  fontScale?: WorksheetFontScale
  /** seeded shuffle of the question order per variant (anti-peeking rows) */
  shuffleQuestions?: boolean
  /** print the objectives section (default true) */
  includeObjectives?: boolean
  /** print the background section (default true) */
  includeBackground?: boolean
  /** print the course/date/name fill-in lines (default true) */
  includeNameLine?: boolean
}

/** Normalize an authored lab (or any superset) into the generator's meta
 *  shape — the authored labs pass through unchanged. */
export function worksheetLabFromAuthored(lab: AuthoredLab): PhysiologyLabMeta {
  return {
    topic: lab.topic,
    system: lab.system,
    title: lab.title,
    summary: lab.summary,
    objectives: lab.objectives,
    background: lab.background,
    steps: lab.steps,
    questions: lab.questions,
  }
}

/** Normalize a shipped physiology lab file into the generator's meta shape:
 *  steps carry their narration, the self-check bank becomes the question
 *  list (the correct option + its explanation as the key) and the takeaways
 *  close the background. */
export function worksheetLabFromPhysiologyFile(f: PhysiologyFile): PhysiologyLabMeta {
  return {
    topic: f.topic,
    system: f.system,
    title: f.title.en,
    summary: f.summary.en,
    objectives: (f.objectives?.en ?? []).slice(),
    background: (f.takeaways?.en ?? []).join(" "),
    steps: f.steps.map((s) => ({ title: s.label.en, body: s.narration.en })),
    questions: (f.selfCheck ?? []).map((q) => ({
      stem: q.question.en,
      answer: `${q.options.en[q.answer] ?? ""} — ${q.explanation.en}`.trim(),
      points: 1,
    })),
  }
}

/** The decimal precision a drawn value prints with — coarse ranges print
 *  whole numbers, fine ranges keep one or two decimals. */
function digitsForRange(min: number, max: number): number {
  const range = Math.abs(max - min)
  if (range >= 100) return 0
  if (range >= 1) return 1
  return 2
}

/** Draw one parameter value from its min..max range with the given PRNG,
 *  rounded to the range's honest precision and clamped back inside. */
export function drawParameterValue(rng: () => number, p: WorksheetParameter): number {
  const min = Math.min(p.min, p.max)
  const max = Math.max(p.min, p.max)
  const raw = min + rng() * (max - min)
  const digits = digitsForRange(min, max)
  const value = Number(raw.toFixed(digits))
  return Math.min(max, Math.max(min, value))
}

/** Substitute the parameter tokens in a step body with the drawn value
 *  ("2.4 x"); reports whether a token was actually found so the builder can
 *  fall back to a "Given — name: value unit" line. */
export function substituteParameterValue(body: string, value: number, unit: string): { text: string; substituted: boolean } {
  let substituted = false
  const text = body.replace(PARAM_TOKEN, () => {
    substituted = true
    return `${value}${unit ? ` ${unit}` : ""}`
  })
  return { text, substituted }
}

/** The literal one response blank renders as: "____" plus " (unit)". */
export function blankLabel(unit: string): string {
  return unit ? `${BLANK} (${unit})` : BLANK
}

/** How many ruled answer lines a question of a given point value earns. */
function answerLinesFor(points: number): number {
  return Math.min(3, Math.max(1, Math.ceil(points / 5)))
}

/** The badge line the title block carries: the variant number on
 *  multi-variant prints, plus the key label on instructor copies. */
function badgeFor(texts: WorksheetTexts, variant: "student" | "instructor", index: number, count: number): string | undefined {
  const parts: string[] = []
  if (count > 1) parts.push(`${texts.variant} ${index} / ${count}`)
  if (variant === "instructor") parts.push(texts.keyLabel)
  return parts.length > 0 ? parts.join(" · ") : undefined
}

/**
 * buildWorksheet — the pure data builder: title block (lab title, course /
 * date / name fill lines), objectives, background, then each step with its
 * parameterized blanks (the seeded PRNG draws every parameter value, tokens
 * in the body text are substituted, and `blanks` response lines append),
 * then the questions — answer lines on the student variant, full answers
 * with point values on the instructor variant — and the points total.
 */
export function buildWorksheet(lab: AuthoredLab | PhysiologyLabMeta, opts: WorksheetOptions): WorksheetDoc {
  const texts = { ...WORKSHEET_TEXTS, ...(opts.texts ?? {}) }
  const blanks = Math.max(0, Math.min(WORKSHEET_BLANKS_MAX, Math.round(opts.blanks) || 0))
  const seed = Math.abs(Math.floor(opts.seed)) % 4294967296 || 1
  const rng = mulberry32(seed)
  const variantCount = Math.max(1, Math.min(WORKSHEET_VARIANT_MAX, Math.floor(opts.variantCount ?? 1) || 1))
  const variantIndex = Math.min(variantCount, Math.max(1, Math.floor(opts.variantIndex ?? 1) || 1))
  const blocks: WorksheetBlock[] = []

  // ——— the title block — lab title, the badge, the course/date/name lines ———
  blocks.push({
    kind: "title",
    text: lab.title,
    subtitle: lab.summary || undefined,
    badge: badgeFor(texts, opts.variant, variantIndex, variantCount),
  })
  // the course/date/name fill-in lines are optional (worksheet-only handouts
  // may carry their own headers)
  if (opts.includeNameLine !== false) {
    blocks.push({ kind: "meta", lines: [{ label: texts.course }, { label: texts.date }, { label: texts.name }] })
  }

  // ——— objectives (optional section) ———
  const objectives = lab.objectives.map((o) => o.trim()).filter(Boolean)
  if (objectives.length > 0 && opts.includeObjectives !== false) {
    blocks.push({ kind: "heading", text: texts.objectives })
    blocks.push({ kind: "list", items: objectives })
  }

  // ——— background (optional section) ———
  if (lab.background.trim() && opts.includeBackground !== false) {
    blocks.push({ kind: "heading", text: texts.background })
    blocks.push({ kind: "para", text: lab.background.trim() })
  }

  // ——— the procedure — each step with its parameterized blanks ———
  blocks.push({ kind: "heading", text: texts.procedure })
  lab.steps.forEach((step, i) => {
    const param = step.parameter
    let body = step.body
    let given: { name: string; value: number; unit: string } | undefined
    if (param) {
      const value = drawParameterValue(rng, param)
      const unit = param.unit.trim()
      const sub = substituteParameterValue(body, value, unit)
      body = sub.text
      given = sub.substituted ? undefined : { name: param.name, value, unit }
    }
    blocks.push({
      kind: "step",
      index: i + 1,
      title: step.title,
      body,
      given,
      blanks: Array.from({ length: blanks }, () => blankLabel(param?.unit.trim() ?? "")),
    })
  })

  // ——— the questions — answer lines for the students, the key for the instructor ———
  const totalPoints = lab.questions.reduce((acc, q) => acc + (Number.isFinite(q.points) ? q.points : 0), 0)
  if (lab.questions.length > 0) {
    blocks.push({ kind: "heading", text: texts.questions })
    // the seeded question order — each variant draws its OWN permutation so
    // side-by-side students cannot read off each other's numbering
    let questions = lab.questions
    if (opts.shuffleQuestions) {
      questions = [...lab.questions]
      for (let i = questions.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1))
        ;[questions[i], questions[j]] = [questions[j], questions[i]]
      }
    }
    questions.forEach((q, i) => {
      blocks.push({
        kind: "question",
        index: i + 1,
        stem: q.stem,
        points: Math.max(0, Math.round(q.points) || 0),
        answer: opts.variant === "instructor" ? q.answer : undefined,
        answerLines: opts.variant === "instructor" ? 0 : answerLinesFor(q.points),
      })
    })
    blocks.push({ kind: "total", points: totalPoints })
  }

  return {
    variant: opts.variant,
    variantIndex,
    variantCount,
    seed,
    blanks,
    title: lab.title,
    texts,
    blocks,
    paper: opts.paper ?? "a4",
    fontScale: opts.fontScale ?? "normal",
  }
}

/* ————————————————————————————————————————————————————————————————
 * The PDF renderer — the same page-frame idioms reportPdf.ts uses: the
 * brand band, uppercase section rules, wrapped body text, ruled fill
 * lines, the well-tinted answer boxes and the stamped page frames with
 * Page X of Y. Pure drawing into a provided jsPDF instance; the engine
 * itself is dynamically imported by downloadWorksheetPdf.
 * ———————————————————————————————————————————————————————————————— */

/** The running state threaded through the draw helpers. */
interface Cursor {
  y: number
}

/** A local filename slug (keeps worksheet.ts independent of the feature module). */
function wsSlug(text: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
  return slug || "lab"
}

/** Wrap one text to the content width and draw it, page-breaking honestly
 *  line by line; returns the advanced cursor. */
function drawWrapped(pdf: Doc, doc: WorksheetDoc, cur: Cursor, text: string, size: number, style: "normal" | "bold" | "italic", color: string, indent = 0): number {
  const { w, margin } = PAGE
  const width = w - margin * 2 - indent
  pdf.setFont("helvetica", style)
  pdf.setFontSize(size * FS)
  pdf.setTextColor(color)
  // PDF-SAFE: the WinAnsi sanitizer maps math/typography glyphs (≈ → ² ·)
  // to their printable relatives — the same contract reportPdf rides
  const lines = pdf.splitTextToSize(pdfSafeText(text), width) as string[]
  // the line height rides the SCALED size (the font renders at size * FS)
  const lh = size * FS * 0.48
  for (const line of lines) {
    if (cur.y + lh > PAGE.h - PAGE.margin - 10) {
      pdf.addPage()
      drawRunningHeader(pdf, doc)
      cur.y = PAGE.margin + 10
    }
    pdf.text(line, margin + indent, cur.y)
    cur.y += lh
  }
  return cur.y
}

/** The slim running header every continuation page carries. */
function drawRunningHeader(pdf: Doc, doc: WorksheetDoc): void {
  const { w, margin } = PAGE
  pdf.setFillColor(PALETTE.primary)
  pdf.rect(margin, margin, w - margin * 2, 1.4, "F")
  pdf.setFont("helvetica", "bold")
  pdf.setFontSize(8 * FS)
  pdf.setTextColor(PALETTE.primary)
  pdf.text("AnatoLab", margin, margin + 5)
  pdf.setFont("helvetica", "normal")
  pdf.setFontSize(7 * FS)
  pdf.setTextColor(PALETTE.soft)
  const badge = doc.variantCount > 1 ? `${doc.variant} ${doc.variantIndex} / ${doc.variantCount}` : ""
  pdf.text(`${doc.title.slice(0, 70)}${badge ? ` · ${badge}` : ""}`, w - margin, margin + 5, { align: "right" })
}

/** One uppercase section heading with the primary underline (the reportPdf
 *  drawSection idiom). */
function drawSectionHeading(pdf: Doc, doc: WorksheetDoc, cur: Cursor, title: string): number {
  const { w, margin } = PAGE
  if (cur.y + 12 > PAGE.h - PAGE.margin - 10) {
    pdf.addPage()
    drawRunningHeader(pdf, doc)
    cur.y = PAGE.margin + 10
  }
  pdf.setFont("helvetica", "bold")
  pdf.setFontSize(8 * FS)
  pdf.setTextColor(PALETTE.soft)
  pdf.text(title.toUpperCase(), margin, cur.y)
  pdf.setDrawColor(PALETTE.primary)
  pdf.setLineWidth(0.5)
  pdf.line(margin, cur.y + 1.5, w - margin, cur.y + 1.5)
  return cur.y + 7
}

/** One ruled fill line: a label, then the writing rule to the column end. */
function drawFillLine(pdf: Doc, x: number, x2: number, y: number, label: string): void {
  pdf.setFont("helvetica", "normal")
  pdf.setFontSize(9 * FS)
  pdf.setTextColor(PALETTE.ink)
  pdf.text(`${label}:`, x, y)
  const labelW = pdf.getTextWidth(`${label}:`)
  pdf.setDrawColor(PALETTE.ink)
  pdf.setLineWidth(0.3)
  pdf.line(x + labelW + 2, y + 0.8, x2, y + 0.8)
}

/** Draw one WorksheetDoc into a jsPDF instance, from the CURRENT last page
 *  (a fresh document starts on page 1; a multi-variant run starts on the
 *  page the caller just added). Stamps only the pages this run created. */
export function renderWorksheetPdf(doc: WorksheetDoc, pdf: Doc): void {
  const { w, h, margin } = PAGE
  const startPage = pdf.getNumberOfPages()
  const cur: Cursor = { y: margin }
  // PDF-T: a label the built-in fonts cannot draw (a non-Latin script)
  // swaps for its English default — the paper stays readable, the preview
  // (DOM) keeps the localized label
  const texts = pdfTextsFallback(doc.texts, WORKSHEET_TEXTS)

  for (const block of doc.blocks) {
    switch (block.kind) {
      case "title": {
        // the brand band + wordmark + title block (the reportPdf drawHead idiom)
        pdf.setFillColor(PALETTE.primary)
        pdf.rect(margin, margin, w - margin * 2, 2.2, "F")
        pdf.setFont("helvetica", "bold")
        pdf.setFontSize(15 * FS)
        pdf.setTextColor(PALETTE.primary)
        pdf.text("AnatoLab", margin, margin + 9)
        pdf.setFont("helvetica", "normal")
        pdf.setFontSize(7.5 * FS)
        pdf.setTextColor(PALETTE.soft)
        pdf.text(texts.worksheet, margin, margin + 13.5)
        if (block.badge) {
          pdf.setFont("helvetica", "bold")
          pdf.setFontSize(9 * FS)
          pdf.setTextColor(PALETTE.primary)
          pdf.text(block.badge, w - margin, margin + 9, { align: "right" })
        }
        cur.y = margin + 20
        cur.y = drawWrapped(pdf, doc, cur, block.text || doc.title, 14, "bold", PALETTE.ink)
        if (block.subtitle) {
          cur.y = drawWrapped(pdf, doc, cur, block.subtitle, 8.5, "normal", PALETTE.soft)
        }
        cur.y += 2
        // the course / date / name fill lines — course + date share a row
        const mid = margin + (w - margin * 2) / 2
        drawFillLine(pdf, margin, mid - 6, cur.y, texts.course)
        drawFillLine(pdf, mid + 6, w - margin, cur.y, texts.date)
        cur.y += 7
        drawFillLine(pdf, margin, w - margin, cur.y, texts.name)
        cur.y += 8
        break
      }
      case "meta":
        // the meta lines ride inside the title block; nothing standalone
        break
      case "heading":
        cur.y = drawSectionHeading(pdf, doc, cur, block.text)
        break
      case "para":
        cur.y = drawWrapped(pdf, doc, cur, block.text, 9.5, "normal", PALETTE.ink)
        cur.y += 3
        break
      case "list":
        for (const item of block.items) {
          cur.y = drawWrapped(pdf, doc, cur, `•  ${item}`, 9.5, "normal", PALETTE.ink, 2)
        }
        cur.y += 2
        break
      case "step": {
        if (cur.y + 10 > PAGE.h - PAGE.margin - 10) {
          pdf.addPage()
          drawRunningHeader(pdf, doc)
          cur.y = PAGE.margin + 10
        }
        pdf.setFont("helvetica", "bold")
        pdf.setFontSize(10.5 * FS)
        pdf.setTextColor(PALETTE.ink)
        pdf.text(pdfSafeText(`${block.index}. ${block.title}`), margin, cur.y)
        cur.y += 5.5
        if (block.body) {
          cur.y = drawWrapped(pdf, doc, cur, block.body, 9.5, "normal", PALETTE.ink)
        }
        if (block.given) {
          cur.y = drawWrapped(
            pdf,
            doc,
            cur,
            `${texts.given} — ${block.given.name}: ${block.given.value}${block.given.unit ? ` ${block.given.unit}` : ""}`,
            8.5,
            "italic",
            PALETTE.soft,
            3,
          )
        }
        // the parameterized response blanks: "____ (unit)" plus its writing rule
        for (const blank of block.blanks) {
          if (cur.y + 7 > PAGE.h - PAGE.margin - 10) {
            pdf.addPage()
            drawRunningHeader(pdf, doc)
            cur.y = PAGE.margin + 10
          }
          pdf.setFont("helvetica", "normal")
          pdf.setFontSize(9.5 * FS)
          pdf.setTextColor(PALETTE.ink)
          pdf.text(pdfSafeText(blank), margin + 3, cur.y)
          const blankW = pdf.getTextWidth(pdfSafeText(blank))
          pdf.setDrawColor(PALETTE.line)
          pdf.setLineWidth(0.3)
          pdf.line(margin + 3 + blankW + 3, cur.y + 0.8, w - margin, cur.y + 0.8)
          cur.y += 7
        }
        cur.y += 2.5
        break
      }
      case "question": {
        if (cur.y + 12 > PAGE.h - PAGE.margin - 10) {
          pdf.addPage()
          drawRunningHeader(pdf, doc)
          cur.y = PAGE.margin + 10
        }
        pdf.setFont("helvetica", "bold")
        pdf.setFontSize(9.5 * FS)
        pdf.setTextColor(PALETTE.ink)
        pdf.text(`Q${block.index}.`, margin, cur.y)
        // the point value rides right-aligned on the first stem line
        pdf.setFont("helvetica", "bold")
        pdf.setFontSize(8 * FS)
        pdf.setTextColor(PALETTE.soft)
        pdf.text(`${block.points} ${texts.pointsShort}`, w - margin, cur.y, { align: "right" })
        pdf.setFont("helvetica", "bold")
        pdf.setFontSize(9.5 * FS)
        pdf.setTextColor(PALETTE.ink)
        const stemLines = pdf.splitTextToSize(pdfSafeText(block.stem), w - margin * 2 - 10) as string[]
        pdf.text(stemLines, margin + 9, cur.y)
        cur.y += stemLines.length * 4.6 + 2
        if (block.answer != null) {
          // the instructor key — a well-tinted answer box with the point value
          pdf.setFont("helvetica", "normal")
          pdf.setFontSize(9 * FS)
          const answerLines = pdf.splitTextToSize(
            pdfSafeText(`${texts.answer} (${block.points} ${texts.pointsShort}): ${block.answer}`),
            w - margin * 2 - 10,
          ) as string[]
          const boxH = 6 + answerLines.length * 4.4 + 2
          if (cur.y + boxH > PAGE.h - PAGE.margin - 10) {
            pdf.addPage()
            drawRunningHeader(pdf, doc)
            cur.y = PAGE.margin + 10
          }
          pdf.setFillColor(PALETTE.well)
          pdf.setDrawColor(PALETTE.line)
          pdf.setLineWidth(0.2)
          pdf.roundedRect(margin + 3, cur.y, w - margin * 2 - 6, boxH, 2, 2, "FD")
          pdf.setTextColor(PALETTE.ink)
          answerLines.forEach((line, li) => pdf.text(line, margin + 6, cur.y + 5 + li * 4.4))
          cur.y += boxH + 4
        } else {
          // the student copy — ruled answer lines to write on
          for (let li = 0; li < block.answerLines; li++) {
            if (cur.y + 8 > PAGE.h - PAGE.margin - 10) {
              pdf.addPage()
              drawRunningHeader(pdf, doc)
              cur.y = PAGE.margin + 10
            }
            pdf.setDrawColor(PALETTE.line)
            pdf.setLineWidth(0.3)
            pdf.line(margin + 3, cur.y, w - margin, cur.y)
            cur.y += 8
          }
          cur.y += 2
        }
        break
      }
      case "total": {
        if (cur.y + 8 > PAGE.h - PAGE.margin - 10) {
          pdf.addPage()
          drawRunningHeader(pdf, doc)
          cur.y = PAGE.margin + 10
        }
        pdf.setFont("helvetica", "bold")
        pdf.setFontSize(9.5 * FS)
        pdf.setTextColor(PALETTE.ink)
        pdf.text(`${texts.total}: ${block.points} ${texts.pointsShort}`, w - margin, cur.y, { align: "right" })
        cur.y += 6
        break
      }
    }
  }

  // ——— stamp the pages this run created: frame, footer, Page X of Y ———
  // the numbering counts THIS variant's pages only (a multi-variant file
  // used to print "Page 3 of 5" on a standalone 2-page sheet)
  const total = pdf.getNumberOfPages()
  for (let p = startPage; p <= total; p++) {
    pdf.setPage(p)
    pdf.setDrawColor(PALETTE.line)
    pdf.setLineWidth(0.25)
    pdf.roundedRect(margin - 3, margin - 3, w - (margin - 3) * 2, h - (margin - 3) * 2, 2, 2, "S")
    const fy = h - 7
    pdf.setDrawColor(PALETTE.line)
    pdf.setLineWidth(0.2)
    pdf.line(margin, fy - 3.2, w - margin, fy - 3.2)
    pdf.setFont("helvetica", "normal")
    pdf.setFontSize(6.5 * FS)
    pdf.setTextColor(PALETTE.soft)
    pdf.text(pdfSafeText(texts.footer), margin, fy)
    pdf.setFont("helvetica", "bold")
    pdf.setTextColor(PALETTE.primary)
    pdf.text("AnatoLab", w - margin, fy, { align: "right" })
    pdf.setFont("helvetica", "normal")
    pdf.setTextColor(PALETTE.soft)
    pdf.text(
      fill(pdfSafeText(texts.pageOf), { x: p - startPage + 1, y: total - startPage + 1 }),
      (w + margin) / 2 + margin / 2,
      fy,
      { align: "center" },
    )
  }
}


/** The download options — the build options plus printVariantCount (how
 *  many uniquely-seeded student copies one PDF carries). */
export interface WorksheetDownloadOptions extends WorksheetOptions {
  count?: number
}

/** The saved filename: anatolab-worksheet-<slug>-<variant>.pdf (a
 *  multi-variant print appends the copy count). */
export function worksheetFilename(lab: AuthoredLab | PhysiologyLabMeta, variant: "student" | "instructor", count: number): string {
  const base = `anatolab-worksheet-${wsSlug(lab.topic || lab.title)}-${variant}`
  return count > 1 ? `${base}-${count}v.pdf` : `${base}.pdf`
}

/**
 * downloadWorksheetPdf — build and save the worksheet PDF: one variant, or
 *  `count` uniquely-seeded variants in ONE file, each starting on its own
 *  page and numbered "Variant i / n". The jsPDF engine is dynamically
 *  imported exactly like reportPdf's loadPdfEngine (the bundle stays
 *  PDF-free until the first export). Throws to the caller (the dialog
 *  catches and toasts).
 */
export async function downloadWorksheetPdf(lab: AuthoredLab | PhysiologyLabMeta, opts: WorksheetDownloadOptions): Promise<string> {
  const { jsPDF } = await import("jspdf")
  // the paper option selects the physical format (A4 default, US Letter)
  const format = opts.paper === "letter" ? "letter" : "a4"
  applyWorksheetPageSetup(opts.paper, opts.fontScale)
  const pdf = new jsPDF({ unit: "mm", format })
  const count = Math.max(1, Math.min(WORKSHEET_VARIANT_MAX, Math.floor(opts.count ?? 1) || 1))
  const seeds = worksheetVariantSeeds(opts.seed, count)
  for (let i = 0; i < count; i++) {
    if (i > 0) pdf.addPage()
    const doc = buildWorksheet(lab, {
      ...opts,
      seed: seeds[i],
      variantIndex: i + 1,
      variantCount: count,
    })
    renderWorksheetPdf(doc, pdf)
  }
  const filename = worksheetFilename(lab, opts.variant, count)
  pdf.save(filename)
  return filename
}
