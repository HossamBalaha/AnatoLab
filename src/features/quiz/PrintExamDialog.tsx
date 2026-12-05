import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { FileDown, Loader2, Printer, Store } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { SystemId } from "@/lib/utils"
import { useProgressStore } from "@/stores/progress"
import {
  applyOptionShuffle,
  applyQuestionShuffle,
  buildPrintExamQuestions,
  downloadPrintExamPdf,
  type PrintExamQuestion,
  type PrintSheet,
} from "@/lib/printExam"
import { cn } from "@/lib/utils"
import { tPdf } from '@/i18n'

/**
 * PrintExamDialog — PRINT-EXAM: the quiz center's paper bridge. Opened from
 * the Quiz Studio's exam tab ("Print this exam"), it builds the custom
 * blueprint's MCQs into a print-ready PDF the student solves on paper —
 * and (the flow the request centers on) OFFERS to store the Q/A sheet:
 *
 *   "when the user is planning to print a quiz of custom exam for example,
 *    they are asking if you want to store them for later answer check and
 *    if yes, find a way to store the q/a sheet for the user; he can also
 *    grade them and complete the grading (non editable if done); and the
 *    grade is added to his history"
 *
 * So: the store toggle defaults ON; the stored sheet carries the exact
 * printed questions (post-shuffle, so the grading letters match the paper),
 * and lands in the Quiz hub's Printed-exams panel where grading + the
 * locked completion + the history entry happen.
 */
