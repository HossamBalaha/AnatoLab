import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  BookOpen, CheckCircle2, ClipboardList, Download, GraduationCap, Trash2, Users,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { SkeletonBlock, SkeletonCard } from "@/components/common/skeleton/SkeletonLoader"
import { downloadTextFile } from "@/lib/srsExport"
import { clearLedgerAsync, exportLedgerCsv, listLedger, subscribeLedger, type LedgerRow } from "@/lib/ledger"
import { caseScores, classSummary, seatScores } from "@/lib/peerAnalytics"
import { cn } from "@/lib/utils"

/**
 * LedgerPanel — the shared grade book (Task 6, LEDGER-02): the whole class's
 * graded picks read straight from the OPFS ledger, the peer-comparison
 * analytics on top of them, and the export/clear tools.
 *
 * LEDGER-AUTH-REMOVED: the old username/password instructor gate is gone —
 * the ledger never leaves the device (OPFS + local broadcast), so the
 * device-local "authentication" guarded nothing real; the export/clear
 * tools now ride the card directly (the destructive clear keeps the app's
 * two-step confirm idiom — armed label + 3 s timeout — with a toast).
 *
 * Self-contained by design — no props: the panel loads the ledger itself and
 * re-renders on every change, whether the mutation came from this tab or
 * from another tab through the "anatolab-ledger-sync" channel.
 */

/** One summary stat tile — icon, label, value. */
function StatTile({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="grid gap-1 rounded-2xl border border-line bg-surface-2/50 px-3 py-2.5">
      <span className="flex items-center gap-1.5 text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
        {icon}
        {label}
      </span>
      <span className="text-lg font-black tabular-nums text-ink">{value}</span>
    </div>
  )
}

