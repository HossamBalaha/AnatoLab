import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Circle,
  FileDown,
  Lock,
  Printer,
  Square,
  Trash2,
  XCircle,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tip } from "@/components/ui/tooltip"
import { SkeletonCard } from "@/components/common/skeleton/SkeletonLoader"
import { useProgressStore } from "@/stores/progress"
import { downloadPrintExamPdf, gradeSheet, type PrintSheet } from "@/lib/printExam"
import { swalConfirm } from "@/lib/swal"
import { toast } from "sonner"
import { cn } from "@/lib/utils"

/**
 * PrintSheetsPanel — PRINT-EXAM's home on the studio page: the stored
 * printed exam sheets ("solve on the PDF, revise it later"). One row per
 * stored sheet; opening one enters the grading flow:
 *
 *   todo → (start grading) → grading: tap the letter the student circled
 *   on the paper, per question — the running verdict previews live —
 *   → "Complete grading" scores the sheet, records the exam into the
 *   history (identical to a digital exam row) and LOCKS it: a done sheet
 *   is non-editable, its picks frozen with the marks shown — but the
 *   full question list stays readable forever, however many times the
 *   sheet was graded or re-opened (PRINT-KEEP: details never collapse).
 *
 * Every stored sheet can re-download its exact PDF (the questions ride the
 * sheet), be removed (themed confirm), and the advanced options add
 * PRINT-MANAGE: per-row delete on the collapsed row, select-to-delete in
 * bulk (checkboxes + select all), and Clear all.
 */
const LETTERS = "ABCDEFGH".split("")