export function PrintExamDialog({
  open,
  onOpenChange,
  systems,
  perSystem,
  minutes,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** the custom blueprint's selected systems (the same studio settings) */
  systems: SystemId[]
  /** MCQs per system (the studio's perSystem) */
  perSystem: number
  /** the printed duration header */
  minutes: number
}) {
  const { t } = useTranslation()
  const addPrintSheet = useProgressStore((s) => s.addPrintSheet)

  // ——— the options ———
  const [name, setName] = useState("")
  const [paper, setPaper] = useState<"a4" | "letter">("a4")
  const [copies, setCopies] = useState(1)
  const [includeHeader, setIncludeHeader] = useState(true)
  const [shuffleQuestions, setShuffleQuestions] = useState(false)
  const [shuffleOptions, setShuffleOptions] = useState(false)
  const [storeSheet, setStoreSheet] = useState(true)
  // the build/download state
  const [busy, setBusy] = useState(false)

  // PDF-T: the paper's labels read through tPdf — a non-Latin locale's
  // label the built-in fonts cannot draw swaps for English on the paper
  const texts = useMemo(
    () => ({
      exam: tPdf("print.exam"),
      course: tPdf("print.course"),
      date: tPdf("print.date"),
      name: tPdf("print.name"),
      instructions: tPdf("print.instructions"),
      pointsLine: tPdf("print.pointsLine"),
      pageOf: tPdf("print.pageOf"),
      footer: tPdf("print.footer"),
      untitled: tPdf("print.untitled"),
    }),
    [],
  )

  /** Build + download + (when asked) store the sheet. */
  const download = async () => {
    if (busy) return
    setBusy(true)
    try {
      // 1. draw the questions from the blueprint's systems
      const built = await buildPrintExamQuestions(systems, perSystem)
      if (built.length === 0) {
        toast.error(t("print.buildEmpty"))
        return
      }
      // 2. the paper's exact copy (the shuffles the print rides) — the
      //    stored sheet carries THIS order so later grading matches the paper
      let paperQuestions: PrintExamQuestion[] = built
      const baseSeed = Math.abs(built.length * 7919 + 13) % 4294967296 || 13
      if (shuffleOptions) paperQuestions = applyOptionShuffle(paperQuestions, baseSeed)
      if (shuffleQuestions) paperQuestions = applyQuestionShuffle(paperQuestions, baseSeed)

      // 3. the PDF (all copies; copy 1's order is the stored sheet's)
      const sheetName = name.trim() || t("print.defaultName")
      await downloadPrintExamPdf(
        paperQuestions,
        { name: sheetName, paper, includeHeader, shuffleQuestions, shuffleOptions },
        texts,
        minutes,
        copies,
      )
      toast.success(t("print.downloaded", { count: built.length }))

      // 4. store the sheet for later answer check + grading (the flow the
      //    request centers on) — only once, for the first printed copy
      if (storeSheet) {
        const sheet: PrintSheet = {
          id: `ws-${Date.now().toString(36)}`,
          name: sheetName,
          createdAt: new Date().toISOString(),
          systems,
          minutes,
          questions: paperQuestions,
          answers: {},
          state: "todo",
        }
        addPrintSheet(sheet)
        toast.success(t("print.storedToast"))
      }
    } catch (err) {
      console.error("[anatolab] printed exam export failed:", err)
      toast.error(t("print.error"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Printer className="size-5 text-primary" aria-hidden />
            {t("print.dialogTitle")}
          </DialogTitle>
          <DialogDescription>{t("print.dialogSubtitle")}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          {/* the sheet name */}
          <div className="grid gap-1.5">
            <label htmlFor="al-print-name" className="text-xs font-bold text-ink-soft">
              {t("print.nameLabel")}
            </label>
            <Input
              id="al-print-name"
              value={name}
              placeholder={t("print.namePlaceholder")}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
            />
          </div>

          {/* paper • copies */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1" role="group" aria-label={t("print.paper")}>
              <span className="pr-1 text-xs font-bold text-ink-soft">{t("print.paper")}</span>
              {(["a4", "letter"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={paper === p}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-xs font-bold transition-colors",
                    paper === p ? "bg-primary-soft text-primary" : "text-ink-faint hover:text-ink",
                  )}
                  onClick={() => setPaper(p)}
                >
                  {p === "a4" ? "A4" : t("print.letter")}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1" role="group" aria-label={t("print.copies")}>
              <span className="pr-1 text-xs font-bold text-ink-soft">{t("print.copies")}</span>
              {[1, 2, 5, 10].map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={copies === c}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums transition-colors",
                    copies === c ? "bg-primary-soft text-primary" : "text-ink-faint hover:text-ink",
                  )}
                  onClick={() => setCopies(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {/* the paper options */}
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                [t("print.shuffleQuestions"), t("print.shuffleQuestionsHint"), shuffleQuestions, setShuffleQuestions],
                [t("print.shuffleOptions"), t("print.shuffleOptionsHint"), shuffleOptions, setShuffleOptions],
                [t("print.includeHeader"), t("print.includeHeaderHint"), includeHeader, setIncludeHeader],
              ] as Array<[string, string, boolean, (v: boolean) => void]>
            ).map(([label, hint, value, setVal]) => (
              <label key={label} className="flex items-center gap-2 rounded-xl border border-line bg-surface-2/40 px-2.5 py-1.5" title={hint}>
                <Switch checked={value} onCheckedChange={setVal} aria-label={label} />
                <span className="min-w-0 truncate text-xs font-bold text-ink-soft">{label}</span>
              </label>
            ))}

            {/* THE question of the flow: store the Q/A sheet for later grading? */}
            <label
              className={cn(
                "flex items-center gap-2 rounded-xl border px-2.5 py-2 sm:col-span-2",
                storeSheet ? "border-primary/40 bg-primary-soft/30" : "border-line bg-surface-2/40",
              )}
              data-testid="print-store-toggle"
            >
              <Switch checked={storeSheet} onCheckedChange={setStoreSheet} aria-label={t("print.storeLabel")} />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-bold text-ink">
                  <Store className="size-4 text-primary" aria-hidden />
                  {t("print.storeLabel")}
                </span>
                <span className="block text-xs leading-snug text-ink-soft">{t("print.storeHint")}</span>
              </span>
            </label>
          </div>

          <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t("print.flowNote")}</p>

          <div className="flex items-center justify-end gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button onClick={() => void download()} disabled={busy}>
                  {busy ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <FileDown className="size-4" aria-hidden />
                  )}
                  {busy ? t("common.loading") : t("print.download")}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p className="font-bold">{t("print.download")}</p>
                <p className="text-[0.6875rem] leading-snug opacity-80">{t("print.downloadHint")}</p>
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
