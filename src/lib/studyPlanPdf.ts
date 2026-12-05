/**
 * studyPlanPdf.ts — PAGE-PRINT-01 / PDF-ADV: the study plan as a true PDF
 * file.
 *
 * The Study Plan page's companion artifact: the generated plan as a clean,
 * branded A4 schedule — an executive brand band (the same navy/teal band the
 * printed exams and progress reports ride), the plan's audit chips (goal,
 * target date, session length, weekdays, weakest-first), a summary strip
 * (sessions, blocks, done marks), then one row per dated session with its
 * blocks (read the lesson / run the lab / open the atlas / quiz / review),
 * a tick-square per row (mark the session done with a pen), and the footer
 * with the page count + the honest disclaimer on every page. Shares the
 * lazy jsPDF engine (loadPdfEngine) with the report pipelines so nothing
 * new enters the main bundle.
 */
import { loadPdfEngine } from "@/lib/reportPdf"
import type { StudyPlan } from "@/stores/progress"
import { pdfLatinSafe, pdfSafeText, pdfTextsFallback } from "@/lib/pdfText"
import { systemLabelEn } from "@/lib/systemLabel"

/** The pre-translated label bundle (English fallbacks for resilience). */
export interface StudyPlanPdfTexts {
  title: string
  planOf: string
  goal: string
  target: string
  minutes: string
  systems: string
  weakestFirst: string
  session: string
  blocks: string
  done: string
  notDone: string
  generated: string
  footer: string
  /** PDF-ADV: the executive additions — the summary strip labels. */
  yes: string
  no: string
  sessionsOf: string
  blocksOf: string
  doneOf: string
  quizOf: string
  readOf: string
  labOf: string
}

/** The option letters each block kind prints as a bracketed chip. */
const KIND_ICON: Record<string, string> = {
  lesson: "read",
  lab: "lab",
  quiz: "quiz",
  atlas: "3D",
  review: "rev",
}

/** The print-safe palette (mirrors the worksheet/report exporters). */
const PALETTE = {
  primary: "#0e8f86",
  ink: "#20261f",
  soft: "#56615a",
  line: "#dfe6e2",
  well: "#f2f6f4",
  navy: "#1c2b3a",
  bannerInk: "#f3f7fb",
  bannerSoft: "#9fb4c9",
} as const

/** The English default labels — the printable-artifact fallback (PDF-T):
 *  jsPDF's built-in fonts cannot draw non-Latin scripts, so a label of the
 *  active locale that the paper cannot render swaps for its English twin
 *  (the screen plan stays fully localized). */
const EN_TEXTS: StudyPlanPdfTexts = {
  title: "My study plan",
  planOf: "AnatoLab study plan",
  goal: "Goal",
  target: "Target date",
  minutes: "Minutes per session",
  systems: "Systems",
  weakestFirst: "Weakest systems first",
  session: "Session",
  blocks: "Blocks",
  done: "Done",
  notDone: "",
  generated: "Generated",
  footer: "AnatoLab — a study plan generated on your device; teaching material, not a medical record.",
  yes: "Yes",
  no: "No",
  sessionsOf: "Sessions",
  blocksOf: "Blocks",
  doneOf: "Done",
  quizOf: "Quiz",
  readOf: "Read",
  labOf: "Lab",
}

