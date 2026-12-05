/**
 * report.ts — client-side quiz/progress report generator + exporters.
 *
 * Everything runs locally: the builders return a complete standalone HTML
 * string (inline CSS, A4 print stylesheet, AnatoLab branding), and the
 * exporters hand that string to the browser's own download/print machinery.
 * No network, no dependencies, nothing leaves the device.
 */

/** Verdict column of the question-review table. */
export type ReportVerdict = "correct" | "wrong" | "skipped";

/** One row of the question-review table. */
export interface ReportQuestionRow {
  question: string
  yourAnswer: string
  correctAnswer: string
  verdict: ReportVerdict
}

/** One row of a per-system breakdown (score or mastery share). */
export interface ReportSystemRow {
  system: string
  correct: number
  total: number
}

/** One row of the strengths/weaknesses tables. */
export interface ReportStructureRow {
  name: string
  system: string
  /** 0–100 mastery percentage */
  masteryPct: number
}

/** One row of the per-mode quiz trend table. */
export interface ReportQuizTrendRow {
  mode: string
  /** 0–100 accuracy (or retention) percentage */
  accuracyPct: number
  attempts: number
}

/** A translated label/value chip on the summary strip. */
export interface ReportStatRow {
  label: string
  value: string
}

/** All human-readable strings of the report, pre-translated by the caller
 *  (built via reportTexts(t)) so this module stays i18n-free. */
export interface ReportTexts {
  brand: string
  generated: string
  summary: string
  score: string
  grade: string
  correct: string
  missed: string
  questions: string
  perSystem: string
  system: string
  result: string
  questionReview: string
  colQuestion: string
  colYourAnswer: string
  colCorrectAnswer: string
  colVerdict: string
  verdictCorrect: string
  verdictWrong: string
  verdictSkipped: string
  noAnswers: string
  privacyNote: string
}

/** Build the full pre-translated string bundle from a translate function.
 *  (The pages own the translations; the builders only lay them out.) */
export function reportTexts(t: (key: string) => string): ReportTexts {
  return {
    brand: t("report.brand"),
    generated: t("report.generated"),
    summary: t("report.summary"),
    score: t("report.score"),
    grade: t("report.grade"),
    correct: t("report.correct"),
    missed: t("report.missed"),
    questions: t("report.questions"),
    perSystem: t("report.perSystem"),
    system: t("report.system"),
    result: t("report.result"),
    questionReview: t("report.questionReview"),
    colQuestion: t("report.colQuestion"),
    colYourAnswer: t("report.colYourAnswer"),
    colCorrectAnswer: t("report.colCorrectAnswer"),
    colVerdict: t("report.colVerdict"),
    verdictCorrect: t("report.verdictCorrect"),
    verdictWrong: t("report.verdictWrong"),
    verdictSkipped: t("report.verdictSkipped"),
    noAnswers: t("report.noAnswers"),
    privacyNote: t("report.privacyNote"),
  }
}

/** Grade letter from a percentage: A ≥ 90, B ≥ 80, C ≥ 70, D ≥ 60, else F. */
export function gradeLetter(pct: number): "A" | "B" | "C" | "D" | "F" {
  if (pct >= 90) return "A"
  if (pct >= 80) return "B"
  if (pct >= 70) return "C"
  if (pct >= 60) return "D"
  return "F"
}

/** Grade points on the 4.0 GPA scale: A 4 · B 3 · C 2 · D 1 · F 0. */
export function gradePoints(letter: "A" | "B" | "C" | "D" | "F"): number {
  return letter === "A" ? 4 : letter === "B" ? 3 : letter === "C" ? 2 : letter === "D" ? 1 : 0
}

/** Dated export filename — AnatoLab_Progress_2025-01-31.pdf — used for the
 *  print-title (the suggested PDF name) and the download attribute alike. */
export function reportFilename(prefix: string, ext: string): string {
  const day = new Date().toISOString().slice(0, 10)
  return `AnatoLab_${prefix}_${day}.${ext}`
}

