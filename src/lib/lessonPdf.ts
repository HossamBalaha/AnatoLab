/**
 * lessonPdf.ts — PAGE-PRINT-01 / LESSON-02 / PDF-EQ: the lesson handout PDF.
 *
 * The Lessons & Lectures reading pane's companion artifact: ONE lesson as a
 * clean, branded A4 handout — objectives, the lecture text, the narrated
 * walk (each station's label + narration), the formulas as REAL KaTeX
 * typeset images (PDF-EQ: the equations are rasterized through the same
 * KaTeX engine the screen uses — the old plain-text mangle is only the
 * fallback), the clinical scenarios with the verdict marked, the
 * self-check questions with the correct option bold + the rationale, and
 * the takeaways. Every paragraph wraps properly (splitTextToSize at the
 * live width with a hanging indent option) and every block guards its
 * page break. Shares the lazy jsPDF engine (loadPdfEngine) with the quiz /
 * progress / syllabus pipelines so nothing new enters the main bundle.
 * All labels arrive pre-translated by the caller (t()), with English
 * fallbacks so an old locale file can never break the export.
 */
import { loadPdfEngine } from "@/lib/reportPdf"
import { mathPlainText, rasterizeEquations, type RasterizedEquation } from "@/lib/mathRaster"
import type { PhysiologyFile } from "@/types/content"
import { pdfSafeText } from '@/lib/pdfText'

/** The pre-translated label bundle (English fallbacks for resilience). */
export interface LessonPdfTexts {
  handout: string
  lecture: string
  objectives: string
  formulas: string
  selfCheck: string
  takeaways: string
  answer: string
  correct: string
  lab: string
  generated: string
  footer: string
  /** the narrated-walk section (the lesson file's own steps) */
  walk?: string
  /** the clinical-scenario viva section */
  scenarios?: string
}


/** The screen-px → print-mm conversion for the rasterized equations: the
 *  raster renders at BASE_FONT_PX (22px) and RASTER_SCALE (3x), and a
 *  22px KaTeX body reads as roughly 5.8mm of print type — the px-per-mm
 *  constant keeps the natural-size math near the 10pt body text. */
const RASTER_PX_PER_MM = 22 / 5.8

