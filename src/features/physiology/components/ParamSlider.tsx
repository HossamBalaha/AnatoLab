import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { SimParam } from '@/types/content'
import type { ParamAnnotation } from '../formulaMeta'
import { cn } from '@/lib/utils'

/**
 * ParamSlider — a lab bench slider with the physiological reference
 * interval shaded on the track and the value tinted amber (borderline) or
 * red (clearly out of range) when it leaves the normal band, so "learn
 * normal vs pathological" is visible on every drag.
 *
 * The annotation line under each slider ( the lab bench's per-parameter
 * annotation ) carries, entirely derived from the topic's own declared
 * data: the parameter's meaning as the lab's formulas define it, the live
 * in-range / above / below verdict of the current value, and the readouts
 * the slider drives ("→ CO (L/min), EF (%)").
 */
export function ParamSlider({
  param,
  value,
  onChange,
  annotation,
}: {
  param: SimParam
  value: number
  onChange: (v: number) => void
  /** the derived per-parameter annotation ( meaning + driven readouts ) */
  annotation?: ParamAnnotation | null
}) {
  const { t } = useTranslation()
  const hasNormal = !!param.normal && param.normal[1] > param.normal[0]
  const span = param.max - param.min
  const pct = (x: number) => ((x - param.min) / span) * 100
  const decimals = String(param.step).includes('0.0') ? 2 : param.step < 1 ? 1 : 0
  const below = hasNormal && value < param.normal![0]
  const above = hasNormal && value > param.normal![1]
  const outState = below || above
  const margin = Math.max(span * 0.08, Math.abs(param.step))
  // amber while still within a small margin of the healthy band (borderline),
  // red once the value is clearly pathological — reachable on BOTH sides.
  const borderline =
    hasNormal && outState
      ? below
        ? value >= param.normal![0] - margin
        : value <= param.normal![1] + margin
      : false

  return (
    <div className="grid gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <Label className="text-[0.8125rem]">
          {param.label.en} <span className="text-ink-faint">({param.unit})</span>
        </Label>
        <span className="flex items-baseline gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                className={cn(
                  'cursor-help font-mono text-[0.9375rem] font-bold tabular-nums transition-colors',
                  outState
                    ? borderline
                      ? 'text-amber'
                      : 'text-danger'
                    : 'text-primary',
                )}
              >
                {value.toFixed(decimals)}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {t('physio.paramRangeHint', { min: param.min, max: param.max, unit: param.unit })}
            </TooltipContent>
          </Tooltip>
          {hasNormal && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  className={cn(
                    'cursor-help rounded-full px-1.5 py-0.5 text-[0.6875rem] font-bold',
                    outState
                      ? 'bg-accent-soft text-accent'
                      : 'bg-surface-2 text-ink-faint',
                  )}
                >
                  {t('physio.normalShort')} {param.normal![0]}–{param.normal![1]}
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {t('physio.paramRef', { lo: param.normal![0], hi: param.normal![1], unit: param.unit })}
              </TooltipContent>
            </Tooltip>
          )}
        </span>
      </div>
      <div className="relative py-1">
        {/* normal band on the track */}
        {hasNormal && (
          <span
            aria-hidden
            className="absolute inset-x-0 top-1/2 h-2.5 -translate-y-[9px] rounded-full bg-primary/15"
            style={{
              marginLeft: `${pct(param.normal![0])}%`,
              width: `${Math.max(0, pct(param.normal![1]) - pct(param.normal![0]))}%`,
            }}
          />
        )}
        <Slider
          value={[value]}
          min={param.min}
          max={param.max}
          step={param.step}
          onValueChange={(n) => onChange(n[0] ?? param.default)}
          aria-label={param.label.en}
          className="relative"
        />
      </div>

      {/* ——— the annotation line — meaning · live verdict · driven readouts ——— */}
      {/* the drivers row WRAPS as chips: one chip per driven readout, so a long
          list (cao2 (mL/dL), cvo2 (mL/dD), do2 (mL/min)…) flows onto as many
          lines as it needs instead of the old single truncated strip that
          clipped the list to one line (the "not wrapping" defect); the whole
          annotation rides the small-but-readable text-xs face. */}
      {((annotation && (annotation.meaning || annotation.drives.length > 0)) || hasNormal) && (
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-snug">
          {annotation?.meaning && (
            <span className="font-semibold text-ink-faint">{annotation.meaning} —</span>
          )}
          {hasNormal && (
            <span className="font-mono font-semibold text-ink-faint">
              {t('physio.paramRef', { lo: param.normal![0], hi: param.normal![1], unit: param.unit })}
            </span>
          )}
          {hasNormal && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  className={cn(
                    'cursor-help rounded-full px-1.5 py-0.5 text-xs font-bold',
                    outState
                      ? 'bg-accent-soft text-accent'
                      : 'bg-primary-soft text-primary',
                  )}
                >
                  {below
                    ? t('physio.belowRange')
                    : above
                      ? t('physio.aboveRange')
                      : t('physio.inRange')}
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {borderline ? t('physio.paramBorderlineHint') : t('physio.paramVerdictHint')}
              </TooltipContent>
            </Tooltip>
          )}
          {annotation && annotation.drives.length > 0 && (
            <span className="flex flex-wrap items-center gap-1 text-primary/75">
              <ArrowRight className="size-3 shrink-0" aria-hidden />
              <span className="font-semibold">{t('physio.paramDrives')}</span>
              {annotation.drives.map((d) => (
                <span key={d} className="rounded-full border border-primary/20 bg-primary-soft/60 px-1.5 py-0.5 font-mono text-xs font-bold text-primary">
                  {d}
                </span>
              ))}
            </span>
          )}
        </p>
      )}
    </div>
  )
}
