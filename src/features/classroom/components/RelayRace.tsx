import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Flag, SkipForward, Timer, Trophy, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { LedgerRow } from '@/lib/ledger'
import { listLedger, subscribeLedger } from '@/lib/ledger'
import type { RacePayload, RoomRole } from '@/lib/classroomTransport'
import { cn } from '@/lib/utils'

/**
 * RelayRace — CLASS-RACE: the multiplayer anatomy relay. The presenter
 * splits the room's seats into 2–6 teams (AssignTeams — a stable hash
 * round-robin, pure + tested), then starts a timed relay: a queue of
 * 10–16 structures drawn from the live case's system anatomy pool
 * (buildRaceQueue — a seeded shuffle, pure + tested). Play passes
 * team→team, seat→seat within the team: the current player's screen shows
 * "Your turn — identify: <structure>" and they click it in the shared 3D
 * stage within the turn timer (10–40 s). Correct → +100 (+ a time bonus),
 * wrong or skip → 0 and pass. The race state is presenter-authoritative:
 * every mutation runs through the pure reducer ReduceRace and the room
 * receives 'race' snapshots; a follower's click rides a 'race' answer
 * back to the presenter.
 */

// ——— the pure engine ———————————————————————————————————————————————————

/** The relay-race bounds. */
export const RACE_MIN_TEAMS = 2
export const RACE_MAX_TEAMS = 6
export const RACE_MIN_ITEMS = 10
export const RACE_MAX_ITEMS = 16
export const RACE_MIN_SECONDS = 10
export const RACE_MAX_SECONDS = 40
/** The time-bonus ceiling (an instant answer earns the full amount). */
export const RACE_TIME_BONUS_MAX = 50

/** The presenter-local race state — it carries the SECRET queue (the
 *  target sids must never ride the wire; only the display prompt does). */
export interface RaceState {
  id: string
  phase: 'lobby' | 'running' | 'done'
  teams: { name: string; seats: string[]; score: number }[]
  queue: string[]
  prompts: string[]
  currentItem: number
  turn: { team: number; seat: string } | null
  startedAt: number
  endsAt: number
  itemStartedAt: number
  itemEndsAt: number
  limitMs: number
  contributions: Record<string, { correct: number; wrong: number; points: number }>
}

/** The events that move a race (all timing comes from `at` — pure). */
export type RaceEvent =
  | {
      t: 'start'
      at: number
      id: string
      teams: { name: string; seats: string[] }[]
      queue: string[]
      prompts: string[]
      limitMs: number
      durationMs: number
    }
  | { t: 'answer'; at: number; seat: string; sid: string }
  | { t: 'timeout'; at: number }
  | { t: 'skip'; at: number; seat: string }
  | { t: 'end'; at: number }

/** A tiny deterministic PRNG (mulberry32) — the seeded queue shuffle. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A stable 31-bit string hash (djb2) — team assignment + queue seeds. */
export function raceHash(s: string): number {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
  return h >>> 0
}

/** Split the seats into N teams (clamped 2–6), dealt round-robin in a
 *  stable seat-hash order — the same roster always regroups the same
 *  way. Teams with no seats are dropped (a race needs real teams). Pure. */
export function AssignTeams(seats: string[], teams: number): { name: string; seats: string[] }[] {
  const n = Math.max(RACE_MIN_TEAMS, Math.min(RACE_MAX_TEAMS, Math.floor(teams) || RACE_MIN_TEAMS))
  const unique = [...new Set(seats.filter((s) => typeof s === 'string' && s.trim().length > 0))]
  const ordered = [...unique].sort((a, b) => raceHash(a) - raceHash(b) || a.localeCompare(b))
  const out: { name: string; seats: string[] }[] = []
  for (let i = 0; i < n; i++) out.push({ name: `Team ${i + 1}`, seats: [] })
  ordered.forEach((seat, i) => out[i % n]!.seats.push(seat))
  return out.filter((tm) => tm.seats.length > 0)
}

/** Draw the relay's queue: `count` distinct structures (clamped 10–16)
 *  from the pool, shuffled deterministically from the seed. Pure. */
export function buildRaceQueue(
  pool: ReadonlyArray<{ id: string }>,
  count: number,
  seed: number,
): string[] {
  const want = Math.max(RACE_MIN_ITEMS, Math.min(RACE_MAX_ITEMS, Math.floor(count) || RACE_MIN_ITEMS))
  const ids = [...new Set(pool.map((s) => s.id))]
  const rng = mulberry32(seed || 1)
  const shuffled = [...ids]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!]
  }
  return shuffled.slice(0, Math.min(want, shuffled.length))
}

