/**
 * LinkNewTab.tsx — NEW-TAB-01: the ONE cross-feature jump affordance.
 *
 * Every link that leaves the page the reader is holding — "Open in lab",
 * "Quiz the system", "Open in the 3D atlas", study-plan blocks, curriculum
 * gap recommendations, home feature cards — must open in a NEW browser tab
 * so the place the reader was holding (the lesson mid-lecture, the explorer
 * tree, the atlas pin) is never replaced. Lessons & the home hub already
 * rode ad-hoc `target="_blank"` Links and `openRouteNewTab` helpers; this
 * component makes the behavior GENERAL: one shared Link that
 *
 *  - always carries `target="_blank"` + `rel="noopener noreferrer"`,
 *  - appends the accessible "(opens in a new tab)" suffix for screen
 *    readers when the caller has not written its own label (A11Y), and
 *  - keeps every react-router Link capability (to, className, aria-*),
 *    so in-app hash routing, base paths and lazy routes all still work.
 *
 * Use for any CROSS-FEATURE jump. In-page navigation (breadcrumbs back to
 * the hub, pagination, the rail) stays a plain Link — those never move the
 * reader's place.
 */
import { Link, type LinkProps } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { cn } from "@/lib/utils"

/** The shared props — a plain Link plus the new-tab idiom. */
export interface LinkNewTabProps extends Omit<LinkProps, "target" | "rel"> {
  /** Force the icon-only accessible suffix off when the caller's own
   *  aria-label already announces the new tab (default: auto-append). */
  silentA11y?: boolean
}

/** The one cross-feature Link — opens the destination in a new tab. */
export function LinkNewTab({ silentA11y = false, className, children, ...linkProps }: LinkNewTabProps) {
  const { t } = useTranslation()
  return (
    <Link
      {...linkProps}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(className)}
    >
      {children}
      {/* The accessible "(opens in a new tab)" suffix rides INSIDE the
          anchor as a screen-reader-only span, so the accessible name is the
          link's own visible text plus the suffix — an aria-label blanket
          (the old "Open in a new tab" default) replaced the name wholesale
          and failed the visible-text part of the name for every card and
          button that renders rich children. */}
      {!silentA11y && <span className="sr-only"> {t("common.openInNewTab")}</span>}
    </Link>
  )
}
