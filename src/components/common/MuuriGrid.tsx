/**
 * MuuriGrid — the lab's dynamic card grid.
 *
 * A thin React wrapper around Muuri (0.9.x) that gives the Formulas and
 * Calculators shelves the reflow behaviour the lab needs: when ONE card
 * expands, the siblings KEEP their own (collapsed) size and GLIDE into the
 * newly available space — instead of a plain CSS grid, where every card in
 * the expanded row stretches to match the open one and reads as "open".
 *
 *  - items are absolutely positioned by Muuri; widths come from the
 *    density classes (.al-muuri-d1/2/3 in the CSS layer), so the grid is
 *    still fully responsive (1 column under md, density columns above);
 *  - a ResizeObserver on every item re-runs refreshItems().layout() with a
 *    short debounce, so ANY size change (Radix collapsible expanding, a
 *    chart growing, the density selector) reflows the shelf smoothly;
 *  - the layout animation duration honours the accessibility motion
 *    switches (al-reduce-motion / al-no-transitions render instantly).
 */
import { Children, useEffect, useRef, type ReactNode } from "react"
import Muuri from "muuri"
import { cn } from "@/lib/utils"

/** The shared reflow cadence — Muuri's layout glide and the card's own
 *  height animation ride the SAME duration + easing so the expanding card
 *  and the gliding neighbours read as one continuous motion (the slow,
 *  laggy open-then-move choreography fix). */
export const MUURI_FLOW_MS = 170

export function MuuriGrid({
  children,
  density = 1,
  className,
}: {
  children: ReactNode
  /** cards per row at the wide breakpoint (1 / 2 / 3) */
  density?: 1 | 2 | 3
  className?: string
}) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const gridRef = useRef<Muuri | null>(null)
  const childCount = Children.count(children)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    // the motion discipline: reduced-motion users get instant layouts
    const reduceMotion =
      document.documentElement.classList.contains("al-reduce-motion") ||
      document.documentElement.classList.contains("al-no-transitions")
    const grid = new Muuri(host, {
      dragEnabled: false,
      layout: { fillGaps: true },
      // snappier reflow: a 170ms glide with a settle-out easing reads as an
      // instant, fluid move of the closed neighbours — matched 1:1 with the
      // al-collapse-in card animation in the CSS layer so the open and the
      // reflow animate as ONE motion
      layoutDuration: reduceMotion ? 0 : MUURI_FLOW_MS,
      layoutEasing: "cubic-bezier(0.22, 1, 0.36, 1)",
      // relayout on window resize (debounced by Muuri itself)
      layoutOnResize: 120,
    })
    gridRef.current = grid
    return () => {
      grid.destroy()
      gridRef.current = null
    }
  }, [childCount])

  // reflow on ANY item size change (expand / collapse / density switch)
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let timer = 0
    const reflow = () => {
      const grid = gridRef.current
      if (!grid) return
      const reduceMotion =
        document.documentElement.classList.contains("al-reduce-motion") ||
        document.documentElement.classList.contains("al-no-transitions")
      grid.refreshItems()
      grid.layout(reduceMotion)
    }
    const schedule = () => {
      // LEADING edge: reflow on the very first frame of the size change so
      // the gliding neighbours start moving WHILE the card expands — the
      // neighbours no longer sit still under the opening content (the
      // overlap-then-move defect)
      if (timer === 0) reflow()
      // TRAILING edge: coalesce the remaining per-frame resize bursts into
      // one settling pass measured at the FINAL height
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        timer = 0
        reflow()
      }, 40)
    }
    const ro = new ResizeObserver(schedule)
    for (const item of Array.from(host.children)) ro.observe(item)
    // observe the host too — a density switch changes item widths at once
    ro.observe(host)
    return () => {
      if (timer !== 0) window.clearTimeout(timer)
      ro.disconnect()
    }
  }, [childCount, density])

  return (
    <div
      ref={hostRef}
      className={cn(
        "al-muuri",
        density === 1 ? "al-muuri-d1" : density === 2 ? "al-muuri-d2" : "al-muuri-d3",
        className,
      )}
    >
      {Children.map(children, (child, i) => (
        <div className="muuri-item" key={i}>
          {child}
        </div>
      ))}
    </div>
  )
}
