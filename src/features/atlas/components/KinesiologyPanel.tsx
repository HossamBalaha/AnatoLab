import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDownUp, ChevronRight, Dumbbell, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScaleIn } from '@/components/common/Transitions'
import { speak, speechSupported, stopSpeech } from '@/lib/speech'
import type { Structure } from '@/types/content'
import { cn } from '@/lib/utils'

/**
 * KinesiologyPanel — the muscular view's movement lab: joint-movement
 * presets (shoulder abduction, elbow flexion, knee extension…), each walking
 * its prime movers — focus + contraction pulse in the 3D view, with the
 * origin → insertion path and the antagonists named as the brakes. Every
 * mover's O/I is read LIVE from its own content card (never re-typed here).
 */

interface Mover {
  sid: string
  role: 'prime' | 'synergist' | 'antagonist'
}

interface Movement {
  id: string
  /** i18n-free titles — anatomy is Latin everywhere */
  title: string
  joint: string
  movers: Mover[]
}

const MOVEMENTS: Movement[] = [
  {
    id: 'shoulder-abduction',
    title: 'Shoulder abduction',
    joint: 'glenohumeral',
    movers: [
      { sid: 'deltoid', role: 'prime' },
      { sid: 'trapezius', role: 'synergist' },
      { sid: 'latissimus-dorsi', role: 'antagonist' },
    ],
  },
  {
    id: 'elbow-flexion',
    title: 'Elbow flexion',
    joint: 'humeroulnar',
    movers: [
      { sid: 'biceps-brachii', role: 'prime' },
      { sid: 'triceps-brachii', role: 'antagonist' },
    ],
  },
  {
    id: 'elbow-extension',
    title: 'Elbow extension',
    joint: 'humeroulnar',
    movers: [
      { sid: 'triceps-brachii', role: 'prime' },
      { sid: 'biceps-brachii', role: 'antagonist' },
    ],
  },
  {
    id: 'hip-flexion',
    title: 'Hip flexion',
    joint: 'hip',
    movers: [
      { sid: 'iliopsoas', role: 'prime' },
      { sid: 'sartorius', role: 'synergist' },
      { sid: 'gluteus-maximus', role: 'antagonist' },
    ],
  },
  {
    id: 'hip-extension',
    title: 'Hip extension',
    joint: 'hip',
    movers: [
      { sid: 'gluteus-maximus', role: 'prime' },
      { sid: 'biceps-femoris', role: 'synergist' },
      { sid: 'iliopsoas', role: 'antagonist' },
    ],
  },
  {
    id: 'knee-extension',
    title: 'Knee extension',
    joint: 'tibiofemoral',
    movers: [
      { sid: 'quadriceps-femoris', role: 'prime' },
      { sid: 'biceps-femoris', role: 'antagonist' },
    ],
  },
  {
    id: 'knee-flexion',
    title: 'Knee flexion',
    joint: 'tibiofemoral',
    movers: [
      { sid: 'biceps-femoris', role: 'prime' },
      { sid: 'semitendinosus', role: 'synergist' },
      { sid: 'quadriceps-femoris', role: 'antagonist' },
    ],
  },
  {
    id: 'plantarflexion',
    title: 'Ankle plantarflexion',
    joint: 'talocrural',
    movers: [
      { sid: 'gastrocnemius', role: 'prime' },
      { sid: 'soleus', role: 'synergist' },
      { sid: 'tibialis-anterior', role: 'antagonist' },
    ],
  },
  {
    id: 'dorsiflexion',
    title: 'Ankle dorsiflexion',
    joint: 'talocrural',
    movers: [
      { sid: 'tibialis-anterior', role: 'prime' },
      { sid: 'gastrocnemius', role: 'antagonist' },
    ],
  },
  {
    id: 'trunk-flexion',
    title: 'Trunk flexion',
    joint: 'intervertebral',
    movers: [
      { sid: 'rectus-abdominis', role: 'prime' },
      { sid: 'external-oblique', role: 'synergist' },
      { sid: 'erector-spinae', role: 'antagonist' },
    ],
  },
  {
    id: 'trunk-extension',
    title: 'Trunk extension',
    joint: 'intervertebral',
    movers: [
      { sid: 'erector-spinae', role: 'prime' },
      { sid: 'rectus-abdominis', role: 'antagonist' },
    ],
  },
  {
    id: 'scapular-upward',
    title: 'Scapular upward rotation',
    joint: 'scapulothoracic',
    movers: [
      { sid: 'serratus-anterior', role: 'prime' },
      { sid: 'trapezius', role: 'synergist' },
    ],
  },
]

/** The live origin/insertion of a mover, read from its own card. */
function originInsertion(s: Structure | undefined): { origin?: string; insertion?: string } {
  const out: { origin?: string; insertion?: string } = {}
  for (const item of s?.deepRef.en ?? []) {
    if (/^origin/i.test(item.k)) out.origin = item.v
    if (/^insertion/i.test(item.k)) out.insertion = item.v
  }
  return out
}

