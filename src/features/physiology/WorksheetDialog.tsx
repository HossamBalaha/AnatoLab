/**
 * WorksheetDialog.tsx — the print-ready worksheet generator's cockpit
 * (Tasks 8 + 12): opened from the lab editor and from the authored-lab rows
 * of the physiology hub.
 *
 * WS-ADV (the advanced generator pass): the dialog grew into a true console —
 * a wide max-w-5xl sheet with a VIEWPORT-FITTING flex layout (header row,
 * controls row, the flexing live preview, the sticky download row — the
 * preview pane stretches to the remaining dialog height instead of a fixed
 * 320 px window), plus the advanced print options:
 *
 *  - variant toggle (student blanks vs instructor key), blank density,
 *    variant count (1..30 uniquely-seeded student copies in one PDF);
 *  - paper size (A4 / US Letter) and the font tier (compact / normal /
 *    large) — real PDF geometry, mirrored in the preview's spec line;
 *  - seeded question shuffling per variant (anti-peeking rows);
 *  - section toggles — objectives / background / the course-date-name
 *    fill-in lines — so a worksheet can be a bare procedure sheet or a
 *    full handout.
 */
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { Download, FileText, GraduationCap, KeyRound, Printer, Settings2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { AuthoredLab } from "@/features/physiology/labAuthoring"
import {
  buildWorksheet,
  downloadWorksheetPdf,
  type PhysiologyLabMeta,
  type WorksheetBlock,
  type WorksheetFontScale,
  type WorksheetPaper,
  type WorksheetTexts,
} from "@/lib/worksheet"
import { cn } from "@/lib/utils"
import { tPdf } from '@/i18n'

/** The fixed base seed — previews and re-prints stay reproducible. */
const PREVIEW_SEED = 1337

/** One worksheet block rendered as simple HTML (the on-screen mirror of
 *  what the PDF renderer draws — same data, same order). */
function WorksheetPreviewBlock({ block }: { block: WorksheetBlock }) {
  switch (block.kind) {
    case "title":
      return (
        <div className="pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-black leading-tight tracking-tight text-ink">{block.text}</h3>
            {block.badge && (
              <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[0.625rem] font-black uppercase tracking-wide text-primary">
                {block.badge}
              </span>
            )}
          </div>
          {block.subtitle && <p className="pt-1 text-xs leading-relaxed text-ink-soft">{block.subtitle}</p>}
        </div>
      )
    case "meta":
      return (
        <div className="grid gap-1 pb-3 text-xs font-semibold text-ink-soft sm:grid-cols-2">
          {block.lines.map((line, i) => (
            <span key={`${line.label}-${i}`} className={i === 2 ? "sm:col-span-2" : undefined}>
              {line.label}: <span aria-hidden className="font-mono text-ink-faint">____________________</span>
            </span>
          ))}
        </div>
      )
    case "heading":
      return (
        <p className="border-b border-primary pt-3 pb-1 text-[0.6875rem] font-black uppercase tracking-wider text-ink-faint">
          {block.text}
        </p>
      )
    case "para":
      return <p className="pt-2 text-sm leading-relaxed text-ink">{block.text}</p>
    case "list":
      return (
        <ul className="m-0 list-disc pl-5 pt-1 text-sm leading-relaxed text-ink">
          {block.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      )
    case "step":
      return (
        <div className="pt-3">
          <p className="m-0 text-sm font-bold text-ink">
            {block.index}. {block.title}
          </p>
          {block.body && <p className="pt-1 text-sm leading-relaxed text-ink">{block.body}</p>}
          {block.given && (
            <p className="pt-1 text-xs italic text-ink-soft">
              {block.given.name}: {block.given.value}
              {block.given.unit ? ` ${block.given.unit}` : ""}
            </p>
          )}
          {block.blanks.length > 0 && (
            <div className="flex flex-col gap-1.5 pt-1.5 pl-3">
              {block.blanks.map((blank, i) => (
                <span key={i} className="font-mono text-sm text-ink">
                  {blank} <span aria-hidden className="inline-block w-40 border-b border-line-strong align-baseline" />
                </span>
              ))}
            </div>
          )}
        </div>
      )
    case "question":
      return (
        <div className="pt-3">
          <div className="flex items-start justify-between gap-3">
            <p className="m-0 text-sm font-bold text-ink">
              Q{block.index}. {block.stem}
            </p>
            <span className="shrink-0 rounded-full bg-bg-soft px-1.5 py-0.5 text-[0.5625rem] font-black tabular-nums text-ink-faint">
              {block.points} pts
            </span>
          </div>
          {block.answer != null ? (
            <div className="mt-1.5 rounded-lg border border-line bg-bg-soft px-3 py-2 text-sm leading-relaxed text-ink">
              {block.answer}
            </div>
          ) : (
            <div className="flex flex-col gap-2 pt-2 pl-1">
              {Array.from({ length: block.answerLines }, (_, i) => (
                <span key={i} aria-hidden className="block border-b border-line-strong" />
              ))}
            </div>
          )}
        </div>
      )
    case "total":
      return (
        <p className="m-0 pt-3 text-right text-sm font-black text-ink">
          {block.points} pts
        </p>
      )
    default:
      return null
  }
}

/** One small labeled toggle chip (the advanced options row). */
function SectionToggle({
  label,
  hint,
  checked,
  onChecked,
}: {
  label: string
  hint: string
  checked: boolean
  onChecked: (v: boolean) => void
}) {
  return (
    <label className="flex min-w-0 items-center gap-2 rounded-xl border border-line bg-surface-2/40 px-2.5 py-1.5">
      <Switch checked={checked} onCheckedChange={onChecked} aria-label={label} />
      <span className="min-w-0 truncate text-xs font-bold text-ink-soft" title={hint}>
        {label}
      </span>
    </label>
  )
}

/** One segmented button group (paper / font tier). */
function SegmentGroup<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  render,
}: {
  options: readonly T[]
  value: T
  onChange: (v: T) => void
  ariaLabel: string
  render: (v: T) => string
}) {
  return (
    <div
      className="flex items-center gap-1 rounded-xl border border-line bg-surface-2/70 p-1"
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          aria-pressed={value === opt}
          onClick={() => onChange(opt)}
          className={cn(
            "rounded-lg px-2.5 py-1 text-xs font-bold transition-colors",
            value === opt
              ? "bg-surface text-primary shadow-sm"
              : "text-ink-faint hover:text-ink",
          )}
        >
          {render(opt)}
        </button>
      ))}
    </div>
  )
}

