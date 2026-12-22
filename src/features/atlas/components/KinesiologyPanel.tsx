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
 *
 * The ROM biomechanics card (KIN-ROM): each preset carries its documented
 * range of motion and a representative adult lever arm, with a small
 * joint + pull-vector diagram; the slider clamps to the documented arc and
 * the ends read as limits reached — honest population data, never an
 * individual's measured arc.
 */

interface Mover {
  sid: string
  role: 'prime' | 'synergist' | 'antagonist'
}

/** One movement's documented range of motion (the standard texts'
 *  consensus values for the healthy adult arc, in degrees — extension
 *  movements traverse the SAME arc in reverse). */
interface Rom {
  min: 0
  max: number
}

interface Movement {
  id: string
  /** i18n-free titles — anatomy is Latin everywhere */
  title: string
  joint: string
  movers: Mover[]
  /** the documented healthy-adult range in degrees (0 < max <= 200 —
   *  shoulder abduction's 180 is the widest arc in the table) */
  rom: Rom
  /** the prime mover's representative adult lever arm at the joint,
   *  in millimetres — a population teaching figure, never a patient scan */
  leverArmMm: number
  /** the prime mover's pull direction in the small joint diagram (unit-ish
   *  planar vector, y pointing DOWN the svg's frame) */
  pull: { dx: number; dy: number }
}

const MOVEMENTS: Movement[] = [
  {
    id: 'shoulder-abduction',
    title: 'Shoulder abduction',
    joint: 'glenohumeral',
    // the documented 0–180° arc is the glenohumeral + scapular arc TOGETHER
    // (the classic consensus of the standard clinical texts)
    rom: { min: 0, max: 180 },
    // the deltoid's representative moment arm mid-abduction
    leverArmMm: 35,
    pull: { dx: 0.9, dy: -0.5 },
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
    // the standard texts' healthy-adult consensus 0–150°
    rom: { min: 0, max: 150 },
    // the biceps' lever arm peaks near 50 mm at 90° flexion
    leverArmMm: 50,
    pull: { dx: 0.35, dy: -0.9 },
    movers: [
      { sid: 'biceps-brachii', role: 'prime' },
      { sid: 'triceps-brachii', role: 'antagonist' },
    ],
  },
  {
    id: 'elbow-extension',
    title: 'Elbow extension',
    joint: 'humeroulnar',
    // the same arc walked in reverse (150° → 0°)
    rom: { min: 0, max: 150 },
    // the triceps' representative extension arm
    leverArmMm: 25,
    pull: { dx: 0.3, dy: 0.9 },
    movers: [
      { sid: 'triceps-brachii', role: 'prime' },
      { sid: 'biceps-brachii', role: 'antagonist' },
    ],
  },
  {
    id: 'hip-flexion',
    title: 'Hip flexion',
    joint: 'hip',
    // the standard 0–120° arc with the knee flexed (the straight-leg raise
    // only reaches the 0–90° share)
    rom: { min: 0, max: 120 },
    // the iliopsoas' representative flexion arm
    leverArmMm: 50,
    pull: { dx: 0.4, dy: -0.85 },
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
    // the standard consensus 0–30° arc
    rom: { min: 0, max: 30 },
    // the gluteus maximus' representative extension arm
    leverArmMm: 70,
    pull: { dx: -0.4, dy: 0.85 },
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
    // the same 0–135° arc walked in reverse (135° → 0°)
    rom: { min: 0, max: 135 },
    // the quadriceps' patellar lever arm near full extension
    leverArmMm: 45,
    pull: { dx: -0.3, dy: -0.9 },
    movers: [
      { sid: 'quadriceps-femoris', role: 'prime' },
      { sid: 'biceps-femoris', role: 'antagonist' },
    ],
  },
  {
    id: 'knee-flexion',
    title: 'Knee flexion',
    joint: 'tibiofemoral',
    // the standard consensus 0–135° arc
    rom: { min: 0, max: 135 },
    // the hamstrings' representative flexion arm
    leverArmMm: 40,
    pull: { dx: -0.35, dy: 0.9 },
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
    // the standard consensus 0–50° arc
    rom: { min: 0, max: 50 },
    // the Achilles tendon's representative moment arm at the ankle
    leverArmMm: 55,
    pull: { dx: -0.6, dy: 0.8 },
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
    // the standard consensus 0–20° arc
    rom: { min: 0, max: 20 },
    // the tibialis anterior's representative moment arm
    leverArmMm: 25,
    pull: { dx: 0.6, dy: -0.8 },
    movers: [
      { sid: 'tibialis-anterior', role: 'prime' },
      { sid: 'gastrocnemius', role: 'antagonist' },
    ],
  },
  {
    id: 'trunk-flexion',
    title: 'Trunk flexion',
    joint: 'intervertebral',
    // the standard texts' thoracolumbar consensus 0–90°
    rom: { min: 0, max: 90 },
    // the rectus abdominis' representative flexion arm
    leverArmMm: 75,
    pull: { dx: 0, dy: 1 },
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
    // the standard thoracolumbar consensus 0–30°
    rom: { min: 0, max: 30 },
    // the erector spinae's representative extension arm
    leverArmMm: 50,
    pull: { dx: 0, dy: -1 },
    movers: [
      { sid: 'erector-spinae', role: 'prime' },
      { sid: 'rectus-abdominis', role: 'antagonist' },
    ],
  },
  {
    id: 'scapular-upward',
    title: 'Scapular upward rotation',
    joint: 'scapulothoracic',
    // the scapula's own share of the full arm arc is the documented ~60°
    rom: { min: 0, max: 60 },
    // the serratus anterior's representative moment arm
    leverArmMm: 30,
    pull: { dx: 0.8, dy: -0.6 },
    movers: [
      { sid: 'serratus-anterior', role: 'prime' },
      { sid: 'trapezius', role: 'synergist' },
    ],
  },
]