export function PrintSheetsPanel() {
  const { t } = useTranslation()
  const sheets = useProgressStore((s) => s.printSheets)
  const updatePrintSheet = useProgressStore((s) => s.updatePrintSheet)
  const completePrintSheet = useProgressStore((s) => s.completePrintSheet)
  const removePrintSheet = useProgressStore((s) => s.removePrintSheet)
  const removePrintSheets = useProgressStore((s) => s.removePrintSheets)
  const clearPrintSheets = useProgressStore((s) => s.clearPrintSheets)
  // which sheet's row is expanded (the grading board)
  const [openId, setOpenId] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  // PRINT-MANAGE: bulk selection state — select mode shows a checkbox per
  // row; the selection drives the bulk delete bar below the title
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<string[]>([])

  // the letters of one expanded sheet's local pick state — the sheet's own
  // `answers` object stays the source of truth (persisted per pick)
  const expanded = sheets.find((s) => s.id === openId) ?? null

  const toggleSelected = (id: string) => {
    setSelected((sel) => (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]))
  }
  const allSelected = sheets.length > 0 && selected.length === sheets.length
  const toggleSelectAll = () => {
    setSelected(allSelected ? [] : sheets.map((s) => s.id))
  }

  /** tap one question's letter (or clear with the same tap). */
  const pick = (sheet: PrintSheet, qIndex: number, letter: number) => {
    if (sheet.state === "done") return
    const next = { ...sheet.answers }
    if (next[qIndex] === letter) delete next[qIndex]
    else next[qIndex] = letter
    updatePrintSheet(sheet.id, { answers: next, state: sheet.state === "todo" ? "grading" : sheet.state })
  }

  /** complete the grading — score, history row, locked. */
  const complete = (sheet: PrintSheet) => {
    const verdict = gradeSheet(sheet)
    completePrintSheet(sheet.id, verdict)
    toast.success(t("print.gradedToast", { pct: verdict.pct }))
  }

  /** re-download the sheet's exact paper. */
  const reDownload = async (sheet: PrintSheet) => {
    if (busy != null) return
    setBusy(sheet.id)
    try {
      await downloadPrintExamPdf(
        sheet.questions,
        {
          name: sheet.name,
          paper: "a4",
          includeHeader: true,
          shuffleQuestions: false,
          shuffleOptions: false,
        },
        {
          exam: t("print.exam"),
          course: t("print.course"),
          date: t("print.date"),
          name: t("print.name"),
          instructions: t("print.instructions"),
          pointsLine: t("print.pointsLine"),
          pageOf: t("print.pageOf"),
          footer: t("print.footer"),
          untitled: t("print.untitled"),
        },
        sheet.minutes,
        1,
      )
      toast.success(t("print.reDownloaded"))
    } catch (err) {
      console.error("[anatolab] sheet re-download failed:", err)
      toast.error(t("print.error"))
    } finally {
      setBusy(null)
    }
  }

  /** remove one sheet (themed confirm). */
  const remove = async (sheet: PrintSheet) => {
    const ok = await swalConfirm(
      t("print.deleteTitle"),
      t("print.deleteText", { name: sheet.name }),
      t("print.deleteConfirm"),
    )
    if (ok) {
      removePrintSheet(sheet.id)
      setOpenId((id) => (id === sheet.id ? null : id))
      setSelected((sel) => sel.filter((x) => x !== sheet.id))
    }
  }

  /** PRINT-MANAGE: delete every selected sheet (themed confirm). */
  const removeSelected = async () => {
    if (selected.length === 0) return
    const ok = await swalConfirm(
      t("print.deleteSelectedTitle", { count: selected.length }),
      t("print.deleteSelectedText"),
      t("print.deleteSelected"),
    )
    if (ok) {
      removePrintSheets(selected)
      setOpenId((id) => (id != null && selected.includes(id) ? null : id))
      setSelected([])
    }
  }

  /** PRINT-MANAGE: wipe the whole collection (themed confirm). */
  const clearAll = async () => {
    const ok = await swalConfirm(
      t("print.clearAllTitle"),
      t("print.clearAllText"),
      t("print.clearAll"),
    )
    if (ok) {
      clearPrintSheets()
      setSelected([])
      setOpenId(null)
    }
  }

  // the live verdict preview of the expanded grading board
  const preview = useMemo(() => (expanded ? gradeSheet(expanded) : null), [expanded])
  const answeredCount = expanded ? Object.keys(expanded.answers).length : 0

  return (
    <Card data-testid="print-sheets-panel">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-1.5 text-base">
          <Printer className="size-4 text-primary" aria-hidden />
          {t("print.panelTitle")}
          {sheets.length > 0 && (
            <Badge variant="outline" className="ml-1 font-mono">
              {sheets.length}
            </Badge>
          )}
          {/* PRINT-MANAGE: the advanced options live on the title row — the
              select-to-delete mode + Clear all (only with sheets stored). */}
          {sheets.length > 0 && (
            <span className="ml-auto flex flex-wrap items-center gap-1.5">
              <Tip label={t("print.selectMode")} hint={t("print.selectModeHint")}>
                <Button
                  size="sm"
                  variant={selectMode ? "default" : "outline"}
                  aria-pressed={selectMode}
                  onClick={() => {
                    setSelectMode((m) => !m)
                    if (selectMode) setSelected([])
                  }}
                  data-testid="print-select-mode"
                >
                  <CheckSquare className="size-3.5" aria-hidden />
                  {t("print.selectMode")}
                </Button>
              </Tip>
              <Tip label={t("print.clearAll")} hint={t("print.clearAllHint")}>
                <Button size="sm" variant="ghost" onClick={() => void clearAll()} data-testid="print-clear-all">
                  <Trash2 className="size-3.5" aria-hidden />
                  {t("print.clearAll")}
                </Button>
              </Tip>
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        {/* the empty state — the flow explained in three steps */}
        {sheets.length === 0 ? (
          <div className="grid gap-2 rounded-2xl border border-dashed border-line bg-surface-2/40 p-4">
            <p className="m-0 text-sm font-semibold text-ink-soft">{t("print.emptyTitle")}</p>
            <ol className="m-0 grid list-decimal gap-1 pl-5 text-xs leading-relaxed text-ink-faint">
              <li>{t("print.emptyStep1")}</li>
              <li>{t("print.emptyStep2")}</li>
              <li>{t("print.emptyStep3")}</li>
            </ol>
          </div>
        ) : (
          <div className="grid gap-2">
            {/* the bulk bar — select all / the live selection count / the
                guarded bulk delete (select mode only) */}
            {selectMode && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface-2/40 px-3 py-2" data-testid="print-bulk-bar">
                <Button size="sm" variant="outline" onClick={toggleSelectAll}>
                  {allSelected ? (
                    <CheckSquare className="size-3.5" aria-hidden />
                  ) : (
                    <Square className="size-3.5" aria-hidden />
                  )}
                  {allSelected ? t("print.selectNone") : t("print.selectAll")}
                </Button>
                <span className="text-xs font-bold text-ink-soft tabular-nums">
                  {t("print.selected", { count: selected.length })}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto text-danger"
                  disabled={selected.length === 0}
                  onClick={() => void removeSelected()}
                  data-testid="print-delete-selected"
                >
                  <Trash2 className="size-3.5" aria-hidden />
                  {t("print.deleteSelected")}
                </Button>
              </div>
            )}
            {sheets.map((sheet) => {
              const open = sheet.id === openId
              const checked = selected.includes(sheet.id)
              return (
                <div key={sheet.id} className="rounded-2xl border border-line bg-surface">
                  {/* the row header — select mode adds the checkbox and
                      collapses the grading board so the list reads clean */}
                  <div
                    className={cn(
                      "flex w-full items-center gap-2 rounded-2xl px-3 py-2.5 text-left",
                      selectMode && "bg-surface-2/30",
                    )}
                  >
                    {selectMode && (
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        aria-label={sheet.name}
                        onClick={() => toggleSelected(sheet.id)}
                        className="grid size-8 shrink-0 place-items-center rounded-lg border text-primary transition-colors"
                        data-testid={`print-check-${sheet.id}`}
                      >
                        {checked ? (
                          <CheckSquare className="size-4" aria-hidden />
                        ) : (
                          <Square className="size-4 text-ink-faint" aria-hidden />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      aria-expanded={open}
                      onClick={() => !selectMode && setOpenId(open ? null : sheet.id)}
                      data-testid={`print-sheet-${sheet.id}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-ink">{sheet.name}</span>
                        <span className="block text-[0.6875rem] text-ink-faint">
                          {new Date(sheet.createdAt).toLocaleDateString()} ·{" "}
                          {t("print.questionCount", { count: sheet.questions.length })} ·{" "}
                          {sheet.minutes} {t("print.min")}
                        </span>
                      </span>
                      {sheet.state === "done" && sheet.score ? (
                        <Badge variant="default" className="shrink-0 tabular-nums">
                          {sheet.score.pct}%
                        </Badge>
                      ) : sheet.state === "grading" ? (
                        <Badge variant="amber" className="shrink-0">
                          {t("print.stateGrading")}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="shrink-0">
                          {t("print.stateTodo")}
                        </Badge>
                      )}
                      {!selectMode &&
                        (open ? (
                          <ChevronUp className="size-4 shrink-0 text-ink-faint" aria-hidden />
                        ) : (
                          <ChevronDown className="size-4 shrink-0 text-ink-faint" aria-hidden />
                        ))}
                    </button>
                    {/* PRINT-MANAGE: the per-row delete rides the collapsed
                        row itself — no need to expand to remove a sheet. */}
                    <Tip label={t("print.delete")} hint={t("print.deleteHint")}>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="shrink-0"
                        aria-label={t("print.delete")}
                        onClick={() => void remove(sheet)}
                        data-testid={`print-row-delete-${sheet.id}`}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </Button>
                    </Tip>
                  </div>

                  {/* the grading board (expanded) */}
                  {open && !selectMode && (
                    <div className="grid gap-3 border-t border-line px-3 py-3">
                      {sheet.state === "done" && sheet.score ? (
                        <>
                          {/* the locked verdict */}
                          <p className="m-0 flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
                            <Lock className="size-4 text-primary" aria-hidden />
                            {t("print.doneLine", {
                              correct: sheet.score.correct,
                              total: sheet.score.total,
                              pct: sheet.score.pct,
                            })}
                            <span className="text-xs font-semibold text-ink-faint">
                              {new Date(sheet.score.at).toLocaleDateString()}
                            </span>
                          </p>
                          {/* the frozen questions with marks — non-editable,
                              and PRINT-KEEP: they stay fully listed no
                              matter how often the sheet was graded */}
                          <ol className="m-0 grid list-decimal gap-1.5 pl-5">
                            {sheet.questions.map((q, i) => {
                              const pick = sheet.answers[i]
                              const correct = pick != null && pick === q.answer
                              return (
                                <li key={i} className="grid gap-1 text-xs">
                                  <span className="m-0 flex items-start gap-1.5 font-semibold text-ink">
                                    {correct ? (
                                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                                    ) : (
                                      <XCircle className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
                                    )}
                                    <span className="min-w-0">
                                      {q.stem}
                                      <span className="ml-1 text-ink-faint">
                                        — {t("print.youPicked", { letter: pick != null ? LETTERS[pick] : "—" })}
                                        {correct ? "" : ` · ${t("print.answerWas", { letter: LETTERS[q.answer] })}`}
                                      </span>
                                    </span>
                                  </span>
                                </li>
                              )
                            })}
                          </ol>
                        </>
                      ) : (
                        <>
                          {/* the grading board — tap the circled letter per question */}
                          <p className="m-0 text-xs leading-relaxed text-ink-soft">{t("print.gradeHow")}</p>
                          <ol className="m-0 grid list-decimal gap-2 pl-5">
                            {sheet.questions.map((q, i) => {
                              const picked = sheet.answers[i]
                              return (
                                <li key={i} className="grid gap-1">
                                  <span className="m-0 text-xs font-semibold text-ink">{q.stem}</span>
                                  <span className="flex flex-wrap gap-1">
                                    {q.options.map((_, oi) => (
                                      <button
                                        key={oi}
                                        type="button"
                                        aria-pressed={picked === oi}
                                        aria-label={t("print.pickLetter", { n: i + 1, letter: LETTERS[oi] })}
                                        className={cn(
                                          "grid size-8 place-items-center rounded-full border text-xs font-black transition-colors",
                                          picked === oi
                                            ? "border-primary bg-primary-soft text-primary"
                                            : "border-line text-ink-faint hover:border-primary hover:text-primary",
                                        )}
                                        onClick={() => pick(sheet, i, oi)}
                                      >
                                        {LETTERS[oi]}
                                      </button>
                                    ))}
                                    {/* the unanswered chip */}
                                    <span className="flex items-center gap-1 pl-1 text-[0.6875rem] text-ink-faint">
                                      {picked == null ? (
                                        <>
                                          <Circle className="size-3" aria-hidden />
                                          {t("print.unanswered")}
                                        </>
                                      ) : null}
                                    </span>
                                  </span>
                                </li>
                              )
                            })}
                          </ol>
                          {/* the live verdict + the completion */}
                          {preview && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2/40 px-3 py-2">
                              <span className="text-xs font-bold text-ink-soft">
                                {t("print.gradingPreview", {
                                  answered: answeredCount,
                                  total: sheet.questions.length,
                                  correct: preview.correct,
                                })}
                              </span>
                              <Tip label={t("print.complete")} hint={t("print.completeHint")}>
                                <Button size="sm" onClick={() => complete(sheet)} data-testid="print-complete-button">
                                  <CheckCircle2 className="size-3.5" aria-hidden />
                                  {t("print.complete")}
                                </Button>
                              </Tip>
                            </div>
                          )}
                        </>
                      )}

                      {/* the row's tools — re-download + remove */}
                      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-2">
                        <Tip label={t("print.reDownload")} hint={t("print.reDownloadHint")}>
                          <Button variant="outline" size="sm" disabled={busy === sheet.id} onClick={() => void reDownload(sheet)}>
                            <FileDown className="size-3.5" aria-hidden />
                            {busy === sheet.id ? t("common.loading") : t("print.reDownload")}
                          </Button>
                        </Tip>
                        <Tip label={t("print.delete")} hint={t("print.deleteHint")}>
                          <Button variant="ghost" size="sm" onClick={() => void remove(sheet)}>
                            <Trash2 className="size-3.5" aria-hidden />
                            {t("print.delete")}
                          </Button>
                        </Tip>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/** Re-exported skeleton used by the hub while the panel hydrates. */
export function PrintSheetsSkeleton() {
  return <SkeletonCard rows={3} />
}
