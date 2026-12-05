/**
 * reportPdf.ts — true client-side PDF grade reports (jsPDF + autotable),
 * dynamically imported so the ~350 kB PDF engine never touches the main
 * bundle: it loads only the moment a user exports a report.
 *
 * The builders mirror the standalone-HTML reports (same branded layout,
 * same data options) but render straight into a real PDF file — grade
 * medallion, score, stat chips, per-system breakdown table, question
 * review with color-coded verdicts, timestamps — with the same
 * print-safe palette the HTML reports use.
 */
import type {
  ProgressReportOptions,
  QuizReportOptions,
} from '@/lib/report'
import type { UserOptions as TableOptions, CellHookData } from 'jspdf-autotable'
// the export-DPI preference drives the embedded chart rasterization — a
// plain store read (no three.js, no DOM deps; the module is lazily loaded)
import { useThemeStore } from '@/stores/theme'
import { asset } from '@/lib/utils'
import { pdfSafeText, pdfTextsFallback } from '@/lib/pdfText'

/** The print-safe report palette (kept identical to the HTML reports so
 *  the two exports match on paper) + the executive-report additions: the
 *  deep navy/slate banner and the color-coded mastery-bar hues. */
const PALETTE = {
  primary: '#0e8f86',
  primarySoft: '#d9f0ed',
  ink: '#20261f',
  soft: '#56615a',
  line: '#dfe6e2',
  well: '#f2f6f4',
  wrong: '#c23a3a',
  amber: '#b97f14',
  // the executive banner + mastery-bar palette
  navy: '#1c2b3a',
  navyDeep: '#12202e',
  navyLine: '#3d556d',
  bannerInk: '#f3f7fb',
  bannerSoft: '#9fb4c9',
  coral: '#e8604c',
  emerald: '#059669',
  emeraldSoft: '#d8f3e7',
  rose: '#e11d48',
  roseSoft: '#fde8ec',
  amberSoft: '#fbf1dc',
} as const

/** The executive-report text extensions — optional keys the progress
 *  builder reads with English fallbacks so older callers keep working. */
interface ProgressExecTexts {
  quizAccuracy?: string
  questionsAnswered?: string
  weakestFocus?: string
  itemsStudied?: string
  statusMastered?: string
  statusInProgress?: string
  statusNeedsReview?: string
  recommendationsTitle?: string
  recommendationLine?: string
  recommendationCards?: string
  recommendationQuiz?: string
  pageOf?: string
  disclaimer?: string
  sessionLabel?: string
  bannerTitle?: string
}

/** The per-builder text bundle (a subset of ReportTexts + the extra
 *  progress keys) — pre-translated by the caller, so this module stays
 *  i18n-free exactly like the HTML builders. */
type PdfTexts = QuizReportOptions['texts'] &
  Partial<ProgressExecTexts> &
  Pick<
    ProgressReportOptions['texts'],
    | 'overallMastery'
    | 'structuresSeen'
    | 'streak'
    | 'days'
    | 'examsTaken'
    | 'examHistory'
    | 'examDate'
    | 'masteryBySystem'
    | 'flashcardsDue'
    | 'dueNext7'
    | 'cardsTracked'
    | 'improvement'
    | 'strengths'
    | 'weaknesses'
    | 'structure'
    | 'mastery'
    | 'quizTrends'
    | 'mode'
    | 'attempts'
    | 'verdictTitle'
  > & {
    /** the advanced-analytics section titles (optional — English fallbacks) */
    consistency?: string
    reviewForecast?: string
    labActivity?: string
    chartsTitle?: string
  }

type Doc = import('jspdf').jsPDF
/** the functional autoTable(doc, options) entry (the module's default). */
type Table = typeof import('jspdf-autotable')['autoTable']

/** The PDF page geometry (A4 portrait, mm). */
const PAGE = { w: 210, h: 297, margin: 14 } as const

/** Draw the branded header band + title block shared by both reports. */
function drawHead(doc: Doc, texts: PdfTexts, title: string, subtitle: string, dateLabel: string): number {
  const { w, margin } = PAGE
  doc.setFillColor(PALETTE.primary)
  doc.rect(margin, margin, w - margin * 2, 2.2, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.setTextColor(PALETTE.primary)
  doc.text('AnatoLab', margin, margin + 10)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(PALETTE.soft)
  doc.text(pdfSafeText(texts.privacyNote), margin, margin + 15)
  doc.text(pdfSafeText(`${texts.generated}: ${dateLabel}`), w - margin, margin + 10, { align: 'right' })
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.setTextColor(PALETTE.ink)
  doc.text(pdfSafeText(title), margin, margin + 26)
  if (subtitle) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(PALETTE.soft)
    const wrapped = doc.splitTextToSize(pdfSafeText(subtitle), w - margin * 2) as string[]
    doc.text(wrapped, margin, margin + 32)
    return margin + 32 + wrapped.length * 4.2
  }
  return margin + 32
}