/** Build + download the study plan PDF. */
export async function exportStudyPlanPdf(plan: StudyPlan, texts: StudyPlanPdfTexts): Promise<void> {
  const { doc, autoTable } = await loadPdfEngine()
  // PDF-T: every label the built-in fonts cannot draw falls back to English
  texts = pdfTextsFallback(texts, EN_TEXTS)
  // the pre-translated read with English-key fallbacks for resilience
  const t = (k: keyof StudyPlanPdfTexts): string => (texts[k] && texts[k].length > 0 ? texts[k] : String(k))
  const w = 210
  const margin = 16
  const usable = w - margin * 2
  let y = margin

  // ——— the executive brand band (PDF-ADV: the navy band + teal edge) ———
  const bandH = 16
  doc.setFillColor(PALETTE.navy)
  doc.rect(margin, y, usable, bandH, "F")
  doc.setFillColor(PALETTE.primary)
  doc.rect(margin, y + bandH - 1.6, usable * 0.34, 1.6, "F")
  // the mark square — the brand lockup the jsPDF artifacts share
  doc.setFillColor(PALETTE.primary)
  doc.roundedRect(margin + 5, y + 4.2, 7.6, 7.6, 1.6, 1.6, "F")
  doc.setFont("helvetica", "bold")
  doc.setFontSize(12)
  doc.setTextColor("#ffffff")
  doc.text("A", margin + 8.8, y + 9.8, { align: "center" })
  doc.setFontSize(13)
  doc.text("AnatoLab", margin + 15.4, y + 8.2)
  doc.setFont("helvetica", "normal")
  doc.setFontSize(7.5)
  doc.setTextColor(PALETTE.bannerSoft)
  doc.text("3D anatomy & physiology study lab", margin + 15.4, y + 12.2)
  // the plan title rides the band's right side
  doc.setFont("helvetica", "bold")
  doc.setFontSize(12)
  doc.setTextColor(PALETTE.bannerInk)
  doc.text(pdfSafeText(t("title")), margin + usable - 3, y + 6.6, { align: "right" })
  doc.setFont("helvetica", "normal")
  doc.setFontSize(7.5)
  doc.setTextColor(PALETTE.bannerSoft)
  const generatedStamp = `${t("generated")}: ${new Date().toISOString().slice(0, 10)}`
  doc.text(generatedStamp, margin + usable - 3, y + 11.2, { align: "right" })
  y += bandH + 8

  // ——— the plan's audit chips — the options block, boxed and labeled ———
  const o = plan.options
  const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
  const days = dayNames.filter((_, i) => (o.daysMask >> i) & 1).join(", ")
  doc.setFont("helvetica", "normal")
  doc.setFontSize(9)
  doc.setTextColor(PALETTE.soft)
  const optionLines = [
    `${t("goal")}: ${o.goal} · ${t("target")}: ${o.targetDate} · ${t("minutes")}: ${o.minutes}`,
    `${t("weakestFirst")}: ${o.weakestFirst ? t("yes") : t("no")} · ${days}`,
  ]
  for (const line of optionLines) {
    doc.text(pdfSafeText(line), margin, y)
    y += 5.5
  }
  y += 3

  // ——— the summary strip (PDF-ADV: the block census at a glance) ———
  const totalBlocks = plan.sessions.reduce((n, s) => n + s.blocks.length, 0)
  const doneCount = plan.sessions.filter((s) => s.done).length
  const countKind = (kind: string) => plan.sessions.reduce((n, s) => n + s.blocks.filter((b) => b.kind === kind).length, 0)
  const summary = [
    { label: t("sessionsOf"), value: `${plan.sessions.length}` },
    { label: t("blocksOf"), value: `${totalBlocks}` },
    { label: t("doneOf"), value: `${doneCount}/${plan.sessions.length}` },
    { label: t("readOf"), value: `${countKind("lesson")}` },
    { label: t("labOf"), value: `${countKind("lab")}` },
    { label: t("quizOf"), value: `${countKind("quiz")}` },
  ]
  const chipW = (usable - 5 * 3) / 6
  summary.forEach((chip, i) => {
    const x = margin + i * (chipW + 3)
    doc.setFillColor(PALETTE.well)
    doc.roundedRect(x, y, chipW, 13, 1.6, 1.6, "F")
    doc.setFont("helvetica", "bold")
    doc.setFontSize(11)
    doc.setTextColor(PALETTE.primary)
    doc.text(pdfSafeText(chip.value), x + chipW / 2, y + 5.6, { align: "center" })
    doc.setFont("helvetica", "normal")
    doc.setFontSize(6.6)
    doc.setTextColor(PALETTE.soft)
    doc.text(pdfSafeText(chip.label), x + chipW / 2, y + 10.2, { align: "center" })
  })
  y += 13 + 6

  // ——— the sessions table — with the paper tick-square column ———
  // a block label the built-in fonts cannot draw (a non-Latin system
  // name) rebuilds from its English system name — the paper stays readable
  const blockLabel = (kind: string, label: string, ref: string): string => {
    if (pdfLatinSafe(label)) return label
    if (kind === "atlas") return `${systemLabelEn(ref)} - 3D`
    if (kind === "quiz") return `${systemLabelEn(ref)} quiz`
    return label
  }
  autoTable(
    doc,
    {
      head: [[t("session"), t("blocks"), ""]],
      body: plan.sessions.map((s) => [
        s.date,
        s.blocks
          .map((b) => `• [${KIND_ICON[b.kind] ?? b.kind}] ${pdfSafeText(blockLabel(b.kind, b.label, b.ref ?? ""))}`)
          .join("\n"),
        // the paper tick-square: a hollow box the student fills with a pen
        s.done ? t("done") : "☐",
      ]),
      startY: y,
      // the table aligns with the band/chips margins (the autoTable
      // default left/right margin is ~14.1 mm — a visible ~2 mm shift) and
      // keeps clear of the stamped footer at every page break
      margin: { left: margin, right: margin, top: 22, bottom: 24 },
      styles: { font: "helvetica", fontSize: 8.5, cellPadding: 2.4, textColor: PALETTE.ink, lineColor: PALETTE.line, lineWidth: 0.2 },
      headStyles: { fillColor: PALETTE.primary, textColor: "#ffffff", fontStyle: "bold" },
      alternateRowStyles: { fillColor: PALETTE.well },
      // the done column prints wide enough for the tick square + label
      columnStyles: { 0: { cellWidth: 26, fontStyle: "bold" }, 1: { cellWidth: 122 }, 2: { cellWidth: 26, halign: "center" } },
    },
  )

  // ——— the footer on every page — disclaimer · brand · page x of y ———
  const pages = doc.getNumberOfPages()
  const footerLabel = pdfSafeText(`${t("footer")} — AnatoLab`)
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    // the hairline rule over the footer line
    doc.setDrawColor(PALETTE.line)
    doc.setLineWidth(0.3)
    doc.line(margin, 297 - 12, w - margin, 297 - 12)
    doc.setFont("helvetica", "normal")
    doc.setFontSize(7.5)
    doc.setTextColor(PALETTE.soft)
    doc.text(footerLabel, margin, 297 - 8)
    doc.text(`${p} / ${pages}`, w - margin, 297 - 8, { align: "right" })
  }

  doc.save("AnatoLab_Study_Plan.pdf")
}