/** Build + download the lesson handout PDF. */
export async function exportLessonPdf(file: PhysiologyFile, texts: LessonPdfTexts): Promise<void> {
  const { doc } = await loadPdfEngine()
  const t = (k: keyof LessonPdfTexts): string => (texts[k] && texts[k].length > 0 ? texts[k] : k)
  const w = 210
  const margin = 16
  const usable = w - margin * 2
  const pageBottom = 297 - margin
  let y = margin

  // ——— shared layout helpers ——————————————————————————————

  /** move to a fresh page when the remaining column cannot fit `need` mm */
  const ensureRoom = (need: number) => {
    if (y + need > pageBottom) {
      doc.addPage()
      y = margin
    }
  }

  /** a small section header with its rule */
  const section = (label: string) => {
    ensureRoom(18)
    // PDF-ADV: the section tag — a small teal square anchoring the label
    doc.setFillColor("#0e8f86")
    doc.rect(margin, y + 2.4, 2.4, 2.4, "F")
    doc.setFont("helvetica", "bold")
    doc.setFontSize(11)
    doc.setTextColor("#0e8f86")
    doc.text(pdfSafeText(label), margin + 5, y + 6)
    doc.setDrawColor("#dfe6e2")
    doc.line(margin, y + 8, w - margin, y + 8)
    y += 12
    doc.setFont("helvetica", "normal")
    doc.setFontSize(10)
    doc.setTextColor("#20261f")
  }

  /** a wrapped paragraph — proper splitTextToSize wrapping at the live
   *  width (optionally indented), breaking pages BETWEEN lines so no line
   *  is ever clipped at the sheet edge (PDF-WRAP) */
  const para = (text: string, indent = 0, size = 10) => {
    if (text == null || text.length === 0) return
    doc.setFontSize(size)
    const lines = doc.splitTextToSize(pdfSafeText(text), usable - indent) as string[]
    const lh = size * 0.5
    for (const line of lines) {
      ensureRoom(lh + 1)
      doc.text(line, margin + indent, y + 6)
      y += lh
    }
    y += 2
  }

  /** one rasterized equation, centered and scaled to the column — falls
   *  back to the careful Unicode plain text when the raster pipeline is
   *  unavailable (PDF-EQ) */
  const equation = (raster: RasterizedEquation | null, plainSrc: string) => {
    if (raster != null) {
      // scale to fit the column width, never upscale beyond 1.6x of the
      // natural print size (a 22px screen render is ~5.8mm of type)
      const naturalWmm = (raster.width / RASTER_PX_PER_MM) / 3
      const naturalHmm = (raster.height / RASTER_PX_PER_MM) / 3
      const scale = Math.min(1.6, usable / naturalWmm)
      const drawW = naturalWmm * scale
      const drawH = naturalHmm * scale
      ensureRoom(drawH + 4)
      doc.addImage(raster.png, "PNG", margin + (usable - drawW) / 2, y + 2, drawW, drawH)
      y += drawH + 4
    } else {
      para(mathPlainText(plainSrc), 0, 11)
    }
  }

  // ——— the executive brand band (PDF-ADV: the navy band + teal edge the
  //      study plan and printed exams ride — one brand, every artifact) ———
  const bandH = 16
  doc.setFillColor("#1c2b3a")
  doc.rect(margin, y, usable, bandH, "F")
  doc.setFillColor("#0e8f86")
  doc.rect(margin, y + bandH - 1.6, usable * 0.34, 1.6, "F")
  // the mark square — the brand lockup the jsPDF artifacts share
  doc.setFillColor("#0e8f86")
  doc.roundedRect(margin + 5, y + 4.2, 7.6, 7.6, 1.6, 1.6, "F")
  doc.setFont("helvetica", "bold")
  doc.setFontSize(12)
  doc.setTextColor("#ffffff")
  doc.text("A", margin + 8.8, y + 9.8, { align: "center" })
  doc.setFontSize(13)
  doc.text("AnatoLab", margin + 15.4, y + 8.2)
  doc.setFont("helvetica", "normal")
  doc.setFontSize(7.5)
  doc.setTextColor("#9fb4c9")
  doc.text("3D anatomy & physiology study lab", margin + 15.4, y + 12.2)
  // the handout stamp rides the band's right side
  doc.setFont("helvetica", "bold")
  doc.setFontSize(9)
  doc.setTextColor("#f3f7fb")
  doc.text(pdfSafeText(t("handout").toUpperCase()), margin + usable - 3, y + 6.4, { align: "right" })
  doc.setFont("helvetica", "normal")
  doc.setFontSize(7.5)
  doc.setTextColor("#9fb4c9")
  doc.text(pdfSafeText(`${t("generated")}: ${new Date().toISOString().slice(0, 10)}`), margin + usable - 3, y + 11.2, { align: "right" })
  y += bandH + 8

  // ——— the lesson title block ———
  doc.setFont("helvetica", "bold")
  doc.setFontSize(15)
  doc.setTextColor("#20261f")
  const title = file.title?.en ?? file.topic
  const wrappedTitle = doc.splitTextToSize(pdfSafeText(title), usable) as string[]
  ensureRoom(wrappedTitle.length * 6 + 10)
  doc.text(wrappedTitle, margin, y + 8)
  y += 8 + wrappedTitle.length * 6
  doc.setFont("helvetica", "normal")
  doc.setFontSize(9)
  doc.setTextColor("#56615a")
  doc.text(pdfSafeText(`${t("handout")} · ${file.system.replace(/-/g, " ")}`), margin, y)
  y += 8

  // ——— the objectives ———
  const objectives = file.objectives?.en ?? []
  if (objectives.length > 0) {
    section(t("objectives"))
    objectives.forEach((o, i) => {
      para(`${i + 1}. ${o}`)
    })
    y += 2
  }

  // ——— the lecture text ———
  section(t("lecture"))
  para(file.summary?.en ?? "")

  // ——— the narrated walk (each station: label + narration) ———
  const steps = file.steps ?? []
  if (steps.length > 0 && texts.walk != null) {
    ensureRoom(24)
    section(t("walk"))
    steps.forEach((s, i) => {
      ensureRoom(14)
      doc.setFont("helvetica", "bold")
      doc.setFontSize(10)
      doc.setTextColor("#0e8f86")
      doc.text(pdfSafeText(`${i + 1}. ${s.label?.en ?? s.id}`), margin, y + 6)
      y += 6
      doc.setTextColor("#20261f")
      doc.setFont("helvetica", "normal")
      para(s.narration?.en ?? "", 4, 9.5)
      y += 2
    })
    y += 2
  }

  // ——— the formulas — real typeset images, then the vars + note ——
  const formulas = file.formulas ?? []
  if (formulas.length > 0) {
    // rasterize every expression up front (one pass, cached, deduplicated)
    const rasters = await rasterizeEquations(formulas.map((f) => f.expr?.en ?? f.id))
    if (y > pageBottom - 46) {
      doc.addPage()
      y = margin
    }
    section(t("formulas"))
    for (let fi = 0; fi < formulas.length; fi++) {
      const f = formulas[fi]
      // the formula card: name, the typeset equation, the where-legend
      doc.setFont("helvetica", "bold")
      doc.setFontSize(9.5)
      doc.setTextColor("#56615a")
      const nameLine = f.id.replace(/-/g, " ")
      ensureRoom(10)
      doc.text(pdfSafeText(nameLine), margin, y + 5)
      y += 7
      doc.setTextColor("#20261f")
      doc.setFont("helvetica", "normal")
      equation(rasters[fi], f.expr?.en ?? f.id)
      const vars = (f.vars ?? []).map((v) => `${v.k} — ${v.v?.en ?? ""}${v.unit ? ` (${v.unit})` : ""}`)
      if (vars.length > 0) para(vars.join(";  "), 4, 8.5)
      if (f.note?.en) para(f.note.en, 4, 8.5)
      y += 3
    }
    y += 2
  }

  // ——— the clinical scenarios (viva style, verdict marked) ———
  const scenarios = file.scenarios ?? []
  if (scenarios.length > 0 && texts.scenarios != null) {
    if (y > pageBottom - 46) {
      doc.addPage()
      y = margin
    }
    section(t("scenarios"))
    scenarios.forEach((sc, i) => {
      ensureRoom(16)
      doc.setFont("helvetica", "bold")
      doc.setFontSize(10)
      doc.setTextColor("#20261f")
      const label = sc.label?.en ?? `${i + 1}`
      const wrappedLabel = doc.splitTextToSize(pdfSafeText(`${i + 1}. ${label}`), usable) as string[]
      doc.text(wrappedLabel, margin, y + 6)
      y += wrappedLabel.length * 5 + 2
      doc.setFont("helvetica", "normal")
      para(sc.question?.en ?? "", 4, 9.5)
      const options = sc.options?.en ?? []
      options.forEach((opt, j) => {
        const mark = j === sc.answer ? "» " : "   "
        doc.setFont("helvetica", j === sc.answer ? "bold" : "normal")
        para(`${mark}${String.fromCharCode(65 + j)}. ${opt}`, 8, 9)
      })
      doc.setFont("helvetica", "normal")
      if (sc.explanation?.en) para(`${t("answer")}: ${sc.explanation.en}`, 8, 8.5)
      y += 3
    })
  }

  // ——— the self-check (the correct option marked bold + rationale) ———
  const selfCheck = file.selfCheck ?? []
  if (selfCheck.length > 0) {
    if (y > pageBottom - 46) {
      doc.addPage()
      y = margin
    }
    section(t("selfCheck"))
    selfCheck.forEach((q, i) => {
      para(`Q${i + 1}. ${q.question.en}`)
      const options = q.options?.en ?? []
      options.forEach((opt, j) => {
        const mark = j === q.answer ? "» " : "   "
        doc.setFont("helvetica", j === q.answer ? "bold" : "normal")
        para(`${mark}${String.fromCharCode(65 + j)}. ${opt}`, 6, 9.5)
      })
      doc.setFont("helvetica", "normal")
      if (q.explanation?.en) para(`${t("answer")}: ${q.explanation.en}`, 6, 8.5)
      y += 3
    })
  }

  // ——— the takeaways ———
  const takeaways = file.takeaways?.en ?? []
  if (takeaways.length > 0) {
    if (y > pageBottom - 30) {
      doc.addPage()
      y = margin
    }
    section(t("takeaways"))
    takeaways.forEach((tk) => para(`• ${tk}`))
  }

  // ——— the run-the-lab pointer ———
  y += 2
  doc.setFont("helvetica", "bold")
  doc.setFontSize(9)
  doc.setTextColor("#0e8f86")
  const labLine = `${t("lab")}: /physiology/${file.topic}`
  ensureRoom(10)
  doc.text(pdfSafeText(labLine), margin, y + 6)
  y += 10

  // ——— the footer on every page ———
  const pages = doc.getNumberOfPages()
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    // PDF-ADV: the footer rule — the hairline the report artifacts carry
    doc.setDrawColor("#dfe6e2")
    doc.setLineWidth(0.3)
    doc.line(margin, 297 - 12, w - margin, 297 - 12)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(7.5)
    doc.setTextColor("#56615a")
    doc.text(pdfSafeText(`${t("footer")} — AnatoLab`), margin, 297 - 8)
    doc.text(`${p} / ${pages}`, w - margin, 297 - 8, { align: "right" })
  }

  const safe = file.topic.replace(/[^a-z0-9-]/gi, "_")
  doc.save(`AnatoLab_Lesson_${safe}.pdf`)
}