/** The time bonus: an instant answer earns the full amount, scaling to 0 at
 *  the turn limit. Pure. */
export function RaceTimeBonus(elapsedMs: number, limitMs: number): number {
  if (limitMs <= 0) return 0
  const share = Math.max(0, 1 - Math.max(0, elapsedMs) / limitMs)
  return Math.round(RACE_TIME_BONUS_MAX * share)
}

/** Whose turn is item `itemIdx`: team→team, seat→seat within the team.
 *  Deterministic. Pure. */
export function nextRaceTurn(
  teams: { seats: string[] }[],
  itemIdx: number,
): { team: number; seat: string } | null {
  for (let probe = itemIdx; probe < itemIdx + teams.length + 1; probe++) {
    const team = probe % teams.length
    const seats = teams[team]?.seats ?? []
    if (seats.length === 0) continue
    const seat = seats[Math.floor(probe / teams.length) % seats.length]
    if (seat != null) return { team, seat }
  }
  return null
}

/** The presenter-authoritative reducer: every race mutation flows through
 *  here (answers are graded against the secret queue inside — the wire
 *  only ever carries the payload, never the targets). Pure. */
export function ReduceRace(state: RaceState | null, ev: RaceEvent): RaceState | null {
  if (ev.t === 'start') {
    if (state != null && state.phase === 'running') return state
    const teams = ev.teams
      .map((tm) => ({ ...tm, score: 0 }))
      .filter((tm) => tm.seats.length > 0)
    if (teams.length < 2 || ev.queue.length === 0) return state
    return {
      id: ev.id,
      phase: 'running',
      teams,
      queue: ev.queue,
      prompts: ev.prompts.length === ev.queue.length ? ev.prompts : ev.queue,
      currentItem: 0,
      turn: nextRaceTurn(teams, 0),
      startedAt: ev.at,
      endsAt: ev.at + Math.max(ev.limitMs, ev.durationMs),
      itemStartedAt: ev.at,
      itemEndsAt: ev.at + ev.limitMs,
      limitMs: ev.limitMs,
      contributions: {},
    }
  }
  if (state == null || state.phase !== 'running') return state
  switch (ev.t) {
    case 'end':
      return { ...state, phase: 'done', turn: null }
    case 'answer': {
      if (state.turn == null || ev.seat !== state.turn.seat) return state
      // a late answer (past the item deadline) grades as the timeout it raced
      const at = Math.min(ev.at, state.itemEndsAt)
      const target = state.queue[state.currentItem] ?? ''
      const correct = ev.sid === target
      const points = correct ? 100 + RaceTimeBonus(at - state.itemStartedAt, state.limitMs) : 0
      return advance(state, at, state.turn, correct, points)
    }
    case 'timeout': {
      if (state.turn == null) return state
      const at = Math.max(ev.at, state.itemEndsAt)
      return advance(state, at, state.turn, false, 0)
    }
    case 'skip': {
      if (state.turn == null || ev.seat !== state.turn.seat) return state
      return advance(state, ev.at, state.turn, false, 0)
    }
  }
}

/** Apply one graded item and pass the baton (internal to the reducer). */
function advance(
  state: RaceState,
  at: number,
  turn: { team: number; seat: string },
  correct: boolean,
  points: number,
): RaceState {
  const teams = state.teams.map((tm, i) => (i === turn.team ? { ...tm, score: tm.score + points } : tm))
  const was = state.contributions[turn.seat] ?? { correct: 0, wrong: 0, points: 0 }
  const contributions = {
    ...state.contributions,
    [turn.seat]: {
      correct: was.correct + (correct ? 1 : 0),
      wrong: was.wrong + (correct ? 0 : 1),
      points: was.points + points,
    },
  }
  const nextItem = state.currentItem + 1
  if (nextItem >= state.queue.length || at >= state.endsAt) {
    return { ...state, teams, contributions, phase: 'done', turn: null }
  }
  return {
    ...state,
    teams,
    contributions,
    currentItem: nextItem,
    turn: nextRaceTurn(teams, nextItem),
    itemStartedAt: at,
    itemEndsAt: at + state.limitMs,
  }
}

/** The broadcast snapshot — the secret queue and the per-item timing
 *  internals stay presenter-local. Pure. */
export function racePayloadOf(state: RaceState): RacePayload {
  return {
    id: state.id,
    phase: state.phase,
    teams: state.teams.map((tm) => ({ name: tm.name, seats: [...tm.seats], score: tm.score })),
    currentItem: state.currentItem,
    turn: state.turn == null ? null : { ...state.turn },
    endsAt: state.endsAt,
    itemEndsAt: state.itemEndsAt,
    prompt: state.prompts[state.currentItem] ?? '',
    itemCount: state.queue.length,
    limitMs: state.limitMs,
  }
}

