import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, ClipboardList, LocateFixed, Route, Stethoscope, Trophy, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CircuitTrace } from '@/features/atlas/components/CircuitTrace'
import { useProgressStore } from '@/stores/progress'
import { speak, speechSupported, stopSpeech } from '@/lib/speech'
import type { Structure } from '@/types/content'
import { circuitOfCase, type ClinicalCase } from '../cases'
import { CIRCUIT_KIND_META, type Circuit } from '../circuits'
import { cn } from '@/lib/utils'

/**
 * CasePanel — the "walk the patient" clinical case run: the presentation
 * vignette, the lesion LOCALIZATION (a structure picked on the live 3D
 * atlas), the circuit TRACE the pathology travels (the circuit engine
 * re-used), and the diagnosis verdict — every verdict grading the mastery
 * store, so a missed localization lands in the unified daily-rounds queue.
 */

type Phase = 'brief' | 'localize' | 'reveal' | 'trace' | 'diagnose' | 'done'

export function CasePanel({
  cases,
  activeId,
  onPick,
  structures,
  circuits,
  selectedSid,
  onFocus,
  onNeedsCanvas,
  onNeedsReading,
  onExit,
  className,
}: {
  /** the cases the current view can complete (localization + circuit resolve) */
  cases: ClinicalCase[]
  /** the running case id, or 'pick' for the chooser */
  activeId: string
  onPick: (id: string) => void
  structures: Structure[]
  circuits: Circuit[]
  /** the live 3D selection — the localization click reads it */
  selectedSid: string | null
  onFocus: (sid: string) => void
  /** the localization step needs the 3D canvas front-and-center (the
   *  reading pane lives on the details tab — the host switches tabs) */
  onNeedsCanvas: () => void
  /** the reveal/diagnose steps read better back on the details tab */
  onNeedsReading: () => void
  onExit: () => void
  className?: string
}) {
  const { t } = useTranslation()
  const [phase, setPhase] = useState<Phase>('brief')
  const [pickedSid, setPickedSid] = useState<string | null>(null)
  const [verdict, setVerdict] = useState<number | null>(null)
  const [scored, setScored] = useState(0)
  const addResult = useProgressStore((s) => s.addResult)
  const lastSelected = useRef<string | null>(null)
  const current = cases.find((c) => c.id === activeId) ?? null
  const circuit = current ? circuitOfCase(current, circuits) : null

  const byId = useMemo(() => {
    const m = new Map<string, Structure>()
    for (const s of structures) m.set(s.id, s)
    return m
  }, [structures])

  // switching cases resets the run
  useEffect(() => {
    setPhase('brief')
    setPickedSid(null)
    setVerdict(null)
    setScored(0)
  }, [activeId])

  // the tab choreography: the localization step wants the 3D canvas on
  // stage; the reveal and the diagnosis want the reading pane back
  useEffect(() => {
    if (phase === 'localize') onNeedsCanvas()
    if (phase === 'reveal' || phase === 'diagnose' || phase === 'done') onNeedsReading()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  useEffect(() => () => stopSpeech(), [])

  // the localization step: the live 3D selection IS the pick (one answer)
  useEffect(() => {
    if (phase !== 'localize' || selectedSid == null || pickedSid != null) return
    if (selectedSid === (lastSelected.current ?? null)) return
    lastSelected.current = selectedSid
    setPickedSid(selectedSid)
  }, [phase, selectedSid, pickedSid])

  // pick the localization structure (one attempt, graded)
  useEffect(() => {
    if (pickedSid == null || !current || phase !== 'localize') return
    const ok = pickedSid === current.localizationSid
    addResult(current.localizationSid, ok)
    if (ok) setScored((n) => n + 1)
    setPhase('reveal')
  }, [pickedSid, current, phase, addResult])

  const localizeOk = current != null && pickedSid === current.localizationSid
  const nameOf = (sid: string) => byId.get(sid)?.name.en ?? sid.replace(/-/g, ' ')

  // ——— the chooser card ———
  if (activeId === 'pick' || !current) {
    return (
      <div className={cn('relative overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-card', className)} aria-label={t('atlas.casePick')}>
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary to-accent" />
        <div className="grid gap-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
              <Stethoscope className="size-4" />
              {t('atlas.casePick')}
            </p>
            <button type="button" onClick={onExit} aria-label={t('common.close')} className="grid size-8 place-items-center rounded-lg text-ink-faint hover:bg-surface-2">
              <X className="size-4" />
            </button>
          </div>
          <div className="grid gap-2">
            {cases.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onPick(c.id)}
                className="w-full rounded-xl border border-line-soft bg-surface-2/40 p-3 text-start transition-colors hover:border-primary/50 hover:bg-surface-2"
              >
                <span className="flex items-center gap-2">
                  <span className="text-sm font-bold text-ink">{t(`atlas.case.${c.id}.title`, { defaultValue: c.title })}</span>
                  <span className="ms-auto rounded-pill bg-primary-soft px-2 py-0.5 text-[0.5625rem] font-black uppercase tracking-wider text-primary">
                    {c.system.replace(/-/g, ' ')}
                  </span>
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-ink-soft">{c.presentation.slice(0, 110)}…</span>
              </button>
            ))}
          </div>
          <p className="m-0 text-[0.625rem] font-semibold text-ink-faint">{t('atlas.caseHint')}</p>
        </div>
      </div>
    )
  }

  // ——— the case brief: the presentation ———
  if (phase === 'brief') {
    return (
      <div className={cn('relative overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-card', className)} aria-label={t('atlas.caseBrief')}>
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary to-accent" />
        <div className="grid gap-3 p-5" data-testid="case-brief">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
              <ClipboardList className="size-4" />
              {t('atlas.caseBrief')}
            </p>
            <button type="button" onClick={onExit} aria-label={t('common.close')} className="grid size-8 place-items-center rounded-lg text-ink-faint hover:bg-surface-2">
              <X className="size-4" />
            </button>
          </div>
          <p className="m-0 text-base font-black">{t(`atlas.case.${current.id}.title`, { defaultValue: current.title })}</p>
          <p className="m-0 text-[13px] leading-relaxed text-ink-soft">{current.presentation}</p>
          <p className="m-0 rounded-xl border border-line-soft bg-surface-2/40 p-3 font-mono text-[0.6875rem] leading-relaxed text-ink-soft" data-testid="case-findings">
            {current.findings}
          </p>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => setPhase('localize')} data-testid="case-start">
              {t('atlas.caseLocalizeStart')}
              <ArrowRight className="size-4" />
            </Button>
            <Button variant="outline" size="sm" onClick={onExit}>
              {t('atlas.caseExit')}
            </Button>
            {speechSupported() && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => speak(`case-${current.id}`, `${current.title}. ${current.presentation}. ${current.findings}`)}
              >
                {t('common.readAloud')}
              </Button>
            )}
          </div>
        </div>
      </div>
    )
  }

  // ——— the localization step: click the lesion on the 3D atlas ———
  if (phase === 'localize') {
    return (
      <div className={cn('relative overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-card', className)} aria-label={t('atlas.caseLocalizeTitle')}>
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary to-accent" />
        <div className="grid gap-3 p-5" data-testid="case-localize">
          <p className="m-0 flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
            <LocateFixed className="size-4" />
            {t('atlas.caseLocalizeTitle')}
          </p>
          <p className="m-0 text-[13px] leading-relaxed text-ink-soft">{t('atlas.caseLocalizeHint')}</p>
          <p className="m-0 rounded-xl bg-amber-soft/50 p-2.5 text-xs leading-relaxed text-ink">{current.findings}</p>
          <p className="m-0 text-[0.625rem] font-semibold text-ink-faint">
            {pickedSid == null ? t('atlas.caseWaitingPick') : t('atlas.casePicked', { name: nameOf(pickedSid) })}
          </p>
        </div>
      </div>
    )
  }

  // ——— the localization reveal: was the pick right, and why ———
  if (phase === 'reveal' && pickedSid != null) {
    return (
      <div className={cn('relative overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-card', className)} aria-label={t('atlas.caseReveal')}>
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary to-accent" />
        <div className="grid gap-3 p-5" data-testid="case-reveal">
          <p className={cn('m-0 text-sm font-black', localizeOk ? 'text-correct' : 'text-wrong')}>
            {localizeOk
              ? t('atlas.caseLocalizeCorrect', { name: nameOf(current.localizationSid) })
              : t('atlas.caseLocalizeWrong', { picked: nameOf(pickedSid), answer: nameOf(current.localizationSid) })}
          </p>
          <p className="m-0 text-[13px] leading-relaxed text-ink-soft">{current.localizationWhy}</p>
          <Button size="sm" onClick={() => setPhase('trace')} data-testid="case-trace-start">
            <Route className="size-4" />
            {t('atlas.caseTraceStart')}
          </Button>
        </div>
      </div>
    )
  }

  // ——— the trace step: the circuit the pathology travels ———
  if (phase === 'trace') {
    if (!circuit) {
      return (
        <div className={cn('rounded-2xl border border-line bg-surface p-5', className)}>
          <p className="m-0 text-sm text-ink-soft">{t('atlas.caseTraceUnavailable')}</p>
          <Button size="sm" className="mt-2" onClick={() => setPhase('diagnose')}>
            {t('atlas.caseDiagnoseStart')}
          </Button>
        </div>
      )
    }
    return (
      <div className={cn('grid gap-2', className)} data-testid="case-trace">
        {/* the pathology's own travel line — then the circuit engine below it */}
        <div className="rounded-2xl border border-primary/40 bg-surface p-5 shadow-card">
          <p className="m-0 flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
            <Route className="size-4" />
            {t('atlas.caseTraceTitle')}
          </p>
          <p className="m-0 pt-1 text-[13px] leading-relaxed text-ink-soft">{current.traceNote}</p>
          <div className="flex items-center gap-2 pt-2">
            <span className={cn('rounded-pill px-2 py-0.5 text-[0.5625rem] font-black uppercase tracking-wider', CIRCUIT_KIND_META[circuit.kind].className)}>
              {t(CIRCUIT_KIND_META[circuit.kind].labelKey)}
            </span>
            <Button size="sm" variant="outline" onClick={() => setPhase('diagnose')} data-testid="case-diagnose-start">
              {t('atlas.caseDiagnoseStart')}
            </Button>
          </div>
        </div>
        <CircuitTrace
          circuits={[circuit]}
          activeId={circuit.id}
          onPick={() => undefined}
          structures={structures}
          onFocus={onFocus}
          onExit={() => setPhase('diagnose')}
        />
      </div>
    )
  }

  // ——— the diagnosis verdict ———
  if (phase === 'diagnose') {
    return (
      <div className={cn('relative overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-card', className)} aria-label={t('atlas.caseDiagnoseTitle')}>
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary to-accent" />
        <div className="grid gap-3 p-5" data-testid="case-diagnose">
          <p className="m-0 flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
            <Stethoscope className="size-4" />
            {t('atlas.caseDiagnoseTitle')}
          </p>
          <p className="m-0 text-[13px] font-bold text-ink">{current.question}</p>
          <div className="grid gap-1.5">
            {current.options.map((opt, i) => {
              const revealed = verdict != null
              const isAnswer = i === current.answer
              const isPicked = verdict === i
              return (
                <button
                  key={i}
                  type="button"
                  disabled={revealed}
                  onClick={() => {
                    setVerdict(i)
                    // the verdict grades the localization structure's mastery too
                    addResult(current.localizationSid, i === current.answer)
                    if (i === current.answer) setScored((n) => n + 1)
                  }}
                  className={cn(
                    'w-full rounded-lg border px-2.5 py-1.5 text-start text-sm font-semibold transition-colors',
                    !revealed && 'border-line-soft bg-surface text-ink hover:border-primary/50 hover:bg-surface-2',
                    revealed && isAnswer && 'border-correct/60 bg-correct-soft text-ink',
                    revealed && isPicked && !isAnswer && 'border-wrong/60 bg-wrong-soft text-ink',
                    revealed && !isAnswer && !isPicked && 'border-line-soft bg-surface text-ink-faint opacity-60',
                  )}
                >
                  {opt}
                </button>
              )
            })}
          </div>
          {verdict != null && (
            <>
              <p className={cn('m-0 text-xs font-semibold', verdict === current.answer ? 'text-correct' : 'text-wrong')} role="status">
                {verdict === current.answer ? t('atlas.caseCorrect') : t('atlas.caseWrong')}
              </p>
              <p className="m-0 text-[13px] leading-relaxed text-ink-soft">{current.explanation}</p>
              <p className="m-0 rounded-lg bg-accent-soft/60 p-2 text-[0.6875rem] leading-relaxed text-ink-soft">
                <span className="font-bold">{t('atlas.caseLens')} </span>
                {current.lens}
              </p>
              <Button size="sm" onClick={() => setPhase('done')} data-testid="case-done">
                {t('atlas.caseFinish')}
                <ArrowRight className="size-4" />
              </Button>
            </>
          )}
        </div>
      </div>
    )
  }

  // ——— the completion card ———
  return (
    <div className={cn('relative overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-card', className)} aria-label={t('atlas.caseDone')}>
      <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary to-accent" />
      <div className="grid gap-3 p-5" data-testid="case-done-card">
        <p className="m-0 flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
          <Trophy className="size-4" />
          {t('atlas.caseDone')}
        </p>
        <p className="m-0 text-base font-black">
          {t(`atlas.case.${current.id}.title`, { defaultValue: current.title })}
          <span className="ml-2 font-mono text-sm text-primary">{scored}/2</span>
        </p>
        <p className="m-0 text-[13px] leading-relaxed text-ink-soft">{current.localizationWhy}</p>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => onPick('pick')}>
            {t('atlas.caseNext')}
          </Button>
          <Button size="sm" onClick={onExit}>
            {t('atlas.caseExit')}
          </Button>
        </div>
      </div>
    </div>
  )
}
