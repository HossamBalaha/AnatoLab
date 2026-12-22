import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  ConsumeFocusAnnouncement,
  FOCUS_ANNOUNCE_EVENT,
  type FocusAnnouncement,
} from "@/lib/a11y/focusAnnouncer"

/**
 * FocusAnnouncer — the dedicated polite aria-live region for atlas focus
 * changes. Render once at the app shell; it listens to the window event
 * focusAnnouncer.ts dispatches and shows the focused structure's name plus
 * the " — focused" wording, keeping the LAST announcement on screen. The
 * region itself stays mounted (empty when idle) so screen readers always
 * observe the same live node instead of discovering a new one per pick.
 *
 * This is the finer-grained companion of the atlas page's loading-episode
 * announcer: that one says a structure is loading; this one says WHICH
 * structure the atlas landed on.
 */
export function FocusAnnouncer() {
  const { t } = useTranslation()
  // a focus that fired before this region mounted is still the current
  // focus — consume it so the very first paint already reads it
  const [last, setLast] = useState<FocusAnnouncement | null>(() => ConsumeFocusAnnouncement())

  useEffect(() => {
    const onAnnounce = (e: Event) => {
      const detail = (e as CustomEvent<FocusAnnouncement>).detail
      if (!detail) return
      // re-render on a real change only — a repeated identical detail is
      // dropped by the announcer, this keeps the contract at the surface
      setLast((cur) => (cur != null && cur.sid === detail.sid && cur.name === detail.name ? cur : detail))
    }
    window.addEventListener(FOCUS_ANNOUNCE_EVENT, onAnnounce)
    return () => {
      window.removeEventListener(FOCUS_ANNOUNCE_EVENT, onAnnounce)
    }
  }, [])

  return (
    <div className="sr-only" role="status" aria-live="polite" aria-label={t("a11y.focusAnnouncerLabel")}>
      {last ? (last.name ? `${last.name} — ${t("a11y.focused")}` : t("a11y.focused")) : ""}
    </div>
  )
}
