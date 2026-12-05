import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronRight, RefreshCcw, Route, Trophy, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { SpeakButton } from '@/components/common/SpeakButton'
import { ScaleIn } from '@/components/common/Transitions'
import { speak, speechSupported, stopSpeech } from '@/lib/speech'
import { useProgressStore } from '@/stores/progress'
import type { Structure } from '@/types/content'
import { CIRCUIT_KIND_META, type Circuit } from '../circuits'
import { cn } from '@/lib/utils'

/**
 * CircuitTrace — the "trace the circuit" study mode: a narrated walk along
 * one curated flow chain (blood or lymph) with a "where does it arrive
 * next?" quiz at every stop. The connection audit's measured adjacency map
 * supplies both the chain and the answer key; every correct answer flies
 * the camera onto the next structure the flow truly enters.
 */
export function CircuitTrace({
  circuits,
  activeId,
  onPick,
  structures,
  onFocus,
  onExit,
  className,
}: {
  /** the circuits the current view can complete (every stop resolves) */
  circuits: Circuit[]
  /** the running circuit id, or 'pick' to show the chooser */
  activeId: string
  onPick: (id: string) => void
  structures: Structure[]
  onFocus: (sid: string) => void
  onExit: () => void
  className?: string
}) {
  const { t } = useTranslation()
  const [idx, setIdx] = useState(0)
  const [firstTry, setFirstTry] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const circuit = circuits.find((c) => c.id === activeId) ?? null

  const byId = useMemo(() => {
    const m = new Map<string, Structure>()
    for (const s of structures) m.set(s.id, s)
    return m
  }, [structures])

  const steps = circuit?.steps ?? []
  const current = steps.length > 0 ? steps[Math.min(idx, steps.length - 1)] : null
  const next = current ? steps[idx + 1] : undefined
  const last = current ? idx >= steps.length - 1 : false
  const currentStructure = current ? byId.get(current.sid) ?? null : null

  // switching circuits resets the trace
  useEffect(() => {
    setIdx(0)
    setFirstTry(0)
    setPicked(null)
    setDone(false)
  }, [activeId])

  // the quiz options: the true next stop + the curated distractors,
  // position-shuffled once per stop (a seeded-enough stable order per render)
  const options = useMemo(() => {
    if (!next || !current) return []
    const pool = [next.sid, ...current.distractors].filter((sid, i, arr) => arr.indexOf(sid) === i)
    // deterministic shuffle from the stop index so remounts keep the layout
    const seed = idx * 7 + current.sid.length
    return pool
      .map((sid, i) => ({ sid, k: (seed * 31 + i * 17) % 97 }))
      .sort((a, b) => a.k - b.k)
      .map((o) => o.sid)
  }, [current, idx, next])

  const nameOf = (sid: string) => byId.get(sid)?.name.en ?? sid.replace(/-/g, ' ')

  // auto-focus + narrate each stop (the tour's pattern) — guarded so the
  // chooser card renders without a running circuit too
  useEffect(() => {
    if (!currentStructure) return
    onFocus(currentStructure.id)
    if (speechSupported()) {
      speak(`circuit-${current!.sid}`, `${currentStructure.name.en}. ${current!.note}`)
    }
    return () => stopSpeech()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, current?.sid, activeId])

  useEffect(() => () => stopSpeech(), [])

  // ——— the chooser card ———
  if (activeId === 'pick' || !circuit) {
    return (
      <ScaleIn from={0.97} duration={300}>
        <div
          className={cn('relative overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-card', className)}
          aria-label={t('atlas.circuitPick')}
        >
          <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary to-accent" />
          <div className="grid gap-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
                <Route className="size-4" />
                {t('atlas.circuitPick')}
              </p>
              <button
                type="button"
                onClick={onExit}
                aria-label={t('common.close')}
                className="grid size-8 place-items-center rounded-lg text-ink-faint hover:bg-surface-2"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="grid gap-2">
              {circuits.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onPick(c.id)}
                  className="d-flex w-full align-items-start gap-2 rounded-xl border border-line-soft bg-surface-2/40 p-3 text-start transition-colors hover:border-primary/50 hover:bg-surface-2"
                >
                  <span
                    aria-hidden
                    className={cn('mt-0.5 rounded-pill px-2 py-0.5 text-[0.625rem] font-black uppercase tracking-wider', CIRCUIT_KIND_META[c.kind].className)}
                  >
                    {t(CIRCUIT_KIND_META[c.kind].labelKey)}
                  </span>
                  <span className="grid gap-0.5">
                    <span className="text-sm font-bold text-ink">{t(`atlas.circuit.${c.id}.title`, { defaultValue: c.title })}</span>
                    <span className="text-xs leading-relaxed text-ink-soft">{c.blurb}</span>
                  </span>
                  <ChevronRight className="ms-auto mt-1 size-4 shrink-0 text-ink-faint" aria-hidden />
                </button>
              ))}
            </div>
            <p className="m-0 text-[0.625rem] font-semibold text-ink-faint">{t('atlas.circuitHint')}</p>
          </div>
        </div>
      </ScaleIn>
    )
  }

  // a running circuit always carries steps — the guard narrows the stop for TS
  if (!current) return null

  /** Answer the quiz: the pick is recorded, the first correct stop counts,
   *  and every answer grades the mastery store — so a wrong "where next?"
   *  lands the missed structure in the unified daily-rounds queue. */
  const answer = (sid: string) => {
    if (picked != null || !next) return
    // this call is the stop's only attempt — a correct pick here is a first-try
    if (sid === next.sid) setFirstTry((n) => n + 1)
    useProgressStore.getState().addResult(next.sid, sid === next.sid)
    setPicked(sid)
  }

  /** Advance to the next stop (or finish). */
  const advance = () => {
    setPicked(null)
    if (last) {
      setDone(true)
      stopSpeech()
      return
    }
    setIdx((i) => i + 1)
  }

  // ——— the completion card ———
  if (done) {
    const total = steps.length - 1
    const pct = Math.round((firstTry / Math.max(total, 1)) * 100)
    return (
      <ScaleIn from={0.97} duration={300}>
        <div
          className={cn('relative overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-card', className)}
          aria-label={t('atlas.circuitDone')}
        >
          <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary to-accent" />
          <div className="grid gap-3 p-5">
            <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
              <Trophy className="size-4" />
              {t('atlas.circuitDone')}
            </p>
            <p className="mb-0 text-base font-black">
              {t(`atlas.circuit.${circuit.id}.title`, { defaultValue: circuit.title })}
              <span className="ml-2 font-mono text-sm text-primary">
                {firstTry}/{total} · {pct}%
              </span>
            </p>
            <p className="mb-0 text-[13px] leading-relaxed text-ink-soft">{circuit.blurb}</p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => { setIdx(0); setFirstTry(0); setPicked(null); setDone(false) }}>
                <RefreshCcw className="size-4" />
                {t('atlas.circuitRestart')}
              </Button>
              <Button size="sm" onClick={onExit}>
                {t('atlas.circuitExit')}
              </Button>
            </div>
          </div>
        </div>
      </ScaleIn>
    )
  }

  const correctPick = picked != null && next != null && picked === next.sid

  return (
    <ScaleIn key={idx} from={0.97} duration={300}>
      <div
        className={cn('relative overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-card', className)}
        aria-label={t('atlas.circuitTitle')}
      >
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary to-accent" />
        <div className="grid gap-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
              <Route className="size-4" />
              {t(`atlas.circuit.${circuit.id}.title`, { defaultValue: circuit.title })}
            </p>
            <div className="flex items-center gap-1.5">
              <select
                value={activeId}
                onChange={(e) => onPick(e.target.value)}
                aria-label={t('atlas.circuitPick')}
                className="rounded-lg border border-line-soft bg-surface-2 px-1.5 py-1 text-xs font-semibold text-ink"
              >
                {circuits.map((c) => (
                  <option key={c.id} value={c.id}>{t(`atlas.circuit.${c.id}.title`, { defaultValue: c.title })}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={onExit}
                aria-label={t('common.close')}
                className="grid size-8 place-items-center rounded-lg text-ink-faint hover:bg-surface-2"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>

          {/* the progress rail */}
          <div className="flex items-center gap-1" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={idx + 1}>
            {steps.map((s, i) => (
              <span
                key={s.sid + i}
                aria-hidden
                className={cn(
                  'h-1.5 rounded-full transition-all',
                  i === idx ? 'w-7 bg-primary' : i < idx ? 'w-3 bg-primary/50' : 'w-3 bg-line-strong',
                )}
              />
            ))}
            <span className="ml-auto font-mono text-[0.625rem] font-semibold text-ink-faint">
              {idx + 1}/{steps.length}
            </span>
          </div>

          {/* the current stop */}
          <div className="grid gap-1.5">
            <p className="mb-0 text-base font-black leading-tight">
              {currentStructure?.name.en ?? nameOf(current.sid)}
              {currentStructure?.latin.en && (
                <span className="ml-2 text-sm font-medium italic text-ink-faint">{currentStructure.latin.en}</span>
              )}
            </p>
            <p className="mb-0 flex items-start gap-1.5 text-[13px] leading-relaxed text-ink-soft">
              {current.note}
              <SpeakButton
                id={`circuit-${current.sid}`}
                text={`${currentStructure?.name.en ?? nameOf(current.sid)}. ${current.note}`}
                size="sm"
                className="ml-1 shrink-0"
              />
            </p>
          </div>

          {/* the quiz — the "where next?" question (the last stop ends the run) */}
          {next ? (
            <div className="grid gap-1.5 rounded-xl border border-line-soft bg-surface-2/40 p-3">
              <p className="m-0 text-xs font-bold uppercase tracking-wider text-ink-soft">
                {t('atlas.circuitQuestion', { fluid: circuit.fluid })}
              </p>
              <div className="grid gap-1.5">
                {options.map((sid) => {
                  const isCorrect = sid === next.sid
                  const isPicked = picked === sid
                  const revealed = picked != null
                  return (
                    <button
                      key={sid}
                      type="button"
                      disabled={revealed}
                      onClick={() => answer(sid)}
                      className={cn(
                        'd-flex w-full align-items-center gap-2 rounded-lg border px-2.5 py-1.5 text-start text-sm font-semibold transition-colors',
                        !revealed && 'border-line-soft bg-surface text-ink hover:border-primary/50 hover:bg-surface-2',
                        revealed && isCorrect && 'border-correct/60 bg-correct-soft text-ink',
                        revealed && isPicked && !isCorrect && 'border-wrong/60 bg-wrong-soft text-ink',
                        revealed && !isCorrect && !isPicked && 'border-line-soft bg-surface text-ink-faint opacity-60',
                      )}
                    >
                      {revealed && isCorrect && <Check className="size-4 shrink-0 text-correct" aria-hidden />}
                      {revealed && isPicked && !isCorrect && <X className="size-4 shrink-0 text-wrong" aria-hidden />}
                      <span>{nameOf(sid)}</span>
                    </button>
                  )
                })}
              </div>
              {picked != null && (
                <p className={cn('m-0 text-xs font-semibold', correctPick ? 'text-correct' : 'text-wrong')} role="status">
                  {correctPick ? t('atlas.circuitCorrect') : t('atlas.circuitWrong', { next: nameOf(next.sid) })}
                </p>
              )}
            </div>
          ) : null}

          <div className="flex items-center gap-2">
            <Tip label={t('atlas.circuitNext')} hint={t('atlas.circuitHint')}>
              <Button size="sm" disabled={picked == null && !last} onClick={advance}>
                {t('atlas.circuitNext')}
                <ChevronRight className="size-4" />
              </Button>
            </Tip>
            <Button variant="outline" size="sm" onClick={onExit}>
              {t('atlas.circuitExit')}
            </Button>
            <span className="ml-auto font-mono text-[0.625rem] font-semibold text-ink-faint">
              {t('atlas.circuitScore', { correct: firstTry, total: steps.length - 1 })}
            </span>
          </div>
        </div>
      </div>
    </ScaleIn>
  )
}