/** One graded race row draft (the room + ISO stamp are added by the
 *  caller) — answers, timeouts and skips all grade the ledger. Pure. */
export interface RaceRowDraft {
  seat: string
  caseId: string
  caseTitle: string
  pick: number
  correct: boolean
}

export function raceLedgerRowOf(state: RaceState, ev: RaceEvent): RaceRowDraft | null {
  if (state.phase !== 'running' || state.turn == null) return null
  const seat = state.turn.seat
  const item = state.currentItem
  const prompt = state.prompts[item] ?? state.queue[item] ?? ''
  const base = { seat, caseId: `race:${state.id}:${item}`, caseTitle: `Relay — ${prompt}` }
  if (ev.t === 'answer') {
    if (ev.seat !== seat) return null
    const correct = ev.sid === (state.queue[item] ?? '')
    return { ...base, pick: correct ? 1 : 0, correct }
  }
  if (ev.t === 'timeout') return { ...base, pick: 0, correct: false }
  if (ev.t === 'skip') {
    if (ev.seat !== seat) return null
    return { ...base, pick: 0, correct: false }
  }
  return null
}

// ——— the component ————————————————————————————————————————————————————

/** The classroom's relay-race board: the presenter configures and drives,
 *  the room renders the shared scoreboard and the current player's turn. */
