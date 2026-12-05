import { useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Loader2, Printer, Scissors } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { loadSystem } from "@/content/loader"
import { registerPrintScope } from "@/lib/printScope"
import { SYSTEMS, isSystemId, type QuizSystemId, type SystemId } from "@/lib/utils"
import { cn } from "@/lib/utils"
import type { Structure } from "@/types/content"

/** One printable card: the structure name (front) and its fact text (back). */
interface CutCard {
  front: string
  back: string
}

/** The per-page chunk: 2 columns × 4 rows of 55 mm cards fit A4 with the
 *  14/16 mm print margins — chunking keeps every backs page deterministic
 *  (no reliance on grid fragmentation across page breaks). */
const PAGE_CHUNK = 8

/** The hard cap — one cut-out sheet carries at most 24 cards. */
const MAX_CARDS = 24

/**
 * CutCardsDialog — FC-CUTOUT-01: printable cut-out flashcard sheets. The
 * deck's structure cards become a print-ready grid of bordered boxes sized
 * for scissors: fronts on one page, the aligned backs on the page directly
 * behind it (same order, same grid), so a double-sided print flipped on the
 * long edge lands every back on its own front. The sheet is built as a
 * hidden DOM container and printed through the PRINT-V2 pipeline — the
 * imperative registerPrintScope form, unregistered on afterprint or dialog
 * close.
 */
