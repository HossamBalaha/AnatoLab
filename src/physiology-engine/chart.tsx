/**
 * uPlot React wrapper (JSX lives here — graphs.ts stays pure data).
 *
 * - Responsive: the chart always measures its container (ResizeObserver),
 *   so graphs can never overflow their card, at any viewport.
 * - Optional playhead: an x value (data coords) rendered as a uPlot cursor
 *   line — driven by the sim runner ticks.
 * - Optional drag-to-seek: when `onSeek` is set, dragging on the plot area
 *   maps the pointer position back to data space (both x and y, so parametric
 *   loops can seek by "nearest loop point") and calls onSeek (bidirectional
 *   playhead).
 * - Optional phase bands: vertical shaded spans (e.g. cardiac systole) drawn
 *   behind the grid via a drawClear hook — the active phase reads at a glance.
 * - `refreshKey`: bump this (e.g. a tick counter) after mutating
 *   `spec.data` in place — the chart calls setData() without recreating,
 *   which is how the "you are here" operating-point series stays live.
 */
import { useEffect, useRef } from 'react'
import uPlot from 'uplot'
// uPlot's own stylesheet is REQUIRED — without it the chart's stacked DOM
// (under/over canvases, axes, cursor layers) flows vertically instead of
// overlaying, so every graph on every lab page renders misplaced.
import 'uplot/dist/uPlot.min.css'
import type { GraphSpec } from './graphs'

/** The hover tooltip's own stylesheet — a floating annotation card that
 *  follows the cursor and shows the exact x value plus every series value
 *  at the hovered data point, so the numbers always read at a glance
 *  (never only inside the legend). */
const TOOLTIP_STYLE = `
.al-chart-tip {
  position: absolute;
  z-index: 30;
  pointer-events: none;
  max-width: 15rem;
  padding: 0.375rem 0.625rem;
  border-radius: 0.5rem;
  border: 1px solid var(--line, #dfe6e2);
  background: var(--surface, #ffffff);
  color: var(--ink, #20261f);
  box-shadow: 0 0.25rem 0.75rem rgb(0 0 0 / 14%);
  font: 600 11px/1.45 system-ui, sans-serif;
  white-space: nowrap;
  transition: opacity 120ms ease;
  opacity: 0;
}
.al-chart-tip.is-live { opacity: 1; }
.al-chart-tip-x {
  display: block;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  padding-bottom: 0.125rem;
  border-bottom: 1px solid var(--line, #dfe6e2);
  margin-bottom: 0.25rem;
}
.al-chart-tip-row {
  display: flex;
  align-items: center;
  gap: 0.375rem;
}
.al-chart-tip-dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 999px;
  flex-shrink: 0;
}
.al-chart-tip-label { opacity: 0.75; overflow: hidden; text-overflow: ellipsis; }
.al-chart-tip-val {
  margin-left: auto;
  padding-left: 0.75rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
`

/** Inject the tooltip stylesheet exactly once. */
let tooltipStyleInjected = false
function injectTooltipStyle() {
  if (tooltipStyleInjected || typeof document === 'undefined') return
  const style = document.createElement('style')
  style.textContent = TOOLTIP_STYLE
  document.head.appendChild(style)
  tooltipStyleInjected = true
}

/** Format one hovered value the way the axis already shows it. */
function tipValue(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—'
  if (Math.abs(v) >= 1000) return v.toLocaleString(undefined, { maximumFractionDigits: 0 })
  if (Math.abs(v) >= 10) return v.toFixed(1)
  return v.toFixed(2).replace(/\.?0+$/, '')
}