/** Draw the grade medallion + the big score readout. */
function drawGrade(doc: Doc, letter: string, pct: number, sublabel: string, y: number): number {
  const { margin } = PAGE
  doc.setFillColor(PALETTE.well)
  doc.setDrawColor(PALETTE.line)
  doc.roundedRect(margin, y, PAGE.w - margin * 2, 26, 3, 3, 'FD')
  doc.setFillColor(PALETTE.primary)
  doc.circle(margin + 15, y + 13, 9.5, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.setTextColor(255, 255, 255)
  doc.text(letter, margin + 15, y + 16, { align: 'center' })
  doc.setFontSize(20)
  doc.setTextColor(PALETTE.ink)
  doc.text(`${pct}%`, margin + 31, y + 12.5)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(PALETTE.soft)
  doc.text(pdfSafeText(sublabel), margin + 31, y + 19)
  return y + 32
}

/** Draw the label/value stat chip row. */
function drawStats(doc: Doc, stats: { label: string; value: string }[], y: number): number {
  if (stats.length === 0) return y
  const { w, margin } = PAGE
  const gap = 2.5
  const chipW = (w - margin * 2 - gap * (stats.length - 1)) / stats.length
  const chipH = 14
  doc.setFontSize(9)
  for (let i = 0; i < stats.length; i++) {
    const s = stats[i]
    const x = margin + i * (chipW + gap)
    doc.setFillColor(PALETTE.well)
    doc.setDrawColor(PALETTE.line)
    doc.roundedRect(x, y, chipW, chipH, 2, 2, 'FD')
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(PALETTE.ink)
    doc.text(pdfSafeText(doc.splitTextToSize(pdfSafeText(s.value), chipW - 4)[0] ?? ''), x + chipW / 2, y + 5.5, { align: 'center' })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(PALETTE.soft)
    doc.text(pdfSafeText(doc.splitTextToSize(pdfSafeText(s.label.toUpperCase()), chipW - 4)[0] ?? ''), x + chipW / 2, y + 10.5, { align: 'center' })
  }
  return y + chipH + 6
}

/** Draw one section heading (uppercase, primary underline). */
function drawSection(doc: Doc, title: string, y: number): number {
  const { w, margin } = PAGE
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(PALETTE.soft)
  doc.text(pdfSafeText(title.toUpperCase()), margin, y)
  doc.setDrawColor(PALETTE.primary)
  doc.setLineWidth(0.5)
  doc.line(margin, y + 1.5, w - margin, y + 1.5)
  return y + 6
}

/** The shared autotable style (head row + body cells). */
function tableStyle(head: string[][], body: (string | number)[][]): TableOptions {
  return {
    // PDF-SAFE: every cell passes the WinAnsi sanitizer so non-Latin
    // locales and math glyphs print legibly instead of stray glyphs; the
    // table's startY is ALWAYS the caller's live y (the old hard 0 made
    // the syllabus/quiz tables overlap the banner and KPI strip).
    head: head.map((row) => row.map((c) => pdfSafeText(String(c)))),
    body: body.map((row) => row.map((c) => pdfSafeText(String(c)))),
    margin: { left: PAGE.margin, right: PAGE.margin },
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      textColor: PALETTE.ink,
      lineColor: PALETTE.line,
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: PALETTE.well,
      textColor: PALETTE.soft,
      fontStyle: 'bold' as const,
      fontSize: 7,
    },
    alternateRowStyles: { fillColor: '#ffffff' },
  }
}

/** Guard: autotable's applyPlugin mutates the jsPDF prototype once. */
let pluginReady = false
/** PAGE-PRINT-01: the shared lazy jsPDF engine loader — exported for the
 *  lesson handout and study-plan PDF pipelines so they share one engine,
 *  one plugin dance and one A4 geometry. */
export async function loadPdfEngine(): Promise<{ doc: Doc; autoTable: Table }> {
  const [{ jsPDF }, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])
  const autoTable = autoTableMod.default as Table
  if (!pluginReady) {
    // jsPDF v4: the plugin attaches through the exported applyPlugin
    const mod = await import('jspdf-autotable')
    if (typeof (mod.default as unknown as { applyPlugin?: (d: typeof jsPDF) => void }).applyPlugin === 'function') {
      ;(mod.default as unknown as { applyPlugin: (d: typeof jsPDF) => void }).applyPlugin(jsPDF)
    }
    pluginReady = true
  }
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  return { doc, autoTable }
}

/** Build and download the quiz-session PDF report. */
export async function exportQuizReportPdf(opts: QuizReportOptions): Promise<void> {
  // PDF-T: labels the built-in fonts cannot draw (non-Latin scripts) swap
  // for their English twins — the paper stays readable in every language
  const texts = pdfTextsFallback(opts.texts, opts.textsEn ?? {})
  const { doc, autoTable } = await loadPdfEngine()
  const pct = Math.round(opts.scorePct)
  const letter = pct >= 90 ? 'A' : pct >= 80 ? 'B' : pct >= 70 ? 'C' : pct >= 60 ? 'D' : 'F'
  const missed = Math.max(0, opts.total - opts.correct)

  let y = drawHead(doc, texts as PdfTexts, opts.title, opts.subtitle, opts.dateLabel)
  y = drawGrade(doc, letter, pct, `${texts.grade} ${letter} · ${opts.correct}/${opts.total}`, y)
  y = drawStats(
    doc,
    [
      { label: texts.questions, value: String(opts.total) },
      { label: texts.correct, value: String(opts.correct) },
      { label: texts.missed, value: String(missed) },
      ...(opts.stats ?? []),
    ],
    y,
  )

  // per-system breakdown table with an inline result bar column
  const systems = (opts.systems ?? []).filter((s) => s.total > 0)
  if (systems.length > 0) {
    y = drawSection(doc, texts.perSystem, y)
    autoTable(
      doc,
      {
        startY: y,
        ...tableStyle(
          [[texts.system, texts.result, texts.score]],
          systems.map((s) => {
            const pctSys = Math.round((s.correct / s.total) * 100)
            const barW = 34
            const fillW = Math.round((barW * pctSys) / 100)
            const bar = '█'.repeat(Math.round(fillW / 3.4)) + '░'.repeat(Math.round((barW - fillW) / 3.4))
            return [s.system, bar, `${s.correct}/${s.total} · ${pctSys}%`]
          }),
        ),
      },
    )
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
  }

  // question review with color-coded verdict cells
  y = drawSection(doc, texts.questionReview, y)
  const questions = opts.questions ?? []
  if (questions.length > 0) {
    autoTable(
      doc,
      {
        startY: y,
        ...tableStyle(
          [[texts.colQuestion, texts.colYourAnswer, texts.colCorrectAnswer, texts.colVerdict]],
          questions.map((q) => [
            q.question,
            q.yourAnswer,
            q.correctAnswer,
            q.verdict === 'correct' ? texts.verdictCorrect : q.verdict === 'wrong' ? texts.verdictWrong : texts.verdictSkipped,
          ]),
        ),
        columnStyles: {
          0: { cellWidth: 68 },
          1: { cellWidth: 34 },
          2: { cellWidth: 34 },
          3: {
            cellWidth: 26,
            fontStyle: 'bold',
          },
        },
        didParseCell: (data: CellHookData) => {
          if (data.section !== 'body' || data.column.index !== 3) return
          const verdict = questions[data.row.index]?.verdict
          if (verdict === 'correct') data.cell.styles.textColor = hexToRgb(PALETTE.primary)
          else if (verdict === 'wrong') data.cell.styles.textColor = hexToRgb(PALETTE.wrong)
          else data.cell.styles.textColor = hexToRgb(PALETTE.amber)
        },
      },
    )
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
  } else {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(PALETTE.soft)
    doc.text(pdfSafeText(texts.noAnswers), PAGE.margin, y)
    y += 8
  }

  drawFoot(doc, y)
  doc.save(reportSafeName(opts.title, 'pdf'))
}