/** Escape a dynamic string for safe interpolation into the report HTML. */
function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

/** The shared <style> block: print-safe palette, A4 page contract and the
 *  compact "exam paper" layout. Colors are hardcoded (not theme vars) so a
 *  printed PDF stays legible on white paper in every app theme. */
const REPORT_CSS = `
  :root { --r-primary:#0e8f86; --r-ink:#20261f; --r-soft:#56615a; --r-line:#dfe6e2; --r-well:#f2f6f4; --r-wrong:#c23a3a; --r-amber:#b97f14; }
  * { box-sizing: border-box; }
  body { margin: 0; color: var(--r-ink); font: 14px/1.55 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  .wrap { max-width: 720px; margin: 0 auto; padding: 28px 22px 40px; }
  header.r-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; border-bottom: 3px solid var(--r-primary); padding-bottom: 12px; }
  .r-brand { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; color: var(--r-primary); }
  .r-brand small { display: block; font-size: 11px; font-weight: 600; color: var(--r-soft); letter-spacing: 0.02em; }
  .r-date { font-size: 11px; color: var(--r-soft); text-align: right; }
  h1 { font-size: 18px; margin: 18px 0 2px; letter-spacing: -0.01em; }
  .r-sub { font-size: 12px; color: var(--r-soft); margin: 0 0 14px; }
  .r-scorebox { display: flex; align-items: center; gap: 18px; background: var(--r-well); border: 1px solid var(--r-line); border-radius: 12px; padding: 14px 18px; margin: 8px 0 14px; }
  .r-grade { width: 64px; height: 64px; border-radius: 50%; background: var(--r-primary); color: #fff; display: flex; align-items: center; justify-content: center; font-size: 30px; font-weight: 800; flex: none; }
  .r-score { font-size: 30px; font-weight: 800; }
  .r-score small { display: block; font-size: 11px; font-weight: 600; color: var(--r-soft); text-transform: uppercase; letter-spacing: 0.08em; }
  .r-stats { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 16px; }
  .r-stat { border: 1px solid var(--r-line); border-radius: 9px; padding: 6px 12px; font-size: 12px; }
  .r-stat b { display: block; font-size: 15px; }
  .r-stat span { color: var(--r-soft); text-transform: uppercase; letter-spacing: 0.06em; font-size: 9.5px; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.1em; color: var(--r-soft); margin: 20px 0 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--r-soft); border-bottom: 2px solid var(--r-primary); padding: 4px 8px; }
  td { border-bottom: 1px solid var(--r-line); padding: 6px 8px; vertical-align: top; }
  td.n { text-align: right; white-space: nowrap; }
  .r-bar { background: #e6efec; border-radius: 99px; height: 7px; width: 130px; overflow: hidden; }
  .r-bar i { display: block; height: 100%; background: var(--r-primary); border-radius: 99px; }
  .r-ok { color: var(--r-primary); font-weight: 700; }
  .r-bad { color: var(--r-wrong); font-weight: 700; }
  .r-skip { color: var(--r-amber); font-weight: 700; }
  .r-verdict { border-left: 3px solid var(--r-primary); margin: 0 0 8px; padding: 8px 12px; background: var(--r-well); border-radius: 0 9px 9px 0; font-size: 12.5px; }
  .r-forecast { display: flex; align-items: flex-end; gap: 3px; border: 1px solid var(--r-line); border-radius: 10px; background: var(--r-well); padding: 12px 10px 8px; overflow-x: auto; }
  .r-fc-cell { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 3px; min-width: 16px; flex: 1 1 16px; }
  .r-fc-cell i { display: block; width: 100%; max-width: 18px; background: var(--r-primary); border-radius: 3px 3px 0 0; opacity: 0.85; }
  .r-fc-cell b { font-size: 8.5px; color: var(--r-soft); font-weight: 700; }
  .r-fc-cell span { display: none; }
  .r-fc-cell:nth-child(1n) span { display: none; }
  figure.r-chart { margin: 10px 0 14px; border: 1px solid var(--r-line); border-radius: 10px; padding: 10px; background: #fff; }
  figure.r-chart figcaption { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--r-soft); margin-bottom: 6px; }
  figure.r-chart svg { width: 100%; height: auto; }
  footer.r-foot { margin-top: 26px; border-top: 1px solid var(--r-line); padding-top: 10px; font-size: 10.5px; color: var(--r-soft); text-align: center; }
  @page { size: A4; margin: 14mm; }
  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .wrap { max-width: none; padding: 0; } }
`

