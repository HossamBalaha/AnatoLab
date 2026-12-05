import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { MoreHorizontal } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

/**
 * ResponsiveNav — the primary navigation ladder that NEVER wraps, never
 * scrolls, and never squeezes its labels into stacked lines.
 *
 * Strategy (NAV-OVERFLOW-01): the row always renders icon-first links with
 * `whitespace-nowrap`; measured labels join each link once the viewport
 * reaches the labeled breakpoint (xl). When the number of tabs grows past
 * what the row physically fits — any width — the links that no longer fit
 * collapse into a "More" overflow dropdown (icon + label rows, keyboard
 * reachable, closing on pick and on outside click) instead of wrapping,
 * truncating mid-label, or horizontally scrolling.
 *
 * Measurement: each link's labeled width is measured from a shared canvas
 * context (the same 14px/600 font the row uses) plus its paddings, icon and
 * gap; icon-only width is fixed. A ResizeObserver on the nav row plus a
 * matchMedia listener on the labeled breakpoint recompute the visible count
 * on every resize, language switch (label lengths change) and route change
 * (the active link may carry a bolder treatment).
 */

/** One row of the ladder. */
export interface NavItem {
  to: string
  label: string
  hint: string
  Icon: React.ComponentType<{ className?: string }>
  /** PIN-MORE: a pinned row NEVER joins the direct ladder — it always
   *  lives inside the "More" dropdown (the About page rides there so the
   *  primary row stays a pure study ladder while About stays reachable). */
  pinned?: boolean
}

/** The shared text-measuring canvas (lazily created). */
let measureCtx: CanvasRenderingContext2D | null = null

/** Measure a label's rendered width at the row's own font (600 14px). */
function measureText(text: string): number {
  if (measureCtx == null) {
    const canvas = document.createElement('canvas')
    measureCtx = canvas.getContext('2d')
  }
  if (measureCtx == null) return text.length * 8
  measureCtx.font = '600 0.875rem system-ui, sans-serif'
  return measureCtx.measureText(text).width
}

/** Labeled-breakpoint: labels join the icons from this width up. */
const LABELED_QUERY = '(min-width: 1280px)'

/** Fixed geometry of one row link (matches the classes below). */
const ICON_ONLY_W = 44
const LINK_GAP = 4
const LINK_PAD = 24 // 12px left + 12px right (px-[0.75rem])
const ICON_W = 16
const ICON_GAP = 8
/** Safety margin over the measured text (subpixel + font variance). */
const TEXT_SAFETY = 2

/** The "More" button width in each mode. */
const MORE_W_ICON = 44
const MORE_W_LABELED = 104

/**
 * ResponsiveNav — the overflow-aware link row.
 */
