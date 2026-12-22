import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DoorOpen, LogIn, Megaphone, Split, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { BREAKOUT_MAX, BREAKOUT_MIN, PlanBreakouts } from '@/lib/breakoutRooms'
import type { BreakoutPayload, RoomRole } from '@/lib/classroomTransport'

/**
 * BreakoutPanel — CLASS-BREAKOUT: the presenter splits the room's seats
 * into 2–8 sub-rooms (a stable round-robin by seat-name hash, planned by
 * the pure PlanBreakouts). Each sub-room is just another room code derived
 * from the main one (`AB12CD-A`, `AB12CD-B`, …) — the relay needs no
 * change (it sanitizes codes to [A-Z0-9], the letter survives), so opening
 * a breakout is opening a few more channels.
 *
 * The presenter joins every sub-room as a listener (welcoming its seats,
 * broadcasting the staged case + phase into each), and can recall
 * everyone (a 'close' per sub-room + a fresh main-room welcome). A
 * follower who joins a breakout switches their channel to the sub-room —
 * their picks and ledger rows then flow through it, and the ledger row's
 * room field carries the sub-room code.
 */

export function BreakoutPanel({
  role,
  seats,
  mySeat,
  plan,
  activeBreakout,
  onOpen,
  onRecall,
  onBroadcastCase,
  onJoin,
  onLeave,
  webrtcOn,
}: {
  role: RoomRole
  /** the main room's live seat list (the presenter plans over it). */
  seats: string[]
  /** this follower's seat name. */
  mySeat: string
  /** the broadcast plan state (null before the presenter opens one). */
  plan: BreakoutPayload | null
  /** the sub-room code this follower currently sits in ('' = main room). */
  activeBreakout: string | null
  onOpen: (groups: number) => void
  onRecall: () => void
  /** push the staged case into every open sub-room. */
  onBroadcastCase: () => void
  onJoin: (room: string) => void
  onLeave: () => void
  /** whether the room rides the WebRTC (DTLS) transport when enabled. */
  webrtcOn: boolean
}) {
  const { t } = useTranslation()
  const [groups, setGroups] = useState(3)
  // the live preview of the assignment for the chosen group count (the
  // same pure planner the open action runs)
  const preview = useMemo(() => PlanBreakouts(seats, groups), [seats, groups])
  // the follower's own assignment under the broadcast plan
  const mine = useMemo(
    () => plan?.plan.find((a) => a.seats.includes(mySeat)) ?? null,
    [plan, mySeat],
  )

  if (role === 'presenter') {
    return (
      <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/40 p-3" data-testid="classroom-breakout">
        <p className="m-0 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
          <Split className="size-3.5 text-primary" aria-hidden />
          {t('classroom.breakoutTitle')}
        </p>
        {plan?.open ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="soft" size="sm" className="gap-1.5" onClick={onBroadcastCase}>
                <Megaphone className="size-3.5" aria-hidden />
                {t('classroom.breakoutBroadcast')}
              </Button>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={onRecall}>
                <Users className="size-3.5" aria-hidden />
                {t('classroom.breakoutRecall')}
              </Button>
            </div>
            <ul className="m-0 grid list-none gap-1.5 p-0">
              {plan.plan.map((a) => (
                <li
                  key={a.room}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5"
                >
                  <span className="font-mono text-xs font-black text-primary">{a.room}</span>
                  <span className="min-w-0 flex-1 truncate text-[0.6875rem] text-ink-soft">
                    {a.seats.length > 0 ? a.seats.join(' · ') : t('classroom.breakoutEmptyRoom')}
                  </span>
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[0.625rem] font-black text-ink-faint">
                    {t('classroom.breakoutSeatCount', { count: a.seats.length })}
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="al-breakout-groups"
                className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint"
              >
                {t('classroom.breakoutGroups')}
              </label>
              <input
                id="al-breakout-groups"
                type="range"
                min={BREAKOUT_MIN}
                max={BREAKOUT_MAX}
                step={1}
                value={groups}
                onChange={(e) => setGroups(Number(e.target.value))}
                className="h-1.5 w-40 accent-[color:var(--primary)]"
              />
              <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-black text-primary">
                {t('classroom.breakoutGroupsValue', { count: groups })}
              </span>
            </div>
            <ul className="m-0 grid list-none gap-1.5 p-0">
              {preview.assignments.map((a) => (
                <li
                  key={a.letter}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5"
                >
                  <span className="grid size-5 place-items-center rounded-full bg-primary-soft text-[0.625rem] font-black text-primary">
                    {a.letter}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[0.6875rem] text-ink-soft">
                    {a.seats.length > 0 ? a.seats.join(' · ') : t('classroom.breakoutEmptyRoom')}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="soft"
                size="sm"
                className="gap-1.5"
                disabled={seats.length < 2}
                onClick={() => onOpen(groups)}
                title={seats.length < 2 ? t('classroom.breakoutNeedSeats') : undefined}
              >
                <DoorOpen className="size-3.5" aria-hidden />
                {t('classroom.breakoutOpen')}
              </Button>
              {seats.length < 2 && (
                <span className="text-[0.6875rem] text-ink-faint">{t('classroom.breakoutNeedSeats')}</span>
              )}
            </div>
          </>
        )}
        <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">
          {webrtcOn ? t('classroom.breakoutWebrtcNote') : t('classroom.breakoutRelayNote')}
        </p>
      </div>
    )
  }

  // ——— the follower side ———
  const inBreakout = activeBreakout != null && activeBreakout.length > 0
  return (
    <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/40 p-3" data-testid="classroom-breakout">
      <p className="m-0 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
        <Split className="size-3.5 text-primary" aria-hidden />
        {t('classroom.breakoutTitle')}
      </p>
      {inBreakout ? (
        <>
          <p className="m-0 flex items-center gap-2 rounded-xl border border-primary/40 bg-primary-soft/50 px-2.5 py-1.5 text-xs font-black text-primary">
            <Users className="size-4 shrink-0" aria-hidden />
            {t('classroom.breakoutJoined', { room: activeBreakout })}
          </p>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={onLeave}>
            <LogIn className="size-3.5" aria-hidden />
            {t('classroom.breakoutLeave')}
          </Button>
        </>
      ) : plan?.open && mine != null ? (
        <>
          <p className="m-0 rounded-xl border border-amber/40 bg-amber-soft/40 px-2.5 py-1.5 text-xs font-bold text-amber">
            {t('classroom.breakoutAssigned', { room: mine.room })}
          </p>
          <Button variant="default" size="sm" className="gap-1.5" onClick={() => onJoin(mine.room)}>
            <DoorOpen className="size-3.5" aria-hidden />
            {t('classroom.breakoutJoin')}
          </Button>
        </>
      ) : (
        <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">
          {t('classroom.breakoutWaiting')}
        </p>
      )}
      <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">
        {webrtcOn ? t('classroom.breakoutWebrtcNote') : t('classroom.breakoutRelayNote')}
      </p>
    </div>
  )
}