export { MOVEMENTS }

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
  // KIN-ROM — the live slider position inside the selected movement's arc
  const [romDeg, setRomDeg] = useState(0)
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

  // switching presets resets the walk AND the ROM slider
  useEffect(() => {
    setMoverIdx(0)
    setRomDeg(0)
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

          {/* KIN-ROM — the range-of-motion card: the documented arc with the
              clamped slider, the limit annotations, the joint + pull-vector
              diagram, the agonist/antagonist pair chips and the lever arm */}
          {movement && (
            <div className="grid gap-2 rounded-xl border border-line-soft bg-surface-2/40 p-3" data-testid="kinesiology-rom">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <p className="m-0 text-[0.625rem] font-black uppercase tracking-wider text-primary">
                  {t('atlas.kinesiology.romTitle')}
                </p>
                <span className="flex items-center gap-1.5">
                  <span className="font-mono text-[0.6875rem] font-black tabular-nums text-ink" dir="ltr">
                    {t('atlas.kinesiology.romDegrees', { deg: Math.round(romDeg) })}
                  </span>
                  {(romDeg <= movement.rom.min || romDeg >= movement.rom.max) && (
                    /* the limit annotation — the slider sits at a documented end */
                    <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[0.5625rem] font-black uppercase tracking-wide text-amber">
                      {t('atlas.kinesiology.romLimit')}
                    </span>
                  )}
                </span>
              </div>
              {/* the arc slider — clamped to the documented range */}
              <div className="flex items-center gap-2">
                <span className="font-mono text-[0.5625rem] font-bold text-ink-faint" dir="ltr">{movement.rom.min}°</span>
                <input
                  type="range"
                  min={movement.rom.min}
                  max={movement.rom.max}
                  step={1}
                  value={Math.min(Math.max(romDeg, movement.rom.min), movement.rom.max)}
                  onChange={(e) => setRomDeg(Math.min(Math.max(Number(e.target.value), movement.rom.min), movement.rom.max))}
                  aria-label={t('atlas.kinesiology.romTitle')}
                  className="h-1.5 flex-1 accent-primary"
                />
                <span className="font-mono text-[0.5625rem] font-bold text-ink-faint" dir="ltr">{movement.rom.max}°</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {/* the joint + pull-vector diagram — the joint dot with the
                    prime mover's pull direction arrow */}
                <svg
                  viewBox="0 0 40 40"
                  width="40"
                  height="40"
                  role="img"
                  aria-label={t('atlas.kinesiology.pullVector')}
                  className="shrink-0 rounded-lg bg-surface"
                >
                  <circle cx="20" cy="20" r="3.2" fill="currentColor" className="text-primary" />
                  <line
                    x1={20 + movement.pull.dx * 6}
                    y1={20 + movement.pull.dy * 6}
                    x2={20 + movement.pull.dx * 15}
                    y2={20 + movement.pull.dy * 15}
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    className="text-accent"
                  />
                  <circle
                    cx={20 + movement.pull.dx * 15}
                    cy={20 + movement.pull.dy * 15}
                    r="2"
                    fill="currentColor"
                    className="text-accent"
                  />
                </svg>
                {/* the agonist/antagonist pair chips — the movement's own pair */}
                <span className="flex flex-wrap gap-1">
                  {movement.movers
                    .filter((m) => m.role === 'prime' || m.role === 'antagonist')
                    .map((m) => (
                      <span
                        key={`${m.sid}-${m.role}`}
                        className={cn(
                          'rounded-pill px-2 py-0.5 text-[0.5625rem] font-black uppercase tracking-wider',
                          m.role === 'prime' ? 'bg-primary-soft text-primary' : 'bg-amber-soft text-amber',
                        )}
                      >
                        {byId.get(m.sid)?.name.en ?? m.sid.replace(/-/g, ' ')}
                      </span>
                    ))}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-[0.5625rem] font-bold text-ink-faint" dir="ltr">
                  {t('atlas.kinesiology.leverArm', { mm: movement.leverArmMm })}
                </span>
                <span className="text-[0.5625rem] italic text-ink-faint">{t('atlas.kinesiology.romNote')}</span>
              </div>
            </div>
          )}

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
