import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { cn } from "@/lib/utils"

/**
 * SectionTimeline — PAGE-TIMELINE: the long-page navigator. Pages like the
 * physiology lab and the lessons run deep; this floating rail keeps a
 * miniature timeline of the page's sections pinned to the bottom of the
 * viewport (surfaced once the page is scrolled past ~360px — exactly the
 * zone where "where am I?" starts) so any section is one tap away,
 * wherever the scroll currently sits.
 *
 * Each entry tracks its own section element with an IntersectionObserver
 * (the middle-band strategy the docs page uses): the entry nearest the
 * viewport's focus row stays highlighted, and the live progress bar fills
 * with the page's scroll fraction. The rail never prints and never overlaps
 * the bottom-left voice mic / bottom-right back-to-top controls (it centers
 * between them with a max-width and wraps on narrow viewports).
 */
export interface SectionTimelineEntry {
  /** the DOM id of the section this entry jumps to */
  id: string
  /** the rail label */
  label: string
}

export function SectionTimeline({
  entries,
  onJump,
  testId,
}: {
  entries: SectionTimelineEntry[]
  /** when a page's "sections" switch in place (the lab studio) the jump
   *  routes here instead of a plain scroll — the host swaps its section and
   *  scrolls the shared content region into view. */
  onJump?: (id: string) => void
  testId?: string
}) {
  const { t } = useTranslation()
  // surfaced only once the page actually ran long (the ~360px threshold)
  const [surfaced, setSurfaced] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    // the passive scroll listener drives BOTH the surface state and the
    // progress fill — debounced through rAF so scroll stays cheap
    const onScroll = () => {
      if (rafRef.current != null) return
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null
        const y = window.scrollY
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
        setSurfaced(y > 360)
        setProgress(Math.min(100, Math.max(0, (y / max) * 100)))
      })
    }
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", onScroll)
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  useEffect(() => {
    if (entries.length === 0) return
    // the middle-band observer — the section holding the viewport's focus
    // row (roughly the upper third) is the active one
    const io = new IntersectionObserver(
      (records) => {
        for (const r of records) {
          if (r.isIntersecting) setActiveId(r.target.id)
        }
      },
      { rootMargin: "-12% 0px -55% 0px", threshold: 0 },
    )
    for (const e of entries) {
      const el = document.getElementById(e.id)
      if (el) io.observe(el)
    }
    return () => io.disconnect()
  }, [entries])

  if (entries.length === 0) return null

  return (
    <div
      data-noprint
      className={cn(
        "fixed bottom-[1.25rem] left-1/2 z-30 w-[min(94vw,44rem)] -translate-x-1/2",
        "rounded-2xl border border-line bg-surface/95 p-1.5 shadow-card backdrop-blur-md transition-all duration-300",
        "print:hidden",
        surfaced ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0",
      )}
      data-testid={testId ?? "section-timeline"}
      aria-label={t("common.sectionTimeline")}
    >
      <div className="al-scroll-soft flex items-center gap-1 overflow-x-auto">
        {entries.map((e, i) => {
          const active = e.id === activeId
          return (
            <button
              key={e.id}
              type="button"
              aria-current={active ? "true" : undefined}
              onClick={() => {
                // the jump itself — a custom router (studio section swap)
                // or the plain smooth scroll with the fixed header's offset
                if (onJump) {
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
                "flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[0.6875rem] font-bold transition-colors",
                active ? "bg-primary-soft text-primary" : "text-ink-soft hover:bg-surface-2 hover:text-ink",
              )}
            >
              {/* the station number — the timeline's ordinal tick */}
              <span
                className={cn(
                  "grid size-4 place-items-center rounded-full text-[0.5625rem] font-black tabular-nums",
                  active ? "bg-primary text-primary-ink" : "bg-surface-2 text-ink-faint",
                )}
              >
                {i + 1}
              </span>
              <span className="max-w-32 truncate">{e.label}</span>
            </button>
          )
        })}
        {/* the progress readback — where the scroll sits on the whole page */}
        <span className="ml-auto hidden shrink-0 items-center gap-1.5 pr-2 text-[0.5625rem] font-black uppercase tracking-wide text-ink-faint tabular-nums sm:flex">
          {Math.round(progress)}%
        </span>
      </div>
      {/* the progress spine — one hairline bar under the chips */}
      <div className="pointer-events-none absolute inset-x-3 -bottom-px h-px overflow-hidden rounded-full bg-line/60">
        <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${progress}%` }} />
      </div>
    </div>
  )
}