/** Build and download the progress-transcript PDF report — the
 *  publication-grade ANATOMY & PHYSIOLOGY MASTERY REPORT: a deep navy
 *  branded banner with the vector emblem, a four-card executive KPI grid,
 *  color-coded vector mastery bars (emerald ≥ 80, amber 50–79, rose < 50)
 *  with status badges, the personalized study-recommendations callout and
 *  stamped footers with Page X of Y on every page. */
export async function exportProgressReportPdf(opts: ProgressReportOptions): Promise<void> {
  // PDF-T: labels the built-in fonts cannot draw (non-Latin scripts) swap
  // for their English twins — the paper stays readable in every language
  const texts = pdfTextsFallback(opts.texts, opts.textsEn ?? {}) as PdfTexts
  const { doc, autoTable } = await loadPdfEngine()
  const pct = Math.round(opts.overallPct)

  // ---- derived executive KPIs (honest, computed from the same data) ----
  const systems = opts.systems.filter((s) => s.total > 0)
  const sysPct = (r: { correct: number; total: number }) =>
    Math.max(0, Math.min(100, Math.round((r.correct / Math.max(1, r.total)) * 100)))
  const questionsAnswered = systems.reduce((a, s) => a + s.total, 0)
  const correctWeighted = systems.reduce((a, s) => a + s.correct, 0)
  const quizAccuracy = questionsAnswered > 0 ? sysPct({ correct: correctWeighted, total: questionsAnswered }) : 0
  const weakest = [...systems].sort((a, b) => sysPct(a) - sysPct(b))[0]
  const weakestName = weakest ? weakest.system : '—'

  // ---- the branded navy banner with the REAL logo image ----
  let y = await drawBanner(doc, texts, {
    bannerTitle: texts.bannerTitle ?? 'ANATOMY & PHYSIOLOGY MASTERY REPORT',
    sessionLabel: texts.sessionLabel ?? 'Student session · local progress',
    dateLabel: opts.dateLabel,
    subtitle: opts.subtitle,
  })

  // ---- the executive KPI summary cards (4-column grid) ----
  y = drawKpiCards(doc, y, [
    { label: texts.overallMastery, value: `${pct}%`, tone: pct >= 80 ? PALETTE.emerald : pct >= 50 ? PALETTE.amber : PALETTE.rose },
    { label: texts.questionsAnswered ?? 'Questions answered', value: String(questionsAnswered), tone: PALETTE.navy },
    { label: texts.quizAccuracy ?? 'Quiz accuracy', value: `${quizAccuracy}%`, tone: PALETTE.primary },
    { label: texts.weakestFocus ?? 'Weakest focus system', value: weakestName, tone: PALETTE.rose },
  ])

  // ---- the visual system-mastery chart: vector bars + status badges ----
  if (systems.length > 0) {
    y = drawSection(doc, texts.masteryBySystem, y)
    const rows = systems.map((s) => {
      const p = sysPct(s)
      const status =
        p >= 80
          ? { label: texts.statusMastered ?? 'Mastered', color: PALETTE.emerald, soft: PALETTE.emeraldSoft }
          : p >= 50
            ? { label: texts.statusInProgress ?? 'In progress', color: PALETTE.amber, soft: PALETTE.amberSoft }
            : { label: texts.statusNeedsReview ?? 'Needs review', color: PALETTE.rose, soft: PALETTE.roseSoft }
      return { system: s.system, pct: p, items: s.total, status }
    })
    autoTable(doc, {
      ...tableStyle(
        [[texts.system, texts.result, texts.mastery, texts.itemsStudied ?? 'Items', texts.colVerdict ?? 'Status']],
        rows.map((r) => [r.system, '', `${r.pct}%`, String(r.items), r.status.label]),
      ),
      startY: y,
      // the vector bar column draws inside its cell; status chips tint their cell
      columnStyles: {
        1: { cellWidth: 64 },
        4: { cellWidth: 30, halign: 'center' as never },
      },
      didParseCell: (data: CellHookData) => {
        if (data.section !== 'body') return
        const row = rows[data.row.index]
        if (!row) return
        if (data.column.index === 4) {
          // the status badge chip: soft tinted fill + bold colored text
          data.cell.styles.fillColor = hexToRgb(row.status.soft)
          data.cell.styles.textColor = hexToRgb(row.status.color)
          data.cell.styles.fontStyle = 'bold'
        }
      },
      didDrawCell: (data: CellHookData) => {
        if (data.section !== 'body' || data.column.index !== 1) return
        const row = rows[data.row.index]
        if (!row) return
        drawMasteryBar(
          doc,
          data.cell.x + 2,
          data.cell.y + data.cell.height / 2 - 2.1,
          data.cell.width - 4,
          4.2,
          row.pct,
        )
      },
    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
  }

  // ---- the classic stat chips (streak, structures, flashcards) ----
  y = drawStats(
    doc,
    [
      { label: texts.structuresSeen, value: String(opts.structuresSeen) },
      { label: `${texts.streak} · ${texts.days}`, value: String(opts.streakDays) },
      { label: texts.examsTaken, value: String(opts.exams.length) },
      { label: texts.flashcardsDue, value: String(opts.dueToday) },
      { label: texts.dueNext7, value: String(opts.dueNext7) },
      { label: texts.cardsTracked, value: String(opts.cardsTracked) },
      // the study-consistency chip — active days over the tracked window
      ...(opts.consistencyPct != null
        ? [{ label: texts.consistency ?? 'Consistency', value: `${Math.round(opts.consistencyPct)}%` }]
        : []),
      ...(opts.improvementDelta != null
        ? [{ label: texts.improvement, value: `${opts.improvementDelta >= 0 ? '+' : ''}${Math.round(opts.improvementDelta)} pts` }]
        : []),
    ],
    y,
  )

  // ---- exam history + mode trends + transcripts (kept, restyled) ----
  if (opts.exams.length > 0) {
    y = ensureRoom(doc, y, 10 + opts.exams.length * 6 + 8)
    y = drawSection(doc, texts.examHistory, y)
    autoTable(
      doc,
      {
        ...tableStyle(
          [[texts.system, texts.examDate, texts.score]],
          opts.exams.map((e) => [e.name, e.date, `${Math.max(0, Math.min(100, Math.round(e.scorePct)))}%`]),
        ),
        startY: y,
      },
    )
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
  }
  const structureTable = (rows2: { name: string; system: string; masteryPct: number }[]) =>
    rows2.map((r) => [r.name, r.system, `${Math.max(0, Math.min(100, Math.round(r.masteryPct)))}%`])
  if (opts.strengths && opts.strengths.length > 0) {
    y = ensureRoom(doc, y, 10 + opts.strengths.length * 6 + 8)
    y = drawSection(doc, texts.strengths, y)
    autoTable(doc, {
      ...tableStyle([[texts.structure, texts.system, texts.mastery]], structureTable(opts.strengths)),
      startY: y,
    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
  }
  if (opts.weaknesses && opts.weaknesses.length > 0) {
    y = ensureRoom(doc, y, 10 + opts.weaknesses.length * 6 + 8)
    y = drawSection(doc, texts.weaknesses, y)
    autoTable(doc, {
      ...tableStyle([[texts.structure, texts.system, texts.mastery]], structureTable(opts.weaknesses)),
      startY: y,
    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
  }
  if (opts.quizTrends && opts.quizTrends.length > 0) {
    y = ensureRoom(doc, y, 10 + opts.quizTrends.length * 6 + 8)
    y = drawSection(doc, texts.quizTrends, y)
    autoTable(
      doc,
      {
        ...tableStyle(
          [[texts.mode, texts.score, texts.attempts]],
          opts.quizTrends.map((r) => [r.mode, `${Math.round(r.accuracyPct)}%`, String(r.attempts)]),
        ),
        startY: y,
      },
    )
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
  }

  // ---- the SM-2 review-load forecast — vector bars for the next 30 days ----
  if (opts.dueForecast && opts.dueForecast.length > 0) {
    const chartH = 26
    y = ensureRoom(doc, y, 14 + chartH + 16)
    y = drawSection(doc, texts.reviewForecast ?? 'Review forecast — next 30 days', y)
    const maxFc = Math.max(1, ...opts.dueForecast.map((d) => d.count))
    const x0 = PAGE.margin
    const wAvail = PAGE.w - PAGE.margin * 2
    const bw = wAvail / opts.dueForecast.length
    // the baseline of the forecast strip
    doc.setDrawColor(216)
    doc.setLineWidth(0.3)
    doc.line(x0, y + chartH, x0 + wAvail, y + chartH)
    for (let i = 0; i < opts.dueForecast.length; i += 1) {
      const d = opts.dueForecast[i]!
      const h = d.count === 0 ? 0.4 : Math.max(1.2, (d.count / maxFc) * (chartH - 4))
      // jsPDF's number overload wants full RGB — ride the hex string overload
      doc.setFillColor(d.count === 0 ? '#d6d6d6' : PALETTE.primary)
      doc.roundedRect(x0 + i * bw + bw * 0.18, y + chartH - h, Math.max(0.6, bw * 0.64), h, 0.4, 0.4, 'F')
    }
    y += chartH + 3
    // the axis labels: the first, middle and last day of the window
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(6.5)
    doc.setTextColor(122)
    doc.text(pdfSafeText(opts.dueForecast[0]!.label), x0, y)
    doc.text(pdfSafeText(opts.dueForecast[Math.floor(opts.dueForecast.length / 2)]!.label), x0 + wAvail / 2, y, { align: 'center' })
    doc.text(pdfSafeText(opts.dueForecast[opts.dueForecast.length - 1]!.label), x0 + wAvail, y, { align: 'right' })
    y += 8
  }

  // ---- the chart figures — the live page's own charts, rasterized at the
  //       configured export DPI and embedded as print-ready images ----
  if (opts.charts && opts.charts.length > 0) {
    let drewAny = false
    for (const chart of opts.charts) {
      const png = await svgToPng(chart.svg, readExportDpi())
      if (png == null) continue
      const contentW = PAGE.w - PAGE.margin * 2
      const drawW = Math.min(contentW, png.width / Math.max(1, readExportDpi() / 96) || contentW)
      const drawH = drawW * (png.height / Math.max(1, png.width))
      if (!drewAny) {
        y = ensureRoom(doc, y, 18)
        y = drawSection(doc, texts.chartsTitle ?? 'Charts', y)
        drewAny = true
      }
      y = ensureRoom(doc, y, drawH + 14)
      // the figure caption above each chart image
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(7.5)
      doc.setTextColor(PALETTE.ink)
      doc.text(chart.title, PAGE.margin, y)
      y += 4
      doc.addImage(png.dataUrl, 'PNG', PAGE.margin, y, drawW, drawH)
      y += drawH + 8
    }
  }

  // ---- the lab activity ledger — most-revisited labs with run counts ----
  if (opts.labActivity && opts.labActivity.length > 0) {
    y = ensureRoom(doc, y, 10 + opts.labActivity.length * 6 + 8)
    y = drawSection(doc, texts.labActivity ?? 'Lab activity', y)
    autoTable(
      doc,
      {
        ...tableStyle(
          [[texts.system, texts.attempts, texts.examDate]],
          opts.labActivity.map((r) => [r.lab, String(r.runs), r.last]),
        ),
        startY: y,
      },
    )
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
  }

  // ---- the personalized study-recommendations callout ----
  const focus = [...systems].sort((a, b) => sysPct(a) - sysPct(b)).slice(0, 3).filter((r) => sysPct(r) < 80)
  if (focus.length > 0) {
    y = ensureRoom(doc, y, 22 + focus.length * 4.2 + 8)
    y = drawRecommendations(
      doc,
      y,
      texts.recommendationsTitle ?? 'Personalized study recommendations',
      focus.map((r) => {
        const name = r.system
        const recLine =
          texts.recommendationLine ??
          'Review the {system} atlas structures, then complete the 10-question {system} quiz.'
        return recLine.replaceAll('{system}', name)
      }),
    )
  }

  // ---- the verdict paragraph ----
  if (opts.verdict) {
    y = ensureRoom(doc, y, 26)
    y = drawSection(doc, texts.verdictTitle ?? texts.summary, y)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(PALETTE.ink)
    const wrapped = doc.splitTextToSize(opts.verdict, PAGE.w - PAGE.margin * 2)
    doc.text(wrapped, PAGE.margin, y)
    y += wrapped.length * 4.2 + 4
  }

  // ---- footers + page frames + Page X of Y on EVERY page ----
  stampAllPages(doc, {
    disclaimer: texts.disclaimer ?? 'AnatoLab local-only progress reports — generated on this device; not a medical record.',
    pageOf: texts.pageOf ?? 'Page {x} of {y}',
    brand: 'AnatoLab',
  })
  doc.save(reportSafeName('Progress_report', 'pdf'))
}

/** Page-room guard — when the remaining page cannot host `needed` mm of
 *  content, start a fresh page and return the top margin. */
function ensureRoom(doc: Doc, y: number, needed: number): number {
  if (y + needed > PAGE.h - PAGE.margin - 12) {
    doc.addPage()
    return PAGE.margin
  }
  return y
}

/** The configured image-export density (Settings → General → Export) — the
 *  report's embedded charts rasterize at this DPI like every other export. */
function readExportDpi(): number {
  try {
    return useThemeStore.getState().exportDpi || 192
  } catch {
    return 192
  }
}

/** Rasterize an SVG string (the progress page's own chart markup) into a PNG
 *  data URL at the export DPI, on a white background so it prints cleanly.
 *  Resolves null when the SVG cannot be decoded — the figure is skipped. */
function svgToPng(svg: string, dpi: number): Promise<{ dataUrl: string; width: number; height: number } | null> {
  return new Promise((resolve) => {
    try {
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const img = new Image()
      const done = (result: { dataUrl: string; width: number; height: number } | null) => {
        URL.revokeObjectURL(url)
        resolve(result)
      }
      img.onload = () => {
        try {
          const scale = Math.max(1, dpi / 96)
          const w = Math.max(160, Math.round(img.naturalWidth || 640))
          const h = Math.max(90, Math.round(img.naturalHeight || Math.round(w * 0.42)))
          const out = document.createElement('canvas')
          out.width = Math.round(w * scale)
          out.height = Math.round(h * scale)
          const ctx = out.getContext('2d')
          if (!ctx) throw new Error('2d context unavailable')
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, out.width, out.height)
          ctx.drawImage(img, 0, 0, out.width, out.height)
          done({ dataUrl: out.toDataURL('image/png'), width: out.width, height: out.height })
        } catch {
          done(null)
        }
      }
      img.onerror = () => done(null)
      img.src = url
    } catch {
      resolve(null)
    }
  })
}

/** The cached rounded brand-mark data URL — fetched + corner-rounded once
 *  per session so every report/banner draw reuses the same raster. */
let brandLogoCache: string | null | undefined

/** The REAL logo as a normal image — the site's own brand mark PNG
 *  (assets/brand/icon-512.png), fetched, clipped to nothing but rounded
 *  corners on an offscreen canvas, and embedded through doc.addImage.
 *  No surrounding chip, no backing plate, no drawn ring: the mark sits on
 *  the navy exactly like the site header loads it (LOGO-IMG-01). Returns
 *  null when the asset cannot be fetched (offline / missing) — the caller
 *  then simply draws nothing; the vector ring replica is retired for good. */
async function loadBrandLogo(): Promise<string | null> {
  if (brandLogoCache !== undefined) return brandLogoCache
  brandLogoCache = await new Promise<string | null>((resolve) => {
    try {
      const img = new Image()
      img.onload = () => {
        try {
          const size = Math.max(64, img.naturalWidth || 512)
          const out = document.createElement('canvas')
          out.width = size
          out.height = size
          const ctx = out.getContext('2d')
          if (!ctx) throw new Error('2d context unavailable')
          // the ONLY shape applied to the logo: rounded edges — a rounded-rect
          // clip at a gentle ~22% radius, nothing else around or behind the mark
          const r = Math.round(size * 0.22)
          ctx.beginPath()
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(0, 0, size, size, r)
          } else {
            // older canvas fallback — the same rounded rect by hand
            ctx.moveTo(r, 0)
            ctx.arcTo(size, 0, size, size, r)
            ctx.arcTo(size, size, 0, size, r)
            ctx.arcTo(0, size, 0, 0, r)
            ctx.arcTo(0, 0, size, 0, r)
          }
          ctx.closePath()
          ctx.clip()
          ctx.drawImage(img, 0, 0, size, size)
          resolve(out.toDataURL('image/png'))
        } catch {
          resolve(null)
        }
      }
      img.onerror = () => resolve(null)
      img.src = asset('assets/brand/icon-512.png')
    } catch {
      resolve(null)
    }
  })
  return brandLogoCache
}

/** The branded navy banner — full-width deep-navy plate carrying the REAL
 *  AnatoLab logo image (the site's own brand mark, rounded-cornered only —
 *  loaded as an image, never re-drawn), the wordmark, the mastery report
 *  title, the student/session line and the generation date. */
async function drawBanner(
  doc: Doc,
  texts: PdfTexts,
  meta: { bannerTitle: string; sessionLabel: string; dateLabel: string; subtitle: string },
): Promise<number> {
  const { w, margin } = PAGE
  const h = 34
  const y = margin
  // the navy plate
  doc.setFillColor(PALETTE.navy)
  doc.roundedRect(margin, y, w - margin * 2, h, 2.5, 2.5, 'F')
  // the deep strip along the bottom edge carries the session line
  doc.setFillColor(PALETTE.navyDeep)
  doc.roundedRect(margin, y + h - 8.5, w - margin * 2, 8.5, 2.5, 2.5, 'F')
  doc.setFillColor(PALETTE.navy)
  doc.rect(margin, y + h - 8.5, w - margin * 2, 2, 'F')

  // the REAL logo image — fetched, corner-rounded, embedded as-is on the
  // navy plate (LOGO-IMG-01): no drawn ring, no chip, no surroundings — and
  // a failed fetch leaves the wordmark alone rather than a fake mark
  const ex = margin + 12
  const ey = y + 8
  const logo = await loadBrandLogo()
  let markW = 0
  if (logo) {
    const mark = 18
    doc.addImage(logo, 'PNG', ex, ey, mark, mark)
    markW = mark
  }

  // the wordmark + subtitle
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(20)
  doc.setTextColor(PALETTE.bannerInk)
  doc.text('AnatoLab', ex + markW + 3, ey + 8)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(PALETTE.bannerSoft)
  doc.text(pdfSafeText(meta.subtitle || ' '), ex + markW + 3, ey + 13.5)

  // the report title block (right-weighted, two lines)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12.5)
  doc.setTextColor(PALETTE.bannerInk)
  const titleLines = doc.splitTextToSize(pdfSafeText(meta.bannerTitle), w - margin * 2 - 78) as string[]
  doc.text(titleLines, w - margin - 4, y + 9.5, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(PALETTE.bannerSoft)
  const genDate = new Date().toISOString().slice(0, 10)
  // SYL-LAYOUT: a two-line banner title used to collide with the fixed
  // date line (y+16.5) — the block now measures its own height and the
  // date lines follow the LAST title line, clamped above the deep strip.
  const titleLead = 5.2
  const genY = Math.min(y + 9.5 + (titleLines.length - 1) * titleLead + 6.5, y + 21)
  doc.text(pdfSafeText(`${texts.generated}: ${genDate}`), w - margin - 4, genY, { align: 'right' })
  doc.text(pdfSafeText(meta.dateLabel), w - margin - 4, Math.min(genY + 4.5, y + 24.5), { align: 'right' })

  // the session line on the deep strip
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  doc.setTextColor(PALETTE.bannerSoft)
  doc.text(pdfSafeText(meta.sessionLabel), margin + 3, y + h - 3.4)
  return y + h + 6
}

/** The four-card executive KPI grid — rounded value cards with a colored
 *  spine, a big readout and a muted uppercase label. */
function drawKpiCards(
  doc: Doc,
  y: number,
  cards: { label: string; value: string; tone: string }[],
): number {
  const { w, margin } = PAGE
  const gap = 2.5
  const cardW = (w - margin * 2 - gap * 3) / 4
  const cardH = 17
  for (let i = 0; i < 4; i++) {
    const c = cards[i]
    if (!c) continue
    const x = margin + i * (cardW + gap)
    // the card plate + the colored spine
    doc.setFillColor(PALETTE.well)
    doc.setDrawColor(PALETTE.line)
    doc.roundedRect(x, y, cardW, cardH, 2, 2, 'FD')
    doc.setFillColor(c.tone)
    doc.roundedRect(x, y, 1.6, cardH, 0.8, 0.8, 'F')
    // the big readout — clamped to the card
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(13)
    doc.setTextColor(PALETTE.ink)
    const readout = pdfSafeText(doc.splitTextToSize(pdfSafeText(c.value), cardW - 8)[0] ?? c.value)
    doc.text(readout, x + cardW / 2 + 1, y + 7.5, { align: 'center' })
    // the muted uppercase label (clamped, may wrap to two short lines)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(6.4)
    doc.setTextColor(PALETTE.soft)
    const labelLines = doc.splitTextToSize(pdfSafeText(c.label.toUpperCase()), cardW - 5) as string[]
    const keep = labelLines.slice(0, 2)
    keep.forEach((line, li) => {
      doc.text(line, x + cardW / 2 + 1, y + 11.6 + li * 2.6, { align: 'center' })
    })
  }
  return y + cardH + 6
}

/** One vector mastery bar — a rounded track with the colored fill and a
 *  hairline end-cap, emerald ≥ 80 / amber 50–79 / rose < 50. */
function drawMasteryBar(doc: Doc, x: number, y: number, w: number, h: number, pct: number): void {
  const color = pct >= 80 ? PALETTE.emerald : pct >= 50 ? PALETTE.amber : PALETTE.rose
  // the neutral track
  doc.setFillColor('#e7ede9')
  doc.roundedRect(x, y, w, h, h / 2, h / 2, 'F')
  // the colored fill (clamped to the track)
  const fillW = Math.max(h, (w * Math.max(0, Math.min(100, pct))) / 100)
  doc.setFillColor(color)
  doc.roundedRect(x, y, fillW, h, h / 2, h / 2, 'F')
  // the hairline end-cap on the track's right end
  doc.setDrawColor(PALETTE.line)
  doc.setLineWidth(0.2)
  doc.roundedRect(x, y, w, h, h / 2, h / 2, 'S')
}

/** The personalized study-recommendations callout — a rounded box with the
 *  rose spine, the section title and the actionable per-system lines. */
function drawRecommendations(doc: Doc, y: number, title: string, lines: string[]): number {
  const { w, margin } = PAGE
  if (lines.length === 0) return y
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(PALETTE.ink)
  const wrapped = lines.flatMap((l) => doc.splitTextToSize(pdfSafeText(`•  ${l}`), w - margin * 2 - 12) as string[])
  const boxH = 10 + wrapped.length * 4.2 + 3
  // the plate + the rose spine
  doc.setFillColor(PALETTE.roseSoft)
  doc.setDrawColor(PALETTE.rose)
  doc.roundedRect(margin, y, w - margin * 2, boxH, 2.5, 2.5, 'FD')
  doc.setFillColor(PALETTE.rose)
  doc.roundedRect(margin, y, 1.6, boxH, 0.8, 0.8, 'F')
  // the title
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(PALETTE.rose)
  doc.text(title, margin + 4, y + 6)
  // the lines
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(PALETTE.ink)
  wrapped.forEach((line, i) => doc.text(line, margin + 4, y + 11 + i * 4.2))
  return y + boxH + 6
}

/** Stamp the footer band + the page frame + Page X of Y on EVERY page —
 *  called once after the content is fully laid out. */
function stampAllPages(doc: Doc, meta: { disclaimer: string; pageOf: string; brand: string }): void {
  const { w, h, margin } = PAGE
  const total = doc.getNumberOfPages()
  for (let p = 1; p <= total; p++) {
    doc.setPage(p)
    // the subtle page frame
    doc.setDrawColor(PALETTE.line)
    doc.setLineWidth(0.25)
    doc.roundedRect(margin - 3, margin - 3, w - (margin - 3) * 2, h - (margin - 3) * 2, 2, 2, 'S')
    // the footer rule + texts
    const fy = h - 7
    doc.setDrawColor(PALETTE.line)
    doc.setLineWidth(0.2)
    doc.line(margin, fy - 3.2, w - margin, fy - 3.2)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(6.5)
    doc.setTextColor(PALETTE.soft)
    doc.text(pdfSafeText(meta.disclaimer), margin, fy)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(PALETTE.primary)
    doc.text(pdfSafeText(meta.brand), w - margin, fy, { align: 'right' })
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(PALETTE.soft)
    const pageLabel = meta.pageOf.replaceAll('{x}', String(p)).replaceAll('{y}', String(total))
    doc.text(pdfSafeText(pageLabel), (w + margin) / 2 + margin / 2, fy, { align: 'center' })
  }
}

/** Footer: privacy note + generation stamp at the page bottom. */
function drawFoot(doc: Doc, y: number): void {
  const { w, h, margin } = PAGE
  const footY = Math.min(Math.max(y + 6, h - 14), h - 10)
  doc.setDrawColor(PALETTE.line)
  doc.setLineWidth(0.2)
  doc.line(margin, footY - 4, w - margin, footY - 4)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  doc.setTextColor(PALETTE.soft)
  doc.text('AnatoLab — local-only progress reports', margin, footY)
  doc.text(new Date().toISOString().replace('T', ' ').slice(0, 19), w - margin, footY, { align: 'right' })
}

/** '#0e8f86' -> [14, 143, 134] (autotable wants rgb arrays). */
function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
}

/** Filename-safe title for the download. */
function reportSafeName(title: string, ext: string): string {
  const day = new Date().toISOString().slice(0, 10)
  const safe = title
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
  return `AnatoLab_${safe}_${day}.${ext}`
}

/** Quiz-report PDF export with the print-dialog fallback: if the PDF
 *  engine chunk cannot load (offline, blocked), the standalone HTML still
 *  reaches the browser's print pipeline so the export never dead-ends. */
export async function exportQuizReportPdfSafe(
  opts: QuizReportOptions,
  htmlFallback: string | null,
  printFilename: string,
  onPrintFallback: (html: string, filename: string) => void,
): Promise<void> {
  try {
    await exportQuizReportPdf(opts)
  } catch (err) {
    console.error('[anatolab] PDF export fell back to print:', err)
    if (htmlFallback) onPrintFallback(htmlFallback, printFilename)
  }
}

/** Progress-report PDF export with the print-dialog fallback. */
export async function exportProgressReportPdfSafe(
  opts: ProgressReportOptions,
  htmlFallback: string | null,
  printFilename: string,
  onPrintFallback: (html: string, filename: string) => void,
): Promise<void> {
  try {
    await exportProgressReportPdf(opts)
  } catch (err) {
    console.error('[anatolab] PDF export fell back to print:', err)
    if (htmlFallback) onPrintFallback(htmlFallback, printFilename)
  }
}

/* ————————————————————————————————————————————————————————————————
 * The instructor syllabus export (SYL-01) — one branded PDF per system
 * from the SAME report pipeline the student reports ride: the navy
 * banner with the clean vector emblem, the KPI cards, autotable course
 * plans and the stamped page frames. The syllabus organizes the
 * system's physiology labs into teaching weeks and carries the
 * depth-class coverage + the assessment plan an instructor needs.
 * ———————————————————————————————————————————————————————————————— */

/** One lab's syllabus row — what a week's entry prints. */
export interface SyllabusLabRow {
  topic: string
  title: string
  objectives: string[]
  scenarios: number
  formulas: number
  minutes: number
}

/** One teaching week of the course plan. */
export interface SyllabusWeek {
  label: string
  labs: SyllabusLabRow[]
}

/** The depth-class coverage table — how the system's structures spread
 *  over the five unified depth classes (Skin / Surface / Muscles / Deep /
 *  Organs). */
export interface SyllabusCoverage {
  layer: string
  count: number
  examples: string[]
}

/** The instructor-facing strings (pre-translated by the caller, like
 *  every other export's texts bundle). */
export interface SyllabusTexts {
  generated: string
  bannerSubtitle: string
  coursePlan: string
  colWeek: string
  colLab: string
  colObjectives: string
  colLoad: string
  coverage: string
  colLayer: string
  colStructures: string
  colExamples: string
  assessment: string
  colInstrument: string
  colWhere: string
  colCadence: string
  disclaimer: string
  pageOf: string
}

export interface SyllabusOptions {
  systemLabel: string
  weeks: SyllabusWeek[]
  coverage: SyllabusCoverage[]
  stats: { label: string; value: string; tone?: string }[]
  assessments: { instrument: string; where: string; cadence: string }[]
  texts: SyllabusTexts
  /** the ENGLISH twin of texts — the PDF layer swaps to it for labels the
   *  built-in fonts cannot draw (non-Latin scripts; PDF-T). Optional. */
  textsEn?: SyllabusTexts
}

/** Build and download the instructor syllabus PDF (SYL-01). */
export async function exportSyllabusPdf(opts: SyllabusOptions): Promise<void> {
  const { doc, autoTable } = await loadPdfEngine()
  // PDF-T: labels the built-in fonts cannot draw (non-Latin scripts) swap
  // for their English twins — the paper stays readable in every language
  const texts = pdfTextsFallback(opts.texts, opts.textsEn ?? {})

  // the branded banner — the same navy plate the progress report opens with
  let y = await drawBanner(doc, texts as unknown as PdfTexts, {
    bannerTitle: opts.systemLabel,
    sessionLabel: `${opts.weeks.length} × ${texts.colWeek.toLowerCase()} · ${opts.weeks.reduce((a, w) => a + w.labs.length, 0)} labs`,
    dateLabel: new Date().toISOString().slice(0, 10),
    subtitle: texts.bannerSubtitle,
  })

  // the KPI strip — labs, weeks, structures, contact load
  y = drawKpiCards(doc, y, opts.stats.map((s) => ({ label: s.label, value: s.value, tone: s.tone ?? PALETTE.primary })))

  // ——— the course plan — the week-by-week lab table ———
  y = drawSection(doc, texts.coursePlan, y)
  const planRows: string[][] = []
  for (const week of opts.weeks) {
    for (const lab of week.labs) {
      planRows.push([
        week.label,
        lab.title,
        lab.objectives.length > 0 ? lab.objectives.map((o) => `• ${o}`).join('\n') : '—',
        `${lab.minutes} min · ${lab.formulas} eq · ${lab.scenarios} cases`,
      ])
    }
  }
  autoTable(
    doc,
    {
      startY: y,
      ...tableStyle(
        [[texts.colWeek, texts.colLab, texts.colObjectives, texts.colLoad]],
        planRows,
      ),
      columnStyles: {
        0: { cellWidth: 18, fontStyle: 'bold' },
        1: { cellWidth: 42 },
        2: { cellWidth: 88 },
        3: { cellWidth: 24 },
      },
    },
  )
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8

  // ——— the depth-class coverage — how the system's structures spread ———
  if (opts.coverage.length > 0) {
    y = ensureRoom(doc, y, 46)
    y = drawSection(doc, texts.coverage, y)
    autoTable(
      doc,
      {
        startY: y,
        ...tableStyle(
          [[texts.colLayer, texts.colStructures, texts.colExamples]],
          opts.coverage.map((c) => [
            c.layer,
            String(c.count),
            c.examples.length > 0 ? c.examples.join(', ') : '—',
          ]),
        ),
      },
    )
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
  }

  // ——— the assessment plan — the instruments the system carries ———
  y = ensureRoom(doc, y, 46)
  y = drawSection(doc, texts.assessment, y)
  autoTable(
    doc,
    {
      startY: y,
      ...tableStyle(
        [[texts.colInstrument, texts.colWhere, texts.colCadence]],
        opts.assessments.map((a) => [a.instrument, a.where, a.cadence]),
      ),
    },
  )
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8

  // the branded frame + page stamps on every page
  stampAllPages(doc, {
    disclaimer: texts.disclaimer,
    pageOf: texts.pageOf,
    brand: 'AnatoLab',
  })
  doc.save(reportSafeName(`Syllabus_${opts.systemLabel}`, 'pdf'))
}

/** Syllabus PDF export with the honest failure surface (toast, no dead end). */
export async function exportSyllabusPdfSafe(
  opts: SyllabusOptions,
  onPrintFallback: (() => void) | null,
): Promise<void> {
  try {
    await exportSyllabusPdf(opts)
  } catch (err) {
    console.error('[anatolab] syllabus PDF export failed:', err)
    onPrintFallback?.()
  }
}
