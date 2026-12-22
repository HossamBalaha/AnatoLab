import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Link } from 'react-router-dom'
import { LinkNewTab } from '@/components/common/LinkNewTab'
import { AchievementsPanel } from '@/features/progress/AchievementsPanel'
import {
  Activity,
  Award,
  Bookmark,
  Brain,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Crosshair,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  GraduationCap,
  ImageDown,
  LayoutGrid,
  Layers3,
  Layers,
  LineChart,
  ListChecks,
  Maximize2,
  Microscope,
  Minimize2,
  Sparkles,
  Sunrise,
  TrendingUp,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tip } from '@/components/ui/tooltip'
import { Progress } from '@/components/ui/progress'
import { GenIcon } from '@/components/common/SvgIcon'
import { PagePrintButton } from '@/components/common/PagePrint'
import { useStageFullscreen } from '@/components/common/PanZoomStage'
import { masteryPct, streakDays, useProgressStore, type ExamRecord, type MasteryEntry } from '@/stores/progress'
import { isLabCardId } from '@/features/physiology/labCards'
import { useNotebookStore } from '@/stores/notebook'
import { ensureSearchIndex, loadPhysio, structureByIdGlobal } from '@/content/loader'
import { pascalLabel, SYSTEMS, contentUrl, todayKey } from '@/lib/utils'
import { cn } from '@/lib/utils'
import {
  buildProgressCSV,
  buildProgressReportHTML,
  exportReportCSV,
  exportReportHTMLFile,
  exportReportJSON,
  exportReportPDF,
  gradeLetter,
  gradePoints,
  reportFilename,
  reportTexts,
  type CsvProgressRow,
  type ProgressReportOptions,
  type ReportQuizTrendRow,
  type ReportStructureRow,
  type ReportSystemRow,
} from '@/lib/report'
import { exportProgressReportPdfSafe } from '@/lib/reportPdf'
import { pngDataUrlWithDpi } from '@/lib/pngDpi'
import { useThemeStore } from '@/stores/theme'
import type { QuizFile } from '@/types/content'
import { tEn } from '@/i18n'

/** Quiz banks cached per system for composite-key resolution (QUIZ-07) —
 *  module-level so re-renders and later visits never refetch a bank. */
const quizBankCache = new Map<string, Promise<Map<string, string>>>()

/** Fetch (and cache) a system's quiz bank as qid → stem text; a failed
 *  fetch resolves to an empty map and un-caches itself so a later pass
 *  can retry once the connection returns. */
function fetchQuizBank(system: string): Promise<Map<string, string>> {
  let cached = quizBankCache.get(system)
  if (cached == null) {
    cached = fetch(contentUrl('quizzes', system))
      .then((res) => {
        if (!res.ok) throw new Error(`quiz bank fetch failed: ${system}`)
        return res.json() as Promise<QuizFile>
      })
      .then((file) => new Map(file.mcq.map((q) => [q.id, q.stem.en])))
      .catch(() => {
        // the failure is not cached — the next resolution pass retries
        quizBankCache.delete(system)
        return new Map<string, string>()
      })
    quizBankCache.set(system, cached)
  }
  return cached
}

/** Longest resolved label kept before ellipsis — rows truncate visually
 *  anyway; a bounded string keeps tooltips and screen-reader output short. */
const LABEL_MAX_CHARS = 80

/** Prettified fallback for any key that resolves to nothing. */
function prettifyKey(key: string): string {
  return key.replace(/-/g, ' ')
}

/** "skeletal" → "Skeletal" — the system half of a composite label. */
function systemLabel(system: string): string {
  const spaced = system.replace(/-/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/** Clamp a resolved label to a readable length. */
function clampLabel(text: string): string {
  return text.length > LABEL_MAX_CHARS ? `${text.slice(0, LABEL_MAX_CHARS).trimEnd()}…` : text
}

/** The owning system of any mastery key — the composite quiz grammar
 *  "<system>:<qid>" buckets by prefix, bare id3d sids resolve through the
 *  loaded structure index, lab/self-check keys own no system. */
function systemOfKey(key: string): string | null {
  if (key.startsWith('selfcheck')) return null
  if (key.includes(':')) return key.slice(0, key.indexOf(':'))
  return structureByIdGlobal(key)?.system ?? null
}

/** The atlas structure-page route for a bare sid key, or null when the key
 *  is a quiz/self-check composite with no atlas page of its own. */
function atlasTargetOf(key: string): string | null {
  if (key.includes(':')) return null
  const found = structureByIdGlobal(key)
  return found ? `/atlas/${found.system}/${key}` : null
}

/** The five mastery heat-strip bands — 20-point steps from new to mastered. */
const MASTERY_BANDS = ['0–20', '20–40', '40–60', '60–80', '80–100'] as const

/** Bucket a 0–100 mastery percentage into its heat-strip band index. */
function bandOf(pct: number): number {
  return Math.min(4, Math.floor(Math.max(0, Math.min(100, pct)) / 20))
}

/** GitHub-contribution-style intensity for a heat cell — 0 empty, then
 *  three primary steps scaled against the grid's busiest cell. */
function heatLevel(count: number, max: number): number {
  if (count === 0 || max === 0) return 0
  if (count <= max / 3) return 1
  if (count <= (max * 2) / 3) return 2
  return 3
}

/** The single-letter weekday rail of the study calendar, Monday-first. */
const CALENDAR_WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const

/** Intensity ramp shared by the streak strip and the study calendar. */
function activityLevel(count: number): 0 | 1 | 2 | 3 {
  if (count === 0) return 0
  if (count < 5) return 1
  if (count < 15) return 2
  return 3
}

/** The per-panel header idiom: icon + uppercase tracked title + optional
 *  subtitle — the same section-label rhythm the atlas uses. */
function PanelHeader({
  icon: Icon,
  title,
  subtitle,
}: {
  icon: typeof LineChart
  title: string
  subtitle?: string
}) {
  return (
    <div className="grid gap-0.5 pb-3">
      <p className="flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
        <Icon className="size-3.5 text-primary" aria-hidden />
        {title}
      </p>
      {subtitle && <p className="text-xs text-ink-soft">{subtitle}</p>}
    </div>
  )
}

/** One live figure's SVG, serialized for export: the intrinsic size set
 *  from its viewBox, the theme CSS variables resolved into concrete colors
 *  (a standalone SVG has no cascade to read var() from), and the XML
 *  namespace stamped so an <img>/blob rasterizer accepts it. Shared by the
 *  report's embedded figures and the per-figure PNG export (PRG-09). */
function serializeFigureSvg(host: HTMLDivElement | null): { svg: string; w: number; h: number } | null {
  const svgEl = host?.querySelector('svg')
  if (!svgEl) return null
  const clone = svgEl.cloneNode(true) as SVGSVGElement
  const vb = svgEl.viewBox.baseVal
  const w = vb && vb.width > 0 ? Math.round(vb.width) : svgEl.clientWidth || 720
  const h = vb && vb.height > 0 ? Math.round(vb.height) : svgEl.clientHeight || 200
  clone.setAttribute('width', String(w))
  clone.setAttribute('height', String(h))
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  let markup = clone.outerHTML
  const styles = getComputedStyle(document.documentElement)
  for (const v of ['--primary', '--accent', '--line', '--line-strong', '--ink-faint', '--ink-soft', '--surface']) {
    const value = styles.getPropertyValue(v).trim()
    if (value) markup = markup.split(`var(${v})`).join(value)
  }
  return { svg: markup, w, h }
}

/** A progress figure card carrying the SAME options the physiology lab
 *  figures have (PRG-09, "the same options in the figures"):
 *
 *  - "Live" promotes the whole card to a TRUE OS FULLSCREEN via the
 *    Fullscreen API — the figure's own SVG stays mounted and scales with
 *    the promoted card (viewBox geometry, so it stays crisp at any size).
 *    Where the API is unavailable (embedded webviews), the button simply
 *    hides — the figure stays inline rather than dead-ending.
 *  - "PNG" composites the figure's own SVG (theme-resolved, title band,
 *    surface background) into a downloadable image at the DPI configured
 *    in Settings → General → Export — the pHYs chunk stamps the density
 *    into the file itself, so print pipelines size it correctly.
 */
function FigureCard({
  icon,
  title,
  subtitle,
  slug,
  children,
  className,
}: {
  icon: typeof LineChart
  title: string
  subtitle?: string
  /** the export filename slug (e.g. "activity") */
  slug: string
  children: (fill: boolean) => ReactNode
  className?: string
}) {
  const { t } = useTranslation()
  const exportDpi = useThemeStore((s) => s.exportDpi)
  const fs = useStageFullscreen<HTMLDivElement>()
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const [exporting, setExporting] = useState(false)

  /** Export the figure as a DPI-stamped PNG: serialize the live SVG, load it
   *  into an offscreen canvas at the configured export scale, add the title
   *  band and the surface background, stamp the pHYs density chunk, download. */
  const downloadPng = useCallback(async () => {
    const host = bodyRef.current
    const figure = host ? serializeFigureSvg(host) : null
    if (!figure || exporting) {
      if (!figure) toast.error(t('physio.graphExportEmpty'))
      return
    }
    setExporting(true)
    try {
      const url = URL.createObjectURL(new Blob([figure.svg], { type: 'image/svg+xml;charset=utf-8' }))
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const im = new Image()
          im.onload = () => resolve(im)
          im.onerror = () => reject(new Error('svg rasterization failed'))
          im.src = url
        })
        const band = 30
        const scale = Math.max(1, exportDpi / 96)
        const out = document.createElement('canvas')
        out.width = Math.round(figure.w * scale)
        out.height = Math.round((figure.h + band) * scale)
        const ctx = out.getContext('2d')
        if (!ctx) throw new Error('2d context unavailable')
        const styles = getComputedStyle(document.documentElement)
        const surface = styles.getPropertyValue('--surface').trim() || '#ffffff'
        const ink = styles.getPropertyValue('--ink').trim() || '#1c231c'
        ctx.scale(scale, scale)
        ctx.fillStyle = surface
        ctx.fillRect(0, 0, figure.w, figure.h + band)
        ctx.fillStyle = ink
        ctx.font = '600 12px system-ui, sans-serif'
        ctx.fillText(title, 10, 19, figure.w - 20)
        ctx.drawImage(img, 0, band, figure.w, figure.h)
        const a = document.createElement('a')
        a.href = pngDataUrlWithDpi(out.toDataURL('image/png'), exportDpi)
        a.download = `anatolab-progress-${slug}-graph-${exportDpi}dpi.png`
        a.click()
        toast.success(t('physio.graphExported'))
      } finally {
        URL.revokeObjectURL(url)
      }
    } catch {
      toast.error(t('physio.graphExportEmpty'))
    } finally {
      setExporting(false)
    }
  }, [exportDpi, exporting, slug, t, title])

  return (
    <Card
      ref={fs.wrapRef}
      className={cn(
        'rounded-2xl border border-line bg-surface shadow-card',
        // the promoted card owns the whole screen — the header stays, the
        // figure body grows to fill the rest (the SVG scales with it)
        fs.fullscreen && 'flex h-screen flex-col overflow-hidden p-4',
        className,
      )}
    >
      <CardHeader className={cn('p-4 pb-2', fs.fullscreen && 'shrink-0 p-4 pb-0')}>
        <div className="flex items-start justify-between gap-2">
          <PanelHeader icon={icon} title={title} subtitle={subtitle} />
          {/* the figure options — the SAME two controls every physiology
              lab figure carries: the live enlarged view and the PNG export */}
          <div className="flex shrink-0 items-center gap-1.5 pt-1">
            {fs.supported && (
              <Tip label={fs.fullscreen ? t('diagram.exitFullscreen') : t('physio.graphOpenViewer')} hint={t('physio.graphViewerHint')}>
                <button
                  type="button"
                  onClick={() => (fs.fullscreen ? fs.exit() : fs.enter())}
                  aria-label={fs.fullscreen ? t('diagram.exitFullscreen') : t('physio.graphOpenViewer')}
                  title={fs.fullscreen ? t('diagram.exitFullscreen') : t('physio.graphOpenViewer')}
                  className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-2 text-[0.6875rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
                >
                  {fs.fullscreen ? <Minimize2 className="size-3.5" aria-hidden /> : <Maximize2 className="size-3.5" aria-hidden />}
                  <span className="hidden sm:inline">
                    {fs.fullscreen ? t('diagram.exitFullscreen') : t('physio.graphOpenViewerShort')}
                  </span>
                </button>
              </Tip>
            )}
            <Tip label={`${t('physio.graphExportPng')} (${exportDpi} DPI)`} hint={t('settings.export.dpi.hint')}>
              <button
                type="button"
                onClick={() => void downloadPng()}
                aria-label={`${t('physio.graphExportPng')} (${exportDpi} DPI)`}
                title={`${t('physio.graphExportPng')} — ${exportDpi} ${t('settings.export.dpiUnit')}`}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-2 text-[0.6875rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
              >
                <Download className="size-3.5" aria-hidden />
                <span className="hidden sm:inline">{t('physio.graphExportPngShort')}</span>
              </button>
            </Tip>
          </div>
        </div>
      </CardHeader>
      <CardContent className={cn('p-4 pt-0', fs.fullscreen && 'min-h-0 flex-1 p-4 pt-2')}>
        {/* the figure body — `fill` tells the chart to grow with the promoted
            card instead of its inline height class (a flex column: the figure
            takes the remaining height, its captions stay intrinsic) */}
        <div ref={bodyRef} className={cn('contents', fs.fullscreen && 'flex h-full flex-col')}>
          {children(fs.fullscreen)}
        </div>
      </CardContent>
    </Card>
  )
}

/** Format an ISO week key as a compact axis label ("Mar 3"). */
function axisDateLabel(key: string): string {
  const d = new Date(`${key}T00:00:00`)
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** The 12-week activity trend — a pure-SVG area chart (no chart library):
 *  daily answer counts, gradient fill under the curve, axis labels and
 *  gridlines. All colors ride var(--primary) so it themes with the app. */
function ActivityChart({
  days,
  empty,
  className,
}: {
  days: { key: string; count: number }[]
  empty: string
  /** an override for the chart's height class (the fullscreen live view
   *  passes h-full so the figure fills the promoted card) */
  className?: string
}) {
  const { t } = useTranslation()
  const W = 720
  const H = 190
  const pad = { t: 12, r: 10, b: 26, l: 38 }
  const plotW = W - pad.l - pad.r
  const plotH = H - pad.t - pad.b
  const max = Math.max(1, ...days.map((d) => d.count))
  const x = (i: number) => pad.l + (i / Math.max(1, days.length - 1)) * plotW
  const y = (v: number) => pad.t + plotH - (v / max) * plotH
  const total = days.reduce((a, d) => a + d.count, 0)

  if (total === 0) {
    return <p className="grid h-40 place-items-center text-sm text-ink-faint">{empty}</p>
  }

  // the smooth polyline + closed area beneath it
  const line = days.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(d.count).toFixed(1)}`).join(' ')
  const area = `${line} L${x(days.length - 1).toFixed(1)},${(pad.t + plotH).toFixed(1)} L${pad.l},${(pad.t + plotH).toFixed(1)} Z`
  // x tick labels: 4 evenly-spaced week dates along the 12 weeks
  const ticks = [0, 28, 56, 83].map((i) => days[i]).filter((d) => d != null)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn('h-44 w-full', className)} role="img" aria-label={t("progress.a11yActivityChart")}>
      <defs>
        <linearGradient id="al-activity-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.32" />
          <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.03" />
        </linearGradient>
      </defs>
      {/* horizontal gridlines: max, half, zero */}
      {[max, Math.round(max / 2), 0].map((v, gi) => (
        <g key={gi}>
          <line
            x1={pad.l}
            x2={W - pad.r}
            y1={y(v)}
            y2={y(v)}
            stroke="var(--line)"
            strokeWidth="1"
          />
          <text x={4} y={y(v) + 4} fontSize="10" fill="var(--ink-faint)" aria-hidden>
            {v}
          </text>
        </g>
      ))}
      <path d={area} fill="url(#al-activity-grad)" />
      <path
        d={line}
        fill="none"
        stroke="var(--primary)"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* the x axis labels + ticks */}
      {ticks.map((d) => (
        <g key={d.key}>
          <line x1={x(days.indexOf(d))} x2={x(days.indexOf(d))} y1={pad.t + plotH} y2={pad.t + plotH + 4} stroke="var(--line-strong)" strokeWidth="1" />
          <text x={x(days.indexOf(d))} y={H - 8} fontSize="10" fill="var(--ink-faint)" textAnchor="middle" aria-hidden>
            {axisDateLabel(d.key)}
          </text>
        </g>
      ))}
    </svg>
  )
}

/** The exam score history — a pure-SVG line chart: scorePct per exam,
 *  oldest → newest, with a dashed pass mark at 70% and axis labels. */
function ExamChart({ exams, passMark, className }: { exams: ExamRecord[]; passMark: number; className?: string }) {
  const { t } = useTranslation()
  // chronological order (the store keeps newest first), capped for legibility
  const pts = exams.slice(0, 20).reverse()
  const W = 720
  const H = 200
  const pad = { t: 12, r: 12, b: 26, l: 38 }
  const plotW = W - pad.l - pad.r
  const plotH = H - pad.t - pad.b
  const x = (i: number) => (pts.length <= 1 ? pad.l + plotW / 2 : pad.l + (i / (pts.length - 1)) * plotW)
  const y = (v: number) => pad.t + plotH - (Math.max(0, Math.min(100, v)) / 100) * plotH
  const line = pts.map((e, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(e.scorePct).toFixed(1)}`).join(' ')

  // x tick labels: up to 3 dates spread along the run
  const tickIdx = pts.length <= 2 ? pts.map((_, i) => i) : [0, Math.floor((pts.length - 1) / 2), pts.length - 1]

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn("h-48 w-full", className)} role="img" aria-label={t("progress.a11yExamChart")}>
      {/* horizontal gridlines: 0/50/100 + labels */}
      {[0, 50, 100].map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" />
          <text x={4} y={y(v) + 4} fontSize="10" fill="var(--ink-faint)" aria-hidden>
            {v}
          </text>
        </g>
      ))}
      {/* the dashed pass mark */}
      <line
        x1={pad.l}
        x2={W - pad.r}
        y1={y(passMark)}
        y2={y(passMark)}
        stroke="var(--primary)"
        strokeWidth="1"
        strokeDasharray="4 4"
        opacity="0.55"
      />
      <text x={W - pad.r} y={y(passMark) - 4} fontSize="9" fill="var(--ink-faint)" textAnchor="end" aria-hidden>
        {passMark}%
      </text>
      {pts.length > 1 && <path d={line} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
      {pts.map((e, i) => (
        <circle key={e.id} cx={x(i)} cy={y(e.scorePct)} r="3.5" fill="var(--primary)" aria-hidden>
          <title>{`${axisDateLabel(e.date.slice(0, 10))}: ${e.scorePct}%`}</title>
        </circle>
      ))}
      {tickIdx.map((i) => (
        <text key={i} x={x(i)} y={H - 8} fontSize="10" fill="var(--ink-faint)" textAnchor="middle" aria-hidden>
          {axisDateLabel(pts[i]!.date.slice(0, 10))}
        </text>
      ))}
    </svg>
  )
}

