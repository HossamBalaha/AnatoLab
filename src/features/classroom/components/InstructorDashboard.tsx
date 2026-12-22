import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { Download, LayoutDashboard } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SkeletonBlock } from "@/components/common/skeleton/SkeletonLoader"
import { toast } from "sonner"
import type { SeatActivity } from "@/lib/classroomTransport"
import { listLedger, subscribeLedger, type LedgerRow } from "@/lib/ledger"
import {
  AtRiskList, ClassHeatmap, LabCompletion, classSummary, seatScores,
} from "@/lib/peerAnalytics"
import { downloadTextFile } from "@/lib/srsExport"
import { cn } from "@/lib/utils"

// the classroom's own UI fragment installs before the first render

/**
 * InstructorDashboard — CLASS-DASH: the presenter-only analytics panel. The
 * per-system heatmap reads the shared grade ledger (every row's caseId
 * resolves through the case bank), the completion bars read each seat's own
 * self-reported activity (honest local aggregates riding every hello), and
 * the at-risk table reuses the peer-comparison percentile machinery — all
 * computed on this device from the ledger it already holds, stated honestly.
 * The CSV export builds its text here (the ledgerToCsv quoting pattern) so
 * classRoster.ts stays untouched.
 */

/** The heatmap's five color steps (light pastels — dark text stays readable
 *  on every step, WCAG-safe without computing per-cell contrast). */
const HEAT_STEPS: Array<{ max: number; color: string }> = [
  { max: 19, color: "#fecaca" },
  { max: 39, color: "#fed7aa" },
  { max: 59, color: "#fef08a" },
  { max: 79, color: "#bbf7d0" },
  { max: 100, color: "#86efac" },
]

/** The heat color one accuracy percentage lands on (the last step matches). */
function heatColorOf(pct: number): string {
  return HEAT_STEPS.find((s) => pct <= s.max)?.color ?? HEAT_STEPS[HEAT_STEPS.length - 1]!.color
}

/** One risk badge's tone (color + label ride together). */
const RISK_TONE: Record<"low" | "watch" | "high", string> = {
  low: "bg-surface-2 text-ink-faint",
  watch: "bg-amber-soft text-amber",
  high: "bg-red-100 text-red-700",
}

