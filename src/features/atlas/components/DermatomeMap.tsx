import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Activity, Dumbbell, MapPin } from 'lucide-react'
import { DERMATOMES, DERMATOME_COLORS, DERMATOME_GROUPS, type Dermatome, type SegmentGroup } from '../dermatomes'
import { cn } from '@/lib/utils'

/**
 * DermatomeMap — the interactive segmental territory chart, redesigned as a
 * proper schematic figure: a head, neck, trunk, both arms, both legs and feet
 * drawn as clean silhouette shapes, with every dermatome painted as a band
 * CLIPPED to the body part it belongs to (the old chart floated detached
 * limb stubs beside the trunk). A front/back toggle switches the standard
 * teaching views — the posterior columns (the occiput C2, the buttock S2,
 * the posterior thigh) live on the back view.
 *
 * Every zone is clickable (and keyboard-focusable): the reading column shows
 * the level's territory, its landmark, myotome and reflex, plus the
 * sensory-loss localization note. The chart lives inside the atlas study
 * sheet or the Overview page's modal — the HOST provides the title bar and
 * the close affordance, so this component is pure chart + reading panel.
 */

/* ————————————————— the silhouette geometry —————————————————
 * One shared figure layout: the parts are drawn once as the neutral
 * silhouette, then each view's zones are bands clipped to their part. */
const HEAD = { cx: 150, cy: 44, rx: 32, ry: 38 }
const NECK = { x: 136, y: 78, w: 28, h: 22 }
const TRUNK_D =
  'M 88 112 C 88 102 100 96 112 96 L 188 96 C 200 96 212 102 212 112 ' +
  'C 210 140 206 172 204 212 C 206 250 208 272 206 302 L 206 318 ' +
  'C 206 332 196 342 180 342 L 120 342 C 104 342 94 332 94 318 L 94 302 ' +
  'C 92 272 94 250 96 212 C 94 172 90 140 88 112 Z'
const ARMS = { left: { x: 46, y: 116, w: 42, h: 198 }, right: { x: 212, y: 116, w: 42, h: 198 } }
const LEGS = { left: { x: 102, y: 346, w: 40, h: 168 }, right: { x: 158, y: 346, w: 40, h: 168 } }
const FEET = { left: { cx: 112, cy: 524, rx: 18, ry: 12 }, right: { cx: 188, cy: 524, rx: 18, ry: 12 } }
/** the inter-leg perineum / sacral patch (front: perineum; back: the sacral triangle) */
const PERI = { x: 132, y: 346, w: 36, h: 36 }

type PartId = 'head' | 'neck' | 'trunk' | 'armL' | 'armR' | 'legL' | 'legR' | 'footL' | 'footR' | 'peri'

/** One clickable zone: a band rect clipped to its part. */
interface Zone {
  sid: string
  part: PartId
  x: number
  y: number
  w: number
  h: number
}

/* the trunk's horizontal band ladder — shared by both views (the y-runs differ) */
const trunkBands = (
  ids: string[],
  y0: number,
  y1: number,
): Zone[] => {
  const step = (y1 - y0) / ids.length
  return ids.map((sid, i) => ({ sid, part: 'trunk' as PartId, x: 94, y: y0 + i * step, w: 112, h: step + 0.6 }))
}

/** the arm ladder — five vertical stripes, lateral → medial (C5 → T1). */
const armLadder = (side: 'left' | 'right'): Zone[] => {
  const a = ARMS[side]
  const ids = ['c5', 'c6', 'c7', 'c8', 't1']
  const step = a.w / ids.length
  return ids.map((sid, i) => ({
    sid,
    part: (side === 'left' ? 'armL' : 'armR') as PartId,
    // the viewer-left arm's lateral edge is its LEFT edge; the right arm's
    // lateral edge is its RIGHT edge — the ladder mirrors per side
    x: side === 'left' ? a.x + i * step : a.x + a.w - (i + 1) * step,
    y: a.y,
    w: step + 0.6,
    h: a.h,
  }))
}