/** The SM-2 ease distribution — a pure-SVG mini histogram. */
function EaseHistogram({
  buckets,
  empty,
  className,
}: {
  buckets: { label: string; n: number }[]
  empty: string
  /** an override for the chart's height class (the fullscreen live view
   *  passes h-full so the figure fills the promoted card) */
  className?: string
}) {
  const { t } = useTranslation()
  const W = 320
  const H = 130
  const pad = { t: 10, r: 6, b: 20, l: 6 }
  const plotW = W - pad.l - pad.r
  const plotH = H - pad.t - pad.b
  const max = Math.max(1, ...buckets.map((b) => b.n))
  const total = buckets.reduce((a, b) => a + b.n, 0)
  const bw = plotW / buckets.length

  if (total === 0) {
    return <p className="grid h-24 place-items-center text-xs text-ink-faint">{empty}</p>
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn('h-28 w-full', className)} role="img" aria-label={t("progress.a11yEaseHistogram")}>
      {buckets.map((b, i) => {
        const h = (b.n / max) * plotH
        return (
          <g key={b.label}>
            <rect
              x={pad.l + i * bw + bw * 0.18}
              y={pad.t + plotH - h}
              width={bw * 0.64}
              height={Math.max(h, b.n > 0 ? 2 : 0)}
              rx="3"
              fill="var(--primary)"
              opacity={0.45 + 0.55 * (i / (buckets.length - 1))}
            >
              <title>{`${b.label}: ${b.n}`}</title>
            </rect>
            {b.n > 0 && (
              <text
                x={pad.l + i * bw + bw / 2}
                y={pad.t + plotH - h - 3}
                fontSize="9"
                fill="var(--ink-faint)"
                textAnchor="middle"
                aria-hidden
              >
                {b.n}
              </text>
            )}
            <text
              x={pad.l + i * bw + bw / 2}
              y={H - 6}
              fontSize="9"
              fill="var(--ink-faint)"
              textAnchor="middle"
              aria-hidden
            >
              {b.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

/** The SM-2 review-load forecast — a pure-SVG bar chart of the cards due
 *  each day for the next 30 days: the spaced-repetition workload at a
 *  glance, with the total and the heaviest day annotated. */
function ForecastChart({
  days,
  totalLabel,
  className,
}: {
  days: { key: string; label: string; count: number }[]
  totalLabel: string
  /** an override for the chart's height class (the fullscreen live view
   *  passes h-full so the figure fills the promoted card) */
  className?: string
}) {
  const { t } = useTranslation()
  const W = 720
  const H = 150
  const pad = { t: 14, r: 10, b: 22, l: 30 }
  const plotW = W - pad.l - pad.r
  const plotH = H - pad.t - pad.b
  const max = Math.max(1, ...days.map((d) => d.count))
  const bw = plotW / days.length
  const x = (i: number) => pad.l + i * bw
  const y = (v: number) => pad.t + plotH - (v / max) * plotH
  const total = days.reduce((a, d) => a + d.count, 0)
  const peak = days.reduce((a, d) => (d.count > a.count ? d : a), days[0]!)

  if (total === 0) {
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className={cn('h-36 w-full', className)} role="img" aria-label={t("progress.a11yForecast")}>
        <line x1={pad.l} x2={W - pad.r} y1={pad.t + plotH} y2={pad.t + plotH} stroke="var(--line)" strokeWidth="1" strokeDasharray="4 4" />
        <text x={W / 2} y={pad.t + plotH / 2} fontSize="12" fill="var(--ink-faint)" textAnchor="middle">
          {totalLabel}
        </text>
      </svg>
    )
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn('h-36 w-full', className)} role="img" aria-label={t("progress.a11yForecast")}>
      {/* the gridlines: the peak, half peak, zero */}
      {[max, Math.round(max / 2), 0].map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" />
          <text x={4} y={y(v) + 4} fontSize="10" fill="var(--ink-faint)" aria-hidden>
            {v}
          </text>
        </g>
      ))}
      {/* one bar per day, tinted by load */}
      {days.map((d, i) => (
        <rect
          key={d.key}
          x={x(i) + bw * 0.16}
          y={y(d.count)}
          width={Math.max(1, bw * 0.68)}
          height={pad.t + plotH - y(d.count)}
          rx="2.5"
          fill="var(--primary)"
          opacity={d.count === 0 ? 0.16 : 0.42 + 0.58 * (d.count / max)}
        >
          <title>{`${d.label}: ${d.count}`}</title>
        </rect>
      ))}
      {/* the axis labels: the first, peak and last day of the window —
          COLLISION-AWARE (PRG-08, the "x-axis labeling are overlapping"
          report): the peak lands on day 0 for most decks (everything
          overdue is due today), which parked its middle-anchored date right
          on top of the first label. The peak tick now renders only when it
          truly fits between the first and the last without touching either
          (the bar's own tooltip keeps the heaviest-day info either way). */}
      {(() => {
        type Tick = { d: { key: string; label: string; count: number }; anchor: 'start' | 'middle' | 'end'; at: number }
        const first: Tick = { d: days[0]!, anchor: 'start', at: pad.l }
        const last: Tick = { d: days[days.length - 1]!, anchor: 'end', at: W - pad.r }
        const peakIdx = days.indexOf(peak)
        const peakTick: Tick = { d: peak, anchor: 'middle', at: pad.l + (peakIdx + 0.5) * bw }
        // the rendered extent of a label at fontSize 10 (~0.62em per char)
        const extentOf = (tick: Tick) => {
          const w = tick.d.label.length * 6.2
          if (tick.anchor === 'start') return [tick.at - 2, tick.at + w + 2] as const
          if (tick.anchor === 'end') return [tick.at - w - 2, tick.at + 2] as const
          return [tick.at - w / 2 - 2, tick.at + w / 2 + 2] as const
        }
        const overlaps = (a: Tick, b: Tick) => {
          const [aLo, aHi] = extentOf(a)
          const [bLo, bHi] = extentOf(b)
          return aLo < bHi && bLo < aHi
        }
        const ticks: Tick[] = [first, last]
        if (peakIdx !== 0 && peakIdx !== days.length - 1 && !overlaps(peakTick, first) && !overlaps(peakTick, last)) {
          ticks.push(peakTick)
        }
        return ticks.map((tick) => (
          <text
            key={tick.d.key}
            x={tick.at}
            y={H - 6}
            fontSize="10"
            fill="var(--ink-faint)"
            textAnchor={tick.anchor}
            aria-hidden
          >
            {tick.d.label}
          </text>
        ))
      })()}
    </svg>
  )
}

/** A mini trend line for the quiz-mode stat cards — the same pure-SVG
 *  idiom as the activity/exam charts (no chart library), riding
 *  var(--primary) so it themes with the app. An all-zero series renders
 *  as a muted dashed baseline instead of a fake flatline. */
function Sparkline({ points, label }: { points: number[]; label: string }) {
  const W = 160
  const H = 34
  const max = Math.max(1, ...points)
  const n = Math.max(1, points.length)
  const x = (i: number) => 2 + (i / (n - 1)) * (W - 4)
  const y = (v: number) => H - 3 - (v / max) * (H - 8)
  const line = points.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const total = points.reduce((a, v) => a + v, 0)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-8 w-full" role="img" aria-label={label}>
      <path
        d={line}
        fill="none"
        stroke="var(--primary)"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        opacity={total === 0 ? 0.3 : 1}
        strokeDasharray={total === 0 ? '3 3' : undefined}
      />
      {total > 0 &&
        points.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="2" fill="var(--primary)" aria-hidden />)}
    </svg>
  )
}

/** WeakSystemsRadar — the 11-system mastery polygon: every axis is one
 *  anatomical system (correct-answer pct), so the sagging corners ARE the
 *  weak areas. Untouched systems sit at the center (0%) with a hollow
 *  marker — honest "not studied yet", not "failed". */