export function KinesiologyPanel({
  structures,
  onFocus,
  onExit,
  className,
}: {
  structures: Structure[]
  onFocus: (sid: string) => void
  onExit: () => void
  className?: string
}) {
  const { t } = useTranslation()
  const [moveId, setMoveId] = useState<string | null>(null)
  const [moverIdx, setMoverIdx] = useState(0)
  const byId = useMemo(() => {
    const m = new Map<string, Structure>()
    for (const s of structures) m.set(s.id, s)
    return m
  }, [structures])

  const movement = moveId != null ? MOVEMENTS.find((m) => m.id === moveId) ?? null : null
  // only the movers this view's card set actually carries (a missing card
  // never breaks the walk — it just doesn't join it)
  const movers = useMemo(
    () => (movement ? movement.movers.filter((m) => byId.has(m.sid)) : []),
    [movement, byId],
  )
  const current = movers.length > 0 ? movers[Math.min(moverIdx, movers.length - 1)] : null
  const currentCard = current ? byId.get(current.sid) : undefined
  const oi = originInsertion(currentCard)

  // switching presets resets the walk
  useEffect(() => {
    setMoverIdx(0)
  }, [moveId])

  // each mover: focus + contraction in the 3D view + narration
  useEffect(() => {
    if (!current) return
    onFocus(current.sid)
    if (speechSupported() && currentCard) {
      const roleNote =
        current.role === 'antagonist'
          ? t('atlas.kinesiology.antagonistVoice')
          : current.role === 'synergist'
            ? t('atlas.kinesiology.synergistVoice')
            : t('atlas.kinesiology.primeVoice')
      speak(`kinesio-${current.sid}`, `${currentCard.name.en}. ${roleNote}`)
    }
    return () => stopSpeech()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveId, moverIdx])

  useEffect(() => () => stopSpeech(), [])

  return (
    <ScaleIn from={0.97} duration={300}>
      <div
        className={cn('relative overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-card', className)}
        aria-label={t('atlas.kinesiology.title')}
        data-testid="kinesiology-panel"
      >
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary to-accent" />
        <div className="grid gap-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
              <Dumbbell className="size-4" />
              {t('atlas.kinesiology.title')}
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

          {/* the movement presets */}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('atlas.kinesiology.presetsLabel')}>
            {MOVEMENTS.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={moveId === m.id}
                onClick={() => setMoveId(m.id)}
                className={cn(
                  'rounded-lg border px-2 py-1 text-[0.625rem] font-bold transition-colors',
                  moveId === m.id
                    ? 'border-primary bg-primary-soft text-primary'
                    : 'border-line bg-surface text-ink-soft hover:border-primary/50',
                )}
              >
                {t(`atlas.kines.${m.id}`, { defaultValue: m.title })}
              </button>
            ))}
          </div>

          {current && currentCard ? (
            <div className="grid gap-2 rounded-xl border border-line-soft bg-surface-2/40 p-3" data-testid="kinesiology-mover">
              <p className="m-0 flex items-center gap-2 text-base font-black leading-tight">
                {currentCard.name.en}
                <span
                  className={cn(
                    'rounded-pill px-2 py-0.5 text-[0.5625rem] font-black uppercase tracking-wider',
                    current.role === 'prime' && 'bg-primary-soft text-primary',
                    current.role === 'synergist' && 'bg-accent-soft text-accent',
                    current.role === 'antagonist' && 'bg-amber-soft text-amber',
                  )}
                >
                  {t(`atlas.kinesiology.role.${current.role}`)}
                </span>
              </p>
              {/* the O/I readout — live from the card */}
              <div className="grid gap-1 text-[0.6875rem] leading-relaxed">
                <p className="m-0 text-ink-soft">
                  <ArrowDownUp className="me-1 inline size-3 text-primary" aria-hidden />
                  <span className="font-bold">{t('atlas.kinesiology.origin')}</span>{' '}
                  {oi.origin ?? t('atlas.kinesiology.oiMissing')}
                </p>
                <p className="m-0 text-ink-soft">
                  <ArrowDownUp className="me-1 inline size-3 text-accent" aria-hidden />
                  <span className="font-bold">{t('atlas.kinesiology.insertion')}</span>{' '}
                  {oi.insertion ?? t('atlas.kinesiology.oiMissing')}
                </p>
              </div>
              <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">
                {current.role === 'antagonist'
                  ? t('atlas.kinesiology.antagonistNote')
                  : current.role === 'synergist'
                    ? t('atlas.kinesiology.synergistNote')
                    : t('atlas.kinesiology.primeNote')}
              </p>
              {/* the walk controls — step through the movers of the preset */}
              <div className="flex items-center gap-2">
                <Button
                  variant="soft"
                  size="sm"
                  disabled={moverIdx === 0}
                  onClick={() => setMoverIdx((i) => Math.max(0, i - 1))}
                >
                  ←
                </Button>
                <span className="font-mono text-[0.625rem] font-semibold text-ink-faint">
                  {moverIdx + 1}/{movers.length}
                </span>
                <Button
                  variant="soft"
                  size="sm"
                  disabled={moverIdx >= movers.length - 1}
                  onClick={() => setMoverIdx((i) => Math.min(movers.length - 1, i + 1))}
                >
                  {t('atlas.kinesiology.nextMover')} <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          ) : (
            <p className="m-0 text-xs text-ink-faint">{t('atlas.kinesiology.pick')}</p>
          )}
          <p className="m-0 text-[0.625rem] font-semibold text-ink-faint">{t('atlas.kinesiology.hint')}</p>
        </div>
      </div>
    </ScaleIn>
  )
}
