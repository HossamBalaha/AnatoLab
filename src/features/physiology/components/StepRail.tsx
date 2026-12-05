import { useTranslation } from 'react-i18next'
import { Check, ListTree } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { PhysiologyFile } from '@/types/content'
import { cn } from '@/lib/utils'

/**
 * StepRail — the physiology lab stepper: numbered stations with labels,
 * durations and done/current/todo states. Click (or focus + Enter) jumps to
 * a step; tooltips preview the narration.
 *
 * `orientation="horizontal"` (default) is the scrollable progress track that
 * rides above the stage on small screens. `orientation="vertical"` is the
 * timeline sidebar shown beside the stage on large screens — the same
 * station language redrawn as the atlas' left rail on the al-lab-rail
 * instrument surface: numbered buttons on a connecting spine, the active
 * station glowing with the primary border, and each narration readable
 * right under its label.
 *
 * Typography ladder (both orientations): station labels at 0.8125rem/700
 * (up from 0.75rem), narration previews at 0.6875rem/500 on a relaxed
 * leading, durations in tabular monospace — every level now reads without
 * squinting while the rail keeps its compact footprint (the al-lab-rail
 * primitive owns the chrome, so the markup stays lean).
 */
export function StepRail({
  file,
  stepIdx,
  onGoto,
  orientation = 'horizontal',
  className,
}: {
  file: PhysiologyFile
  stepIdx: number
  onGoto: (i: number) => void
  /** horizontal = the mobile track above the stage, vertical = the lg+ sidebar timeline. */
  orientation?: 'horizontal' | 'vertical'
  className?: string
}) {
  const { t } = useTranslation()
  const pct = file.steps.length > 1 ? (stepIdx / (file.steps.length - 1)) * 100 : 100

  // the vertical timeline — a sticky-card sidebar with its own intentional
  // internal scrolling (the one component allowed to own a scrollbar, the
  // same contract the atlas structure tree follows)
  if (orientation === 'vertical') {
    return (
      <nav
        aria-label={t('physio.steps')}
        className={cn(
          'al-lab-rail flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl',
          className,
        )}
      >
        {/* card head — station counter + walkthrough progress */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-bg-soft/40 px-3 py-2.5">
          <span className="flex items-center gap-2 text-[0.6875rem] font-black uppercase tracking-wider text-ink-soft">
            <ListTree className="size-4 shrink-0 text-primary" aria-hidden />
            {t('physio.steps')}
          </span>
          <span className="rounded-full bg-primary-soft px-2 py-0.5 font-mono text-[0.6875rem] font-black tabular-nums text-primary">
            {Math.min(stepIdx + 1, file.steps.length)}/{file.steps.length}
          </span>
        </div>
        <ol className="al-scroll-soft relative min-h-0 flex-1 overflow-y-auto overscroll-contain p-2.5">
          {file.steps.map((s, i) => {
            const active = i === stepIdx
            const done = i < stepIdx
            return (
              <li key={s.id} className="relative flex items-start gap-3.5 pb-3">
                {/* the spine segment connecting this station to the next */}
                {i < file.steps.length - 1 && (
                  <span
                    aria-hidden
                    className={cn(
                      'absolute bottom-0 left-[1.0625rem] top-[2.625rem] w-0.5 rounded',
                      done ? 'bg-primary/60' : 'bg-line',
                    )}
                  />
                )}
                {/* the WHOLE station is the click target (not just the number
                    circle): number + label + narration preview sit inside ONE
                    button so a click anywhere on the step jumps to it */}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={() => onGoto(i)}
                      aria-current={active ? 'step' : undefined}
                      className={cn(
                        'group/station relative z-10 flex w-full cursor-pointer items-start gap-3.5 rounded-xl px-1 py-0.5 text-left transition-colors',
                        !active && 'hover:bg-surface-2/70 focus-visible:bg-surface-2/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 grid size-9 shrink-0 place-items-center rounded-full border-2 text-[0.8125rem] font-black tabular-nums transition-all',
                          active
                            ? 'scale-105 border-primary bg-primary text-primary-ink shadow-md ring-4 ring-primary/20'
                            : done
                              ? 'border-primary bg-primary-soft text-primary'
                              : 'border-line bg-surface text-[0.6875rem] text-ink-faint group-hover/station:border-primary/60 group-hover/station:text-ink',
                        )}
                      >
                        {done ? <Check className="size-4" /> : i + 1}
                      </span>
                      <span className={cn('min-w-0 flex-1 rounded-xl px-2.5 py-1.5 transition-colors', active && 'bg-primary-soft/50')}>
                        <p className="flex items-baseline justify-between gap-2">
                          <span
                            className={cn(
                              'line-clamp-2 text-[0.8125rem] font-bold leading-snug',
                              active ? 'text-primary' : done ? 'text-ink' : 'text-ink-soft group-hover/station:text-ink',
                            )}
                          >
                            {s.label.en}
                          </span>
                          {s.duration ? (
                            <span className="shrink-0 rounded-full bg-surface-2 px-1.5 py-px font-mono text-[0.5625rem] font-bold tabular-nums text-ink-faint">
                              {s.duration}s
                            </span>
                          ) : null}
                        </p>
                        <p
                          className={cn(
                            'line-clamp-2 pt-1 text-[0.6875rem] font-medium leading-relaxed',
                            active ? 'text-ink-soft' : 'text-ink-faint',
                          )}
                        >
                          {s.narration.en}
                        </p>
                      </span>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right" className="max-w-52">
                    <p className="font-bold">{s.label.en}</p>
                    <p className="line-clamp-4 text-[0.6875rem] opacity-80">{s.narration.en}</p>
                  </TooltipContent>
                </Tooltip>
              </li>
            )
          })}
        </ol>
        {/* card foot — overall progress through the walkthrough */}
        <div className="shrink-0 border-t border-line bg-bg-soft/40 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2 pb-1.5">
            <span className="text-[0.5625rem] font-black uppercase tracking-wider text-ink-faint">
              {t('physio.walkthrough')}
            </span>
            <span className="font-mono text-[0.625rem] font-black tabular-nums text-primary">
              {Math.round(pct)}%
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
            <span
              className="block h-full rounded-full bg-gradient-to-r from-primary to-primary/70 transition-all duration-500"
              style={{ width: `${Math.max(4, pct)}%` }}
            />
          </div>
        </div>
      </nav>
    )
  }

  return (
    <nav
      aria-label={t('physio.steps')}
      className={cn('al-scroll-soft -mx-1 mb-4 overflow-x-auto px-1 pb-2', className)}
    >
      <ol className="relative flex min-w-max items-start gap-0 pt-1">
        {/* progress track behind the stations */}
        <span
          aria-hidden
          className="absolute left-6 right-6 top-[15px] h-1 rounded bg-line"
        />
        <span
          aria-hidden
          className="absolute left-6 top-[15px] h-1 rounded bg-primary transition-all duration-500"
          style={{ width: `calc((100% - 3rem) * ${pct / 100})` }}
        />
        {file.steps.map((s, i) => {
          const active = i === stepIdx
          const done = i < stepIdx
          return (
            <li key={s.id} className="relative z-10 shrink-0" style={{ width: 152 }}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => onGoto(i)}
                    aria-current={active ? 'step' : undefined}
                    className="group flex w-full flex-col items-center gap-1.5 px-1.5"
                  >
                    <span
                      className={cn(
                        'grid size-8 place-items-center rounded-full border-2 text-xs font-black tabular-nums transition-all',
                        active
                          ? 'scale-110 border-primary bg-primary text-primary-ink shadow-md ring-4 ring-primary/15'
                          : done
                            ? 'border-primary bg-primary-soft text-primary'
                            : 'border-line bg-surface text-[0.6875rem] text-ink-faint group-hover:border-primary/60',
                      )}
                    >
                      {done ? <Check className="size-4" /> : i + 1}
                    </span>
                    <span
                      className={cn(
                        'line-clamp-2 text-center text-[0.75rem] font-bold leading-tight transition-colors',
                        active ? 'text-primary' : 'text-ink-soft group-hover:text-ink',
                      )}
                    >
                      {s.label.en}
                    </span>
                    <span className="rounded-full bg-surface-2 px-1.5 py-px font-mono text-[0.5625rem] font-bold tabular-nums text-ink-faint">
                      {s.duration ? `${s.duration}s` : '—'}
                    </span>
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="max-w-52">
                  <p className="font-bold">{s.label.en}</p>
                  <p className="line-clamp-3 text-[0.6875rem] opacity-80">{s.narration.en}</p>
                </TooltipContent>
              </Tooltip>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