/** the leg ladder — thigh bands, a split shin (medial/lateral) and the foot. */
const legZones = (
  side: 'left' | 'right',
  thigh: string[],
  calfMedial: string,
  calfLateral: string,
  footMedial: string | null,
  footLateral: string,
): Zone[] => {
  const leg = LEGS[side]
  const pid = side === 'left' ? 'legL' : 'legR'
  const fid = side === 'left' ? 'footL' : 'footR'
  const foot = FEET[side]
  // the thigh bands stack top → bottom
  const thighStep = 76 / thigh.length
  const thighZones = thigh.map((sid, i) => ({
    sid,
    part: pid,
    x: leg.x,
    y: leg.y + i * thighStep,
    w: leg.w,
    h: thighStep + 0.6,
  }))
  // the shin splits medially/laterally — the medial edge faces the body's
  // centre line (the viewer-left leg's medial half is its right half)
  const medialHalf = side === 'left'
    ? { x: leg.x + leg.w / 2, w: leg.w / 2 }
    : { x: leg.x, w: leg.w / 2 }
  const lateralHalf = side === 'left'
    ? { x: leg.x, w: leg.w / 2 }
    : { x: leg.x + leg.w / 2, w: leg.w / 2 }
  const calfY = leg.y + 76
  const calfH = leg.h - 76 + 8
  const zones: Zone[] = [
    ...thighZones,
    { sid: calfMedial, part: pid, ...medialHalf, y: calfY, h: calfH },
    { sid: calfLateral, part: pid, ...lateralHalf, y: calfY, h: calfH },
  ] as Zone[]
  if (footMedial != null) {
    zones.push({
      sid: footMedial,
      part: fid,
      x: side === 'left' ? foot.cx : foot.cx - foot.rx,
      y: foot.cy - foot.ry,
      w: foot.rx,
      h: foot.ry * 2 + 0.6,
    })
  }
  zones.push({
    sid: footLateral,
    part: fid,
    x: side === 'left' ? foot.cx - foot.rx : foot.cx,
    y: foot.cy - foot.ry,
    w: foot.rx,
    h: foot.ry * 2 + 0.6,
  })
  return zones
}

/** the perineum / sacral patch — three stacked mini-bands. */
const periZones = (ids: string[]): Zone[] => {
  const step = PERI.h / ids.length
  return ids.map((sid, i) => ({ sid, part: 'peri', x: PERI.x, y: PERI.y + i * step, w: PERI.w, h: step + 0.6 }))
}

const faceBands = (ids: string[]): Zone[] => {
  const step = (HEAD.cy + HEAD.ry - (HEAD.cy - HEAD.ry)) / ids.length
  return ids.map((sid, i) => ({
    sid,
    part: 'head' as PartId,
    x: HEAD.cx - HEAD.rx,
    y: HEAD.cy - HEAD.ry + i * step,
    w: HEAD.rx * 2,
    h: step + 0.6,
  }))
}

const neckBand = (sid: string): Zone[] => [{ sid, part: 'neck', x: NECK.x, y: NECK.y, w: NECK.w, h: NECK.h }]

/** The FRONT view — the classic anterior teaching chart. */
const FRONT_ZONES: Zone[] = [
  ...faceBands(['v1', 'v2', 'v3']),
  ...neckBand('c3'),
  { sid: 'c4', part: 'trunk', x: 94, y: 96, w: 112, h: 26 },
  ...trunkBands(['t2', 't3', 't4', 't5', 't6', 't7', 't8', 't9', 't10', 't11', 't12'], 122, 318),
  { sid: 'l1', part: 'trunk', x: 94, y: 318, w: 112, h: 24 },
  ...armLadder('left'),
  ...armLadder('right'),
  // anterior legs: thigh L2→L3, medial shin L4, lateral shin L5, medial foot
  // L5 (the great toe side), lateral foot S1 — mirrored per side
  ...legZones('left', ['l2', 'l3'], 'l4', 'l5', 'l5', 's1'),
  ...legZones('right', ['l2', 'l3'], 'l4', 'l5', 'l5', 's1'),
  ...periZones(['s3', 's4', 's5']),
]

/** The BACK view — the posterior columns the classic chart mirrors. */
const BACK_ZONES: Zone[] = [
  // the occiput — the whole back of the head is C2 on the teaching chart
  { sid: 'c2', part: 'head', x: HEAD.cx - HEAD.rx, y: HEAD.cy - HEAD.ry, w: HEAD.rx * 2, h: HEAD.ry * 2 },
  ...neckBand('c3'),
  { sid: 'c4', part: 'trunk', x: 94, y: 96, w: 112, h: 26 },
  ...trunkBands(['t2', 't3', 't4', 't5', 't6', 't7', 't8', 't9', 't10', 't11', 't12'], 122, 318),
  { sid: 'l1', part: 'trunk', x: 94, y: 318, w: 112, h: 12 },
  // the sacrogluteal band
  { sid: 's2', part: 'trunk', x: 94, y: 330, w: 112, h: 12 },
  ...armLadder('left'),
  ...armLadder('right'),
  // posterior legs: thigh S2, medial calf L4, lateral calf S1, the whole sole S1
  ...legZones('left', ['s2'], 'l4', 's1', 's1', 's1'),
  ...legZones('right', ['s2'], 'l4', 's1', 's1', 's1'),
  // the sacral triangle — S3 → S5 down to the coccygeal patch
  ...periZones(['s3', 's4', 's5']),
]