/** The presenter's class analytics panel. */
export function InstructorDashboard({
  seats,
  activity,
}: {
  /** the room's live seat list (the presenter's roster). */
  seats: ReadonlyArray<string>
  /** per-seat activity self-reports folded from every hello. */
  activity: Record<string, SeatActivity>
}) {
  const { t } = useTranslation()
  const [rows, setRows] = useState<LedgerRow[] | null>(null)

  // the shared grade ledger — async on first read, live afterwards
  useEffect(() => {
    const stop = subscribeLedger((next) => setRows(next))
    void listLedger().then(setRows).catch(() => setRows([]))
    return stop
  }, [])

  const heat = useMemo(() => (rows == null ? null : ClassHeatmap(rows)), [rows])
  const labs = useMemo(
    () =>
      LabCompletion(
        seats,
        Object.fromEntries(Object.entries(activity).map(([seat, a]) => [seat, a.labsCompleted])),
      ),
    [seats, activity],
  )
  const scores = useMemo(() => (rows == null ? null : seatScores(rows)), [rows])
  const risk = useMemo(() => (rows == null ? null : AtRiskList(rows, activity)), [rows, activity])
  const summary = useMemo(() => (rows == null ? null : classSummary(rows)), [rows])

  /** The dashboard's own CSV (the ledgerToCsv quoting pattern, built here). */
  const exportCsv = () => {
    if (rows == null || scores == null) return
    const esc = (v: string | number | boolean) => {
      const s = String(v)
      return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const lines = ["Seat,Answered,Correct,AccuracyPct,Percentile,LabsCompleted,CasesSeen,QuizPct,Risk,Signals"]
    const riskBySeat = new Map((risk ?? []).map((r) => [r.seat, r]))
    for (const s of scores) {
      const act = activity[s.seat] ?? {}
      const r = riskBySeat.get(s.seat)
      lines.push(
        [
          esc(s.seat),
          s.answered,
          s.correct,
          Math.round(s.accuracy * 100),
          Math.round(s.percentile),
          act.labsCompleted ?? 0,
          act.casesSeen ?? 0,
          act.quizzesPct ?? 0,
          esc(r?.risk ?? ""),
          esc((r?.reasons ?? []).map((x) => t(`classroom.dash.${x}`)).join("; ")),
        ].join(","),
      )
    }
    downloadTextFile("classroom-dashboard.csv", `${lines.join("\n")}\n`)
    toast.success(t("classroom.dash.exported"))
  }

  return (
    <div className="grid gap-3 rounded-2xl border border-line bg-surface-2/40 p-3" data-testid="classroom-dash">
      <p className="m-0 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
        <LayoutDashboard className="size-3.5 text-primary" aria-hidden />
        {t("classroom.dash.title")}
        {summary != null && summary.seats > 0 && (
          <span className="ml-auto rounded-full bg-primary-soft px-2 py-0.5 text-[0.625rem] font-black text-primary">
            {summary.seats}
          </span>
        )}
      </p>

      {/* ——— the per-system accuracy heatmap ——— */}
      <section className="grid gap-1.5">
        <p className="m-0 text-[0.6875rem] font-black uppercase tracking-wider text-ink-soft">
          {t("classroom.dash.heatTitle")}
        </p>
        {rows == null ? (
          <SkeletonBlock className="al-skel-line h-16 rounded-xl" />
        ) : heat == null || Object.keys(heat).length === 0 ? (
          <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t("classroom.dash.heatEmpty")}</p>
        ) : (
          <div className="grid gap-1.5 sm:grid-cols-2" role="list">
            {Object.entries(heat)
              .sort((a, b) => a[0].localeCompare(b[0]))
              .map(([system, cell]) => (
                <div
                  key={system}
                  role="listitem"
                  className="flex items-center gap-2 rounded-xl border border-line px-2.5 py-1.5"
                  style={{ backgroundColor: heatColorOf(cell.correctPct) }}
                  data-testid="classroom-dash-heat-cell"
                >
                  <span className="min-w-0 flex-1 truncate text-[0.6875rem] font-black text-[#0b1220]">
                    {system}
                  </span>
                  <span className="text-[0.6875rem] font-black tabular-nums text-[#0b1220]">
                    {cell.correctPct}% · {cell.picks}
                  </span>
                </div>
              ))}
            <div className="col-span-full flex flex-wrap items-center gap-2 pt-0.5" aria-hidden>
              <span className="text-[0.5625rem] font-black uppercase tracking-wider text-ink-faint">
                {t("classroom.dash.legend")}
              </span>
              {HEAT_STEPS.map((step) => (
                <span
                  key={step.color}
                  className="size-3 rounded-sm border border-line"
                  style={{ backgroundColor: step.color }}
                />
              ))}
              <span className="text-[0.5625rem] font-bold text-ink-faint">
                {t("classroom.dash.legendLow")} 0% · {t("classroom.dash.legendHigh")} 100%
              </span>
            </div>
          </div>
        )}
      </section>

      {/* ——— the per-seat lab-completion bars ——— */}
      <section className="grid gap-1.5">
        <p className="m-0 text-[0.6875rem] font-black uppercase tracking-wider text-ink-soft">
          {t("classroom.dash.labsTitle")}
        </p>
        {rows == null ? (
          <SkeletonBlock className="al-skel-line h-12 rounded-xl" />
        ) : labs.seats.length === 0 ? (
          <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t("classroom.dash.labsEmpty")}</p>
        ) : (
          <div className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2 text-[0.625rem] font-bold text-ink-faint">
              <span>{t("classroom.dash.labsAverage", { n: Math.round(labs.average * 10) / 10 })}</span>
              <span>{t("classroom.dash.labsActive", { active: labs.active, count: labs.seats.length })}</span>
            </div>
            <ul className="m-0 grid list-none gap-1 p-0" role="list">
              {labs.seats.map((s) => {
                const share = Math.min(100, labs.average > 0 ? (s.labs / Math.max(labs.average, 1)) * 50 : s.labs > 0 ? 100 : 0)
                return (
                  <li key={s.seat} role="listitem" className="flex items-center gap-2" data-testid="classroom-dash-lab-bar">
                    <span className="w-24 shrink-0 truncate text-[0.6875rem] font-bold text-ink-soft" title={s.seat}>
                      {s.seat}
                    </span>
                    <span className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-2">
                      <span
                        className="block h-full rounded-full bg-primary/70"
                        style={{ width: `${Math.round(share)}%` }}
                      />
                    </span>
                    <span className="shrink-0 font-mono text-[0.6875rem] font-black tabular-nums text-primary">
                      {s.labs}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </section>

      {/* ——— the at-risk table ——— */}
      <section className="grid gap-1.5">
        <p className="m-0 text-[0.6875rem] font-black uppercase tracking-wider text-ink-soft">
          {t("classroom.dash.riskTitle")}
        </p>
        {rows == null ? (
          <SkeletonBlock className="al-skel-line h-10 rounded-xl" />
        ) : risk == null || risk.length === 0 ? (
          <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t("classroom.dash.riskEmpty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs" data-testid="classroom-dash-risk">
              <thead>
                <tr className="text-[0.5625rem] uppercase tracking-wider text-ink-faint">
                  <th scope="col" className="py-1 pr-2 font-black">{t("classroom.dash.colSeat")}</th>
                  <th scope="col" className="py-1 pr-2 font-black">{t("classroom.dash.colRisk")}</th>
                  <th scope="col" className="py-1 font-black">{t("classroom.dash.colSignals")}</th>
                </tr>
              </thead>
              <tbody>
                {risk.map((r) => (
                  <tr key={r.seat} className="border-t border-line align-top">
                    <td className="max-w-28 truncate py-1.5 pr-2 font-bold text-ink-soft" title={r.seat}>
                      {r.seat}
                    </td>
                    <td className="py-1.5 pr-2">
                      <span className={cn("rounded-full px-2 py-0.5 text-[0.5625rem] font-black uppercase", RISK_TONE[r.risk])}>
                        {t(`classroom.dash.risk${r.risk === "low" ? "Low" : r.risk === "watch" ? "Watch" : "High"}`)}
                      </span>
                    </td>
                    <td className="py-1.5 text-[0.6875rem] leading-relaxed text-ink-soft">
                      {r.reasons.length === 0 ? "—" : r.reasons.map((x) => t(`classroom.dash.${x}`)).join(" · ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="gap-1.5" disabled={rows == null} onClick={exportCsv}>
          <Download className="size-3.5" aria-hidden />
          {t("classroom.dash.export")}
        </Button>
      </div>
      <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">{t("classroom.dash.note")}</p>
    </div>
  )
}
