import { useTranslation } from 'react-i18next'
import { MapPin, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { RoomRole, SharedPinPayload } from '@/lib/classroomTransport'

/**
 * SharedPins — CLASS-PIN-3D: real-time collaborative pinning. Any
 * participant (presenter AND followers) can drop a pin AT A STRUCTURE by
 * arming pin mode and clicking it in the shared 3D stage; every tab's pin
 * list updates live, and followers' stages auto-focus and flash the pinned
 * structure the moment it lands.
 *
 * Geometry (Known Issue 10): when the stage's SceneManager exposes mesh
 * positions, pins carry the structure's WORLD x/y/z and the page projects
 * each live pin onto the stage box through a throttled screen projection;
 * SharedPinMarkers renders the absolutely-positioned colored dots (with the
 * seat's initials) inside the stage container. The projection is a visual
 * layer only — pointer-events are off and the list below stays the
 * accessible interface. All-zero coordinates (an older SceneManager or a
 * projection miss) keep the list-only rendering exactly as before.
 */

/** The shared pin palette — a seat's color is its stable hash. */
export const PIN_COLORS = [
  '#e11d48',
  '#f59e0b',
  '#10b981',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#f97316',
] as const

/** A stable 31-bit string hash (djb2) — pin colors never flicker. */
function hashSeat(seat: string): number {
  let h = 5381
  for (let i = 0; i < seat.length; i++) h = ((h << 5) + h + seat.charCodeAt(i)) >>> 0
  return h >>> 0
}

/** The pin color a seat drops (stable per seat, from the shared palette). */
export function pinColorOf(seat: string): string {
  return PIN_COLORS[hashSeat(seat) % PIN_COLORS.length]!
}

/** The pin board's hard cap (the oldest pin is evicted — LRU). */
export const PIN_CAP = 16

/** The projection of one live pin onto the stage box (fractions 0..1 from
 *  the top-left corner; `visible` is false once the pin leaves the frustum). */
export interface PinProjection {
  screenX: number
  screenY: number
  visible: boolean
}

/** The seat initials a projected marker carries ("Ada Lovelace" → "AL"). */
export function seatInitialsOf(seat: string): string {
  const parts = seat.trim().split(/\s+/).filter((p) => p.length > 0)
  if (parts.length === 0) return "?"
  return parts.slice(0, 2).map((p) => p[0]!.toUpperCase()).join("")
}

/** The projected-marker overlay rendered INSIDE the stage container: one
 *  absolutely-positioned colored dot per projected pin, its seat initials
 *  inside, pointer-events off and aria-hidden (the pin list remains the
 *  accessible interface). The page computes the projections on a throttled
 *  beat and passes them keyed by pin id; pins without an entry (legacy
 *  zero-coordinate pins, misses) simply render no marker. */
export function SharedPinMarkers({
  pins,
  projections,
}: {
  pins: ReadonlyArray<SharedPinPayload>
  projections: Record<string, PinProjection>
}) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden data-testid="classroom-pin-markers">
      {pins.map((pin) => {
        const proj = projections[pin.id]
        if (proj == null || !proj.visible) return null
        return (
          <span
            key={pin.id}
            className="absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white/90 text-[0.5625rem] font-black text-white shadow-md"
            style={{
              left: `${Math.round(proj.screenX * 1000) / 10}%`,
              top: `${Math.round(proj.screenY * 1000) / 10}%`,
              backgroundColor: pin.color,
            }}
          >
            {seatInitialsOf(pin.seat ?? "")}
          </span>
        )
      })}
    </div>
  )
}

/** One participant's pin board: arm/drop controls, the live pin list, and
 *  the presenter's clear-all. The stage click routing lives in the page.
 *  `blocked` (ghost mode) disables the arm button with an honest hint. */
export function SharedPins({
  role,
  armed,
  onArm,
  pins,
  onClear,
  onFocus,
  nameOf,
  blocked,
}: {
  role: RoomRole
  /** pin-drop mode: clicking a structure in the stage drops a pin. */
  armed: boolean
  onArm: (b: boolean) => void
  /** the room's live pin board (newest last, capped at 16). */
  pins: SharedPinPayload[]
  onClear: () => void
  onFocus: (sid: string) => void
  nameOf: (sid: string) => string
  /** why emissions are blocked (ghost mode) — undefined leaves the controls live. */
  blocked?: string
}) {
  const { t } = useTranslation()
  return (
    <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/40 p-3" data-testid="classroom-pins">
      <p className="m-0 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
        <MapPin className="size-3.5 text-primary" aria-hidden />
        {t('classroom.pinsTitle')}
        {pins.length > 0 && (
          <span className="ml-auto rounded-full bg-primary-soft px-2 py-0.5 text-[0.625rem] font-black text-primary">
            {t('classroom.pinsCount', { count: pins.length })}
          </span>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={armed ? 'default' : 'outline'}
          size="sm"
          className="gap-1.5"
          disabled={blocked != null}
          onClick={() => onArm(!armed)}
          title={blocked ?? t('classroom.pinsArmHint')}
        >
          <MapPin className="size-3.5" aria-hidden />
          {armed ? t('classroom.pinsDisarm') : t('classroom.pinsArm')}
        </Button>
        {role === 'presenter' && pins.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5"
            onClick={onClear}
            title={t('classroom.pinsClearHint')}
          >
            <Trash2 className="size-3.5" aria-hidden />
            {t('classroom.pinsClear')}
          </Button>
        )}
        <span className="text-[0.6875rem] leading-relaxed text-ink-faint">
          {blocked ?? (armed ? t('classroom.pinsArmedHint') : t('classroom.pinsIdleHint'))}
        </span>
      </div>
      {pins.length === 0 ? (
        <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t('classroom.pinsEmpty')}</p>
      ) : (
        <ul className="m-0 grid list-none gap-1.5 p-0">
          {[...pins].reverse().map((pin) => (
            <li
              key={pin.id}
              className="flex items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5"
              data-testid="classroom-pin-row"
            >
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: pin.color }}
              />
              <span className="min-w-0 flex-1 truncate text-xs font-bold text-ink">
                {nameOf(pin.sid)}
              </span>
              <span className="shrink-0 truncate text-[0.625rem] font-semibold text-ink-faint">
                {pin.seat ?? t('classroom.pinsUnknownSeat')}
              </span>
              <Button
                variant="soft"
                size="sm"
                className="h-7 shrink-0 px-2 text-[0.6875rem]"
                onClick={() => onFocus(pin.sid)}
                title={t('classroom.pinsFocusHint')}
              >
                {t('classroom.pinsFocus')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">
        {t('classroom.pinsNote', { count: PIN_CAP })}
      </p>
    </div>
  )
}
