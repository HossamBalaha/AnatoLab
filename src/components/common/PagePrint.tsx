/**
 * PagePrint.tsx — PAGE-PRINT-01 / PRINT-V2: the page print / PDF controls.
 *
 * Every content page carries the SAME two affordances:
 *
 *  - **Print** → `window.print()` — Ctrl+P and this button share the
 *    `beforeprint` path, so the PRINT-V2 scope engine (src/lib/printScope)
 *    applies either way: pages with a registered scope print exactly that
 *    scope (the ONE open lesson, the lab's own document), others print the
 *    page with the global print CSS (app chrome hidden, clipped rails
 *    opened, cards kept whole).
 *  - **PDF** → an optional page-specific jsPDF export the caller passes in
 *    (the shared `reportPdf`/`worksheet`/`lessonPdf` pipelines) — rendered
 *    as a real downloadable file, not a screenshot.
 *
 * `compact` renders the icon-only pair for tight rows (the lesson card
 * header) — full labels stay available through the tooltips and the
 * aria-labels. The buttons are honest about state: the PDF action shows a
 * busy label while the jsPDF engine loads lazily, and failures toast
 * instead of dying silently. Both are `data-noprint` so the controls never
 * print themselves.
 */
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { FileText, Printer } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Tip } from "@/components/ui/tooltip"
import { preparePrintScope } from "@/lib/printScope"

export function PagePrintButton({
  /** the page-specific PDF builder (jsPDF pipeline) — omitted when a page
   *  only offers the browser print → "Save as PDF" path. */
  onPdf,
  /** disable the controls (e.g. content still loading). */
  disabled = false,
  /** icon-only buttons with tooltips — for tight headers (the per-lesson
   *  controls inside the lesson card). */
  compact = false,
}: {
  onPdf?: () => Promise<void> | void
  disabled?: boolean
  compact?: boolean
}) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)

  // PRINT-IMG-READY: the browser print now PREPARES first — every plate the
  // registered scope references preloads (session cache) with an honest
  // progress toast, and only then does `window.print()` open the dialog,
  // whose synchronous `beforeprint` arms a clone with the plates already in
  // memory (the old path printed blank plates unless the student had first
  // walked every round so the browser had cached each image)
  const print = async () => {
    if (busy) return
    setBusy(true)
    try {
      let last = -1
      await preparePrintScope((done, total) => {
        if (done === last) return
        last = done
        if (done < total) {
          toast.loading(t("common.printPrep", { done, total }), {
            id: "al-print-prep",
            description: t("common.printPrepHint"),
          })
        }
      })
    } catch {
      /* a failed preload never blocks the print */
    } finally {
      toast.dismiss("al-print-prep")
      setBusy(false)
    }
    window.print()
  }

  // the direct PDF download — busy-guarded, failures toast honestly
  const pdf = async () => {
    if (busy || onPdf == null) return
    setBusy(true)
    try {
      await onPdf()
      toast.success(t("common.pdfDone"))
    } catch (err) {
      console.error("[anatolab] page PDF export failed:", err)
      toast.error(t("common.pdfFail"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-1.5 print:hidden" data-noprint>
      <Tip label={t("common.print")} hint={t("common.printHint")}>
        <Button
          variant="outline"
          size="sm"
          className={compact ? "gap-1.5 px-2" : "gap-1.5"}
          disabled={disabled || busy}
          onClick={() => void print()}
          aria-label={t("common.printA11y")}
        >
          <Printer className="size-4" aria-hidden />
          {compact ? null : busy ? t("common.printPrepShort") : t("common.print")}
        </Button>
      </Tip>
      {onPdf != null && (
        <Tip label={t("common.pdf")} hint={t("common.pdfHint")}>
          <Button
            variant="soft"
            size="sm"
            className={compact ? "gap-1.5 px-2" : "gap-1.5"}
            disabled={disabled || busy}
            onClick={() => void pdf()}
            aria-label={t("common.pdfA11y")}
          >
            <FileText className="size-4" aria-hidden />
            {compact ? null : busy ? t("common.pdfBuilding") : t("common.pdf")}
          </Button>
        </Tip>
      )}
    </div>
  )
}
