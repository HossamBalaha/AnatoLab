/**
 * printExam.ts — the printed-exam engine (PRINT-EXAM): the same print-ready
 * philosophy the lab worksheet generator rides, aimed at the quiz center's
 * exam blueprints — for the students who solve on paper and revise later.
 *
 * Three jobs:
 *  1. BUILD the exam: draw `perSystem` MCQs from each selected system's
 *     quiz bank (the same picker the digital exam uses), seeded so a
 *     re-print reproduces the same paper.
 *  2. RENDER the PDF: A4/Letter pages with the brand band, the exam header
 *     (course/date/name + the timed duration), the numbered stems with
 *     lettered options (circle-the-letter paper idioms), page frames and
 *     the "solve on paper, grade here later" footer. The correct answers
 *     are NOT printed — they ride the stored sheet for later grading.
 *  3. STORE the sheet: the caller persists a PrintSheet (questions + the
 *     keyed answers + the grading state) through the progress store, so
 *     the user can grade the paper later, complete the grading (locked,
 *     non-editable when done) and land the score in the exam history.
 *
 * jsPDF loads lazily exactly like the worksheet/report exporters — the PDF
 * engine never touches the main bundle until a download starts.
 */
import { loadSystem } from "@/content/loader"
import { pickMcqs, shuffle } from "@/quiz-engine/scoring"
import type { SystemId } from "@/lib/utils"
import { pdfSafeText } from "@/lib/pdfText"

/** One printed exam question (the paper's own copy of the MCQ). */
export interface PrintExamQuestion {
  /** the stable question id (system:qid) — provenance on the sheet record */
  qid: string
  /** the system the question was drawn from */
  system: string
  /** the stem text as printed */
  stem: string
  /** the lettered options as printed */
  options: string[]
  /** the correct option index (NEVER printed — grading only) */
  answer: number
}

/** The stored printed sheet — questions + grading state (PRINT-EXAM). */
export interface PrintSheet {
  /** the sheet's stable id (time-based) */
  id: string
  /** the user-given name (the print dialog's field) */
  name: string
  /** ISO creation date */
  createdAt: string
  /** the systems the exam drew from */
  systems: string[]
  /** the timed duration printed on the paper (minutes) */
  minutes: number
  /** the paper's questions in print order */
  questions: PrintExamQuestion[]
  /** the grading picks: question index → the letter index the student chose */
  answers: Record<number, number>
  /** todo (fresh) → grading (picks flowing in) → done (locked, scored) */
  state: "todo" | "grading" | "done"
  /** set when state=done — the completed grading's verdict */
  score?: { correct: number; total: number; pct: number; at: string }
}

/** The paper geometry (A4 portrait default, US Letter supported). */
interface PageGeo {
  w: number
  h: number
  margin: number
}
const A4: PageGeo = { w: 210, h: 297, margin: 16 }
const LETTER: PageGeo = { w: 215.9, h: 279.4, margin: 16 }

/** The print-safe palette (mirrors the worksheet/report exporters). */
const PALETTE = {
  primary: "#0e8f86",
  ink: "#20261f",
  soft: "#56615a",
  line: "#dfe6e2",
  well: "#f2f6f4",
} as const

/** The seeded PRNG (the same mulberry32 the worksheet rides). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The print options the dialog owns. */
export interface PrintExamOptions {
  /** the sheet's display name */
  name: string
  /** the paper size (A4 default, US Letter supported) */
  paper: "a4" | "letter"
  /** print the course/date/name fill-in header lines */
  includeHeader: boolean
  /** shuffle the question order per printed copy (anti-peeking rows) */
  shuffleQuestions: boolean
  /** seeded shuffle of each question's options (the answer index travels) */
  shuffleOptions: boolean
}

/**
 * Build the printed exam's questions — `perSystem` MCQs drawn from every
 * selected system's quiz bank with a seeded picker (reproducible paper).
 */
export async function buildPrintExamQuestions(
  systems: SystemId[],
  perSystem: number,
  seed = 21,
): Promise<PrintExamQuestion[]> {
  const out: PrintExamQuestion[] = []
  for (const system of systems) {
    const bundle = await loadSystem(system)
    if (!bundle) continue
    for (const q of pickMcqs(bundle.quiz.mcq, Math.max(1, perSystem), seed + out.length)) {
      out.push({
        qid: `${system}:${q.id}`,
        system,
        stem: q.stem.en,
        options: [...q.options.en],
        answer: q.answer,
      })
    }
  }
  return out
}

/** Apply the seeded per-question option shuffle (the answer rides along). */
export function applyOptionShuffle(questions: PrintExamQuestion[], seed: number): PrintExamQuestion[] {
  const rng = mulberry32(seed)
  return questions.map((q) => {
    if (q.options.length < 2) return q
    const idx = q.options.map((_, i) => i)
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[idx[i], idx[j]] = [idx[j], idx[i]]
    }
    return {
      ...q,
      options: idx.map((i) => q.options[i]),
      answer: idx.indexOf(q.answer),
    }
  })
}

