import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Mouse, X } from "lucide-react"
import { cn } from "@/lib/utils"

const HINTS_KEY = "al-mouse-hints-dismissed"

/** Window event the Settings → General restore button dispatches so a mounted
 *  chip re-shows immediately (SET-06) instead of waiting for a remount. */
const HINTS_RESET_EVENT = "al-mouse-hints-reset"

/**
 * MouseHints — a subtle, dismissible chip at the TOP of the 3D canvas that
 * teaches the orbit/pan/zoom mouse controls (the bottom edge used to hide it
 * under the control decks and floating cards — the user asked for the top).
 * Dismissal is remembered on the device (localStorage) and can be restored
 * from Settings → General (the restore broadcasts the al-mouse-hints-reset
 * event, which re-shows a mounted chip immediately).
 */
export function MouseHints({ className }: { className?: string }) {
  const { t } = useTranslation()
  const [dismissed, setDismissed] = useState(true)

  // restore visibility once per mount unless the user dismissed it before
  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(HINTS_KEY) === "1")
    } catch {
      setDismissed(false)
    }
  }, [])

  // re-show immediately when the Settings restore button broadcasts the reset
  useEffect(() => {
    const onReset = () => {
      setDismissed(false)
    }
    window.addEventListener(HINTS_RESET_EVENT, onReset)
    return () => {
      window.removeEventListener(HINTS_RESET_EVENT, onReset)
    }
  }, [])

  if (dismissed) return null

  const close = () => {
    setDismissed(true)
    try {
      localStorage.setItem(HINTS_KEY, "1")
    } catch {
      /* private mode — stays hidden for this session only */
    }
  }

  return (
    <div
      className={cn(
        // the TOP-CENTER default: clear of the corner chips (provenance
        // badges, cut indicators, the floating details card) and clear of
        // the bottom control deck the old bottom-left seat collided with
        "pointer-events-auto absolute left-1/2 top-3 z-10 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-full border border-line bg-surface/92 py-1.5 pl-2.5 pr-1.5 text-[0.6875rem] font-bold text-ink-soft shadow-card backdrop-blur-md",
        className,
      )}
      role="status"
    >
      <Mouse className="size-3.5 shrink-0 text-primary" aria-hidden />
      <span className="whitespace-nowrap">{t("viewer.mouseHints")}</span>
      <button
        type="button"
        onClick={close}
        aria-label={t("viewer.mouseHintsDismiss")}
        className="grid size-5 shrink-0 place-items-center rounded-full text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}
