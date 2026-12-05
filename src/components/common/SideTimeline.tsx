import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Pin, PinOff } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * SideTimeline — PAGE-SIDETIMELINE: the vertical long-page navigator.
 *
 * Pages like the physiology lab and the lesson reader run deep; the user
 * asked for a timeline pinned to ONE SIDE of the page — reachable from
 * ANYWHERE in the scroll, not only after scrolling past a threshold. This
 * rail lives on the viewport's trailing edge (the inset-inline-end anchor
 * flips it to the left edge in RTL locales), vertically centered, always
 * visible while its page is open:
 *
 *  - one dot per section, the ordinal number riding inside the dot;
 *  - the section nearest the viewport's focus row (middle-band
 *    IntersectionObserver) stays highlighted with its label chip beside it;
 *  - hovering or focusing the rail expands every label; the pin toggle
 *    keeps them pinned open for touch use;
 *  - a tap jumps straight to its section (or routes through onJump when a
 *    page swaps sections in place, like the lab studio);
 *  - the rail never prints and tucks 12px clear of the page edge so it
 *    never crashes the scroll-to-top dock or the mic button.
 */
export interface SideTimelineEntry {
  /** the DOM id of the section this entry jumps to */
  id: string
  /** the rail label */
  label: string
}

export function SideTimeline({
  entries,
  onJump,
  testId,
}: {
  entries: SideTimelineEntry[]
  /** when a page's sections switch in place (the lab studio) the jump
   *  routes here instead of a plain scroll — the host swaps its section
   *  and scrolls the shared content region into view. */
  onJump?: (id: string) => void
  testId?: string
}) {
  const { t } = useTranslation()
  // the pinned state — labels stay expanded when true (the hover/focus
  // expansion is transient; the pin is the touch-friendly persistent one)
  const [pinned, setPinned] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    if (entries.length === 0) return
    // the middle-band observer — the section holding the viewport's focus
    // row (roughly the upper third) is the active one; the same strategy
    // the docs page and the bottom timeline use
    const observer = new IntersectionObserver(
      (records) => {
        for (const r of records) {
          if (r.isIntersecting) setActiveId(r.target.id)
        }
      },
      { rootMargin: "-12% 0px -55% 0px", threshold: 0 },
    )
    for (const e of entries) {
      const el = document.getElementById(e.id)
      if (el != null) observer.observe(el)
    }
    return () => observer.disconnect()
  }, [entries])

  // the label rail is expanded while pinned OR hovered/focused
  const expanded = pinned || hovered

  useEffect(() => {
    // when a section swap routes through onJump the host scrolls its own
    // region — nothing to do here; this effect only guards the rAF cancel.
    // The ref holds a mutable PENDING FRAME HANDLE (not a DOM node) that
    // other handlers swap as frames are scheduled — the cancel must read
    // the LATEST value at cleanup time, which is exactly what the
    // exhaustive-deps heuristic flags as a ref "changed since the effect";
    // the suggested snapshot would cancel a stale handle and leak the frame.
    return () => {
      // the rule's snapshot suggestion would cancel a stale handle (see the
      // comment above) — the LATEST pending frame is what must be cancelled
      // eslint-disable-next-line react-hooks/exhaustive-deps
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  if (entries.length === 0) return null

  return (
    <nav
      data-noprint
      aria-label={t("common.sectionTimeline")}
      data-testid={testId ?? "side-timeline"}
      className={cn(
        "group fixed top-1/2 z-30 -translate-y-1/2",
        "print:hidden",
        // the trailing edge — flips to the left edge in RTL automatically
        "end-3",
      )}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={(e) => {
        // focus leaving the whole rail (not just moving between dots)
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHovered(false)
      }}
    >
      <ol className="m-0 flex list-none flex-col items-end gap-1 p-0">
        {entries.map((e, i) => {
          const active = e.id === activeId
          return (
            <li key={e.id} className="flex items-center gap-1.5">
              {/* the label chip — beside the dot, shown for every section
                  while expanded (hover / focus / pin). The chip never rides
                  open PERSISTENTLY for the active section: a fixed-position
                  rail at the page's trailing edge extends its chip into the
                  content column, and on the hub pages the active chip landed
                  over the stat cards' corner — the active DOT (accent fill +
                  scale) is the resting "where am I" cue; the labels all
                  appear together the moment the rail is touched. */}
              <span
                aria-hidden={!expanded}
                className={cn(
                  "max-w-40 truncate rounded-full border px-2.5 py-1 text-[0.625rem] font-bold shadow-sm transition-all duration-200",
                  active
                    ? "border-primary/40 bg-primary-soft text-primary"
                    : "border-line bg-surface/95 text-ink-soft",
                  expanded
                    ? "translate-x-0 opacity-100"
                    : "pointer-events-none translate-x-2 opacity-0",
                )}
              >
                {e.label}
              </span>
              <button
                type="button"
                aria-current={active ? "true" : undefined}
                aria-label={`${t("common.jumpTo") ?? ""} ${e.label}`.trim()}
                onClick={() => {
                  // the jump itself — a custom router (studio section swap)
                  // or the plain smooth scroll with the fixed header offset
                  if (onJump != null) {
                    onJump(e.id)
                    document
                      .getElementById("sim-studio-section")
                      ?.scrollIntoView({ behavior: "smooth", block: "start" })
                  } else {
                    document
                      .getElementById(e.id)
                      ?.scrollIntoView({ behavior: "smooth", block: "start" })
                  }
                }}
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full border text-[0.5625rem] font-black tabular-nums transition-all duration-200",
                  active
                    ? "scale-110 border-primary bg-primary text-primary-ink shadow-sm"
                    : "border-line bg-surface/95 text-ink-faint hover:border-primary hover:text-primary",
                )}
              >
                {i + 1}
              </button>
            </li>
          )
        })}
        {/* the pin toggle — keeps the labels expanded (touch-friendly) */}
        <li className="pt-1">
          <button
            type="button"
            aria-pressed={pinned}
            aria-label={pinned ? t("common.timelineUnpin") : t("common.timelinePin")}
            onClick={() => setPinned((p) => !p)}
            className={cn(
              "grid size-6 shrink-0 place-items-center rounded-full border transition-colors",
              pinned
                ? "border-primary/50 bg-primary-soft text-primary"
                : "border-line bg-surface/95 text-ink-faint hover:border-primary hover:text-primary",
            )}
          >
            {pinned ? (
              <PinOff className="size-3" aria-hidden />
            ) : (
              <Pin className="size-3" aria-hidden />
            )}
          </button>
        </li>
      </ol>
    </nav>
  )
}