export function RelayRace({
  role,
  mySeat,
  race,
  onStart,
  onSkip,
  onAbort,
  stageReady,
}: {
  role: RoomRole
  mySeat: string
  race: RacePayload | null
  onStart: (cfg: { teams: number; items: number; seconds: number }) => void
  onSkip: () => void
  onAbort: () => void
  stageReady: boolean
}) {
  const { t } = useTranslation()
  const [teams, setTeams] = useState(2)
  const [items, setItems] = useState(12)
  const [seconds, setSeconds] = useState(20)
  const [now, setNow] = useState(() => Date.now())
  const [ledgerRows, setLedgerRows] = useState<LedgerRow[]>([])

  // the room's grade ledger (the end screen reads the per-seat
  // contributions from it — every graded race answer landed a row)
  useEffect(() => {
    const stop = subscribeLedger((rows) => setLedgerRows(rows))
    void listLedger().then(setLedgerRows).catch(() => undefined)
    return stop
  }, [])

  // the live countdown while a race runs
  useEffect(() => {
    if (race?.phase !== 'running') return
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [race?.phase])

  const running = race?.phase === 'running'
  const myTurn = running === true && race?.turn?.seat === mySeat
  const secondsLeft = useMemo(() => {
    if (!running || race?.itemEndsAt == null) return 0
    return Math.max(0, Math.ceil((race.itemEndsAt - now) / 1000))
  }, [running, race?.itemEndsAt, now])

  // the end screen's per-seat contributions, summed from the ledger rows
  const contributions = useMemo(() => {
    if (race == null) return []
    const prefix = `race:${race.id}:`
    const bySeat = new Map<string, { correct: number; total: number }>()
    for (const r of ledgerRows) {
      if (!r.caseId.startsWith(prefix)) continue
      const agg = bySeat.get(r.seat) ?? { correct: 0, total: 0 }
      agg.total += 1
      if (r.correct) agg.correct += 1
      bySeat.set(r.seat, agg)
    }
    return [...bySeat.entries()]
      .map(([seat, agg]) => ({ seat, ...agg }))
      .sort((a, b) => b.correct - a.correct || a.seat.localeCompare(b.seat))
  }, [race, ledgerRows])

  const ranking = useMemo(() => {
    if (race == null) return []
    return [...race.teams].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
  }, [race])

  return (
    <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/40 p-3" data-testid="classroom-race">
      <p className="m-0 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
        <Flag className="size-3.5 text-primary" aria-hidden />
        {t('classroom.relayTitle')}
      </p>

      {/* ——— the presenter's config (lobby) ——— */}
      {role === 'presenter' && race == null && (
        <div className="grid gap-2">
          <RaceConfigRow
            id="al-race-teams"
            label={t('classroom.raceTeams')}
            min={RACE_MIN_TEAMS}
            max={RACE_MAX_TEAMS}
            value={teams}
            suffix={t('classroom.raceTeamsUnit', { count: teams })}
            onChange={setTeams}
          />
          <RaceConfigRow
            id="al-race-items"
            label={t('classroom.raceItems')}
            min={RACE_MIN_ITEMS}
            max={RACE_MAX_ITEMS}
            value={items}
            suffix={t('classroom.raceItemsUnit', { count: items })}
            onChange={setItems}
          />
          <RaceConfigRow
            id="al-race-seconds"
            label={t('classroom.raceSeconds')}
            min={RACE_MIN_SECONDS}
            max={RACE_MAX_SECONDS}
            value={seconds}
            suffix={t('classroom.raceSecondsUnit', { count: seconds })}
            onChange={setSeconds}
          />
          <Button variant="soft" size="sm" className="gap-1.5" onClick={() => onStart({ teams, items, seconds })}>
            <Zap className="size-3.5" aria-hidden />
            {t('classroom.raceStart')}
          </Button>
          <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">{t('classroom.raceStartHint')}</p>
        </div>
      )}

      {/* ——— the shared scoreboard ——— */}
      {race != null && (
        <ul className="m-0 grid list-none gap-1.5 p-0">
          {ranking.map((tm, i) => (
            <li
              key={tm.name}
              className={cn(
                'flex items-center gap-2 rounded-xl border px-2.5 py-1.5',
                i === 0 ? 'border-primary/40 bg-primary-soft/40' : 'border-line bg-surface',
              )}
            >
              <Trophy className={cn('size-3.5 shrink-0', i === 0 ? 'text-primary' : 'text-ink-faint')} aria-hidden />
              <span className="min-w-0 flex-1 truncate text-xs font-bold text-ink">{tm.name}</span>
              <span className="truncate text-[0.625rem] text-ink-faint">{tm.seats.join(' · ')}</span>
              <span className="font-mono text-sm font-black tabular-nums text-primary">{tm.score}</span>
            </li>
          ))}
        </ul>
      )}

      {/* ——— the live turn ——— */}
      {running && race != null && (
        <div
          className={cn(
            'grid gap-2 rounded-xl border px-3 py-2.5',
            myTurn ? 'border-primary/50 bg-primary-soft/50' : 'border-line bg-surface',
          )}
        >
          {myTurn ? (
            <>
              <p className="m-0 text-sm font-black text-primary" data-testid="classroom-race-myturn">
                {t('classroom.raceYourTurn')}
              </p>
              <p className="m-0 text-sm font-bold text-ink">
                {t('classroom.raceIdentify', { name: race.prompt ?? '' })}
              </p>
              <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-soft">
                {stageReady ? t('classroom.raceClickHint') : t('classroom.raceNeedStage')}
              </p>
            </>
          ) : (
            <p className="m-0 text-xs font-bold text-ink-soft">
              {t('classroom.raceCurrentPlayer', {
                seat: race.turn?.seat ?? '',
                item: race.currentItem + 1,
                total: race.itemCount ?? race.currentItem + 1,
              })}
            </p>
          )}
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-xs font-black tabular-nums',
                secondsLeft <= 5 ? 'bg-amber-soft text-amber' : 'bg-surface-2 text-ink',
              )}
            >
              <Timer className="size-3.5" aria-hidden />
              {t('classroom.raceTimer', { seconds: secondsLeft })}
            </span>
            {(role === 'presenter' || myTurn) && (
              <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={onSkip}>
                <SkipForward className="size-3.5" aria-hidden />
                {t('classroom.raceSkip')}
              </Button>
            )}
            {role === 'presenter' && (
              <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={onAbort}>
                {t('classroom.raceAbort')}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* ——— the end screen: team ranking + per-seat contribution ——— */}
      {race?.phase === 'done' && (
        <div className="grid gap-2 rounded-xl border border-line bg-surface px-3 py-2.5">
          <p className="m-0 text-xs font-black uppercase tracking-wider text-primary">
            {t('classroom.raceDone')}
          </p>
          {contributions.length > 0 ? (
            <ul className="m-0 grid list-none gap-1 p-0">
              {contributions.map((c) => (
                <li key={c.seat} className="flex items-center gap-2 text-xs">
                  <span className="min-w-0 flex-1 truncate font-bold text-ink">{c.seat}</span>
                  <span className="font-mono font-black tabular-nums text-primary">
                    {t('classroom.raceContribution', { correct: c.correct, total: c.total })}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-[0.6875rem] text-ink-faint">{t('classroom.raceNoRows')}</p>
          )}
          {role === 'presenter' && (
            <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={onAbort}>
              {t('classroom.raceClear')}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

/** One config slider row (teams / items / seconds). */
function RaceConfigRow({
  id,
  label,
  min,
  max,
  value,
  suffix,
  onChange,
}: {
  id: string
  label: string
  min: number
  max: number
  value: number
  suffix: string
  onChange: (v: number) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor={id} className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-40 accent-[color:var(--primary)]"
        aria-valuetext={suffix}
      />
      <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-black text-primary">{suffix}</span>
    </div>
  )
}