export function UPlotChart({
  spec,
  height = 220,
  playhead,
  onSeek,
  onReady,
  refreshKey,
}: {
  spec: GraphSpec
  /** the chart's pixel height — wins over the spec opts' own height */
  height?: number
  /** x position (data coords) of the playhead cursor line, if any */
  playhead?: number | null
  /** when set, dragging on the chart seeks the sim to that (x, y) point */
  onSeek?: (x: number, y: number) => void
  /** called with the live uPlot instance right after creation */
  onReady?: (u: uPlot) => void
  /** change this value after mutating spec.data in place → cheap setData */
  refreshKey?: number
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const upRef = useRef<uPlot | null>(null)
  const liveRef = useRef<{ onSeek?: (x: number, y: number) => void; onReady?: (u: uPlot) => void }>({})
  liveRef.current = { onSeek, onReady }

  // create / recreate the chart when the spec (series or opts) changes
  useEffect(() => {
    if (!hostRef.current) return
    const w = hostRef.current.clientWidth || 560
    const baseOpts = spec.opts as Partial<uPlot.Options>
    // Translate the declarative bar marker into uPlot 1.6's path-builder
    // API — graphs.ts stays pure data and never imports the chart library.
    const rawSeries = (baseOpts.series as Record<string, unknown>[] | undefined) ?? []
    const series = rawSeries.map((s) => {
      // Only bar-marked series are remapped; everything else passes through.
      if (s?.drawStyle !== 'bars') return s
      const barWidth = typeof s.barWidth === 'number' ? s.barWidth : 0.6
      const { drawStyle: _drawStyle, barWidth: _barWidth, ...rest } = s
      void _drawStyle
      void _barWidth
      // the bars path builder draws one rounded bar per x band (the static
      // factory always exists on the uPlot default export)
      const barsBuilder = uPlot.paths.bars
      return {
        ...rest,
        paths: barsBuilder ? barsBuilder({ size: [barWidth], radius: 0.12 }) : undefined,
      }
    })
    const opts: uPlot.Options = {
      // width / height AFTER the spread so the React props always win — the
      // enlarged live-viewer chart passes a taller height while the spec's
      // own opts carry the compact card height
      ...baseOpts,
      width: w,
      height,
      series,
      // seeking replaces uPlot's built-in drag behaviour when wired
      cursor: liveRef.current.onSeek
        ? { drag: { x: false, y: false } }
        : (baseOpts.cursor ?? { drag: { x: true, y: false } }),
    } as uPlot.Options

    // ——— the hover annotation layer (the lab plots' hover contract) ———
    // A floating tooltip follows the cursor: the x value at the hovered
    // column plus every series' exact number and its color dot, so the
    // annotations read at the point itself, never only in the legend.
    injectTooltipStyle()
    const tip = document.createElement('div')
    tip.className = 'al-chart-tip'
    tip.setAttribute('role', 'status')
    tip.setAttribute('aria-hidden', 'true')
    hostRef.current.appendChild(tip)
    const baseHooks = baseOpts.hooks as Record<string, unknown[]> | undefined
    const buildTooltip = (u: uPlot) => {
      // no hovered index (cursor left the plot) — fade the card out
      const cursorLeft = u.cursor.left ?? -1
      const cursorTop = u.cursor.top ?? 0
      if (u.cursor.idx == null || cursorLeft < 0) {
        tip.classList.remove('is-live')
        return
      }
      const idx = u.cursor.idx
      const rows: string[] = []
      for (let i = 1; i < u.series.length; i++) {
        const s = u.series[i]
        if (s?.show === false) continue
        const raw = (u.data[i] as (number | null)[] | undefined)?.[idx]
        if (raw == null || !Number.isFinite(raw)) continue
        const stroke = typeof s?.stroke === 'string' ? s.stroke : '#0e8f86'
        rows.push(
          `<span class="al-chart-tip-row"><span class="al-chart-tip-dot" style="background:${stroke}"></span>` +
            `<span class="al-chart-tip-label">${s?.label ?? ''}</span>` +
            `<span class="al-chart-tip-val">${tipValue(raw)}</span></span>`,
        )
      }
      if (rows.length === 0) {
        tip.classList.remove('is-live')
        return
      }
      // the x headline — the axis's own label when the series carries one
      const xRaw = (u.data[0] as (number | null)[] | undefined)?.[idx]
      const xLabel = (spec.opts.series as { label?: string }[] | undefined)?.[0]?.label ?? 'x'
      const xHead = `<span class="al-chart-tip-x">${xLabel ? `${xLabel}: ` : ''}${tipValue(xRaw)}</span>`
      tip.innerHTML = xHead + rows.join('')
      // clamp the card inside the chart, following the cursor with a lead —
      // the cursor coords are relative to the plot's over-canvas, so the
      // tooltip (anchored to the host) rides at the canvas's own offset
      const over = hostRef.current?.querySelector('canvas.u-over')
      const hostRect = hostRef.current?.getBoundingClientRect()
      const overRect = over?.getBoundingClientRect()
      const offX = overRect && hostRect ? overRect.left - hostRect.left : 0
      const offY = overRect && hostRect ? overRect.top - hostRect.top : 0
      const tipW = tip.offsetWidth || 120
      const tipH = tip.offsetHeight || 48
      let left = cursorLeft + offX + 14
      if (left + tipW > (hostRect?.width ?? u.width) - 8) left = cursorLeft + offX - tipW - 14
      const top = Math.max(8, Math.min((hostRect?.height ?? u.height) - tipH - 8, cursorTop + offY - tipH - 10))
      tip.style.left = `${Math.max(0, left)}px`
      tip.style.top = `${top}px`
      tip.classList.add('is-live')
    }
    opts.hooks = {
      ...(baseOpts.hooks as object),
      setCursor: [...((baseHooks?.setCursor as object[] | undefined) ?? []), buildTooltip],
    } as uPlot.Options['hooks']

    // phase bands — translucent vertical spans drawn behind everything
    const phases = spec.phases
    if (phases && phases.length > 0) {
      const bandHook = (u: uPlot) => {
        const ctx = u.ctx
        const [minY, maxY] = u.bbox.height > 0
          ? [u.bbox.top, u.bbox.top + u.bbox.height]
          : [0, u.height]
        for (const band of phases) {
          // canvas-relative (third arg true) — the plot-relative form drew
          // every band shifted left under the y-axis by the axis width
          const x0 = u.valToPos(band.from, 'x', true)
          const x1 = u.valToPos(band.to, 'x', true)
          if (!Number.isFinite(x0) || !Number.isFinite(x1)) continue
          const left = Math.min(x0, x1)
          const width = Math.abs(x1 - x0)
          if (width <= 0) continue
          ctx.save()
          ctx.fillStyle = band.color ?? 'rgba(14, 143, 134, 0.10)'
          ctx.fillRect(left, minY, width, maxY - minY)
          ctx.restore()
        }
      }
      opts.hooks = {
        // preserve the tooltip's setCursor hook when the bands join in
        ...(opts.hooks as object),
        drawClear: [
          ...(((opts.hooks as { drawClear?: ((self: uPlot) => void)[] })?.drawClear ?? [])),
          bandHook,
        ],
      } as uPlot.Options['hooks']
    }

    // horizontal y bands — the y-axis reference corridor (e.g. the normal
    // EPO band on a scenario map), drawn with the same soft wash
    const yPhases = spec.yPhases
    if (yPhases && yPhases.length > 0) {
      const yBandHook = (u: uPlot) => {
        const ctx = u.ctx
        const [minX, maxX] = u.bbox.width > 0
          ? [u.bbox.left, u.bbox.left + u.bbox.width]
          : [0, u.width]
        for (const band of yPhases) {
          const y0 = u.valToPos(band.from, 'y', true)
          const y1 = u.valToPos(band.to, 'y', true)
          if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue
          const top = Math.min(y0, y1)
          const height = Math.abs(y1 - y0)
          if (height <= 0) continue
          ctx.save()
          ctx.fillStyle = band.color ?? 'rgba(14, 143, 134, 0.10)'
          ctx.fillRect(minX, top, maxX - minX, height)
          ctx.restore()
        }
      }
      opts.hooks = {
        ...(opts.hooks as object),
        drawClear: [
          ...(((opts.hooks as { drawClear?: ((self: uPlot) => void)[] })?.drawClear ?? [])),
          yBandHook,
        ],
      } as uPlot.Options['hooks']
    }

    // point labels — per-series text beside each non-null datum (the
    // scenario maps name their authored points); drawn in the draw pass so
    // the text sits on top of the scatter
    const pointLabels = spec.pointLabels
    if (pointLabels && pointLabels.length > 0) {
      const labelHook = (u: uPlot) => {
        const ctx = u.ctx
        ctx.save()
        ctx.font = '600 10px system-ui, sans-serif'
        ctx.textBaseline = 'middle'
        // uPlot leaves its own tick-label alignment on the shared context —
        // without resetting it every label draws RIGHT-aligned at the x we
        // computed and reads as sitting left of its point
        ctx.textAlign = 'left'
        for (const group of pointLabels) {
          const seriesIdx = group.series
          if (seriesIdx < 1 || seriesIdx >= u.series.length) continue
          const s = u.series[seriesIdx]
          if (s?.show === false) continue
          const stroke = typeof s?.stroke === 'string' ? s.stroke : '#0e8f86'
          const xs = u.data[0] as (number | null | undefined)[] | undefined
          const ys = u.data[seriesIdx] as (number | null | undefined)[] | undefined
          if (xs == null || ys == null) continue
          for (let i = 0; i < Math.min(xs.length, group.texts.length); i++) {
            const text = group.texts[i]
            const xRaw = xs[i]
            const yRaw = ys[i]
            if (text == null || text.length === 0) continue
            if (xRaw == null || yRaw == null || !Number.isFinite(xRaw) || !Number.isFinite(yRaw)) continue
            // CANVAS-relative positions (valToPos's third arg): without it
            // the call returns PLOT-area pixels and every label draws
            // shifted out under the y-axis (the leftmost point's label
            // vanished; only its tail peeked past the axis)
            const px = u.valToPos(xRaw, 'x', true)
            const py = u.valToPos(yRaw, 'y', true)
            if (!Number.isFinite(px) || !Number.isFinite(py)) continue
            // truncate very long names so one label can never swallow the plot
            const short = text.length > 22 ? `${text.slice(0, 21)}…` : text
            const w = ctx.measureText(short).width
            // CLAMPED-SEAT: the label rides 9px right of its point and is
            // then CLAMPED inside the plot's own right edge — a flip
            // (drawing left of the point) proved unreliable across redraws
            // and put the leftmost points' labels under the y-axis
            const left = px + 9
            const rightEdge = u.bbox.left + u.bbox.width - 4
            const drawX = left + w > rightEdge ? Math.max(u.bbox.left + 4, rightEdge - w) : left
            ctx.fillStyle = stroke
            ctx.globalAlpha = 0.92
            ctx.fillText(short, drawX, py)
            ctx.globalAlpha = 1
          }
        }
        ctx.restore()
      }
      opts.hooks = {
        ...(opts.hooks as object),
        draw: [
          ...(((opts.hooks as { draw?: ((self: uPlot) => void)[] })?.draw ?? [])),
          labelHook,
        ],
      } as uPlot.Options['hooks']
    }

    upRef.current?.destroy()
    upRef.current = new uPlot(opts, spec.data as unknown as uPlot.AlignedData, hostRef.current)
    // hand the live instance to the parent (the enlarged viewer's zoom
    // buttons read the chart's current scales from it)
    if (liveRef.current.onReady) liveRef.current.onReady(upRef.current)

    let cleanupSeek: (() => void) | undefined
    if (liveRef.current.onSeek) {
      const canvas = hostRef.current.querySelector('canvas.u-over') as HTMLCanvasElement | null
      if (canvas) {
        let dragging = false
        // map a pointer event to data coordinates (x always, y via the first
        // value scale) — parametric loops need both to find the nearest point
        const toXY = (ev: PointerEvent): { x: number; y: number } | null => {
          const up = upRef.current
          if (!up) return null
          const rect = canvas.getBoundingClientRect()
          const px = ((ev.clientX - rect.left) / rect.width) * up.width
          const py = ((ev.clientY - rect.top) / rect.height) * up.height
          const x = up.posToVal(px, 'x')
          const minX = up.scales.x?.min ?? 0
          const maxX = up.scales.x?.max ?? 1
          const clampedX = Math.max(minX, Math.min(maxX, x))
          const series = (spec.opts.series as { scale?: string }[] | undefined)?.[1]
          const yScale = series?.scale ?? 'y'
          const y = up.posToVal(py, yScale)
          const minY = up.scales[yScale]?.min ?? 0
          const maxY = up.scales[yScale]?.max ?? 1
          const clampedY = Math.max(minY, Math.min(maxY, y))
          return { x: clampedX, y: clampedY }
        }
        const down = (ev: PointerEvent) => {
          dragging = true
          const p = toXY(ev)
          if (p) liveRef.current.onSeek?.(p.x, p.y)
        }
        const move = (ev: PointerEvent) => {
          if (!dragging) return
          const p = toXY(ev)
          if (p) liveRef.current.onSeek?.(p.x, p.y)
        }
        const up = () => {
          dragging = false
        }
        canvas.style.cursor = 'ew-resize'
        canvas.addEventListener('pointerdown', down)
        canvas.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
        cleanupSeek = () => {
          canvas.removeEventListener('pointerdown', down)
          canvas.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
        }
      }
    }
    return () => {
      cleanupSeek?.()
      // the tooltip element leaves with the chart it serves
      tip.remove()
      upRef.current?.destroy()
      upRef.current = null
    }
  }, [spec, height])

  // keep the size glued to the container width (never overflow)
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const apply = () => {
      const up = upRef.current
      if (up && host.clientWidth > 0) up.setSize({ width: host.clientWidth, height })
    }
    apply()
    const ro = new ResizeObserver(apply)
    ro.observe(host)
    return () => ro.disconnect()
  }, [height, spec])

  // cheap in-place data refresh (mutated spec.data) without recreation
  useEffect(() => {
    if (refreshKey == null) return
    upRef.current?.setData(spec.data as unknown as uPlot.AlignedData)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey])

  // playhead cursor line driven from outside (runner ticks)
  useEffect(() => {
    const up = upRef.current
    if (!up) return
    if (playhead == null || !Number.isFinite(playhead)) return
    try {
      const px = up.valToPos(playhead, 'x')
      if (Number.isFinite(px)) up.setCursor({ left: px, top: 0 })
    } catch {
      /* scales not ready yet — next tick retries */
    }
  }, [playhead, refreshKey])

  return (
    <div className="relative w-full" aria-label={spec.title} role="img">
      {/* al-chart fixes uPlot's `width: min-content` default so the chart
          fills its card like every other surface in the app */}
      <div ref={hostRef} className="relative w-full [&_.uplot]:w-full" />
    </div>
  )
}