/**
 * WorksheetDialog — the variant / density / count console with its live
 * preview and the PDF download. Controlled: the opener owns `open`.
 */
export function WorksheetDialog({
  lab,
  open,
  onOpenChange,
}: {
  /** the lab to print — an authored lab or any worksheet meta shape. */
  lab: AuthoredLab | PhysiologyLabMeta
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const [variant, setVariant] = useState<"student" | "instructor">("student")
  const [blanks, setBlanks] = useState(2)
  const [count, setCount] = useState(1)
  // ——— the advanced options (WS-ADV) ———
  const [paper, setPaper] = useState<WorksheetPaper>("a4")
  const [fontScale, setFontScale] = useState<WorksheetFontScale>("normal")
  const [shuffleQuestions, setShuffleQuestions] = useState(false)
  const [includeObjectives, setIncludeObjectives] = useState(true)
  const [includeBackground, setIncludeBackground] = useState(true)
  const [includeNameLine, setIncludeNameLine] = useState(true)
  // ——— WS-FIT: the preview zoom — the live pane scales like paper on the
  // desk instead of a fixed 100 % column (60–140 %), and the pane itself
  // auto-fits the remaining dialog height (min-h + flex, never fixed px) ———
  const [zoom, setZoom] = useState(100)
  const [busy, setBusy] = useState(false)

  /** the pre-translated label bundle the preview and the PDF share. */
  // PDF-T: the paper's labels read through tPdf — a non-Latin locale's
  // label the built-in fonts cannot draw swaps for English on the paper
  // (the preview mirrors the printed sheet)
  const texts = useMemo<WorksheetTexts>(
    () => ({
      worksheet: tPdf("physio.wsWorksheet"),
      course: tPdf("physio.wsCourse"),
      date: tPdf("physio.wsDate"),
      name: tPdf("physio.wsName"),
      objectives: tPdf("physio.wsObjectives"),
      background: tPdf("physio.wsBackground"),
      procedure: tPdf("physio.wsProcedure"),
      questions: tPdf("physio.wsQuestions"),
      answer: tPdf("physio.wsAnswer"),
      pointsShort: tPdf("physio.wsPointsShort"),
      variant: tPdf("physio.wsVariant"),
      keyLabel: tPdf("physio.wsKey"),
      given: tPdf("physio.wsGiven"),
      total: tPdf("physio.wsTotal"),
      pageOf: tPdf("physio.wsPageOf"),
      footer: tPdf("physio.wsFooter"),
    }),
    [],
  )

  /** the preview document — rebuilt from the live controls, same seed. */
  const preview = useMemo(
    () =>
      buildWorksheet(lab, {
        variant,
        seed: PREVIEW_SEED,
        blanks,
        texts,
        paper,
        fontScale,
        shuffleQuestions,
        includeObjectives,
        includeBackground,
        includeNameLine,
      }),
    [lab, variant, blanks, texts, paper, fontScale, shuffleQuestions, includeObjectives, includeBackground, includeNameLine],
  )

  const download = async () => {
    if (busy) return
    setBusy(true)
    try {
      await downloadWorksheetPdf(lab, {
        variant,
        seed: PREVIEW_SEED,
        blanks,
        count,
        texts,
        paper,
        fontScale,
        shuffleQuestions,
        includeObjectives,
        includeBackground,
        includeNameLine,
      })
      toast.success(count > 1 ? t("physio.wsDownloadedMulti", { count }) : t("physio.wsDownloaded"))
    } catch (err) {
      console.error("[anatolab] worksheet PDF export failed:", err)
      toast.error(t("physio.wsError"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* WS-FIT: the wide console — max-w-5xl → sm:max-w-6xl xl:max-w-7xl on
          large screens, a dynamic height that fits the viewport (min 70 %,
          max 92 %), and the same viewport-fitting flex column (the preview
          flexes into whatever height the viewport leaves — never a fixed
          320 px window, never a clipped bottom row). */}
      <DialogContent className="flex max-h-[92vh] min-h-[70vh] w-full max-w-5xl flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl xl:max-w-7xl">
        <DialogHeader className="shrink-0 border-b border-line px-6 pb-4 pt-5">
          <DialogTitle className="flex items-center gap-2">
            <FileText className="size-5 text-primary" aria-hidden />
            {t("physio.wsDialogTitle")}
          </DialogTitle>
          <DialogDescription>{t("physio.wsDialogSubtitle")}</DialogDescription>
        </DialogHeader>

        {/* ——— the controls stack: the print core row + the advanced row ——— */}
        <div className="shrink-0 border-b border-line px-6 py-3">
          {/* the print core — variant • blanks • copies */}
          <div className="grid items-start gap-4 sm:grid-cols-[auto_1fr_1fr]">
            <div
              className="flex min-w-0 flex-wrap items-center gap-1 rounded-xl border border-line bg-surface-2/70 p-1"
              role="group"
              aria-label={t("physio.wsVariantToggle")}
            >
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => setVariant("student")}
                    aria-pressed={variant === "student"}
                    className={
                      variant === "student"
                        ? "flex items-center gap-1.5 rounded-lg bg-surface px-3 py-1.5 text-xs font-bold text-primary shadow-sm"
                        : "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-ink-faint transition-colors hover:text-ink"
                    }
                  >
                    <GraduationCap className="size-3.5" aria-hidden />
                    {t("physio.wsStudent")}
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="font-bold">{t("physio.wsStudent")}</p>
                  <p className="text-[0.6875rem] leading-snug opacity-80">{t("physio.wsStudentHint")}</p>
                </TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => setVariant("instructor")}
                    aria-pressed={variant === "instructor"}
                    className={
                      variant === "instructor"
                        ? "flex items-center gap-1.5 rounded-lg bg-surface px-3 py-1.5 text-xs font-bold text-primary shadow-sm"
                        : "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-ink-faint transition-colors hover:text-ink"
                    }
                  >
                    <KeyRound className="size-3.5" aria-hidden />
                    {t("physio.wsInstructor")}
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="font-bold">{t("physio.wsInstructor")}</p>
                  <p className="text-[0.6875rem] leading-snug opacity-80">{t("physio.wsInstructorHint")}</p>
                </TooltipContent>
              </Tooltip>
            </div>

            <div className="min-w-0">
              <div className="flex items-center justify-between pb-1">
                <label htmlFor="ws-blanks" className="text-xs font-bold text-ink-soft">
                  {t("physio.wsBlanks")}
                </label>
                <span className="text-xs font-black tabular-nums text-primary">{blanks}</span>
              </div>
              <Slider
                id="ws-blanks"
                min={0}
                max={4}
                step={1}
                value={[blanks]}
                onValueChange={(v) => setBlanks(v[0] ?? 0)}
                aria-label={t("physio.wsBlanks")}
              />
              <p className="pt-0.5 text-[0.6875rem] text-ink-faint">{t("physio.wsBlanksHint")}</p>
            </div>

            <div className="min-w-0">
              <div className="flex items-center justify-between pb-1">
                <label htmlFor="ws-count" className="text-xs font-bold text-ink-soft">
                  {t("physio.wsCount")}
                </label>
                <span className="text-xs font-black tabular-nums text-primary">{count}</span>
              </div>
              <Slider
                id="ws-count"
                min={1}
                max={30}
                step={1}
                value={[count]}
                onValueChange={(v) => setCount(v[0] ?? 1)}
                aria-label={t("physio.wsCount")}
              />
              <p className="pt-0.5 text-[0.6875rem] text-ink-faint">{t("physio.wsCountHint")}</p>
            </div>
          </div>

          {/* the advanced row — paper • font tier • shuffling • sections */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1 text-[0.6875rem] font-black uppercase tracking-wider text-ink-faint">
              <Settings2 className="size-3.5" aria-hidden />
              {t("physio.wsAdvanced")}
            </span>
            <SegmentGroup
              options={["a4", "letter"] as const}
              value={paper}
              onChange={setPaper}
              ariaLabel={t("physio.wsPaper")}
              render={(v) => (v === "a4" ? t("physio.wsPaperA4") : t("physio.wsPaperLetter"))}
            />
            <SegmentGroup
              options={["compact", "normal", "large"] as const}
              value={fontScale}
              onChange={setFontScale}
              ariaLabel={t("physio.wsFontScale")}
              render={(v) =>
                v === "compact" ? t("physio.wsFontCompact") : v === "large" ? t("physio.wsFontLarge") : t("physio.wsFontNormal")
              }
            />
            <Tooltip>
              <TooltipTrigger asChild>
                <label className="flex items-center gap-2 rounded-xl border border-line bg-surface-2/40 px-2.5 py-1.5">
                  <Switch checked={shuffleQuestions} onCheckedChange={setShuffleQuestions} aria-label={t("physio.wsShuffle")} />
                  <span className="text-xs font-bold text-ink-soft">{t("physio.wsShuffle")}</span>
                </label>
              </TooltipTrigger>
              <TooltipContent>
                <p className="font-bold">{t("physio.wsShuffle")}</p>
                <p className="text-[0.6875rem] leading-snug opacity-80">{t("physio.wsShuffleHint")}</p>
              </TooltipContent>
            </Tooltip>
            <SectionToggle
              label={t("physio.wsIncludeObjectives")}
              hint={t("physio.wsIncludeObjectivesHint")}
              checked={includeObjectives}
              onChecked={setIncludeObjectives}
            />
            <SectionToggle
              label={t("physio.wsIncludeBackground")}
              hint={t("physio.wsIncludeBackgroundHint")}
              checked={includeBackground}
              onChecked={setIncludeBackground}
            />
            <SectionToggle
              label={t("physio.wsIncludeHeader")}
              hint={t("physio.wsIncludeHeaderHint")}
              checked={includeNameLine}
              onChecked={setIncludeNameLine}
            />
          </div>
        </div>

        {/* ——— the live preview — flexes into the remaining dialog height ——— */}
        <div className="flex min-h-0 flex-1 flex-col px-6 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5">
            <p className="flex items-center gap-1.5 text-[0.6875rem] font-black uppercase tracking-wider text-ink-faint">
              <Printer className="size-3.5" aria-hidden />
              {t("physio.wsPreview")}
            </p>
            <div className="flex items-center gap-2">
              {/* WS-FIT: the preview zoom — the paper scales on screen */}
              <div className="flex items-center gap-1 rounded-xl border border-line bg-surface-2/70 p-1" role="group" aria-label={t("physio.wsZoom")}>
                <button
                  type="button"
                  aria-label={t("physio.wsZoomOut")}
                  disabled={zoom <= 60}
                  onClick={() => setZoom((z) => Math.max(60, z - 10))}
                  className="rounded-lg px-1.5 py-0.5 text-xs font-bold text-ink-soft hover:text-primary disabled:opacity-40"
                >
                  −
                </button>
                <span className="w-10 text-center text-[0.6875rem] font-black tabular-nums text-primary">{zoom}%</span>
                <button
                  type="button"
                  aria-label={t("physio.wsZoomIn")}
                  disabled={zoom >= 140}
                  onClick={() => setZoom((z) => Math.min(140, z + 10))}
                  className="rounded-lg px-1.5 py-0.5 text-xs font-bold text-ink-soft hover:text-primary disabled:opacity-40"
                >
                  +
                </button>
              </div>
              {/* the spec line — what the PDF will physically be */}
              <p className="m-0 text-[0.6875rem] font-semibold text-ink-faint" data-testid="ws-spec-line">
                {t(count === 1 ? "physio.wsSpecOne" : "physio.wsSpecLine", {
                  paper: paper === "a4" ? "A4" : "Letter",
                  font:
                    fontScale === "compact"
                      ? t("physio.wsFontCompact")
                      : fontScale === "large"
                        ? t("physio.wsFontLarge")
                        : t("physio.wsFontNormal"),
                  count,
                })}
              </p>
            </div>
          </div>
          {/* SCROLL-FRAME: the rounded pane owns the frame; the direct
              child owns the scroll — the scrollbar lane stays inside the
              frame's padding and never crashes the corner arcs */}
          <div
            className="al-scroll-frame min-h-0 flex-1 rounded-2xl border border-line bg-surface p-4 shadow-inner"
            data-testid="ws-preview-pane"
          >
          <div className="al-scroll-soft min-h-0 h-full overflow-y-auto">
            {/* WS-FIT: the zoomed paper column — centered, capped at a
                readable measure so 140 % never splits the pane */}
            <div
              className="mx-auto transition-[width] duration-200"
              style={{ width: `${zoom}%` }}
              data-testid="ws-preview-paper"
            >
              {preview.blocks.map((block, i) => (
                <WorksheetPreviewBlock key={i} block={block} />
              ))}
            </div>
          </div>
          </div>
        </div>

        {/* ——— the download row — jsPDF loads lazily; failures toast ——— */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line px-6 py-3">
          <span className="mr-auto max-w-sm text-[0.6875rem] text-ink-faint">{t("physio.wsNote")}</span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" onClick={() => window.print()}>
                <Printer className="size-4" aria-hidden />
                {t("common.print")}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p className="font-bold">{t("common.print")}</p>
              <p className="text-[0.6875rem] leading-snug opacity-80">{t("physio.wsPrintHint")}</p>
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button onClick={() => void download()} disabled={busy}>
                <Download className="size-4" aria-hidden />
                {busy ? t("common.loading") : t("physio.wsDownload")}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p className="font-bold">{t("physio.wsDownload")}</p>
              <p className="text-[0.6875rem] leading-snug opacity-80">{t("physio.wsDownloadHint")}</p>
            </TooltipContent>
          </Tooltip>
        </div>
      </DialogContent>
    </Dialog>
  )
}