export function CutCardsDialog({
  open,
  onOpenChange,
  system,
  structures,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** the page's deck system — preselected when it is a real system */
  system: QuizSystemId
  /** the page's loaded structure deck for `system` (reused without a refetch) */
  structures: Structure[] | null
}) {
  const { t } = useTranslation()
  // the picked system (the current deck's system preselected) + the sides
  const initialSystem: SystemId = isSystemId(system) ? system : "skeletal"
  const [picked, setPicked] = useState<SystemId>(initialSystem)
  const [sides, setSides] = useState<"both" | "front">("both")
  // the picked system's cards + the load state while they stream
  const [cards, setCards] = useState<CutCard[] | null>(null)
  const [loading, setLoading] = useState(false)
  // true while the sheet's scope is registered (until afterprint lands)
  const [printing, setPrinting] = useState(false)
  const unregisterRef = useRef<(() => void) | null>(null)
  const afterPrintRef = useRef<() => void>(() => {})

  // the picked system's cards — the current deck's system reuses the page's
  // already-loaded structures; any other system (or a quiz-only route system
  // like 'general', whose page structures are not the picked system's) fetches
  // on demand
  useEffect(() => {
    if (!open) return
    if (isSystemId(system) && picked === system && structures != null) {
      setCards(structures.map((s) => ({ front: s.name.en, back: s.summary.en })))
      return
    }
    let alive = true
    setLoading(true)
    setCards(null)
    void loadSystem(picked)
      .then((b) => {
        if (!alive) return
        setCards((b?.anatomy.structures ?? []).map((s) => ({ front: s.name.en, back: s.summary.en })))
      })
      .catch(() => {
        if (alive) setCards([])
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, picked])

  // a dialog unmount mid-print still unregisters its scope + listener
  useEffect(() => {
    return () => {
      afterPrintRef.current()
    }
  }, [])

  // the capped sheet list + the honest truncation note
  const sheetCards = useMemo(() => (cards ?? []).slice(0, MAX_CARDS), [cards])
  const truncated = cards != null && cards.length > MAX_CARDS

  /** One page of the sheet: a title line + the 2-column grid of boxes. */
  const buildPage = (
    chunk: CutCard[],
    face: "front" | "back",
    title: string,
    pageBreak: boolean,
  ): HTMLElement => {
    const page = document.createElement("div")
    page.className = pageBreak ? "al-cutpage al-cutpage-break" : "al-cutpage"
    const h = document.createElement("p")
    h.className = "al-cutpage-title"
    h.textContent = title
    page.appendChild(h)
    const rows = document.createElement("div")
    rows.className = "al-cutrows"
    for (const card of chunk) {
      const box = document.createElement("div")
      box.className = "al-cutcard"
      box.textContent = face === "front" ? card.front : card.back
      rows.appendChild(box)
    }
    page.appendChild(rows)
    return page
  }

  /** The hidden print container: a never-printing control header plus, per
   *  8-card chunk, the fronts page and — under front+back — the aligned
   *  backs page directly behind it (the duplex long-edge flip lands each
   *  back on its own front). */
  const buildSheet = (list: CutCard[], withBacks: boolean): HTMLElement => {
    const sheet = document.createElement("div")
    sheet.className = "al-cutsheet"
    // the control header — data-noprint, so the print scope cleaner strips it
    const head = document.createElement("p")
    head.setAttribute("data-noprint", "")
    head.textContent = `${t("quiz.cutout.sheetLabel")} · ${list.length} ${t("quiz.cutout.cardsWord")}`
    sheet.appendChild(head)
    const pages = Math.max(1, Math.ceil(list.length / PAGE_CHUNK))
    for (let p = 0; p < pages; p++) {
      const chunk = list.slice(p * PAGE_CHUNK, (p + 1) * PAGE_CHUNK)
      const range = `${p * PAGE_CHUNK + 1}–${Math.min((p + 1) * PAGE_CHUNK, list.length)}`
      // the fronts page — the very first page continues the print flow
      sheet.appendChild(buildPage(chunk, "front", `${t("quiz.cutout.frontsPage")} · ${range}`, p > 0))
      if (withBacks) {
        // the backs page directly behind it — same chunk, same order
        sheet.appendChild(buildPage(chunk, "back", `${t("quiz.cutout.backsPage")} · ${range}`, true))
      }
    }
    return sheet
  }

  /** Register the sheet through the PRINT-V2 imperative scope, print, and
   *  tear down on afterprint (the dialog close path lands here too). */
  const doPrint = () => {
    const list = sheetCards
    if (printing || loading || list.length === 0) return
    const sheet = buildSheet(list, sides === "both")
    const unregister = registerPrintScope({
      source: sheet,
      title: t("quiz.cutout.printTitle"),
      subtitle: `${t("quiz.flashcards.title")} · ${picked.replace(/-/g, " ")}`,
    })
    const onAfter = () => {
      window.removeEventListener("afterprint", onAfter)
      unregister()
      if (unregisterRef.current === unregister) unregisterRef.current = null
      setPrinting(false)
    }
    unregisterRef.current = unregister
    afterPrintRef.current = onAfter
    window.addEventListener("afterprint", onAfter)
    setPrinting(true)
    window.print()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // closing mid-print tears the scope down (never a stale registration)
        if (!next) afterPrintRef.current()
        onOpenChange(next)
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Scissors className="size-5 text-primary" aria-hidden />
            {t("quiz.cutout.dialogTitle")}
          </DialogTitle>
          <DialogDescription>{t("quiz.cutout.dialogSubtitle")}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          {/* the system picker — the current deck's system preselected */}
          <div className="grid gap-1.5">
            <p className="m-0 text-xs font-bold text-ink-soft">{t("quiz.cutout.systemLabel")}</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("quiz.cutout.systemLabel")}>
              {SYSTEMS.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={picked === s}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-bold capitalize transition-colors",
                    picked === s
                      ? "bg-primary-soft text-primary"
                      : "text-ink-faint hover:text-ink",
                  )}
                  onClick={() => setPicked(s)}
                >
                  {s.replace(/-/g, " ")}
                </button>
              ))}
            </div>
          </div>

          {/* the sides picker — front+back (duplex) or front only */}
          <div className="grid gap-1.5">
            <p className="m-0 text-xs font-bold text-ink-soft">{t("quiz.cutout.sidesLabel")}</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("quiz.cutout.sidesLabel")}>
              {(["both", "front"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={sides === mode}
                  title={mode === "both" ? t("quiz.cutout.sidesBothHint") : t("quiz.cutout.sidesFrontHint")}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-bold transition-colors",
                    sides === mode ? "bg-primary-soft text-primary" : "text-ink-faint hover:text-ink",
                  )}
                  onClick={() => setSides(mode)}
                >
                  {mode === "both" ? t("quiz.cutout.sidesBoth") : t("quiz.cutout.sidesFront")}
                </button>
              ))}
            </div>
          </div>

          {/* the honest state: busy, empty, or the truncation note */}
          {loading ? (
            <p className="m-0 flex items-center gap-2 text-sm text-ink-soft" role="status">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {t("common.loading")}
            </p>
          ) : sheetCards.length === 0 ? (
            <p className="m-0 text-sm text-ink-faint">{t("quiz.cutout.empty")}</p>
          ) : (
            <p className="m-0 text-sm text-ink-soft">
              {t("quiz.cutout.count", { count: sheetCards.length })}
              {truncated ? ` — ${t("quiz.cutout.truncated", { shown: MAX_CARDS, total: cards?.length ?? 0 })}` : ""}
            </p>
          )}

          <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">
            {sides === "both" ? t("quiz.cutout.duplexHint") : t("quiz.cutout.frontOnlyHint")}
          </p>

          <div className="flex items-center justify-end gap-2">
            <Button onClick={doPrint} disabled={printing || loading || sheetCards.length === 0}>
              {printing ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Printer className="size-4" aria-hidden />
              )}
              {printing ? t("common.loading") : t("quiz.cutout.print")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
