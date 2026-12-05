import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { ArrowLeft, Printer, SlidersHorizontal } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { PagePrintButton } from "@/components/common/PagePrint"
import { useProgressStore } from "@/stores/progress"
import { QuizStudio } from "@/features/quiz/QuizStudio"
import { PrintSheetsPanel } from "@/features/quiz/PrintSheetsPanel"

/**
 * QuizStudioPage — QUIZ-STUDIO-PAGE (the studio's own route, /#/quiz/studio):
 * the quiz hub outgrew its single page — the run-composition studio and the
 * printed-exam paper bridge were burying the mode cards and mock exams.
 * Both advanced surfaces now live here, one hop from the hub card that sits
 * next to the mock exams:
 *
 *   · the Quiz Studio — compose the run per mode before launching
 *   · the printed exams — store / grade / manage the paper sheets
 */
export function QuizStudioPage() {
  const { t } = useTranslation()
  const sheets = useProgressStore((s) => s.printSheets)

  return (
    <section className="mx-auto max-w-4xl px-4 py-8 sm:px-6" data-testid="quiz-studio-page">
      {/* the page header — back to the hub, title, sheet count */}
      <div className="flex flex-wrap items-center gap-3 pb-4">
        <Link
          to="/quiz"
          className="btn btn-ghost btn-sm d-inline-flex align-items-center gap-1.5 text-ink-faint"
          aria-label={t("quiz.studio.backToHub")}
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          {t("quiz.studio.backToHub")}
        </Link>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
          <SlidersHorizontal className="size-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-black tracking-tight">{t("quiz.studio.pageTitle")}</h1>
          <p className="text-sm text-ink-soft">{t("quiz.studio.pageDesc")}</p>
        </div>
        {/* PAGE-PRINT-01: the studio's settings + sheet list print too */}
        <PagePrintButton />
        {sheets.length > 0 && (
          <Badge variant="outline" className="shrink-0 tabular-nums">
            <Printer className="mr-1 size-3" aria-hidden />
            {t("quiz.studio.pageSheets", { count: sheets.length })}
          </Badge>
        )}
      </div>

      {/* ——— the run-composition studio (persisted settings per mode) ——— */}
      <QuizStudio />

      {/* ——— the printed-exam paper bridge with its advanced management ——— */}
      <div className="pt-6">
        <PrintSheetsPanel />
      </div>
    </section>
  )
}

/** Re-exported so the hub card and this page share one studio definition. */
export { QuizStudio }