export function LedgerPanel({ readOnly = false }: { readOnly?: boolean } = {}) {
  const { t } = useTranslation()
  // null = the async ledger is still loading; [] = loaded and empty
  const [rows, setRows] = useState<LedgerRow[] | null>(null)
  // the two-step clear confirmation (armed label + 3 s timeout, like Settings → Data)
  const [confirmClear, setConfirmClear] = useState(false)
  const confirmTimer = useRef<number | null>(null)

  // load once + stay live: local mutations AND other tabs both re-push rows
  useEffect(() => {
    let alive = true
    void listLedger()
      .then((initial) => {
        if (alive) setRows(initial)
      })
      .catch(() => {
        if (alive) setRows([])
      })
    const unsubscribe = subscribeLedger((next) => {
      if (alive) setRows(next)
    })
    return () => {
      alive = false
      unsubscribe()
      if (confirmTimer.current != null) window.clearTimeout(confirmTimer.current)
    }
  }, [])

  // the analytics — derived from whatever rows snapshot is live
  const summary = useMemo(() => classSummary(rows ?? []), [rows])
  const seats = useMemo(() => seatScores(rows ?? []), [rows])
  const cases = useMemo(() => caseScores(rows ?? []), [rows])

  /** Instructor: export the ledger as a CSV download (the legacy format). */
  const exportCsv = async () => {
    try {
      const current = await listLedger()
      if (current.length === 0) {
        toast.info(t("ledger.exportEmpty"))
        return
      }
      const stamp = new Date().toISOString().slice(0, 10)
      downloadTextFile(`anatolab-class-ledger-${stamp}.csv`, exportLedgerCsv(current))
      toast.success(t("ledger.exported", { count: current.length }))
    } catch {
      toast.error(t("ledger.exportFailed"))
    }
  }

  /** Clear the whole ledger — the app's two-step destructive confirm (armed
   *  state + 3 s timeout) with a toast, never window.confirm. */
  const clearAll = async () => {
    if (!confirmClear) {
      setConfirmClear(true)
      confirmTimer.current = window.setTimeout(() => setConfirmClear(false), 3000)
      return
    }
    if (confirmTimer.current != null) window.clearTimeout(confirmTimer.current)
    setConfirmClear(false)
    try {
      await clearLedgerAsync()
      toast.success(t("ledger.cleared"))
    } catch {
      toast.error(t("ledger.clearFailed"))
    }
  }

  // ——— the loading region: the app's skeleton atoms, announced as busy ———
  if (rows == null) {
    return (
      <Card data-testid="ledger-panel-loading">
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5 text-base">
            <GraduationCap className="size-4 text-primary" aria-hidden />
            {t("ledger.title")}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {/* reserved stat tiles + the two table shapes, all shimmer */}
          <div role="status" aria-busy="true" aria-label={t("ledger.loading")} className="grid gap-3">
            <div className="grid gap-2 sm:grid-cols-3">
              <SkeletonBlock className="h-[4.25rem] rounded-2xl" />
              <SkeletonBlock className="h-[4.25rem] rounded-2xl" delay={90} />
              <SkeletonBlock className="h-[4.25rem] rounded-2xl" delay={180} />
            </div>
            <SkeletonCard rows={6} />
            <SkeletonCard rows={4} />
          </div>
        </CardContent>
      </Card>
    )
  }

  // ——— the grade book ———————————————————————————————————————————————
  return (
    <Card data-testid="ledger-panel">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-1.5 text-base">
          <GraduationCap className="size-4 text-primary" aria-hidden />
          {t("ledger.title")}
        </CardTitle>
        <Badge variant="outline">{t("ledger.storageBadge")}</Badge>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className="text-xs leading-relaxed text-ink-soft">{t("ledger.desc")}</p>

        {/* ——— the class summary — the three honest numbers ——— */}
        <div className="grid gap-2 sm:grid-cols-3">
          <StatTile icon={<Users className="size-3.5" aria-hidden />} label={t("ledger.summarySeats")} value={String(summary.seats)} />
          <StatTile icon={<ClipboardList className="size-3.5" aria-hidden />} label={t("ledger.summaryAnswered")} value={String(summary.answered)} />
          <StatTile icon={<CheckCircle2 className="size-3.5" aria-hidden />} label={t("ledger.summaryAccuracy")} value={`${Math.round(summary.accuracy * 100)}%`} />
        </div>

        {seats.length > 0 ? (
          <>
            {/* ——— the per-seat comparison — everyone sees this ——— */}
            <section className="grid gap-1.5">
              <p className="m-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
                <Users className="size-3.5" aria-hidden />
                {t("ledger.seatTitle")}
              </p>
              <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t("ledger.seatDesc")}</p>
              <div className="al-scroll-frame rounded-xl border border-line-soft p-0.5">
              <div className="al-scroll-soft max-h-64 overflow-y-auto">
                <table className="m-0 w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-surface-2/90 backdrop-blur-sm">
                    <tr>
                      <th className="px-2.5 py-1.5 font-black uppercase tracking-wider text-ink-faint">{t("ledger.colSeat")}</th>
                      <th className="px-2.5 py-1.5 text-right font-black uppercase tracking-wider text-ink-faint">{t("ledger.colAnswered")}</th>
                      <th className="px-2.5 py-1.5 text-right font-black uppercase tracking-wider text-ink-faint">{t("ledger.colCorrect")}</th>
                      <th className="px-2.5 py-1.5 text-right font-black uppercase tracking-wider text-ink-faint">{t("ledger.colAccuracy")}</th>
                      <th className="px-2.5 py-1.5 font-black uppercase tracking-wider text-ink-faint">{t("ledger.colPercentile")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {seats.map((s) => (
                      <tr key={s.seat} className="border-t border-line-soft/60">
                        <td className="max-w-[9rem] truncate px-2.5 py-1.5 font-semibold text-ink">{s.seat}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-ink-soft">{s.answered}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-ink-soft">{s.correct}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono font-black tabular-nums text-primary">
                          {Math.round(s.accuracy * 100)}%
                        </td>
                        <td className="px-2.5 py-1.5">
                          {/* the inline percentile meter — bar + the number itself */}
                          <span className="flex items-center gap-2">
                            <span
                              className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-2"
                              role="img"
                              aria-label={t("ledger.percentileOf", { pct: Math.round(s.percentile) })}
                            >
                              <span
                                className="block h-full rounded-full bg-primary"
                                style={{ width: `${Math.min(100, Math.max(0, s.percentile))}%` }}
                              />
                            </span>
                            <span className="font-mono tabular-nums text-ink-soft">{Math.round(s.percentile)}%</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </div>
            </section>

            {/* ——— the per-case difficulty — hardest first ——— */}
            <section className="grid gap-1.5">
              <p className="m-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
                <BookOpen className="size-3.5" aria-hidden />
                {t("ledger.caseTitle")}
              </p>
              <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t("ledger.caseDesc")}</p>
              <div className="al-scroll-frame rounded-xl border border-line-soft p-0.5">
              <div className="al-scroll-soft max-h-52 overflow-y-auto">
                <table className="m-0 w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-surface-2/90 backdrop-blur-sm">
                    <tr>
                      <th className="px-2.5 py-1.5 font-black uppercase tracking-wider text-ink-faint">{t("ledger.colCase")}</th>
                      <th className="px-2.5 py-1.5 text-right font-black uppercase tracking-wider text-ink-faint">{t("ledger.colAnswered")}</th>
                      <th className="px-2.5 py-1.5 text-right font-black uppercase tracking-wider text-ink-faint">{t("ledger.colCorrect")}</th>
                      <th className="px-2.5 py-1.5 text-right font-black uppercase tracking-wider text-ink-faint">{t("ledger.colAccuracy")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cases.map((c) => (
                      <tr key={c.caseId} className="border-t border-line-soft/60">
                        <td className="max-w-[14rem] truncate px-2.5 py-1.5 font-semibold text-ink">{c.caseTitle}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-ink-soft">{c.answered}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-ink-soft">{c.correct}</td>
                        <td
                          className={cn(
                            "px-2.5 py-1.5 text-right font-mono font-black tabular-nums",
                            c.accuracy < 0.5 ? "text-accent" : "text-primary",
                          )}
                        >
                          {Math.round(c.accuracy * 100)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </div>
            </section>
          </>
        ) : (
          <p className="m-0 rounded-xl border border-line-soft bg-surface-2/40 px-3 py-2.5 text-xs text-ink-soft" role="status">
            {t("ledger.empty")}
          </p>
        )}

        {/* ——— LEDGER-AUTH-REMOVED: the export/clear tools ride the card
 *          directly — no username/password gate (the ledger is device-local,
 *          so the old "authentication" guarded nothing real); the clear keeps
 *          the two-step confirm. ——— */}
        <section className="grid gap-2 rounded-xl border border-line bg-surface-2/40 p-3" data-testid="ledger-tools">
          <p className="m-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
            <Download className="size-3.5" aria-hidden />
            {t("ledger.toolsTitle")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="soft" size="sm" className="gap-1.5" onClick={() => void exportCsv()}>
              <Download className="size-3.5" aria-hidden />
              {t("ledger.export")}
            </Button>
            {!readOnly && (
              <Button
                variant="ghost"
                size="sm"
                className={cn("gap-1.5", confirmClear && "text-danger hover:text-danger")}
                onClick={() => void clearAll()}
              >
                <Trash2 className="size-3.5" aria-hidden />
                {confirmClear ? t("ledger.clearConfirm") : t("ledger.clear")}
              </Button>
            )}
          </div>
          <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t("ledger.toolsNote")}</p>
        </section>
      </CardContent>
    </Card>
  )
}