/** The paper's per-copy question order (seeded shuffle when asked). */
export function applyQuestionShuffle(questions: PrintExamQuestion[], seed: number): PrintExamQuestion[] {
  const out = shuffle(questions, seed)
  return out
}

/** The option letters the paper prints (A, B, C, …). */
const LETTERS = "ABCDEFGH".split("")

/** The saved filename: anatolab-exam-<slug>.pdf */
function examSlug(text: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
  return slug || "exam"
}

/** The pre-translated label bundle the PDF prints. */
export interface PrintExamTexts {
  exam: string
  course: string
  date: string
  name: string
  instructions: string
  pointsLine: string
  pageOf: string
  footer: string
  untitled: string
}

/** The English defaults (callers pre-translate through their own t()). */
export const PRINT_EXAM_TEXTS: PrintExamTexts = {
  exam: "AnatoLab printed exam",
  course: "Course",
  date: "Date",
  name: "Name",
  instructions: "Circle ONE letter per question. Solve on paper; grade it later in the app.",
  pointsLine: "{n} questions · {min} minutes",
  pageOf: "Page {x} of {y}",
  footer: "AnatoLab — printed exam; teaching material, not a medical record.",
  untitled: "Untitled exam",
}

/** Fill a "{x}" / "{{x}}" template (both brace idioms — the pre-translated
 *  label strings may carry either). The old single-regex form required two
 *  trailing braces, so the single-brace locale values ("{n} questions ·
 *  {min} minutes", "Page {x} of {y}") leaked through literally; the
 *  plain replaceAll pair below covers both idioms on purpose. */
export function fill(text: string, vars: Record<string, string | number>): string {
  let out = text
  for (const [k, v] of Object.entries(vars)) {
    const strValue = String(v)
    out = out.replaceAll(`{{${k}}}`, strValue).replaceAll(`{${k}}`, strValue)
  }
  return out
}

/**
 * Render + download the printed exam PDF. One copy or several
 * (uniquely-shuffled per copy when the shuffles are on). Throws to the
 * caller (the dialog catches and toasts).
 */