/** The branded page header shared by every report. */
function reportHead(texts: ReportTexts, title: string, subtitle: string, dateLabel: string): string {
  return `  <header class="r-head">
    <div class="r-brand">${esc(texts.brand)}<small>${esc(texts.privacyNote)}</small></div>
    <div class="r-date">${esc(texts.generated)}: ${esc(dateLabel)}</div>
  </header>
  <h1>${esc(title)}</h1>
  ${subtitle ? `<p class="r-sub">${esc(subtitle)}</p>` : ""}`
}

/** The shared privacy footer. */
function reportFoot(texts: ReportTexts): string {
  return `  <footer class="r-foot">${esc(texts.privacyNote)}</footer>`
}

/** Options accepted by the quiz/session report builder. */
export interface QuizReportOptions {
  /** translated report heading (e.g. "Quiz report") */
  title: string
  /** one-line context (mode · system · score summary) */
  subtitle: string
  /** pre-formatted generation date */
  dateLabel: string
  /** overall percentage 0–100 (drives the grade letter) */
  scorePct: number
  correct: number
  total: number
  /** optional label/value chips (flashcards sessions use these) */
  stats?: ReportStatRow[]
  /** per-system breakdown rows (scored sessions) */
  systems?: ReportSystemRow[]
  /** per-question review rows (scored sessions) */
  questions?: ReportQuestionRow[]
  texts: ReportTexts
  /** the ENGLISH twin of texts — the PDF layer swaps to it for labels the
   *  built-in fonts cannot draw (non-Latin scripts; PDF-T). Optional. */
  textsEn?: ReportTexts
}

/** Build the complete standalone HTML document for a quiz session report. */
export function buildQuizReportHTML(opts: QuizReportOptions): string {
  const { texts } = opts
  const pct = Math.round(opts.scorePct)
  const letter = gradeLetter(pct)
  const missed = Math.max(0, opts.total - opts.correct)

  const stats: ReportStatRow[] = [
    { label: texts.questions, value: String(opts.total) },
    { label: texts.correct, value: String(opts.correct) },
    { label: texts.missed, value: String(missed) },
    ...(opts.stats ?? []),
  ]

  const statChips = stats
    .map((s) => `      <div class="r-stat"><b>${esc(s.value)}</b><span>${esc(s.label)}</span></div>`)
    .join("\n")

  // the per-system breakdown table with inline result bars
  const systemsRows = (opts.systems ?? [])
    .filter((s) => s.total > 0)
    .map((s) => {
      const pctSys = Math.round((s.correct / s.total) * 100)
      return `      <tr>
        <td>${esc(s.system)}</td>
        <td><div class="r-bar"><i style="width:${pctSys}%"></i></div></td>
        <td class="n">${s.correct}/${s.total}</td>
        <td class="n">${pctSys}%</td>
      </tr>`
    })
    .join("\n")

  // the question-review table with color-coded verdicts
  const questionRows = (opts.questions ?? []).map((q) => {
    const cls = q.verdict === "correct" ? "r-ok" : q.verdict === "wrong" ? "r-bad" : "r-skip"
    const label =
      q.verdict === "correct" ? texts.verdictCorrect : q.verdict === "wrong" ? texts.verdictWrong : texts.verdictSkipped
    return `      <tr>
        <td>${esc(q.question)}</td>
        <td>${esc(q.yourAnswer)}</td>
        <td>${esc(q.correctAnswer)}</td>
        <td class="${cls}">${esc(label)}</td>
      </tr>`
  })

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(opts.title)} — ${esc(texts.brand)}</title>
<style>${REPORT_CSS}</style>
</head>
<body>
<div class="wrap">
${reportHead(texts, opts.title, opts.subtitle, opts.dateLabel)}
  <div class="r-scorebox">
    <div class="r-grade" aria-hidden="true">${letter}</div>
    <div class="r-score">${pct}%<small>${esc(texts.grade)} ${letter} · ${opts.correct}/${opts.total}</small></div>
  </div>
  <div class="r-stats">