function WeakSystemsRadar({ rows, label }: { rows: { system: string; pct: number; total: number }[]; label: string }) {
  const W = 320
  const H = 320
  const cx = W / 2
  const cy = H / 2
  const R = 124
  const n = rows.length
  const angle = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2
  const pt = (i: number, v: number) => {
    const r = (Math.max(0, Math.min(100, v)) / 100) * R
    return [cx + Math.cos(angle(i)) * r, cy + Math.sin(angle(i)) * r] as const
  }
  const outline = (v: number) =>
    rows.map((_, i) => { const [x, y] = pt(i, v); return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}` }).join(' ') + ' Z'
  const data = rows.map((r, i) => { const [x, y] = pt(i, r.total > 0 ? r.pct : 0); return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}` }).join(' ') + ' Z'
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[19rem] w-auto max-w-full" role="img" aria-label={label}>
      {[25, 50, 75, 100].map((g) => (
        <path key={g} d={outline(g)} fill="none" stroke="var(--line-strong)" strokeWidth="0.6" opacity={0.5} aria-hidden />
      ))}
      {rows.map((r, i) => {
        const [x, y] = pt(i, 100)
        return <line key={r.system} x1={cx} y1={cy} x2={x} y2={y} stroke="var(--line-strong)" strokeWidth="0.6" opacity={0.5} aria-hidden />
      })}
      <path d={data} fill="var(--primary)" fillOpacity="0.22" stroke="var(--primary)" strokeWidth="2.2" strokeLinejoin="round" />
      {rows.map((r, i) => {
        const [x, y] = pt(i, r.total > 0 ? r.pct : 0)
        return (
          <circle
            key={r.system}
            cx={x}
            cy={y}
            r="2.6"
            fill={r.total > 0 ? 'var(--primary)' : 'none'}
            stroke="var(--primary)"
            strokeWidth="1.6"
            aria-hidden
          />
        )
      })}
      {rows.map((r, i) => {
        // the label anchors sit JUST OUTSIDE the 100% ring — an unclamped
        // radius (R + 26) computed directly, because pt() clamps to the ring
        const lx = cx + Math.cos(angle(i)) * (R + 26)
        const ly = cy + Math.sin(angle(i)) * (R + 26)
        return (
          <text
            key={r.system}
            x={lx}
            y={ly}
            textAnchor={lx < cx - 8 ? 'end' : lx > cx + 8 ? 'start' : 'middle'}
            dominantBaseline="middle"
            fontSize="10.5"
            fontWeight="700"
            fill="var(--ink-faint)"
          >
            {r.system.slice(0, 7)}
          </text>
        )
      })}
    </svg>
  )
}

/** One row of the export dropdown — a PopoverClose button so picking an
 *  option runs the export and dismisses the menu in one click. */
function ExportMenuItem({
  icon: Icon,
  label,
  hint,
  onClick,
}: {
  icon: typeof FileText
  label: string
  hint: string
  onClick: () => void
}) {
  return (
    <PopoverClose asChild>
      <button
        type="button"
        onClick={onClick}
        className="flex items-start gap-2.5 rounded-xl p-2.5 text-left transition-colors hover:bg-surface-2"
      >
        <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0">
          <span className="block text-sm font-semibold">{label}</span>
          <span className="block text-xs leading-snug text-ink-faint">{hint}</span>
        </span>
      </button>
    </PopoverClose>
  )
}

