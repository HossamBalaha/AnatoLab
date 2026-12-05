import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { ArrowUp } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * ScrollTopButton — the floating "move to the top" control on the bottom
 * right of the viewport. The button appears ONLY once the MAIN page itself
 * has scrolled past SHOW_AFTER_PX (300 px): the listener is attached to the
 * window with { passive: true }, reads the primary viewport position
 * (window.scrollY) exclusively, and debounces the visibility update — scroll
 * events fired by inner scrollers (the atlas tree, modals, code panes) can
 * never summon the button because they never move window.scrollY.
 *
 * Placement: fixed to the viewport's bottom-right corner (1.25rem margins),
 * one z-tier under the top bar and dialogs, with at least 12 px of clearance
 * from every other floating affordance; a fade + rise reveal keeps the
 * entrance calm, suppressed entirely under reduced motion.
 */

/** The main-page scroll threshold that summons the button (px). */
const SHOW_AFTER_PX = 300
/** Debounce window for the scroll-driven visibility update (ms). */
const SETTLE_MS = 120

export function ScrollTopButton() {
  const { t } = useTranslation()
  const [show, setShow] = useState(false)
  // the OS-level reduced-motion preference collapses the rise animation
  const [reduced, setReduced] = useState(false)

  // track the reduced-motion media query live so the reveal follows the OS
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return
    const query = window.matchMedia("(prefers-reduced-motion: reduce)")
    const apply = () => setReduced(query.matches)
    apply()
    query.addEventListener("change", apply)
    return () => query.removeEventListener("change", apply)
  }, [])

  // the main-page scroll listener — passive, viewport-only and debounced
  useEffect(() => {
    let timer: number | null = null
    const read = () => {
      // only the PRIMARY viewport scroll position decides the visibility
      const y = window.scrollY ?? document.documentElement.scrollTop ?? 0
      setShow(y > SHOW_AFTER_PX)
    }
    const onScroll = () => {
      // debounce the state write — rapid scroll streams settle once
      if (timer != null) window.clearTimeout(timer)
      timer = window.setTimeout(read, SETTLE_MS)
    }
    read()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", onScroll)
      if (timer != null) window.clearTimeout(timer)
    }
  }, [])

  // the action — glide back to the document's top (instant under reduce-motion)
  const toTop = () => {
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" })
  }

  return (
    <button
      type="button"
      onClick={toTop}
      aria-label={t("common.backToTop")}
      title={t("common.backToTop")}
      className={cn(
        "fixed bottom-[1.25rem] right-[1.25rem] z-30 grid size-11 place-items-center rounded-full border border-line bg-surface/95 text-primary shadow-card backdrop-blur-md transition-all duration-300",
        "hover:-translate-y-0.5 hover:border-primary hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        show ? "pointer-events-auto translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0",
        reduced && "transition-opacity duration-150",
      )}
      // hidden from the tab order while invisible — the control must not
      // steal a keyboard stop when there is nothing to scroll back to
      tabIndex={show ? 0 : -1}
    >
      <ArrowUp className="size-5" aria-hidden />
    </button>
  )
}