${statChips}
  </div>
${
  systemsRows
    ? `  <h2>${esc(texts.perSystem)}</h2>
  <table>
    <thead><tr><th>${esc(texts.system)}</th><th></th><th class="n">${esc(texts.result)}</th><th class="n">${esc(texts.score)}</th></tr></thead>
    <tbody>
${systemsRows}
    </tbody>
  </table>`
    : ""
}
  <h2>${esc(texts.questionReview)}</h2>
${
  questionRows
    ? `  <table>
    <thead><tr><th>${esc(texts.colQuestion)}</th><th>${esc(texts.colYourAnswer)}</th><th>${esc(texts.colCorrectAnswer)}</th><th>${esc(texts.colVerdict)}</th></tr></thead>
    <tbody>
${questionRows}
    </tbody>
  </table>`
    : `  <p class="r-sub">${esc(texts.noAnswers)}</p>`
}
${reportFoot(texts)}
</div>
</body>
</html>`
}

/** Options accepted by the progress report builder. */
export interface ProgressReportOptions {
  /** translated report heading (e.g. "Progress report") */
  title: string
  subtitle: string
  dateLabel: string
  /** overall mastery percentage 0–100 */
  overallPct: number
  structuresSeen: number
  streakDays: number
  exams: { name: string; date: string; scorePct: number }[]
  /** per-system mastery rows (correct = weighted mastery points, total = 100) */
  systems: ReportSystemRow[]
  dueToday: number
  dueNext7: number
  bookmarksCount: number
  labsCompleted: number
  cardsTracked: number
  /** total exam attempts feeding the grade summary */
  examAttempts?: number
  /** last-10 average minus previous-10 average, in percentage points */
  improvementDelta?: number
  /** top-5 strongest structures (transcript section) */
  strengths?: ReportStructureRow[]
  /** top-5 weakest structures (transcript section) */
  weaknesses?: ReportStructureRow[]
  /** per-mode quiz accuracy rows (transcript section) */
  quizTrends?: ReportQuizTrendRow[]
  /** pre-translated one-paragraph verdict (transcript closing section) */
  verdict?: string
  /** active days / window days, 0–100 — the study-consistency metric */
  consistencyPct?: number
  /** the SM-2 review-load forecast — cards due per day for the next 30 days */
  dueForecast?: { label: string; count: number }[]
  /** the lab activity ledger — most-revisited labs with run counts */
  labActivity?: { lab: string; runs: number; last: string }[]
  /** embedded chart figures — serialized SVG markup from the live page */
  charts?: { title: string; svg: string }[]
  texts: ReportTexts & {
    overallMastery: string
    structuresSeen: string
    streak: string
    days: string
    examsTaken: string
    examHistory: string
    examDate: string
    masteryBySystem: string
    flashcardsDue: string
    dueNext7: string
    bookmarks: string
    labsCompleted: string
    cardsTracked: string
    strengths: string
    weaknesses: string
    structure: string
    mastery: string
    quizTrends: string
    mode: string
    attempts: string
    improvement: string
    verdictTitle: string
    consistency?: string
    reviewForecast?: string
    labActivity?: string
    chartsTitle?: string
  }
  /** the ENGLISH twin of texts — the PDF layer swaps to it for labels the
   *  built-in fonts cannot draw (non-Latin scripts; PDF-T). Optional. */
  textsEn?: ProgressReportOptions['texts']
}

/** Build the complete standalone HTML document for the progress report. */
export function buildProgressReportHTML(opts: ProgressReportOptions): string {
  const { texts } = opts
  const pct = Math.round(opts.overallPct)
  const letter = gradeLetter(pct)

  const statChips = [
    { label: texts.overallMastery, value: `${pct}%` },
    { label: texts.structuresSeen, value: String(opts.structuresSeen) },
    { label: texts.streak, value: `${opts.streakDays} ${texts.days}` },
    { label: texts.examsTaken, value: String(opts.exams.length) },
    { label: texts.flashcardsDue, value: String(opts.dueToday) },
    { label: texts.dueNext7, value: String(opts.dueNext7) },
    { label: texts.cardsTracked, value: String(opts.cardsTracked) },
    { label: texts.bookmarks, value: String(opts.bookmarksCount) },
    { label: texts.labsCompleted, value: String(opts.labsCompleted) },
    // the study-consistency chip — active days over the tracked window
    ...(opts.consistencyPct != null
      ? [{ label: texts.consistency ?? "Consistency", value: `${Math.round(opts.consistencyPct)}%` }]
      : []),
    // the improvement chip only prints when a delta could be computed
    ...(opts.improvementDelta != null
      ? [{ label: texts.improvement, value: `${opts.improvementDelta >= 0 ? "+" : ""}${Math.round(opts.improvementDelta)} pts` }]
      : []),
  ]
    .map((s) => `      <div class="r-stat"><b>${esc(s.value)}</b><span>${esc(s.label)}</span></div>`)
    .join("\n")

  // the exam history table, oldest first, with score bars
  const examRows = opts.exams
    .map((e) => {
      const clamped = Math.max(0, Math.min(100, Math.round(e.scorePct)))
      return `      <tr>
        <td>${esc(e.name)}</td>
        <td>${esc(e.date)}</td>
        <td><div class="r-bar"><i style="width:${clamped}%"></i></div></td>
        <td class="n">${clamped}%</td>
      </tr>`
    })
    .join("\n")

  // the per-system mastery table with inline bars
  const systemRows = opts.systems
    .filter((s) => s.total > 0)
    .map((s) => {
      const pctSys = Math.round((s.correct / s.total) * 100)
      return `      <tr>
        <td>${esc(s.system)}</td>
        <td><div class="r-bar"><i style="width:${pctSys}%"></i></div></td>
        <td class="n">${pctSys}%</td>
      </tr>`
    })
    .join("\n")

  // the strengths/weaknesses tables — one row per structure with its system
  const structureRows = (rows: ReportStructureRow[]): string =>
    rows
      .map((r) => {
        const m = Math.max(0, Math.min(100, Math.round(r.masteryPct)))
        return `      <tr>
        <td>${esc(r.name)}</td>
        <td>${esc(r.system)}</td>
        <td><div class="r-bar"><i style="width:${m}%"></i></div></td>
        <td class="n">${m}%</td>
      </tr>`
      })
      .join("\n")
  const strengthRows = structureRows(opts.strengths ?? [])
  const weaknessRows = structureRows(opts.weaknesses ?? [])

  // the per-mode quiz trend table with accuracy bars
  const trendRows = (opts.quizTrends ?? [])
    .map((r) => {
      const a = Math.max(0, Math.min(100, Math.round(r.accuracyPct)))
      return `      <tr>
        <td>${esc(r.mode)}</td>
        <td><div class="r-bar"><i style="width:${a}%"></i></div></td>
        <td class="n">${a}%</td>
        <td class="n">${r.attempts}</td>
      </tr>`
    })
    .join("\n")

  // the SM-2 review-load forecast — one bar per day for the next 30 days
  const forecastMax = Math.max(1, ...(opts.dueForecast ?? []).map((d) => d.count))
  const forecastCells = (opts.dueForecast ?? [])
    .map((d) => {
      const h = d.count === 0 ? 0 : Math.max(8, Math.round((d.count / forecastMax) * 64))
      return `        <div class="r-fc-cell"><i style="height:${h}px"></i><span>${esc(d.label)}</span><b>${d.count}</b></div>`
    })
    .join("\n")

  // the lab activity ledger — most-revisited labs with run counts
  const labRows = (opts.labActivity ?? [])
    .map(
      (r) => `      <tr>
        <td>${esc(r.lab)}</td>
        <td class="n">${r.runs}</td>
        <td>${esc(r.last)}</td>
      </tr>`,
    )
    .join("\n")

  // the embedded chart figures — the live page's own SVG, inline
  const chartFigures = (opts.charts ?? [])
    .map(
      (c) => `  <figure class="r-chart">\n    <figcaption>${esc(c.title)}</figcaption>\n    ${c.svg}\n  </figure>`,
    )
    .join("\n")

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(opts.title)} — ${esc(texts.brand)}</title>
<style>${REPORT_CSS}</style>
</head>
<body>
<div class="wrap">
${reportHead(texts, opts.title, opts.subtitle, opts.dateLabel)}
  <div class="r-scorebox">
    <div class="r-grade" aria-hidden="true">${letter}</div>
    <div class="r-score">${pct}%<small>${esc(texts.overallMastery)}</small></div>
  </div>
  <div class="r-stats">
${statChips}
  </div>
${
  systemRows
    ? `  <h2>${esc(texts.masteryBySystem)}</h2>
  <table>
    <thead><tr><th>${esc(texts.system)}</th><th></th><th class="n">${esc(texts.score)}</th></tr></thead>
    <tbody>