export function ProgressPage() {
  const { t } = useTranslation()
  const mastery = useProgressStore((s) => s.mastery)
  const bookmarks = useProgressStore((s) => s.bookmarks)
  const exams = useProgressStore((s) => s.exams)
  const studyDays = useProgressStore((s) => s.studyDays)
  const flashcards = useProgressStore((s) => s.flashcards)
  const completedLabs = useProgressStore((s) => s.completedLabs)
  // DAILY-01: the quest record — the Today panel advertises its state
  const dailyChallenge = useProgressStore((s) => s.dailyChallenge)
  // the configured export density (Settings → General → Export) — every
  // progress-chart PNG rasterizes at this DPI and stamps it into the file
  const exportDpi = useThemeStore((s) => s.exportDpi)

  const entries = Object.entries(mastery)
  const overall =
    entries.length === 0
      ? 0
      : Math.round((entries.reduce((a, [, m]) => a + masteryPct(m), 0) / entries.length) * 100)
  const streak = streakDays(studyDays)

  // QUIZ-07: composite mastery/bookmark keys resolve to human names —
  // "skeletal:skeletal-q03" becomes "Skeletal — <question stem>" and
  // "selfcheck:cardiac-cycle:sc-s1" becomes "Self-check · <question>",
  // instead of raw colon slugs like "skeletal : q-034".
  const [labels, setLabels] = useState<Record<string, string>>({})

  // the structure index gate — bare id3d sids can only map to their system
  // once the (cached, one-off) all-systems index has streamed in
  const [indexReady, setIndexReady] = useState(false)

  useEffect(() => {
    let alive = true
    // one shared index load per visit — every bundle lands in the loader cache
    ensureSearchIndex()
      .then(() => {
        if (alive) setIndexReady(true)
      })
      .catch(() => {
        // a failed index just leaves bare sids unbucketed — not an error state
        if (alive) setIndexReady(true)
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    let alive = true
    // every key both lists display — deduped so each bank loads once
    const keys = [...new Set([...Object.keys(mastery), ...bookmarks])]
    const resolveAll = async () => {
      const next: Record<string, string> = {}
      for (const key of keys) {
        if (key.startsWith('selfcheck:')) {
          // the self-check grammar: selfcheck:<topic>:<qid> — resolve the
          // question text through the physiology file (cached in the loader)
          const rest = key.slice('selfcheck:'.length)
          const sep = rest.indexOf(':')
          const topic = sep === -1 ? '' : rest.slice(0, sep)
          const qid = sep === -1 ? '' : rest.slice(sep + 1)
          const file = topic ? await loadPhysio(topic) : null
          const q = file?.selfCheck?.find((item) => item.id === qid)
          if (q) {
            next[key] = `${t('physio.selfCheck')} · ${clampLabel(q.question.en)}`
          }
        } else if (key.includes(':')) {
          // the quiz grammar: <system>:<qid> — resolve the stem through the
          // system's cached quiz bank and the system through its label
          const sep = key.indexOf(':')
          const system = key.slice(0, sep)
          const qid = key.slice(sep + 1)
          const bank = await fetchQuizBank(system)
          const stem = bank.get(qid)
          if (stem) {
            next[key] = `${systemLabel(system)} — ${clampLabel(stem)}`
          }
        }
      }
      if (alive) setLabels(next)
    }
    void resolveAll()
    return () => {
      alive = false
    }
  }, [mastery, bookmarks, t])

  /** Human label for any mastery/bookmark key (QUIZ-07): resolved composite
   *  name, else cached structure name, else prettified slug — the legacy
   *  pre-colon self-check keys prettify without their prefix. */
  const labelOf = (key: string): string => {
    const resolved = labels[key]
    if (resolved != null && resolved !== '') return resolved
    if (key.startsWith('selfcheck-')) return prettifyKey(key.replace(/^selfcheck-/, ''))
    return structureByIdGlobal(key)?.structure.name.en ?? prettifyKey(key)
  }

  // last 12 weeks grid (84 days including today) — memoized so the report
  // chart-collection effect does not re-fire on every render
  const days: { key: string; count: number }[] = useMemo(() => {
    const out: { key: string; count: number }[] = []
    for (let i = 83; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      const key = todayKey(d)
      out.push({ key, count: studyDays[key] ?? 0 })
    }
    return out
  }, [studyDays])

  // weakest structures (the top five actually missed)
  const weakest = [...entries]
    .filter(([, m]) => m.wrong > 0)
    .sort((a, b) => masteryPct(a[1]) - masteryPct(b[1]))
    .slice(0, 5)

  // per-system mastery: "<system>:<qid>" MCQ keys bucket by prefix, bare
  // id3d sids bucket through the loaded structure index; self-check keys
  // belong to the labs panel, not to any one system
  const perSystem = useMemo(() => {
    const acc = new Map<string, { correct: number; total: number }>()
    for (const [key, m] of entries) {
      if (key.startsWith('selfcheck:')) continue
      let sys: string | null = null
      if (key.includes(':')) {
        sys = key.slice(0, key.indexOf(':'))
      } else {
        sys = structureByIdGlobal(key)?.system ?? null
      }
      if (sys == null) continue
      const agg = acc.get(sys) ?? { correct: 0, total: 0 }
      agg.total += m.seen
      agg.correct += m.correct
      acc.set(sys, agg)
    }
    return acc
    // indexReady is intentionally listed: it flips once the structure index
    // streams in, re-bucketing the bare id3d sids the loader can now resolve.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, indexReady])

  // weakest-first order: touched systems by ASCENDING mastery (the weakest
  // — the next thing to study — first), untouched systems after in catalog
  // order (the sort is stable, so they keep the canonical arrangement)
  const systemRows = SYSTEMS.map((s) => {
    const agg = perSystem.get(s) ?? { correct: 0, total: 0 }
    const pct = agg.total === 0 ? 0 : Math.round((agg.correct / agg.total) * 100)
    return { system: s, ...agg, pct }
  }).sort((a, b) => {
    const at = a.total > 0 ? 1 : 0
    const bt = b.total > 0 ? 1 : 0
    if (at !== bt) return bt - at
    if (at === 1) return a.pct - b.pct
    return 0
  })
  const touched = systemRows.filter((r) => r.total > 0)
  const weakestSystem = touched.length
    ? touched.reduce((a, b) => (a.pct <= b.pct ? a : b))
    : null

  // SM-2 analytics: due today, due within 7 days, ease buckets, learning vs mature
  const today = todayKey()
  const next7 = todayKey(new Date(Date.now() + 7 * 86400000))
  const cardStates = Object.values(flashcards)
  const dueToday = cardStates.filter((c) => c.due <= today).length
  const due7 = cardStates.filter((c) => c.due > today && c.due <= next7).length
  const mature = cardStates.filter((c) => c.reps >= 8).length
  const learning = cardStates.length - mature
  const easeBuckets = [
    { label: '≤1.5', n: cardStates.filter((c) => c.ease <= 1.5).length },
    { label: '1.5–2', n: cardStates.filter((c) => c.ease > 1.5 && c.ease <= 2).length },
    { label: '2–2.5', n: cardStates.filter((c) => c.ease > 2 && c.ease <= 2.5).length },
    { label: '2.5–3', n: cardStates.filter((c) => c.ease > 2.5 && c.ease <= 3).length },
    { label: '>3', n: cardStates.filter((c) => c.ease > 3).length },
  ]

  // ——— the unified daily-rounds queue ——————————————————————————————
  // every grading event that exists in isolation now meets in one queue:
  // SM-2 flashcards due today (bucketed per system so "start rounds" opens
  // the heaviest deck), the missed-MCQ structures (mastery below 60%) as
  // revisit links straight into the atlas cards, and the weakest-system
  // radar beside them. Circuit tracer answers grade the same mastery store
  // now, so circuit failures land here too.
  const systemOfCardKey = (key: string): string | null => {
    if (key.includes(':')) return key.slice(0, key.indexOf(':'))
    const viaStructure = structureByIdGlobal(key)?.system
    if (viaStructure) return viaStructure
    if (key.startsWith('fact-')) {
      const code = key.split('-')[1] ?? ''
      const short: Record<string, string> = {
        skel: 'skeletal', musc: 'muscular', card: 'cardiovascular', cardio: 'cardiovascular',
        urin: 'urinary', resp: 'respiratory', nerv: 'nervous', dige: 'digestive',
        endo: 'endocrine', lymp: 'lymphatic', inte: 'integumentary', repro: 'reproductive',
        gene: 'general',
      }
      return short[code] ?? (SYSTEMS.includes(code as never) ? code : null)
    }
    return null
  }
  const dueCardKeys = Object.keys(flashcards).filter((k) => flashcards[k]!.due <= today)
  const dueBySystem = new Map<string, number>()
  for (const k of dueCardKeys) {
    const sys = systemOfCardKey(k)
    if (!sys) continue
    dueBySystem.set(sys, (dueBySystem.get(sys) ?? 0) + 1)
  }
  const roundsSystem =
    [...dueBySystem.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
      ?? weakestSystem?.system
      ?? 'general'
  const revisit = weakest.slice(0, 5).map(([key, m]) => ({
    key,
    pct: Math.round(masteryPct(m) * 100),
    system: systemOfCardKey(key),
  }))

  // ——— TODAY (DAILY-02): every SR deck's due cards, bucketed per deck so
  // the morning review starts in the heaviest one — the same per-day log
  // (studyDays) every record action already increments feeds the heat
  // calendar below, so no second counter is needed
  const dueDeckCounts = useMemo(() => {
    const counts = { structure: 0, fact: 0, lab: 0, micro: 0 }
    for (const [key, st] of Object.entries(flashcards)) {
      if (st.due > today) continue
      if (key.startsWith("fact-")) counts.fact += 1
      else if (key.startsWith("micro-")) counts.micro += 1
      else if (isLabCardId(key)) counts.lab += 1
      else counts.structure += 1
    }
    return counts
  }, [flashcards, today])
  const todayDone = dailyChallenge.lastDate === today

  // labs panel data
  const labEntries = Object.entries(completedLabs)

  // ——— the lab-notebook depth (the al-notebook store): auto-logged entries
  // per lab — the lab-activity ledger rides it as a tiebreaker alongside
  // the completed-lab run counts
  const notebookBooks = useNotebookStore((s) => s.books)
  const notebookTotal = useMemo(
    () => Object.values(notebookBooks).reduce((a, list) => a + list.length, 0),
    [notebookBooks],
  )
  // the most-revisited labs ledger — runs first, notebook depth as tiebreak
  const labActivity = useMemo(
    () =>
      [...labEntries]
        .map(([topic, meta]) => ({
          lab: pascalLabel(topic),
          runs: meta.runs,
          last: new Date(meta.date).toLocaleDateString(),
          depth: notebookBooks[topic]?.length ?? 0,
        }))
        .sort((a, b) => b.runs - a.runs || b.depth - a.depth || a.lab.localeCompare(b.lab))
        .slice(0, 6),
    [labEntries, notebookBooks],
  )

  // exam stats: best / worst / latest / average over the stored history
  const examStats = useMemo(() => {
    if (exams.length === 0) return null
    const pcts = exams.map((e) => e.scorePct)
    return {
      best: Math.max(...pcts),
      worst: Math.min(...pcts),
      latest: exams[0]!.scorePct,
      avg: Math.round(pcts.reduce((a, p) => a + p, 0) / pcts.length),
    }
  }, [exams])

  // GRADE SUMMARY: the letter + GPA conversion of overall mastery, and the
  // improvement delta — the average of the last 10 exam attempts minus the
  // average of the attempts before them (recent half vs earlier half when
  // fewer than 11 attempts exist).
  const letter = gradeLetter(overall)
  const gpa = gradePoints(letter)
  const gradeDelta = useMemo(() => {
    const avg = (list: ExamRecord[]) =>
      list.length === 0 ? 0 : list.reduce((a, e) => a + e.scorePct, 0) / list.length
    if (exams.length >= 11) {
      const last = exams.slice(0, 10)
      const prev = exams.slice(10, 20)
      return Math.round((avg(last) - avg(prev)) * 10) / 10
    }
    if (exams.length >= 2) {
      const mid = Math.ceil(exams.length / 2)
      return Math.round((avg(exams.slice(0, mid)) - avg(exams.slice(mid))) * 10) / 10
    }
    return null
  }, [exams])

  // STRENGTHS & WEAKNESSES: top-5 strongest (by mastery, ties by evidence)
  // and top-5 weakest (only structures actually missed at least once).
  const strongest = [...entries]
    .filter(([, m]) => m.seen >= 2)
    .sort((a, b) => masteryPct(b[1]) - masteryPct(a[1]) || b[1].seen - a[1].seen)
    .slice(0, 5)
  const weakestTop5 = weakest.slice(0, 5)

  // MASTERY LADDER: the distribution of every tracked structure across the
  // four mastery levels — the level-strip that makes the overall % readable
  // as “where are my structures sitting right now”.
  const ladder = useMemo(() => {
    const levels = { learning: 0, developing: 0, strong: 0, mastered: 0 }
    for (const [, m] of entries) {
      const pct = masteryPct(m) * 100
      if (pct >= 90) levels.mastered++
      else if (pct >= 70) levels.strong++
      else if (pct >= 40) levels.developing++
      else levels.learning++
    }
    return levels
  }, [entries])

  // NEXT BEST MOVE: the single highest-yield action right now — due
  // flashcards first (the schedule is the cheapest win), otherwise the
  // weakest system's study page.
  const nextMove = useMemo(() => {
    if (dueToday > 0) {
      return { kind: 'review' as const, count: dueToday }
    }
    if (weakestSystem != null) {
      return { kind: 'system' as const, system: weakestSystem.system, pct: weakestSystem.pct }
    }
    if (entries.length === 0) {
      return { kind: 'start' as const }
    }
    return { kind: 'practice' as const }
  }, [dueToday, weakestSystem, entries.length])

  // HEAT STRIP: 11 systems × 5 mastery bands — one count per cell of how
  // many tracked structures sit in that band.
  const heatRows = useMemo(() => {
    const rows = new Map<string, number[]>(SYSTEMS.map((s) => [s, [0, 0, 0, 0, 0]]))
    for (const [key, m] of entries) {
      if (key.startsWith('selfcheck')) continue
      const sys = systemOfKey(key)
      if (sys == null) continue
      const counts = rows.get(sys)
      if (counts != null) counts[bandOf(masteryPct(m) * 100)] += 1
    }
    return SYSTEMS.map((s) => ({ system: s, counts: rows.get(s) ?? [0, 0, 0, 0, 0] }))
    // indexReady is intentionally listed: bare id3d sids resolve their system
    // only once the structure index has streamed in, re-bucketing the strip.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, indexReady])
  const heatMax = Math.max(1, ...heatRows.flatMap((r) => r.counts))

  // STUDY CALENDAR: 8 weekday-aligned week columns (Monday-first) ending
  // today, straight from the studyDays log.
  const calendarWeeks = useMemo(() => {
    const now = new Date()
    const dow = (now.getDay() + 6) % 7
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow - 7 * 7)
    const weeks: { key: string; cells: { key: string; count: number; future: boolean }[] }[] = []
    for (let w = 0; w < 8; w++) {
      const cells: { key: string; count: number; future: boolean }[] = []
      for (let d = 0; d < 7; d++) {
        const day = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + w * 7 + d)
        const key = todayKey(day)
        cells.push({ key, count: studyDays[key] ?? 0, future: key > today })
      }
      weeks.push({ key: `w${w}`, cells })
    }
    return weeks
  }, [studyDays, today])
  // month labels: printed on the first column whose week starts a new month
  const calendarMonthLabels = calendarWeeks.map((w, i) => {
    const first = w.cells[0]!
    const prev = i > 0 ? calendarWeeks[i - 1]!.cells[0]! : null
    const month = first.key.slice(0, 7)
    return prev == null || prev.key.slice(0, 7) !== month
      ? new Date(`${first.key}T00:00:00`).toLocaleDateString(undefined, { month: 'short' })
      : ''
  })
  const calendarCells = calendarWeeks.flatMap((w) => w.cells).filter((c) => !c.future)
  const activeDays = calendarCells.filter((c) => c.count > 0).length
  const calendarAnswers = calendarCells.reduce((a, c) => a + c.count, 0)
  // the longest active run inside the 8-week window
  let longestRun = 0
  let run = 0
  for (const c of calendarCells) {
    run = c.count > 0 ? run + 1 : 0
    if (run > longestRun) longestRun = run
  }

  // ——— the study-consistency score ————————————————————————————
  // active days over the 8-week calendar window: how much of the tracked
  // time the user actually studied (the report carries it as its own chip)
  const consistencyPct =
    calendarCells.length === 0 ? 0 : Math.round((activeDays / calendarCells.length) * 100)

  // ——— the SM-2 review-load forecast ————————————————————————
  // cards due per day for the next 30 days — the workload planner both the
  // page chart and the report forecast strip read (day 0 also counts the
  // already-overdue cards, so the backlog is visible where it starts)
  const dueForecast = useMemo(() => {
    const out: { key: string; label: string; count: number }[] = []
    for (let i = 0; i < 30; i += 1) {
      const d = new Date(Date.now() + i * 86400000)
      const key = todayKey(d)
      const count =
        i === 0
          ? cardStates.filter((c) => c.due <= key).length
          : cardStates.filter((c) => c.due === key).length
      out.push({
        key,
        label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        count,
      })
    }
    return out
  }, [cardStates])
  const dueForecastTotal = dueForecast.reduce((a, d) => a + d.count, 0)

  // ——— HEAT CALENDAR (DAILY-02): the 26-week GitHub-style contribution
  // grid — 26 Monday-first week columns ending the current week, straight
  // from the studyDays log (the same per-day activity counter the streak
  // and the 12-week activity chart already read)
  const heatWeeks = useMemo(() => {
    const now = new Date()
    const dow = (now.getDay() + 6) % 7
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow - 25 * 7)
    const weeks: { key: string; cells: { key: string; count: number; future: boolean }[] }[] = []
    for (let w = 0; w < 26; w++) {
      const cells: { key: string; count: number; future: boolean }[] = []
      for (let d = 0; d < 7; d++) {
        const day = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + w * 7 + d)
        const key = todayKey(day)
        cells.push({ key, count: studyDays[key] ?? 0, future: key > today })
      }
      weeks.push({ key: `hw${w}`, cells })
    }
    return weeks
  }, [studyDays, today])
  // month labels: printed on the first week column whose Monday starts a
  // month the previous labeled column did not already claim
  const heatMonthLabels = heatWeeks.map((w, i) => {
    const first = w.cells[0]!
    const month = first.key.slice(0, 7)
    const prev = i > 0 ? heatWeeks[i - 1]!.cells[0]!.key.slice(0, 7) : null
    return prev === null || prev !== month
      ? new Date(`${first.key}T00:00:00`).toLocaleDateString(undefined, { month: "short" })
      : ""
  })
  const heatCells = heatWeeks.flatMap((w) => w.cells).filter((c) => !c.future)
  const heatActiveDays = heatCells.filter((c) => c.count > 0).length

  // ——— the live charts, serialized for the report exports ————————
  // The activity and exam figures are collected as standalone SVG markup
  // (intrinsic size set, the theme CSS variables resolved into concrete
  // colors — a serialized SVG has no cascade to read var() from), so both
  // the HTML report and the print PDF embed the very same figures the page
  // shows, rasterized at the configured export DPI.
  const activityChartRef = useRef<HTMLDivElement>(null)
  const examChartRef = useRef<HTMLDivElement>(null)
  const [chartSvgs, setChartSvgs] = useState<{ title: string; svg: string }[]>([])
  useEffect(() => {
    // the shared serializer (the SAME one the per-figure PNG export reads)
    const serializeChart = (host: HTMLDivElement | null, title: string) => {
      const out = serializeFigureSvg(host)
      return out ? { title, svg: out.svg } : null
    }
    const next = [
      serializeChart(activityChartRef.current, t('progress.activityTitle')),
      serializeChart(examChartRef.current, t('progress.examHistoryTitle')),
    ].filter((c): c is { title: string; svg: string } => c != null)
    setChartSvgs(next)
    // days/exams drive the chart repaints; t follows the language
  }, [days, exams, t])

  // QUIZ MODES: accuracy per mode — composite "<system>:<qid>" keys are the
  // MCQ legs, bare structure ids the 3D-ID picks, and the flashcard scheduler
  // (reps vs lapses) feeds the Cards retention; self-check lab keys belong
  // to the labs panel, not to any quiz mode.
  const modeCards = useMemo(() => {
    const isLab = (k: string) => k.startsWith('selfcheck')
    const mcqEntries = entries.filter(([k]) => k.includes(':') && !isLab(k))
    const id3dEntries = entries.filter(([k]) => !k.includes(':') && !isLab(k))
    const total = (list: [string, MasteryEntry][]) => ({
      seen: list.reduce((a, [, m]) => a + m.seen, 0),
      correct: list.reduce((a, [, m]) => a + m.correct, 0),
    })
    // the 8-week accuracy series: for each week, the pooled mastery of the
    // items whose last practice fell inside that week (0 when none).
    const weekly = (list: [string, MasteryEntry][]) => {
      const buckets = Array.from({ length: 8 }, () => ({ correct: 0, seen: 0 }))
      const now = new Date()
      const dow = (now.getDay() + 6) % 7
      const thisMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow)
      for (const [, m] of list) {
        const d = new Date(`${m.lastSeen}T00:00:00`)
        if (Number.isNaN(d.getTime())) continue
        const dDow = (d.getDay() + 6) % 7
        const itemMonday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dDow)
        const weeksBack = Math.round((thisMonday.getTime() - itemMonday.getTime()) / 604800000)
        if (weeksBack < 0 || weeksBack > 7) continue
        const b = buckets[7 - weeksBack]!
        b.correct += m.correct
        b.seen += m.seen
      }
      return buckets.map((b) => (b.seen > 0 ? Math.round((b.correct / b.seen) * 100) : 0))
    }
    const id3dA = total(id3dEntries)
    const mcqA = total(mcqEntries)
    // cards: overall retention from reps vs lapses, plus the review load
    // (cards due per week) over the next 8 weeks from the SM-2 scheduler.
    const reps = cardStates.reduce((a, c) => a + c.reps, 0)
    const lapses = cardStates.reduce((a, c) => a + c.lapses, 0)
    const dueSeries = Array.from({ length: 8 }, (_, i) => {
      const from = todayKey(new Date(Date.now() + i * 7 * 86400000))
      const to = todayKey(new Date(Date.now() + (i * 7 + 6) * 86400000))
      return cardStates.filter((c) => c.due >= from && c.due <= to).length
    })
    const pct = (correct: number, seen: number) => (seen === 0 ? 0 : Math.round((correct / seen) * 100))
    return [
      {
        Icon: Crosshair,
        label: t('progress.modeId3d'),
        pct: pct(id3dA.correct, id3dA.seen),
        statLabel: t('progress.modeAccuracy'),
        attempts: id3dA.seen,
        series: weekly(id3dEntries),
        caption: t('progress.modeTrendPractice'),
      },
      {
        Icon: ListChecks,
        label: t('progress.modeMcq'),
        pct: pct(mcqA.correct, mcqA.seen),
        statLabel: t('progress.modeAccuracy'),
        attempts: mcqA.seen,
        series: weekly(mcqEntries),
        caption: t('progress.modeTrendPractice'),
      },
      {
        Icon: Brain,
        label: t('progress.modeCards'),
        pct: reps === 0 ? 0 : Math.round(((reps - lapses) / reps) * 100),
        statLabel: t('progress.modeRetention'),
        attempts: reps,
        series: dueSeries,
        caption: t('progress.modeTrendDue'),
      },
    ]
  }, [entries, cardStates, t])

  // EXPORT: the full analytics snapshot as one standalone HTML document —
  // rebuilt from the live store so the export always mirrors the page.
  const progressReportOpts = useMemo<ProgressReportOptions>(() => {
    const texts = {
      ...reportTexts(t),
      overallMastery: t('report.overallMastery'),
      structuresSeen: t('report.structuresSeen'),
      streak: t('report.streak'),
      days: t('report.days'),
      examsTaken: t('report.examsTaken'),
      examHistory: t('report.examHistory'),
      examDate: t('report.examDate'),
      masteryBySystem: t('report.masteryBySystem'),
      flashcardsDue: t('report.flashcardsDue'),
      dueNext7: t('report.dueNext7'),
      bookmarks: t('report.bookmarks'),
      labsCompleted: t('report.labsCompleted'),
      cardsTracked: t('report.cardsTracked'),
      strengths: t('report.strengths'),
      weaknesses: t('report.weaknesses'),
      structure: t('report.structure'),
      mastery: t('report.mastery'),
      quizTrends: t('report.quizTrends'),
      mode: t('report.mode'),
      attempts: t('report.attempts'),
      improvement: t('report.improvement'),
      verdictTitle: t('report.verdictTitle'),
      // the executive-report extensions the PDF banner + KPI cards read
      questionsAnswered: t('report.questionsAnswered'),
      quizAccuracy: t('report.quizAccuracy'),
      weakestFocus: t('report.weakestFocus'),
      itemsStudied: t('report.itemsStudied'),
      statusMastered: t('report.statusMastered'),
      statusInProgress: t('report.statusInProgress'),
      statusNeedsReview: t('report.statusNeedsReview'),
      recommendationsTitle: t('report.recommendationsTitle'),
      recommendationLine: t('report.recommendationLine'),
      pageOf: t('report.pageOf'),
      disclaimer: t('report.disclaimer'),
      sessionLabel: t('report.sessionLabel'),
      bannerTitle: t('report.bannerTitle'),
      // the advanced-analytics extension: consistency, forecast, lab ledger
      consistency: t('report.consistency'),
      reviewForecast: t('report.reviewForecast'),
      labActivity: t('report.labActivity'),
      chartsTitle: t('report.chartsTitle'),
    }
const textsEn = {
      ...reportTexts(t),
      overallMastery: tEn('report.overallMastery'),
      structuresSeen: tEn('report.structuresSeen'),
      streak: tEn('report.streak'),
      days: tEn('report.days'),
      examsTaken: tEn('report.examsTaken'),
      examHistory: tEn('report.examHistory'),
      examDate: tEn('report.examDate'),
      masteryBySystem: tEn('report.masteryBySystem'),
      flashcardsDue: tEn('report.flashcardsDue'),
      dueNext7: tEn('report.dueNext7'),
      bookmarks: tEn('report.bookmarks'),
      labsCompleted: tEn('report.labsCompleted'),
      cardsTracked: tEn('report.cardsTracked'),
      strengths: tEn('report.strengths'),
      weaknesses: tEn('report.weaknesses'),
      structure: tEn('report.structure'),
      mastery: tEn('report.mastery'),
      quizTrends: tEn('report.quizTrends'),
      mode: tEn('report.mode'),
      attempts: tEn('report.attempts'),
      improvement: tEn('report.improvement'),
      verdictTitle: tEn('report.verdictTitle'),
      // the executive-report extensions the PDF banner + KPI cards read
      questionsAnswered: tEn('report.questionsAnswered'),
      quizAccuracy: tEn('report.quizAccuracy'),
      weakestFocus: tEn('report.weakestFocus'),
      itemsStudied: tEn('report.itemsStudied'),
      statusMastered: tEn('report.statusMastered'),
      statusInProgress: tEn('report.statusInProgress'),
      statusNeedsReview: tEn('report.statusNeedsReview'),
      recommendationsTitle: tEn('report.recommendationsTitle'),
      recommendationLine: tEn('report.recommendationLine'),
      pageOf: tEn('report.pageOf'),
      disclaimer: tEn('report.disclaimer'),
      sessionLabel: tEn('report.sessionLabel'),
      bannerTitle: tEn('report.bannerTitle'),
      // the advanced-analytics extension: consistency, forecast, lab ledger
      consistency: tEn('report.consistency'),
      reviewForecast: tEn('report.reviewForecast'),
      labActivity: tEn('report.labActivity'),
      chartsTitle: tEn('report.chartsTitle'),
    }
    const systems: ReportSystemRow[] = touched.map((r) => ({
      system: systemLabel(r.system),
      correct: r.pct,
      total: 100,
    }))
    // the transcript rows for the strengths/weaknesses tables
    const toRows = (list: [string, MasteryEntry][]): ReportStructureRow[] =>
      list.map(([sid, m]) => ({
        name: labelOf(sid),
        system: (systemOfKey(sid) ?? '—').replace(/-/g, ' '),
        masteryPct: masteryPct(m) * 100,
      }))
    // the per-mode accuracy table rows
    const quizTrends: ReportQuizTrendRow[] = modeCards.map((m) => ({
      mode: m.label,
      accuracyPct: m.pct,
      attempts: m.attempts,
    }))
    // the closing verdict paragraph: standing + delta + focus area
    const verdictParts = [
      t('report.verdictGrade', { grade: letter, pct: overall, gpa: gpa.toFixed(1), attempts: exams.length }),
    ]
    if (gradeDelta != null) {
      verdictParts.push(
        gradeDelta >= 0
          ? t('report.verdictDeltaUp', { n: Math.abs(gradeDelta) })
          : t('report.verdictDeltaDown', { n: Math.abs(gradeDelta) }),
      )
    }
    if (weakestSystem) {
      verdictParts.push(t('report.verdictFocus', { system: weakestSystem.system.replace(/-/g, ' ') }))
    }
    return {
      title: t('report.progressTitle'),
      subtitle: t('progress.title'),
      dateLabel: new Date().toLocaleString(),
      overallPct: overall,
      structuresSeen: entries.length,
      streakDays: streak,
      exams: exams
        .slice()
        .reverse()
        .map((e) => ({
          name: e.blueprint.replace(/-/g, ' '),
          date: new Date(e.date).toLocaleDateString(),
          scorePct: e.scorePct,
        })),
      systems,
      dueToday,
      dueNext7: due7,
      bookmarksCount: bookmarks.length,
      labsCompleted: labEntries.length,
      cardsTracked: cardStates.length,
      examAttempts: exams.length,
      improvementDelta: gradeDelta ?? undefined,
      strengths: toRows(strongest),
      weaknesses: toRows(weakestTop5),
      quizTrends,
      verdict: verdictParts.join(' '),
      texts,
      // PDF-T: the paper's English twin for non-Latin locales
      textsEn,
      // ——— the advanced-analytics extension: the consistency score, the
      // 30-day SM-2 review-load forecast, the lab-activity ledger and the
      // page's own chart figures (serialized SVG) ride every export
      consistencyPct,
      dueForecast: dueForecast.map((d) => ({ label: d.label, count: d.count })),
      labActivity: labActivity.map((r) => ({ lab: r.lab, runs: r.runs, last: r.last })),
      charts: chartSvgs,
    }
    // labels/indexReady feed labelOf (resolved structure/question names);
    // cardStates length changes with every review — recompute when it does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    t,
    overall,
    entries.length,
    streak,
    exams,
    touched,
    dueToday,
    due7,
    bookmarks.length,
    labEntries.length,
    cardStates.length,
    letter,
    gpa,
    gradeDelta,
    strongest,
    weakestTop5,
    modeCards,
    weakestSystem,
    labels,
    indexReady,
    consistencyPct,
    dueForecast,
    labActivity,
    chartSvgs,
  ])
  const progressReportHtml = useMemo(
    () => buildProgressReportHTML(progressReportOpts),
    [progressReportOpts],
  )

  /** EXPORT: raw JSON snapshot — the full persisted analytics record. */
  const exportJsonNow = () => {
    exportReportJSON(
      {
        app: 'AnatoLab',
        exportedAt: new Date().toISOString(),
        overall: { masteryPct: overall, structuresSeen: entries.length, streakDays: streak },
        grade: {
          letter,
          gpa: Number(gpa.toFixed(1)),
          masteryPct: overall,
          examAttempts: exams.length,
          improvementDelta: gradeDelta,
        },
        quizModes: modeCards.map((m) => ({ mode: m.label, pct: m.pct, attempts: m.attempts })),
        systems: touched.map((r) => ({
          system: r.system,
          masteryPct: r.pct,
          correct: r.correct,
          total: r.total,
        })),
        exams: exams.map((e) => ({
          blueprint: e.blueprint,
          date: e.date,
          scorePct: e.scorePct,
          correct: e.correct,
          total: e.total,
          perSystem: e.perSystem,
        })),
        flashcards: {
          cardsTracked: cardStates.length,
          dueToday,
          dueNext7: due7,
          mature,
          learning,
          states: flashcards,
        },
        bookmarks,
        completedLabs,
        mastery,
      },
      reportFilename('Progress', 'json'),
    )
  }

  /** EXPORT: raw CSV snapshot — one row per tracked structure with its
   *  system, mastery, review count, next SM-2 review date, correct/wrong
   *  answers, last review date, SM-2 ease/interval and the due flag. */
  const exportCsvNow = () => {
    const rows: CsvProgressRow[] = entries.map(([key, m]) => ({
      structure: labelOf(key),
      system: (systemOfKey(key) ?? 'general').replace(/-/g, ' '),
      masteryPct: masteryPct(m) * 100,
      reviews: m.seen,
      nextReview: flashcards[key]?.due ?? '',
      correct: m.correct,
      wrong: m.wrong,
      lastSeen: m.lastSeen,
      ease: flashcards[key]?.ease,
      interval: flashcards[key]?.interval,
      isDue: (flashcards[key]?.due ?? '9999-12-31') <= today,
    }))
    exportReportCSV(buildProgressCSV(rows), reportFilename('Progress', 'csv'))
  }

  /** EXPORT: every live chart as a standalone PNG at the configured export
   *  DPI (Settings → General → Export) — the serialized SVG figures
   *  rasterize onto a canvas at the export density, the pHYs chunk stamps
   *  the density into the file itself, and the chart's title rides the
   *  filename (the same export contract the lab graphs follow). */
  const exportChartsPng = async () => {
    if (chartSvgs.length === 0) {
      toast.error(t('progress.chartsEmpty'))
      return
    }
    const scale = Math.max(1, exportDpi / 96)
    for (const chart of chartSvgs) {
      const img = new Image()
      const loaded = new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = () => reject(new Error('svg raster failed'))
      })
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(chart.svg)}`
      try {
        await loaded
      } catch {
        continue
      }
      const naturalW = img.naturalWidth || 720
      const naturalH = img.naturalHeight || 200
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(naturalW * scale))
      canvas.height = Math.max(1, Math.round(naturalH * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) continue
      ctx.scale(scale, scale)
      ctx.drawImage(img, 0, 0)
      const link = document.createElement('a')
      link.href = pngDataUrlWithDpi(canvas.toDataURL('image/png'), exportDpi)
      link.download = `anatolab-progress-chart-${chart.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${exportDpi}dpi.png`
      link.click()
      await new Promise((r) => setTimeout(r, 150))
    }
    toast.success(t('progress.chartsExported'))
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-3xl font-black tracking-tight">{t('progress.title')}</h1>
          <p className="pt-2 text-ink-soft">{t('progress.subtitle')}</p>
        </div>
        {/* PAGE-PRINT-01: the progress dashboard prints (→ Save as PDF) —
            the deep report export below carries the transcript PDF; this is
            the page's own print affordance, same as every other page */}
        <PagePrintButton />
      </div>

      {/* the local, privacy-preserving achievement grid — unlocked medals and
          progress bars computed from THIS device's progress alone (no cloud,
          no streak uploads) */}
      <AchievementsPanel />

      {/* EXPORT: the full transcript as a true PDF file (jsPDF — system
          breakdown, exam history, timestamps); the dropdown collects every
          other format (transcript HTML, JSON, CSV). */}
      <div className="flex flex-wrap items-center gap-2 pt-4">
        <Tip label={t('export.transcriptPdf')} hint={t('export.transcriptPdfHint')}>
          <Button
            size="sm"
            onClick={() => {
              void exportProgressReportPdfSafe(
                progressReportOpts,
                progressReportHtml,
                reportFilename('Progress_report', 'pdf'),
                exportReportPDF,
              )
            }}
          >
            <FileText className="size-4" />
            {t('export.transcriptPdf')}
          </Button>
        </Tip>
        <Popover>
          {/* the trigger wraps the button DIRECTLY — a Tip in between would
              swallow the popover's asChild trigger props and the menu would
              never open (the export-results bug) */}
          <PopoverTrigger asChild>
            <Button size="sm" variant="outline" aria-label={t('export.menu')} title={t('export.menuHint')}>
              <Download className="size-4" />
              {t('export.menu')}
              <ChevronDown className="size-3.5" aria-hidden />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[min(20rem,calc(100vw-1.5rem))] p-2">
            <div className="grid gap-1">
              <ExportMenuItem
                icon={FileText}
                label={t('export.transcriptPdf')}
                hint={t('export.transcriptPdfHint')}
                onClick={() => {
                  void exportProgressReportPdfSafe(
                    progressReportOpts,
                    progressReportHtml,
                    reportFilename('Progress_report', 'pdf'),
                    exportReportPDF,
                  )
                }}
              />
              <ExportMenuItem
                icon={Download}
                label={t('export.transcriptHtml')}
                hint={t('export.transcriptHtmlHint')}
                onClick={() => exportReportHTMLFile(progressReportHtml, reportFilename('Progress', 'html'))}
              />
              <ExportMenuItem
                icon={FileJson}
                label={t('export.dataJson')}
                hint={t('export.dataJsonHint')}
                onClick={exportJsonNow}
              />
              <ExportMenuItem
                icon={FileSpreadsheet}
                label={t('export.dataCsv')}
                hint={t('export.dataCsvHint')}
                onClick={exportCsvNow}
              />
              <ExportMenuItem
                icon={ImageDown}
                label={t('export.chartsPng')}
                hint={t('export.chartsPngHint')}
                onClick={() => void exportChartsPng()}
              />
            </div>
          </PopoverContent>
        </Popover>
      </div>
      <p className="pt-1.5 text-xs text-ink-faint">{t('progress.exportDesc')}</p>

      {/* the curriculum import + coverage report (CURR-01) — one click from
          the progress hub; instructors map competencies, the report shows
          this student's coverage of them */}
      <p className="pt-1.5 text-xs text-ink-faint">
        {t('progress.curriculumNote')}{' '}
        <LinkNewTab to="/curriculum" className="font-bold text-primary hover:text-accent" data-testid="curriculum-link">
          {t('progress.curriculumLink')}
        </LinkNewTab>
      </p>

      {/* QUIZ-AI: the predictive failure analytics + competency milestones —
          one link row beside the curriculum note, same plain affordance */}
      <p className="pt-1.5 text-xs text-ink-faint">
        {t('progress.analyticsNote')}{' '}
        <Link to="/progress/analytics" className="font-bold text-primary hover:text-accent" data-testid="analytics-link">
          {t('progress.analyticsTitle')}
        </Link>
      </p>

      {/* ——— TODAY (DAILY-02): the morning dashboard — every SR deck's due
          load in one panel, the heaviest deck one click away (the same
          target the daily-rounds queue below computes), and the daily
          quest's state beside it ——— */}
      <Card className="mt-6 rounded-2xl border border-primary/40 bg-surface shadow-card" data-testid="today-panel">
        <CardHeader className="p-4 pb-3">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <Sunrise className="size-4 text-primary" />
            {t("progress.todayTitle")}
            <span className="ml-auto text-xs font-semibold text-ink-faint">
              {new Date().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 p-4 pt-0 lg:grid-cols-[1fr_auto]" data-testid="today-dues">
          <div className="grid content-start gap-3">
            <p className="m-0 text-xs leading-relaxed text-ink-soft">{t("progress.todayBlurb")}</p>
            {/* the per-deck due chips — one honest count per SR deck */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { icon: Layers3, label: t("progress.todayDeckStructure"), value: dueDeckCounts.structure },
                  { icon: Brain, label: t("progress.todayDeckFact"), value: dueDeckCounts.fact },
                  { icon: FlaskConical, label: t("progress.todayDeckLab"), value: dueDeckCounts.lab },
                  { icon: Microscope, label: t("progress.todayDeckMicro"), value: dueDeckCounts.micro },
                ] as const
              ).map((deck) => (
                <div key={deck.label} className="rounded-xl bg-bg-soft/60 px-3 py-2">
                  <p className="flex items-center gap-1.5 text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                    <deck.icon className="size-3.5 text-primary" aria-hidden />
                    {deck.label}
                  </p>
                  <p className={cn("pt-0.5 text-xl font-black tabular-nums", deck.value > 0 ? "text-primary" : "text-ink-faint")}>
                    {deck.value}
                  </p>
                </div>
              ))}
            </div>
            {/* the daily quest state — done (with the score) or pending */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line-soft bg-surface-2/40 px-3 py-2">
              <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                {t("progress.todayQuestLabel")}
              </span>
              {todayDone ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary">
                  <CheckCircle2 className="size-3.5" aria-hidden />
                  {dailyChallenge.lastResult != null
                    ? t("progress.todayQuestDone", {
                        correct: dailyChallenge.lastResult.correct,
                        total: dailyChallenge.lastResult.total,
                      })
                    : t("progress.todayQuestDoneShort")}
                </span>
              ) : (
                <span className="text-xs font-semibold text-ink-soft">
                  {t("progress.todayQuestPending", { count: dailyChallenge.streak })}
                </span>
              )}
            </div>
          </div>
          {/* the review actions — the heaviest due deck (the daily-rounds
              target) when anything is due, otherwise straight to the quest */}
          <div className="grid content-start justify-items-start gap-2 lg:justify-items-end">
            {dueCardKeys.length > 0 ? (
              <LinkNewTab
                to={`/quiz/flashcards/${roundsSystem}`}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-bold text-primary-ink shadow-sm transition-all hover:brightness-110"
                data-testid="today-start-review"
              >
                {t("progress.todayStartReview")}
              </LinkNewTab>
            ) : (
              <p className="m-0 text-xs font-semibold text-ink-faint">{t("progress.todayNothingDue")}</p>
            )}
            <LinkNewTab
              to="/quiz/daily"
              className="inline-flex h-10 items-center justify-center rounded-xl border border-primary/40 bg-primary-soft/40 px-4 text-sm font-bold text-primary transition-colors hover:border-primary"
            >
              {t("progress.todayDailyChallenge")}
            </LinkNewTab>
          </div>
        </CardContent>
      </Card>

      {/* ——— the headline stats ——— */}
      <div className="grid gap-3 pt-6 md:grid-cols-2 xl:grid-cols-3">
        <Card className="rounded-2xl border border-line bg-surface shadow-card">
          <CardHeader className="p-4 pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <LineChart className="size-4 text-primary" />
              {t('progress.overall')}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 p-4 pt-0">
            <p className="text-5xl font-black text-primary">{overall}%</p>
            <Progress value={overall} aria-label={t('progress.overall')} />
            <p className="text-sm text-ink-soft">
              {entries.length} {t('progress.seen')} ·{' '}
              {t('progress.correct', {
                n: entries.reduce((a, [, m]) => a + m.correct, 0),
              })}
            </p>
            {/* the improvement trend chip — recent exams vs earlier ones */}
            {gradeDelta != null && (
              <p
                className={cn(
                  'mb-0 inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-xs font-black tabular-nums',
                  gradeDelta >= 0 ? 'bg-primary-soft text-primary' : 'bg-danger/10 text-danger',
                )}
              >
                <TrendingUp className={cn('size-3.5', gradeDelta < 0 && 'rotate-180')} aria-hidden />
                {gradeDelta >= 0 ? '+' : ''}
                {gradeDelta} {t('progress.trendUnit')}
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-line bg-surface shadow-card">
          <CardHeader className="p-4 pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarDays className="size-4 text-primary" />
              {t('progress.streakTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 p-4 pt-0">
            <p className="text-5xl font-black text-primary">
              {streak}
              <span className="text-lg font-bold text-ink-faint"> {t('progress.days')}</span>
            </p>
            <div className="grid grid-flow-col grid-rows-7 gap-1" role="img" aria-label={t('progress.activity')}>
              {days.map((d) => {
                const lvl = activityLevel(d.count)
                return (
                  <span
                    key={d.key}
                    title={`${d.key}: ${d.count}`}
                    className={cn(
                      'size-3.5 rounded-[4px]',
                      lvl === 0 && 'bg-bg-soft',
                      lvl === 1 && 'bg-primary/35',
                      lvl === 2 && 'bg-primary/65',
                      lvl === 3 && 'bg-primary',
                    )}
                  />
                )
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-line bg-surface shadow-card">
          <CardHeader className="p-4 pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Award className="size-4 text-primary" />
              {t('progress.examsTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 p-4 pt-0">
            {exams.length === 0 ? (
              <p className="text-sm text-ink-faint">{t('progress.examsEmpty')}</p>
            ) : (
              exams.slice(0, 5).map((e) => (
                <div
                  key={e.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-bg-soft/60 px-3 py-2 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate font-semibold capitalize">
                    {e.blueprint.replace(/-/g, ' ')}
                  </span>
                  <Badge variant={e.scorePct >= 70 ? 'default' : e.scorePct >= 50 ? 'amber' : 'accent'}>
                    {e.scorePct}%
                  </Badge>
                </div>
              ))
            )}
            <LinkNewTab
              to="/quiz/exam/full-mock"
              className="mt-1 inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-bold text-primary-ink hover:brightness-110"
            >
              {t('progress.takeMock')}
            </LinkNewTab>
          </CardContent>
        </Card>

        {/* GRADE SUMMARY: the letter medallion + GPA-style percentage, exam
            attempts and the improvement delta vs the previous 10 attempts. */}
        <Card className="rounded-2xl border border-line bg-surface shadow-card">
          <CardHeader className="p-4 pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <GraduationCap className="size-4 text-primary" />
              {t('progress.gradeTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 p-4 pt-0">
            <div className="flex items-center gap-4">
              <div
                className="grid size-16 shrink-0 place-items-center rounded-full bg-primary text-3xl font-black text-primary-ink shadow-sm"
                aria-hidden
              >
                {letter}
              </div>
              <div className="min-w-0">
                <p className="text-4xl font-black tabular-nums leading-none text-primary">{overall}%</p>
                <p className="pt-1 text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                  {t('progress.gpa')} {gpa.toFixed(1)} {t('progress.gpaScale')}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-bg-soft/60 px-3 py-2">
                <p className="text-xl font-black tabular-nums text-ink">{exams.length}</p>
                <p className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                  {t('progress.gradeAttempts')}
                </p>
              </div>
              <div className="rounded-xl bg-bg-soft/60 px-3 py-2">
                <p
                  className={cn(
                    'text-xl font-black tabular-nums',
                    gradeDelta == null ? 'text-ink-faint' : gradeDelta >= 0 ? 'text-primary' : 'text-accent',
                  )}
                >
                  {gradeDelta == null ? '—' : `${gradeDelta >= 0 ? '+' : ''}${gradeDelta}`}
                </p>
                <p className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                  {t('progress.gradeVsPrev10')}
                </p>
              </div>
            </div>
            <p className="text-xs text-ink-faint">
              {exams.length === 0 ? t('progress.gradeNoExams') : t('progress.gradeSubtitle')}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* ——— the unified daily-rounds queue — every grading event that used
          to live in isolation (due SM-2 cards, missed MCQs, circuit
          first-try failures — all land in the same mastery store now) meets
          in ONE queue, with the weak-systems radar beside it. The extra
          top margin (EXP-ROUNDS-SPC) separates the queue from the analytics
          grid above so it reads as its own movement, not a fifth card ——— */}
      <Card className="mt-6 rounded-2xl border border-primary/40 bg-surface shadow-card">
        <CardHeader className="p-4 pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Layers className="size-4 text-primary" />
            {t('progress.roundsTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 p-4 pt-0 lg:grid-cols-[1fr_auto]" data-testid="daily-rounds">
          <div className="grid content-start gap-3">
            <p className="m-0 text-xs leading-relaxed text-ink-soft">{t('progress.roundsBlurb')}</p>
            <div className="grid gap-1.5 rounded-xl border border-line-soft bg-surface-2/40 p-3">
              <p className="m-0 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                {t('progress.roundsDueTitle')}
              </p>
              <p className="m-0 text-sm font-semibold text-ink">
                {t('progress.roundsDueCount', { count: dueCardKeys.length })}
                {dueBySystem.size > 0 && (
                  <span className="ml-2 text-xs font-bold text-primary">
                    {t('progress.roundsDueHeaviest', {
                      system: systemLabel(roundsSystem),
                      count: dueBySystem.get(roundsSystem) ?? 0,
                    })}
                  </span>
                )}
              </p>
              <LinkNewTab
                to={`/quiz/flashcards/${roundsSystem}`}
                className="btn btn-soft btn-sm mt-1 w-fit"
                data-testid="rounds-start"
              >
                {t('progress.roundsStart')}
              </LinkNewTab>
              {/* SR-DECKS-SETTINGS: the whole-library deck exports (Anki CSV +
                  the real .apkg) moved to Settings → Data — they are general
                  data actions, not daily progress; the note points there. */}
              <p className="mb-0 mt-1 flex items-center gap-1 text-[0.625rem] leading-snug text-ink-faint">
                {t('progress.decksMovedNote')}
              </p>
            </div>
            {/* the missed-MCQ revisit list — straight into the atlas cards */}
            <div className="grid gap-1 rounded-xl border border-line-soft bg-surface-2/40 p-3">
              <p className="m-0 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                {t('progress.roundsRevisitTitle')}
              </p>
              {revisit.length > 0 ? (
                <ul className="m-0 grid list-none gap-1 p-0">
                  {revisit.map((r) => (
                    <li key={r.key} className="flex items-center gap-2 text-xs">
                      <LinkNewTab
                        to={r.system ? `/atlas/${r.system}/${r.key}` : '/atlas/body'}
                        className="min-w-0 truncate font-semibold text-ink underline-offset-2 hover:text-primary hover:underline"
                      >
                        {clampLabel(prettifyKey(r.key))}
                      </LinkNewTab>
                      <span
                        className={cn(
                          'ml-auto shrink-0 rounded-pill px-2 py-0.5 font-mono text-[0.625rem] font-bold',
                          r.pct < 50 ? 'bg-danger-soft text-danger' : 'bg-amber-soft text-amber',
                        )}
                      >
                        {r.pct}%
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 text-xs text-ink-faint">{t('progress.roundsRevisitNone')}</p>
              )}
            </div>
          </div>
          {/* the weak-systems radar — the sagging corners are the weak areas */}
          <div className="grid justify-items-center gap-1">
            <WeakSystemsRadar rows={systemRows} label={t('progress.radarLabel')} />
            <p className="m-0 text-[0.625rem] font-semibold text-ink-faint">{t('progress.radarNote')}</p>
          </div>
        </CardContent>
      </Card>

      {/* ——— the mastery ladder + the next best move — the advanced
          analytics strip: WHERE the tracked structures sit across the four
          levels, and the single highest-yield action right now ——— */}
      <div className="grid gap-3 pt-6 lg:grid-cols-2">
        <Card className="rounded-2xl border border-line bg-surface shadow-card">
          <CardHeader className="p-4 pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Brain className="size-4 text-primary" />
              {t('progress.ladderTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 p-4 pt-0">
            {/* the level strip — one stacked bar, width = share of structures */}
            <div
              className="flex h-4 w-full overflow-hidden rounded-full bg-bg-soft"
              role="img"
              aria-label={t('progress.ladderTitle')}
            >
              {(
                [
                  ['learning', 'bg-accent/70'],
                  ['developing', 'bg-amber'],
                  ['strong', 'bg-primary/70'],
                  ['mastered', 'bg-primary'],
                ] as const
              ).map(([level, color]) => {
                const count = ladder[level]
                const share = entries.length > 0 ? (count / entries.length) * 100 : 0
                if (share <= 0) return null
                return (
                  <span
                    key={level}
                    className={color}
                    style={{ width: `${share}%` }}
                    title={`${t(`progress.ladder_${level}`)}: ${count}`}
                  />
                )
              })}
            </div>
            {/* the four level counts */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  ['learning', 'bg-accent/70'],
                  ['developing', 'bg-amber'],
                  ['strong', 'bg-primary/70'],
                  ['mastered', 'bg-primary'],
                ] as const
              ).map(([level, color]) => (
                <div key={level} className="rounded-xl bg-bg-soft/60 px-2.5 py-2">
                  <p className="flex items-center gap-1.5 text-xl font-black tabular-nums leading-none text-ink">
                    <span className={cn('size-2.5 rounded-full', color)} aria-hidden />
                    {ladder[level]}
                  </p>
                  <p className="pt-1 text-[0.5625rem] font-bold uppercase leading-tight tracking-wider text-ink-faint">
                    {t(`progress.ladder_${level}`)}
                  </p>
                </div>
              ))}
            </div>
            <p className="mb-0 text-xs leading-relaxed text-ink-faint">
              {t('progress.ladderHint', { n: entries.length })}
            </p>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-line bg-surface shadow-card">
          <CardHeader className="p-4 pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-4 text-primary" />
              {t('progress.nextMoveTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 p-4 pt-0">
            <div className="grid gap-2 rounded-2xl border border-primary/30 bg-primary-soft/40 px-3.5 py-3">
              {nextMove.kind === 'review' && (
                <>
                  <p className="mb-0 text-sm font-bold text-primary">
                    {t('progress.nextMoveReview', { count: nextMove.count })}
                  </p>
                  <p className="mb-0 text-xs leading-relaxed text-ink-soft">{t('progress.nextMoveReviewHint')}</p>
                </>
              )}
              {nextMove.kind === 'system' && (
                <>
                  <p className="mb-0 text-sm font-bold capitalize text-primary">
                    {t('progress.nextMoveSystem', {
                      system: nextMove.system.replace(/-/g, ' '),
                      pct: nextMove.pct,
                    })}
                  </p>
                  <p className="mb-0 text-xs leading-relaxed text-ink-soft">{t('progress.nextMoveSystemHint')}</p>
                </>
              )}
              {nextMove.kind === 'start' && (
                <>
                  <p className="mb-0 text-sm font-bold text-primary">{t('progress.nextMoveStart')}</p>
                  <p className="mb-0 text-xs leading-relaxed text-ink-soft">{t('progress.nextMoveStartHint')}</p>
                </>
              )}
              {nextMove.kind === 'practice' && (
                <>
                  <p className="mb-0 text-sm font-bold text-primary">{t('progress.nextMovePractice')}</p>
                  <p className="mb-0 text-xs leading-relaxed text-ink-soft">{t('progress.nextMovePracticeHint')}</p>
                </>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <LinkNewTab
                to={
                  nextMove.kind === 'system'
                    ? `/atlas/${nextMove.system}`
                    : nextMove.kind === 'start'
                      ? '/quiz'
                      : nextMove.kind === 'practice'
                        ? '/quiz'
                        : '/quiz'
                }
                className="inline-flex h-10 flex-1 items-center justify-center rounded-xl bg-primary px-4 text-sm font-bold text-primary-ink shadow-sm transition-all hover:brightness-110"
              >
                {nextMove.kind === 'review'
                  ? t('progress.nextMoveCtaReview')
                  : nextMove.kind === 'system'
                    ? t('progress.nextMoveCtaSystem')
                    : t('progress.nextMoveCtaStart')}
              </LinkNewTab>
              <LinkNewTab
                to="/explorer"
                className="inline-flex h-10 items-center justify-center rounded-xl border border-line px-4 text-sm font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
              >
                {t('progress.nextMoveCtaExplore')}
              </LinkNewTab>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ——— mastery by system ——— */}
      <div className="pt-8 pb-1">
        <PanelHeader icon={Layers3} title={t('progress.systemsTitle')} subtitle={t('progress.systemsDesc')} />
      </div>
      {/* the panel ALWAYS renders the full eleven-system grid — an untouched
          profile shows every system at 0% with a one-click quiz entry per
          card instead of an empty stub, so the view is complete from the
          very first visit (revise-Your-progress task) */}
      {touched.length === 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/30 bg-primary-soft/40 px-4 py-3">
          <p className="text-sm font-semibold text-ink-soft">{t('progress.systemsEmptyHint')}</p>
          <LinkNewTab
            to="/quiz"
            className="shrink-0 rounded-full bg-primary px-3.5 py-1.5 text-xs font-black text-primary-ink shadow-sm transition-all hover:brightness-110"
          >
            {t('progress.systemsEmptyCta')}
          </LinkNewTab>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {systemRows.map((r, idx) => {
          const isFocus = weakestSystem?.system === r.system
          return (
            <Card
              key={r.system}
              className={cn(
                'rounded-2xl border border-line bg-surface shadow-card',
                isFocus && 'border-amber/60',
                r.total === 0 && 'bg-surface-2/30',
              )}
            >
              <CardHeader className="p-4 pb-2">
                <CardTitle className="flex items-center justify-between gap-2 text-base">
                  <span className="flex min-w-0 items-center gap-2">
                    <GenIcon id={`sys-${r.system}`} className="shrink-0 text-primary" />
                    <span className="min-w-0 truncate capitalize">{r.system.replace(/-/g, ' ')}</span>
                    {/* the weakest-first rank chip — the study queue's order */}
                    {r.total > 0 && idx < 3 && (
                      <span className="shrink-0 rounded-full bg-bg-soft px-1.5 py-px font-mono text-[0.625rem] font-black tabular-nums text-ink-faint">
                        {t('progress.focusRank', { n: idx + 1 })}
                      </span>
                    )}
                  </span>
                  {isFocus ? (
                    <Badge variant="amber" className="shrink-0">
                      {t('progress.focusArea')}
                    </Badge>
                  ) : (
                    <Badge
                      className="shrink-0"
                      variant={r.total === 0 ? 'outline' : r.pct >= 70 ? 'default' : r.pct >= 50 ? 'amber' : 'accent'}
                    >
                      {r.total === 0 ? '0%' : `${r.pct}%`}
                    </Badge>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 p-4 pt-0">
                <Progress value={r.pct} aria-label={`${t(`atlas.systems.${r.system}`)} — ${r.pct}%`} />
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-ink-faint">
                    {r.correct}/{r.total} {t('progress.answersUnit')}
                  </p>
                  {/* the per-card quiz entry — untouched systems carry the
                      call to action right where the 0% reads */}
                  {r.total === 0 && (
                    <LinkNewTab
                      to={`/quiz/mcq/${r.system}`}
                      className="shrink-0 rounded-full border border-primary/50 px-2.5 py-0.5 text-[0.6875rem] font-bold text-primary transition-colors hover:bg-primary hover:text-primary-ink"
                    >
                      {t('progress.quizThisSystem')}
                    </LinkNewTab>
                  )}
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* ——— the mastery heat strip: 11 systems × 5 mastery bands ———
          like the systems grid, the strip ALWAYS renders its full frame —
          an empty profile shows the honest all-zero lattice plus a hint
          banner, never a blank stub */}
      <div className="pt-8 pb-1">
        <PanelHeader icon={LayoutGrid} title={t('progress.heatTitle')} subtitle={t('progress.heatDesc')} />
      </div>
      {entries.length === 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/30 bg-primary-soft/40 px-4 py-3">
          <p className="text-sm font-semibold text-ink-soft">{t('progress.heatEmptyHint')}</p>
          <LinkNewTab
            to="/quiz/id3d/skeletal"
            className="shrink-0 rounded-full bg-primary px-3.5 py-1.5 text-xs font-black text-primary-ink shadow-sm transition-all hover:brightness-110"
          >
            {t('progress.systemsEmptyCta')}
          </LinkNewTab>
        </div>
      )}
      <Card className="rounded-2xl border border-line bg-surface shadow-card">
        <CardContent className="al-scroll-soft overflow-x-auto p-4">
            <div className="min-w-[32rem]">
              {/* the band header row */}
              <div className="grid grid-cols-[minmax(8rem,1fr)_repeat(5,3.25rem)] gap-1 pb-1.5">
                <span />
                {MASTERY_BANDS.map((b) => (
                  <span
                    key={b}
                    className="text-center text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint"
                  >
                    {b}
                  </span>
                ))}
              </div>
              {heatRows.map((r) => (
                <div
                  key={r.system}
                  className="grid grid-cols-[minmax(8rem,1fr)_repeat(5,3.25rem)] items-center gap-1 py-0.5"
                >
                  <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold capitalize">
                    <GenIcon id={`sys-${r.system}`} className="shrink-0 text-primary" />
                    <span className="truncate">{r.system.replace(/-/g, ' ')}</span>
                  </span>
                  {r.counts.map((n, bi) => {
                    const lvl = heatLevel(n, heatMax)
                    return (
                      <span
                        key={bi}
                        title={`${MASTERY_BANDS[bi]} · ${n} ${t('progress.heatStructures')}`}
                        className={cn(
                          'grid h-6 place-items-center rounded-md text-[0.625rem] font-bold tabular-nums',
                          lvl === 0 && 'bg-bg-soft text-transparent',
                          lvl === 1 && 'bg-primary/25 text-ink-soft',
                          lvl === 2 && 'bg-primary/50 text-ink',
                          lvl === 3 && 'bg-primary text-primary-ink',
                        )}
                      >
                        {n > 0 ? n : ''}
                      </span>
                    )
                  })}
                </div>
              ))}
              {/* the fewer → more legend — the calendar's own key, mirrored so
                  both intensity widgets read the same design language */}
              <div className="flex items-center justify-end gap-1 pt-2 text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                {t('progress.calendarLess')}
                {[0, 1, 2, 3].map((l) => (
                  <span
                    key={l}
                    className={cn(
                      'size-2.5 rounded-[3px]',
                      l === 0 && 'bg-bg-soft',
                      l === 1 && 'bg-primary/25',
                      l === 2 && 'bg-primary/50',
                      l === 3 && 'bg-primary',
                    )}
                  />
                ))}
                {t('progress.calendarMore')}
              </div>
            </div>
          </CardContent>
      </Card>

      {/* ——— the 12-week activity trend + the exam score history ———
          (the figure cards carry the SAME options the physiology lab
          figures have: the live enlarged view + the DPI-stamped PNG export) */}
      <div className="grid gap-3 pt-8 lg:grid-cols-2">
        <FigureCard icon={Activity} title={t('progress.activityTitle')} subtitle={t('progress.activityDesc')} slug="activity">
          {(fill) => (
            <>
              <div ref={activityChartRef} className={fill ? 'flex min-h-0 flex-1 flex-col' : undefined}>
                <ActivityChart days={days} empty={t('progress.activityEmpty')} className={fill ? 'min-h-0 w-full flex-1' : undefined} />
              </div>
              {/* the axis caption only rides the chart when there IS a chart —
                  on the empty state it floated under the placeholder text */}
              {days.some((d) => d.count > 0) && <p className="shrink-0 pt-1 text-xs text-ink-faint">{t('progress.perDay')}</p>}
            </>
          )}
        </FigureCard>

        <FigureCard icon={TrendingUp} title={t('progress.examHistoryTitle')} subtitle={t('progress.examHistoryDesc')} slug="exam-history">
          {(fill) =>
            exams.length === 0 ? (
              <p className="grid h-48 place-items-center text-sm text-ink-faint">
                {t('progress.examHistoryEmpty')}
              </p>
            ) : (
              <>
                <div ref={examChartRef} className={fill ? 'flex min-h-0 flex-1 flex-col' : undefined}>
                  <ExamChart exams={exams} passMark={70} className={fill ? 'min-h-0 w-full flex-1' : undefined} />
                </div>
                {examStats && (
                  <div className="grid grid-cols-4 gap-2 text-center">
                    {[
                      { label: t('progress.best'), value: `${examStats.best}%` },
                      { label: t('progress.latest'), value: `${examStats.latest}%` },
                      { label: t('progress.average'), value: `${examStats.avg}%` },
                      { label: t('progress.worst'), value: `${examStats.worst}%` },
                    ].map((s) => (
                      <div key={s.label} className="rounded-xl bg-bg-soft/60 px-2 py-2">
                        <p className="text-lg font-black tabular-nums text-primary">{s.value}</p>
                        <p className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                          {s.label}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )
          }
        </FigureCard>
      </div>

      {/* ——— HEAT CALENDAR (DAILY-02): the 26-week GitHub-style
          contribution grid — pure divs on a CSS grid, four intensity
          levels from the per-day studyDays log, month labels above and the
          Mon/Wed/Fri rail left, today outlined ——— */}
      <Card className="mt-8 rounded-2xl border border-line bg-surface shadow-card" data-testid="study-heatmap">
        <CardHeader className="p-4 pb-2">
          <PanelHeader
            icon={CalendarDays}
            title={t("progress.heatCalendarTitle")}
            subtitle={t("progress.heatCalendarDesc", { active: heatActiveDays })}
          />
        </CardHeader>
        <CardContent className="al-scroll-soft overflow-x-auto p-4 pt-0">
          <div className="min-w-[34rem]">
            {/* the month markers above the week columns */}
            <div className="grid gap-1 pb-1.5 grid-cols-[2.2rem_repeat(26,0.875rem)]">
              <span />
              {heatMonthLabels.map((m, i) => (
                <span
                  key={i}
                  className="text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint"
                >
                  {m}
                </span>
              ))}
            </div>
            <div className="flex gap-1">
              {/* the Mon/Wed/Fri weekday rail — translated, Mon-first */}
              <div className="grid w-[2.2rem] grid-rows-7 gap-1">
                {[
                  t("progress.heatWeekdayMon"),
                  "",
                  t("progress.heatWeekdayWed"),
                  "",
                  t("progress.heatWeekdayFri"),
                  "",
                  "",
                ].map((d, i) => (
                  <span
                    key={i}
                    className="flex h-3.5 items-center text-[0.5625rem] font-bold uppercase text-ink-faint"
                    aria-hidden
                  >
                    {d}
                  </span>
                ))}
              </div>
              {/* the 26×7 lattice — weeks flow as columns (GitHub-style) */}
              <div
                className="grid grid-flow-col grid-rows-7 gap-1"
                role="img"
                aria-label={t("progress.heatCalendarA11y", { weeks: 26, active: heatActiveDays })}
              >
                {heatWeeks.flatMap((w) =>
                  w.cells.map((cell) => {
                    const lvl = activityLevel(cell.count)
                    return (
                      <span
                        key={cell.key}
                        title={`${new Date(`${cell.key}T00:00:00`).toLocaleDateString()}: ${cell.count} ${t("progress.heatCalendarUnit")}`}
                        className={cn(
                          "size-3.5 rounded-[4px]",
                          cell.future && "opacity-25",
                          cell.key === today && "ring-2 ring-primary ring-offset-1 ring-offset-[var(--surface)]",
                          lvl === 0 && "bg-bg-soft",
                          lvl === 1 && "bg-primary/35",
                          lvl === 2 && "bg-primary/65",
                          lvl === 3 && "bg-primary",
                        )}
                      />
                    )
                  }),
                )}
              </div>
            </div>
            {/* the less → more legend — the same key the study calendar carries */}
            <div className="flex items-center justify-end gap-1 pt-2 text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
              {t("progress.calendarLess")}
              {[0, 1, 2, 3].map((l) => (
                <span
                  key={l}
                  className={cn(
                    "size-2.5 rounded-[3px]",
                    l === 0 && "bg-bg-soft",
                    l === 1 && "bg-primary/35",
                    l === 2 && "bg-primary/65",
                    l === 3 && "bg-primary",
                  )}
                />
              ))}
              {t("progress.calendarMore")}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ——— the 8-week study calendar + quiz performance by mode ——— */}
      <div className="grid gap-3 pt-8 lg:grid-cols-2">
        <Card className="rounded-2xl border border-line bg-surface shadow-card">
          <CardHeader className="p-4 pb-2">
            <PanelHeader
              icon={CalendarDays}
              title={t('progress.calendarTitle')}
              subtitle={t('progress.calendarDesc')}
            />
          </CardHeader>
          <CardContent className="grid gap-3 p-4 pt-0">
            {activeDays === 0 ? (
              <p className="grid h-40 place-items-center text-sm text-ink-faint">
                {t('progress.calendarEmpty')}
              </p>
            ) : (
              <>
                <div className="grid gap-1" role="img" aria-label={t('progress.calendarTitle')}>
                  {/* the month markers above the week columns */}
                  <div className="grid grid-cols-[1.4rem_repeat(8,minmax(0,1fr))] gap-1">
                    <span />
                    {calendarMonthLabels.map((m, i) => (
                      <span
                        key={i}
                        className="truncate text-center text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                  {CALENDAR_WEEKDAYS.map((dow, di) => (
                    <div key={di} className="grid grid-cols-[1.4rem_repeat(8,minmax(0,1fr))] gap-1">
                      <span className="text-[0.5625rem] font-bold uppercase text-ink-faint" aria-hidden>
                        {dow}
                      </span>
                      {calendarWeeks.map((w) => {
                        const cell = w.cells[di]!
                        const lvl = activityLevel(cell.count)
                        return (
                          <span
                            key={cell.key}
                            title={`${cell.key}: ${cell.count}`}
                            className={cn(
                              'h-5 rounded-[4px]',
                              cell.future && 'opacity-25',
                              lvl === 0 && 'bg-bg-soft',
                              lvl === 1 && 'bg-primary/35',
                              lvl === 2 && 'bg-primary/65',
                              lvl === 3 && 'bg-primary',
                            )}
                          />
                        )
                      })}
                    </div>
                  ))}
                  {/* the less → more legend */}
                  <div className="flex items-center justify-end gap-1 pt-1 text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                    {t('progress.calendarLess')}
                    {[0, 1, 2, 3].map((l) => (
                      <span
                        key={l}
                        className={cn(
                          'size-2.5 rounded-[3px]',
                          l === 0 && 'bg-bg-soft',
                          l === 1 && 'bg-primary/35',
                          l === 2 && 'bg-primary/65',
                          l === 3 && 'bg-primary',
                        )}
                      />
                    ))}
                    {t('progress.calendarMore')}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    { label: t('progress.calendarActiveDays'), value: String(activeDays) },
                    { label: t('progress.calendarAnswers'), value: String(calendarAnswers) },
                    { label: t('progress.calendarLongest'), value: String(longestRun) },
                    // the consistency score — active days over the window
                    { label: t('progress.calendarConsistency'), value: `${consistencyPct}%` },
                  ].map((s) => (
                    <div key={s.label} className="rounded-xl bg-bg-soft/60 px-2 py-2">
                      <p className="text-lg font-black tabular-nums text-primary">{s.value}</p>
                      <p className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                        {s.label}
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-line bg-surface shadow-card">
          <CardHeader className="p-4 pb-2">
            <PanelHeader icon={LineChart} title={t('progress.modesTitle')} subtitle={t('progress.modesDesc')} />
          </CardHeader>
          <CardContent className="grid gap-2 p-4 pt-0 md:grid-cols-3">
            {modeCards.map((m) => {
              const Icon = m.Icon
              return (
                <div key={m.label} className="grid content-start gap-1 rounded-xl bg-bg-soft/60 p-3">
                  <p className="flex items-center gap-1.5 text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                    <Icon className="size-3.5 text-primary" aria-hidden />
                    {m.label}
                  </p>
                  {m.attempts === 0 ? (
                    <p className="pt-1 text-xs text-ink-faint">{t('progress.modeEmpty')}</p>
                  ) : (
                    <>
                      <p className="text-2xl font-black tabular-nums leading-none text-primary">{m.pct}%</p>
                      <p className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                        {m.statLabel} · {m.attempts} {t('progress.modeAttempts')}
                      </p>
                      <Sparkline points={m.series} label={m.label} />
                      <p className="text-[0.5625rem] leading-snug text-ink-faint">{m.caption}</p>
                    </>
                  )}
                </div>
              )
            })}
          </CardContent>
        </Card>
      </div>

      {/* ——— flashcards (SM-2) + completed labs ——— */}
      <div className="grid gap-3 pt-8 md:grid-cols-2 xl:grid-cols-3">
        <Card className="rounded-2xl border border-line bg-surface shadow-card md:col-span-2">
          <CardHeader className="p-4 pb-2">
            <PanelHeader icon={Brain} title={t('progress.sm2Title')} subtitle={t('progress.sm2Cards', { n: cardStates.length })} />
          </CardHeader>
          <CardContent className="grid gap-4 p-4 pt-0 md:grid-cols-2">
            <div className="grid content-start gap-3">
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: t('progress.sm2DueToday'), value: dueToday, tone: 'text-primary' },
                  { label: t('progress.sm2Next7'), value: due7, tone: 'text-primary' },
                  { label: t('progress.sm2Mature'), value: mature, tone: 'text-ink' },
                  { label: t('progress.sm2Learning'), value: learning, tone: 'text-amber' },
                ].map((s) => (
                  <div key={s.label} className="rounded-xl bg-bg-soft/60 px-3 py-2">
                    <p className={cn('text-2xl font-black tabular-nums', s.tone)}>{s.value}</p>
                    <p className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                      {s.label}
                    </p>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid content-start gap-1">
              <p className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                {t('progress.sm2Ease')}
              </p>
              {/* the ease histogram rides the same figure options as the lab
                  figures — the live view + the DPI-stamped PNG export */}
              <FigureCard icon={LineChart} title={t('progress.sm2Ease')} slug="ease-histogram">
                {(fill) => (
                  <EaseHistogram
                    buckets={easeBuckets}
                    empty={t('progress.sm2Empty')}
                    className={fill ? 'min-h-0 w-full flex-1' : undefined}
                  />
                )}
              </FigureCard>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-line bg-surface shadow-card">
          <CardHeader className="p-4 pb-2">
            <PanelHeader icon={FlaskConical} title={t('progress.labsTitle')} subtitle={t('progress.labsCount', { n: labEntries.length })} />
          </CardHeader>
          <CardContent className="grid gap-2 p-4 pt-0">
            {/* the notebook depth — every auto-logged entry across all labs */}
            <p className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
              {t('progress.notebookDepth', { n: notebookTotal })}
            </p>
            {labEntries.length === 0 ? (
              <p className="text-sm text-ink-faint">{t('progress.labsEmpty')}</p>
            ) : (
              <>
                {/* the most-revisited labs — the activity ledger the report carries */}
                {labActivity.length > 0 && (
                  <div className="grid gap-1 pb-1">
                    {labActivity.slice(0, 4).map((r) => (
                      <div
                        key={r.lab}
                        className="flex items-center justify-between gap-2 rounded-xl border border-line/70 px-3 py-1.5 text-xs"
                        title={t('progress.labsRuns', { n: r.runs })}
                      >
                        <span className="min-w-0 flex-1 truncate font-semibold capitalize">{r.lab}</span>
                        <span className="shrink-0 whitespace-nowrap text-ink-faint">
                          {t('progress.labsRuns', { n: r.runs })} · {t('progress.notebookEntries', { n: r.depth })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {labEntries.map(([topic, meta]) => (
                  <div
                    key={topic}
                    className="flex items-center justify-between gap-2 rounded-xl bg-bg-soft/60 px-3 py-2 text-sm"
                  >
                    <span className="min-w-0 flex-1 truncate font-semibold capitalize">
                      {topic.replace(/-/g, ' ')}
                    </span>
                    <span className="shrink-0 whitespace-nowrap text-xs text-ink-faint">
                      {t('progress.labsRuns', { n: meta.runs })} ·{' '}
                      {t('progress.lastRun', { date: new Date(meta.date).toLocaleDateString() })}
                    </span>
                  </div>
                ))}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ——— the 30-day review-load forecast — the SM-2 workload planner
          (the same figure options as the physiology labs figures) ——— */}
      <FigureCard
        icon={CalendarDays}
        title={t('progress.forecastTitle')}
        subtitle={t('progress.forecastDesc', { n: dueForecastTotal })}
        slug="review-forecast"
        className="mt-8"
      >
        {(fill) => <ForecastChart days={dueForecast} totalLabel={t('progress.forecastEmpty')} className={fill ? 'min-h-0 w-full flex-1' : undefined} />}
      </FigureCard>

      {/* ——— strengths & weaknesses (quick-jump into the atlas) + bookmarks ——— */}
      <div className="grid gap-3 pt-8 md:grid-cols-2 xl:grid-cols-3">
        {[
          {
            icon: Sparkles,
            title: t('progress.strengthsTitle'),
            empty: t('progress.strengthsEmpty'),
            list: strongest,
          },
          {
            icon: TrendingUp,
            title: t('progress.weakestTitle'),
            empty: t('progress.weakestEmpty'),
            list: weakestTop5,
          },
        ].map((panel) => (
          <Card key={panel.title} className="rounded-2xl border border-line bg-surface shadow-card">
            <CardHeader className="p-4 pb-2">
              <PanelHeader icon={panel.icon} title={panel.title} />
            </CardHeader>
            <CardContent className="grid gap-2 p-4 pt-0">
              {panel.list.length === 0 ? (
                <p className="text-sm text-ink-faint">{panel.empty}</p>
              ) : (
                panel.list.map(([sid, m]) => {
                  // bare structure ids quick-jump into their atlas page;
                  // composite quiz/self-check keys have no atlas page
                  const target = atlasTargetOf(sid)
                  return (
                    <div key={sid} className="flex items-center gap-3 text-sm">
                      {target ? (
                        <Link
                          to={target}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={t('progress.openInAtlas')}
                          className="w-40 min-w-0 flex-1 truncate font-semibold hover:text-primary hover:underline"
                        >
                          {labelOf(sid)}
                        </Link>
                      ) : (
                        <span className="w-40 min-w-0 flex-1 truncate font-semibold" title={labelOf(sid)}>
                          {labelOf(sid)}
                        </span>
                      )}
                      <Progress value={masteryPct(m) * 100} className="flex-1" />
                      <span className="w-12 text-right text-ink-faint">
                        {m.correct}/{m.seen}
                      </span>
                    </div>
                  )
                })
              )}
            </CardContent>
          </Card>
        ))}

        <Card className="rounded-2xl border border-line bg-surface shadow-card">
          <CardHeader className="p-4 pb-2">
            <PanelHeader icon={Bookmark} title={t('progress.bookmarksTitle')} />
          </CardHeader>
          <CardContent className="grid gap-2 p-4 pt-0">
            {bookmarks.length === 0 ? (
              <p className="text-sm text-ink-faint">{t('progress.bookmarksEmpty')}</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {bookmarks.slice(0, 24).map((sid) => (
                  <span
                    key={sid}
                    className="rounded-full border border-line px-3 py-1 text-xs font-semibold text-ink-soft"
                    title={labelOf(sid)}
                  >
                    {labelOf(sid)}
                  </span>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="pt-8 text-center text-xs text-ink-faint">{t('progress.localNote')}</p>
      <div className="pt-2 text-center">
        <Tip label={t('progress.reset')} hint={t('progress.exportDesc')}>
          <Button
            variant="ghost"
            className="text-xs text-ink-faint"
            onClick={() => {
              if (confirm(t('progress.resetConfirm'))) {
                localStorage.removeItem('al-progress')
                location.reload()
              }
            }}
          >
            {t('progress.reset')}
          </Button>
        </Tip>
      </div>
    </section>
  )
}