export async function downloadPrintExamPdf(
  questions: PrintExamQuestion[],
  opts: PrintExamOptions,
  texts: Partial<PrintExamTexts> = {},
  minutes = 25,
  copies = 1,
): Promise<string> {
  const T = { ...PRINT_EXAM_TEXTS, ...texts }
  const { jsPDF } = await import("jspdf")
  const paper = opts.paper === "letter" ? LETTER : A4
  const pdf = new jsPDF({ unit: "mm", format: opts.paper === "letter" ? "letter" : "a4" })
  const baseSeed = Math.abs(questions.length * 7919 + 13) % 4294967296 || 13
  const n = Math.max(1, Math.min(30, Math.floor(copies) || 1))

  for (let copy = 0; copy < n; copy++) {
    if (copy > 0) pdf.addPage()
    // the pages THIS copy owns — the footer stamps and the "Page x of y"
    // numbering stay per-copy (a re-draw over an earlier copy's footers
    // used to overwrite its page counts with the larger document total)
    const copyStart = pdf.getNumberOfPages()
    let qs = questions
    if (opts.shuffleOptions) qs = applyOptionShuffle(qs, baseSeed + copy * 17)
    if (opts.shuffleQuestions) qs = applyQuestionShuffle(qs, baseSeed + copy * 101)

    // ——— the page frame — brand band + the exam title ———
    let y = paper.margin
    pdf.setFillColor(PALETTE.primary)
    pdf.rect(paper.margin, y, paper.w - paper.margin * 2, 8, "F")
    pdf.setFont("helvetica", "bold")
    pdf.setFontSize(10)
    pdf.setTextColor("#ffffff")
    pdf.text("AnatoLab", paper.margin + 3, y + 5.4)
    pdf.setFontSize(8)
    pdf.text(T.exam, paper.w - paper.margin - 3, y + 5.4, { align: "right" })
    y += 13

    // ——— the header — the sheet name, the copy badge, the fill-in lines ———
    pdf.setFont("helvetica", "bold")
    pdf.setFontSize(15)
    pdf.setTextColor(PALETTE.ink)
    const title = opts.name.trim().length > 0 ? opts.name.trim() : T.untitled
    pdf.text(pdfSafeText(title), paper.margin, y)
    if (n > 1) {
      pdf.setFont("helvetica", "bold")
      pdf.setFontSize(8)
      pdf.setTextColor(PALETTE.primary)
      pdf.text(`${copy + 1} / ${n}`, paper.w - paper.margin, y, { align: "right" })
    }
    y += 5
    pdf.setFont("helvetica", "normal")
    pdf.setFontSize(9)
    pdf.setTextColor(PALETTE.soft)
    pdf.text(fill(T.pointsLine, { n: qs.length, min: minutes }), paper.margin, y)
    y += 6

    if (opts.includeHeader) {
      pdf.setFont("helvetica", "bold")
      pdf.setFontSize(8)
      pdf.setTextColor(PALETTE.soft)
      const rows = [`${T.course}: ______________________`, `${T.date}: ______________`, `${T.name}: ______________________`]
      for (const row of rows) {
        pdf.text(row, paper.margin, y)
        y += 5
      }
      y += 2
    }

    // ——— the instructions strip ———
    pdf.setFillColor(PALETTE.well)
    const instLines = pdf.splitTextToSize(pdfSafeText(T.instructions), paper.w - paper.margin * 2 - 6) as string[]
    const instH = instLines.length * 4 + 4
    pdf.rect(paper.margin, y, paper.w - paper.margin * 2, instH, "F")
    pdf.setFont("helvetica", "italic")
    pdf.setFontSize(8)
    pdf.setTextColor(PALETTE.soft)
    let iy = y + 5
    for (const line of instLines) {
      pdf.text(line, paper.margin + 3, iy)
      iy += 4
    }
    y += instH + 4

    // ——— the questions — numbered stems, lettered options ———
    const bottom = paper.h - paper.margin - 8
    qs.forEach((q, qi) => {
      const need = 16 + q.options.length * 6
      if (y + need > bottom) {
        pdf.addPage()
        y = paper.margin + 6
      }
      pdf.setFont("helvetica", "bold")
      pdf.setFontSize(10)
      pdf.setTextColor(PALETTE.ink)
      const stemLines = pdf.splitTextToSize(pdfSafeText(`${qi + 1}. ${q.stem}`), paper.w - paper.margin * 2) as string[]
      for (const line of stemLines) {
        if (y + 6 > bottom) {
          pdf.addPage()
          y = paper.margin + 6
        }
        pdf.text(line, paper.margin, y)
        y += 5.2
      }
      y += 1.5
      pdf.setFont("helvetica", "normal")
      pdf.setFontSize(9)
      for (let oi = 0; oi < q.options.length; oi++) {
        if (y + 6 > bottom) {
          pdf.addPage()
          y = paper.margin + 6
        }
        const optLines = pdf.splitTextToSize(pdfSafeText(q.options[oi]), paper.w - paper.margin * 2 - 10) as string[]
        // the letter circle — the paper idiom students fill with a pen
        pdf.setDrawColor(PALETTE.primary)
        pdf.setLineWidth(0.3)
        pdf.circle(paper.margin + 3.2, y - 1.6, 2, "S")
        pdf.setFont("helvetica", "bold")
        pdf.setFontSize(8)
        pdf.setTextColor(PALETTE.primary)
        pdf.text(LETTERS[oi] ?? "?", paper.margin + 3.2, y - 0.4, { align: "center" })
        pdf.setFont("helvetica", "normal")
        pdf.setFontSize(9)
        pdf.setTextColor(PALETTE.ink)
        for (const line of optLines) {
          pdf.text(line, paper.margin + 8, y)
          y += 5
        }
        y += 1
      }
      y += 3
    })

    // ——— the footer band on every page — only the pages THIS copy drew ———
    const pages = pdf.getNumberOfPages()
    const copyPages = pages - copyStart + 1
    for (let p = copyStart; p <= pages; p++) {
      pdf.setPage(p)
      pdf.setDrawColor(PALETTE.line)
      pdf.setLineWidth(0.3)
      pdf.line(paper.margin, paper.h - paper.margin - 4, paper.w - paper.margin, paper.h - paper.margin - 4)
      pdf.setFont("helvetica", "normal")
      pdf.setFontSize(7)
      pdf.setTextColor(PALETTE.soft)
      pdf.text(pdfSafeText(T.footer), paper.margin, paper.h - paper.margin - 0.5)
      pdf.text(
        fill(pdfSafeText(T.pageOf), { x: p - copyStart + 1, y: copyPages }),
        paper.w - paper.margin,
        paper.h - paper.margin - 0.5,
        { align: "right" },
      )
    }
  }

  const filename = `anatolab-exam-${examSlug(opts.name || "sheet")}${n > 1 ? `-${n}v` : ""}.pdf`
  pdf.save(filename)
  return filename
}

/** Grade a stored sheet's picks — the verdict the completion applies. */
export function gradeSheet(sheet: PrintSheet): { correct: number; total: number; pct: number } {
  const total = sheet.questions.length
  let correct = 0
  sheet.questions.forEach((q, i) => {
    const pick = sheet.answers[i]
    if (pick != null && pick === q.answer) correct++
  })
  return { correct, total, pct: total === 0 ? 0 : Math.round((correct / total) * 100) }
}