${systemRows}
    </tbody>
  </table>`
    : ""
}
${
  examRows
    ? `  <h2>${esc(texts.examHistory)}</h2>
  <table>
    <thead><tr><th>${esc(texts.system)}</th><th>${esc(texts.examDate)}</th><th></th><th class="n">${esc(texts.score)}</th></tr></thead>
    <tbody>
${examRows}
    </tbody>
  </table>`
    : ""
}
${
  strengthRows
    ? `  <h2>${esc(texts.strengths)}</h2>
  <table>
    <thead><tr><th>${esc(texts.structure)}</th><th>${esc(texts.system)}</th><th></th><th class="n">${esc(texts.mastery)}</th></tr></thead>
    <tbody>
${strengthRows}
    </tbody>
  </table>`
    : ""
}
${
  weaknessRows
    ? `  <h2>${esc(texts.weaknesses)}</h2>
  <table>
    <thead><tr><th>${esc(texts.structure)}</th><th>${esc(texts.system)}</th><th></th><th class="n">${esc(texts.mastery)}</th></tr></thead>
    <tbody>
${weaknessRows}
    </tbody>
  </table>`
    : ""
}
${
  trendRows
    ? `  <h2>${esc(texts.quizTrends)}</h2>
  <table>
    <thead><tr><th>${esc(texts.mode)}</th><th></th><th class="n">${esc(texts.score)}</th><th class="n">${esc(texts.attempts)}</th></tr></thead>
    <tbody>
