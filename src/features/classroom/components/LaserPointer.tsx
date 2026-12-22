import { useTranslation } from 'react-i18next'
import { Crosshair, Radio } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { RoomRole } from '@/lib/classroomTransport'

/**
 * LaserPointer — CLASS-LASER: the presenter's live 3D pointer. When armed,
 * every structure the presenter clicks in the classroom's shared 3D stage
 * beams to the room as a 'laser' message (rate-limited to one per 200 ms
 * by the page); every follower's stage pulses that structure for 1.4 s
 * and a floating "LIVE" chip carries its name for 3 s.
 */

/** The presenter's arm control plus the current beam; the follower's live
 *  chip. The stage routing and the 200 ms rate limit live in the page. */
export function LaserPointer({
  role,
  armed,
  onArm,
  live,
  nameOf,
}: {
  role: RoomRole
  /** the presenter's arm state (followers always render the receiver). */
  armed: boolean
  onArm: (b: boolean) => void
  /** the structure currently beamed around the room (sid + timestamp). */
  live: { sid: string; at: number } | null
  nameOf: (sid: string) => string
}) {
  const { t } = useTranslation()
  return (
    <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/40 p-3" data-testid="classroom-laser">
      <p className="m-0 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
        <Crosshair className="size-3.5 text-primary" aria-hidden />
        {t('classroom.laserTitle')}
      </p>
      {role === 'presenter' ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={armed ? 'default' : 'outline'}
              size="sm"
              className="gap-1.5"
              onClick={() => onArm(!armed)}
              title={t('classroom.laserArmHint')}
            >
              <Crosshair className="size-3.5" aria-hidden />
              {armed ? t('classroom.laserDisarm') : t('classroom.laserArm')}
            </Button>
            <span className="text-[0.6875rem] leading-relaxed text-ink-faint">
              {armed ? t('classroom.laserArmedHint') : t('classroom.laserIdleHint')}
            </span>
          </div>
          {live != null && (
            <p className="m-0 flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary-soft/40 px-2 py-1 text-xs font-bold text-primary">
              <Radio className="size-3.5 shrink-0 animate-pulse" aria-hidden />
              {t('classroom.laserBeam', { name: nameOf(live.sid) })}
            </p>
          )}
        </>
      ) : (
        <>
          {/* the LIVE chip — the structure's name rides the room for 3 s
              (the page clears it) while the shared stage pulses the sid */}
          {live != null ? (
            <p
              className="m-0 flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary-soft/50 px-2.5 py-1.5 text-sm font-black text-primary"
              role="status"
              data-testid="classroom-laser-live"
            >
              <Radio className="size-4 shrink-0 animate-pulse" aria-hidden />
              <span className="truncate">{t('classroom.laserLive', { name: nameOf(live.sid) })}</span>
            </p>
          ) : (
            <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">
              {t('classroom.laserFollowHint')}
            </p>
          )}
        </>
      )}
      <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">
        {t('classroom.laserNote')}
      </p>
    </div>
  )
}