export function ResponsiveNav({ items }: { items: NavItem[] }) {
  const { t } = useTranslation()
  const location = useLocation()
  const navRef = useRef<HTMLElement | null>(null)

  // The row's available inner width (observed, not assumed).
  const [available, setAvailable] = useState(0)
  // Whether labels ride the icons (xl+).
  const [labeled, setLabeled] = useState(
    () => typeof matchMedia !== 'undefined' && matchMedia(LABELED_QUERY).matches,
  )

  // The overflow dropdown's open state.
  const [moreOpen, setMoreOpen] = useState(false)

  // Observe the row's width and the labeled breakpoint.
  useEffect(() => {
    const el = navRef.current
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0
      setAvailable(w)
    })
    if (el) ro.observe(el)
    const mq = matchMedia(LABELED_QUERY)
    const onMq = () => setLabeled(mq.matches)
    mq.addEventListener('change', onMq)
    return () => {
      ro.disconnect()
      mq.removeEventListener('change', onMq)
    }
  }, [])

  // Measure every link's width in BOTH modes (labels change with language).
  // PIN-MORE: only the ladder (unpinned) rows measure — pinned rows never
  // join the fit loop, so their widths are irrelevant to the computation.
  const widths = useMemo(() => {
    return items
      .filter((i) => i.pinned !== true)
      .map(({ label }) => {
        const textW = measureText(label) + TEXT_SAFETY
        return {
          icon: ICON_ONLY_W,
          labeled: LINK_PAD + ICON_W + ICON_GAP + textW,
        }
      })
    // re-measure when the language flips (labels re-rendered)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, t])

  // How many links fit: cumulative widths + the More button when it appears.
  // PIN-MORE: pinned rows are lifted out of the fit loop entirely — they
  // only ever render inside the dropdown, so the ladder measures the
  // unpinned rows alone.
  const { visibleCount, overflow } = useMemo(() => {
    const ladder = items.filter((i) => i.pinned !== true)
    const pinned = items.filter((i) => i.pinned === true)
    if (available <= 0) return { visibleCount: ladder.length, overflow: pinned }
    let used = 0
    let count = 0
    for (let i = 0; i < ladder.length; i++) {
      const w = widths[i][labeled ? 'labeled' : 'icon'] + (i > 0 ? LINK_GAP : 0)
      const moreW = labeled ? MORE_W_LABELED : MORE_W_ICON
      // The link fits if it AND (a More button, should it become necessary) still fit.
      if (used + w + LINK_GAP + moreW <= available || i === 0) {
        used += w
        count++
      } else break
    }
    const ladderOverflow = ladder.slice(count)
    return { visibleCount: count, overflow: [...ladderOverflow, ...pinned] }
  }, [available, widths, labeled, items])

  // The dropdown closes on any navigation and on outside pointerdowns.
  useEffect(() => setMoreOpen(false), [location.pathname])
  useEffect(() => {
    if (!moreOpen) return
    const onDown = (e: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setMoreOpen(false)
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [moreOpen])

  // Keyboard: Escape closes the dropdown.
  useEffect(() => {
    if (!moreOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [moreOpen])

  // Force a remeasure after the first layout (canvas fonts may load late).
  const [remeasureTick, setRemeasureTick] = useState(0)
  useLayoutEffect(() => {
    const raf = requestAnimationFrame(() => setRemeasureTick((n) => n + 1))
    return () => cancelAnimationFrame(raf)
  }, [])
  void remeasureTick

  const isActive = (to: string) =>
    location.pathname === to || location.pathname.startsWith(`${to}/`)

  /** One direct row link — labeled or icon-only, never wrapped. */
  const rowLink = ({ to, label, hint, Icon }: NavItem) => {
    const active = isActive(to)
    return (
      <Tooltip key={to}>
        <TooltipTrigger asChild>
          <Link
            to={to}
            aria-label={label}
            aria-current={active ? 'page' : undefined}
            data-testid={`nav-link-${to.replace(/\//g, '').replace(':', '-')}`}
            className={cn(
              'flex h-11 items-center gap-2 whitespace-nowrap rounded-xl px-[0.75rem] text-sm font-semibold transition-colors',
              active ? 'bg-primary-soft text-primary' : 'text-ink-soft hover:bg-surface-2 hover:text-ink',
            )}
          >
            <Icon className={cn('size-4 shrink-0', active && 'text-primary')} />
            <span className="hidden whitespace-nowrap xl:inline">{label}</span>
          </Link>
        </TooltipTrigger>
        <TooltipContent>
          <p className="font-bold">{label}</p>
          <p className="text-[0.6875rem] opacity-80">{hint}</p>
        </TooltipContent>
      </Tooltip>
    )
  }

  return (
    <nav ref={navRef} aria-label={t('nav.primary')} className="hidden min-w-0 flex-1 items-center gap-1 md:flex">
      {/* the direct ladder — the links that physically fit */}
      <div className="flex min-w-0 items-center gap-1">
        {items
          .filter((i) => i.pinned !== true)
          .slice(0, visibleCount)
          .map(rowLink)}
      </div>

      {/* the overflow — everything that no longer fits plus the pinned rows,
          never wrapped; the dropdown stays mounted even when only pinned
          rows ride it (About stays reachable at every viewport width) */}
      {overflow.length > 0 && (
        <div className="relative">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={t('nav.more')}
                aria-expanded={moreOpen}
                aria-haspopup="true"
                data-testid="nav-more-button"
                className={cn(
                  'flex h-11 items-center gap-2 whitespace-nowrap rounded-xl px-[0.75rem] text-sm font-semibold transition-colors',
                  moreOpen
                    ? 'bg-primary-soft text-primary'
                    : 'text-ink-soft hover:bg-surface-2 hover:text-ink',
                )}
                onClick={() => setMoreOpen((v) => !v)}
              >
                <MoreHorizontal className="size-4 shrink-0" />
                <span className="hidden whitespace-nowrap xl:inline">{t('nav.more')}</span>
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p className="font-bold">{t('nav.more')}</p>
              <p className="text-[0.6875rem] opacity-80">{t('nav.moreHint')}</p>
            </TooltipContent>
          </Tooltip>

          {/* the floating dropdown — above all content, closed on pick */}
          {moreOpen && (
            <div
              role="menu"
              aria-label={t('nav.more')}
              data-testid="nav-more-menu"
              className="absolute left-0 top-[calc(100%+8px)] z-50 min-w-56 rounded-2xl border border-line bg-surface p-1.5 shadow-2xl"
            >
              {overflow.map(({ to, label, hint, Icon }) => {
                const active = isActive(to)
                return (
                  <Link
                    key={to}
                    to={to}
                    role="menuitem"
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors',
                      active ? 'bg-primary-soft text-primary' : 'text-ink-soft hover:bg-surface-2 hover:text-ink',
                    )}
                    title={hint}
                  >
                    <Icon className={cn('size-4 shrink-0', active && 'text-primary')} />
                    {label}
                  </Link>
                )
              })}
            </div>
          )}
        </div>
      )}
    </nav>
  )
}