${trendRows}
    </tbody>
  </table>`
    : ""
}
${
  forecastCells
    ? `  <h2>${esc(texts.reviewForecast ?? "Review forecast — next 30 days")}</h2>
  <div class="r-forecast">
${forecastCells}
  </div>`
    : ""
}
${
  chartFigures
    ? `  <h2>${esc(texts.chartsTitle ?? "Charts")}</h2>
${chartFigures}`
    : ""
}
${
  labRows
    ? `  <h2>${esc(texts.labActivity ?? "Lab activity")}</h2>
  <table>
    <thead><tr><th>${esc(texts.system)}</th><th class="n">${esc(texts.attempts)}</th><th>${esc(texts.examDate)}</th></tr></thead>
    <tbody>
${labRows}
    </tbody>
  </table>`
    : ""
}
${
  opts.verdict
    ? `  <h2>${esc(texts.verdictTitle)}</h2>
  <p class="r-verdict">${esc(opts.verdict)}</p>`
    : ""
}
${reportFoot(texts)}
</div>
</body>
</html>`
}

/** Open the report in a hidden iframe and trigger the browser's print
 *  dialog — the user picks "Save as PDF" with the filename suggested by
 *  the document title. The iframe is removed once printing settles. */
export function exportReportPDF(html: string, filename: string): void {
  const iframe = document.createElement("iframe")
  // a zero-size offscreen frame keeps the print pipeline without visible flash
  iframe.setAttribute("aria-hidden", "true")
  iframe.title = filename
  iframe.style.position = "fixed"
  iframe.style.inset = "auto 0 0 auto"
  iframe.style.width = "0"
  iframe.style.height = "0"
  iframe.style.border = "0"
  document.body.appendChild(iframe)

  const doc = iframe.contentDocument
  if (doc) {
    doc.open()
    doc.write(html)
    doc.close()
    // the iframe document title becomes the suggested PDF filename
    doc.title = filename
  }

  const win = iframe.contentWindow
  const remove = () => window.setTimeout(() => iframe.remove(), 500)
  if (win) {
    win.addEventListener("afterprint", remove, { once: true })
    // some engines never fire afterprint when the dialog is cancelled
    window.setTimeout(remove, 120000)
    win.focus()
    win.print()
  } else {
    remove()
  }
}