/** The silhouette parts (the neutral underlay + the clip targets). */
const PART_SHAPES: Record<PartId, ReactNode> = {
  head: <ellipse cx={HEAD.cx} cy={HEAD.cy} rx={HEAD.rx} ry={HEAD.ry} />,
  neck: <rect x={NECK.x} y={NECK.y} width={NECK.w} height={NECK.h} rx={7} />,
  trunk: <path d={TRUNK_D} />,
  armL: <rect x={ARMS.left.x} y={ARMS.left.y} width={ARMS.left.w} height={ARMS.left.h} rx={ARMS.left.w / 2} />,
  armR: <rect x={ARMS.right.x} y={ARMS.right.y} width={ARMS.right.w} height={ARMS.right.h} rx={ARMS.right.w / 2} />,
  legL: <rect x={LEGS.left.x} y={LEGS.left.y} width={LEGS.left.w} height={LEGS.left.h} rx={LEGS.left.w / 2} />,
  legR: <rect x={LEGS.right.x} y={LEGS.right.y} width={LEGS.right.w} height={LEGS.right.h} rx={LEGS.right.w / 2} />,
  footL: <ellipse cx={FEET.left.cx} cy={FEET.left.cy} rx={FEET.left.rx} ry={FEET.left.ry} />,
  footR: <ellipse cx={FEET.right.cx} cy={FEET.right.cy} rx={FEET.right.rx} ry={FEET.right.ry} />,
  peri: <rect x={PERI.x} y={PERI.y} width={PERI.w} height={PERI.h} rx={8} />,
}

/** the landmark annotations each view carries beside the figure */
const FRONT_NOTES = [
  { x: 210, y: 172, text: 'T4 · nipple' },
  { x: 210, y: 292, text: 'T10 · umbilicus' },
]
const BACK_NOTES = [
  { x: 210, y: 120, text: 'C2 · occiput' },
  { x: 210, y: 292, text: 'T12 · groin' },
]

const VIEWS = {
  front: { zones: FRONT_ZONES, notes: FRONT_NOTES },
  back: { zones: BACK_ZONES, notes: BACK_NOTES },
} as const

type ChartView = keyof typeof VIEWS

/** the reading panel's per-level fact row */
function FactRow({ icon: Icon, label, value }: { icon: typeof MapPin; label: string; value: string }) {
  return (
    <p className="m-0 flex items-start gap-2 text-xs leading-relaxed text-ink-soft">
      <Icon className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0 flex-1 break-words">
        <span className="font-bold text-ink">{label}:</span> {value}
      </span>
    </p>
  )
}