/** Save any file via the anchor-download trick (no dependencies). */
function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.rel = "noopener"
  document.body.appendChild(a)
  a.click()
  a.remove()
  // revoke async so the click has flushed the blob into the download stream
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Download the report as a standalone .html file. */
export function exportReportHTMLFile(html: string, filename: string): void {
  downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), filename)
}

/** Download arbitrary structured data as a .json file. */
export function exportReportJSON(data: unknown, filename: string): void {
  const text = JSON.stringify(data, null, 2)
  downloadBlob(new Blob([text], { type: "application/json;charset=utf-8" }), filename)
}

/** One row of the raw progress CSV export — one line per tracked structure. */
export interface CsvProgressRow {
  structure: string
  system: string
  /** 0–100 mastery percentage */
  masteryPct: number
  reviews: number
  /** ISO date of the next SM-2 review, empty when unscheduled */
  nextReview: string
  /** how many of the reviews were answered correctly */
  correct?: number
  /** how many of the reviews were answered incorrectly */
  wrong?: number
  /** ISO date of the last review */
  lastSeen?: string
  /** the SM-2 ease factor (2.5 = start), empty when unscheduled */
  ease?: number
  /** the SM-2 interval in days, empty when unscheduled */
  interval?: number
  /** whether the next review is due today or overdue */
  isDue?: boolean
}

/** Quote a CSV cell only when it contains a separator, quote or newline. */
function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/** Build the raw progress CSV — a header row plus one line per structure:
 *  structure, system, mastery percentage, review count, next review date,
 *  correct and wrong answers, last review date, SM-2 ease / interval and
 *  the due flag — the full analytics record, one flat table. */
export function buildProgressCSV(rows: CsvProgressRow[]): string {
  const header =
    "structure,system,mastery_pct,reviews,next_review,correct,wrong,last_seen,ease,interval_days,is_due"
  const body = rows.map((r) =>
    [
      r.structure,
      r.system,
      String(Math.max(0, Math.min(100, Math.round(r.masteryPct)))),
      String(Math.max(0, r.reviews)),
      r.nextReview,
      String(Math.max(0, r.correct ?? 0)),
      String(Math.max(0, r.wrong ?? 0)),
      r.lastSeen ?? "",
      r.ease != null && Number.isFinite(r.ease) ? String(r.ease) : "",
      r.interval != null && Number.isFinite(r.interval) ? String(r.interval) : "",
      r.isDue ? "yes" : "no",
    ]
      .map(csvCell)
      .join(","),
  )
  return rows.length === 0 ? header : `${header}\n${body.join("\n")}`
}

/** Download the progress CSV as a .csv file. */
export function exportReportCSV(csv: string, filename: string): void {
  downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), filename)
}