export function DermatomeMap({ className }: { onExit?: () => void; className?: string }) {
  const { t } = useTranslation()
  const [view, setView] = useState<ChartView>('front')
  const [active, setActive] = useState<string>('t4')
  const byId = useMemo(() => {
    const m = new Map<string, Dermatome>()
    for (const d of DERMATOMES) m.set(d.id, d)
    return m
  }, [])
  const current = active != null ? byId.get(active) ?? null : null
  const zones = VIEWS[view].zones

  return (
    <div
      className={cn('grid content-start gap-4', className)}
      aria-label={t('atlas.dermatomeTitle')}
      data-testid="dermatome-map"
    >
      {/* the front/back toggle — the posterior columns live on the back view */}
      <div className="flex flex-wrap items-center justify-center gap-2" role="group" aria-label={t('atlas.dermatomeChartLabel')}>
        {(['front', 'back'] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            aria-pressed={view === v}
            className={cn(
              'inline-flex h-9 items-center gap-2 rounded-xl border px-4 text-xs font-bold transition-colors',
              view === v
                ? 'border-primary/50 bg-primary-soft text-primary'
                : 'border-line bg-surface text-ink-soft hover:border-primary hover:text-primary',
            )}
          >
            {t(`atlas.dermatome${v === 'front' ? 'Front' : 'Back'}`)}
          </button>
        ))}
      </div>

      <div className="grid justify-items-center gap-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start">
        {/* the chart — the interactive territory map */}
        <div className="grid justify-items-center gap-1">
          <svg
            viewBox="0 0 300 560"
            className="h-[24rem] w-auto sm:h-[26rem]"
            role="group"
            aria-label={t('atlas.dermatomeChartLabel')}
          >
            <defs>
              {Object.entries(PART_SHAPES).map(([id, node]) => (
                <clipPath id={`dm-${id}`} key={id}>{node}</clipPath>
              ))}
            </defs>

            {/* the neutral silhouette underlay */}
            <g className="fill-[var(--surface-2)] stroke-[var(--line)]" strokeWidth={1.4}>
              {Object.values(PART_SHAPES)}
            </g>

            {/* the zones — bands clipped to their part */}
            {zones.map((z, i) => {
              const d = byId.get(z.sid)
              if (!d) return null
              const on = current?.id === d.id
              return (
                <g key={`${z.part}-${z.sid}-${i}`} clipPath={`url(#dm-${z.part})`}>
                  <rect
                    x={z.x}
                    y={z.y}
                    width={z.w}
                    height={z.h}
                    fill={DERMATOME_COLORS[d.group]}
                    fillOpacity={on ? 0.95 : current ? 0.3 : 0.55}
                    className="cursor-pointer transition-opacity hover:opacity-95"
                    role="button"
                    aria-label={`${d.label}: ${d.territory}`}
                    tabIndex={0}
                    onClick={() => setActive(d.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setActive(d.id)
                      }
                    }}
                  />
                </g>
              )
            })}

            {/* the silhouette outlines again, crisp above the bands */}
            <g className="fill-none stroke-[var(--line)]" strokeWidth={1.4} pointerEvents="none">
              {Object.values(PART_SHAPES)}
            </g>

            {/* the landmark annotations — the levels every exam asks */}
            {VIEWS[view].notes.map((n) => (
              <text
                key={n.text}
                x={n.x}
                y={n.y}
                fontSize={11}
                fontWeight={700}
                className="fill-[var(--ink)]"
                pointerEvents="none"
              >
                {n.text}
              </text>
            ))}
          </svg>
          <p className="m-0 max-w-[26rem] text-center text-[0.6875rem] font-semibold leading-relaxed text-ink-faint">
            {t('atlas.dermatomeNote')}
          </p>
        </div>

        {/* the reading card of the selected level */}
        <div className="grid w-full content-start gap-3">
          {current ? (
            <div className="grid gap-2.5 rounded-2xl border border-line bg-surface-2/40 p-4" data-testid="dermatome-detail">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="grid h-10 min-w-10 place-items-center rounded-xl px-2 text-base font-black text-[var(--bg)]"
                  style={{ backgroundColor: DERMATOME_COLORS[current.group] }}
                  aria-hidden
                >
                  {current.label}
                </span>
                <span className="rounded-full border border-line bg-surface px-2.5 py-1 text-[0.625rem] font-black uppercase tracking-wide text-ink-faint">
                  {DERMATOME_GROUPS[current.group]}
                </span>
              </div>
              <p className="m-0 text-sm font-semibold leading-relaxed text-ink">{current.territory}</p>
              {current.landmark && <FactRow icon={MapPin} label={t('atlas.dermatomeLandmark')} value={current.landmark} />}
              {current.myotome && <FactRow icon={Dumbbell} label={t('atlas.dermatomeMyotome')} value={current.myotome} />}
              {current.reflex && <FactRow icon={Activity} label={t('atlas.dermatomeReflex')} value={current.reflex} />}
              <p className="m-0 rounded-xl bg-primary-soft/60 px-3 py-2 text-[0.6875rem] leading-relaxed text-ink-soft">
                {t('atlas.dermatomeLoss', { level: current.label })}
              </p>
            </div>
          ) : (
            <p className="m-0 text-xs text-ink-faint">{t('atlas.dermatomePick')}</p>
          )}

          {/* the level ladder — quick jumps by group */}
          <div className="grid gap-1.5">
            {(['trigeminal', 'cervical', 'thoracic', 'lumbar', 'sacral'] as SegmentGroup[]).map((g) => (
              <div key={g} className="flex flex-wrap items-center gap-1">
                <span className="w-[7.5rem] shrink-0 text-[0.5625rem] font-black uppercase tracking-wider text-ink-faint">
                  {DERMATOME_GROUPS[g]}
                </span>
                {DERMATOMES.filter((d) => d.group === g).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setActive(d.id)}
                    className={cn(
                      'rounded-md px-1.5 py-0.5 font-mono text-[0.625rem] font-bold transition-colors',
                      current?.id === d.id ? 'text-[var(--bg)]' : 'text-ink-soft hover:bg-surface-2',
                    )}
                    style={current?.id === d.id ? { backgroundColor: DERMATOME_COLORS[d.group] } : undefined}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
