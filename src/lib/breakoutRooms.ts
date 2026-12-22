/**
 * breakoutRooms.ts — CLASS-BREAKOUT: the pure planning behind breakout
 * rooms (the presenter splits the room's seats into N sub-rooms).
 *
 * A sub-room is just ANOTHER room code derived from the main one
 * (`AB12CD-A`, `AB12CD-B`, …) — the classroom relay needs no change: it
 * sanitizes every joining code to [A-Z0-9] (the hyphen is stripped, the
 * letter survives), so distinct letters stay distinct rooms, and the
 * same-browser BroadcastChannel uses the full code verbatim. The main
 * code is 6 glyphs, so the derived sub-room codes stay inside the relay's
 * 4–16 character alphabet either way.
 *
 * Grouping is round-robin by a stable hash of the seat name: the same
 * roster always lands in the same groups, whatever order the seats
 * arrived in or who rejoined.
 */

/** One sub-room: its derived code, its letter, and its seats. */
export interface BreakoutAssignment {
  room: string
  letter: string
  seats: string[]
}

/** The whole breakout plan for a room. */
export interface BreakoutPlan {
  main: string
  groups: number
  assignments: BreakoutAssignment[]
}

/** The sub-room letters (groups are capped at 8 — A through H). */
export const BREAKOUT_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const

/** The group-count bounds. */
export const BREAKOUT_MIN = 2
export const BREAKOUT_MAX = 8

/** A sub-room's code: `<MAIN>-<LETTER>` (uppercase). The relay strips the
 *  hyphen server-side, keeping the letter, and the local channel uses the
 *  full string — both transports see distinct sub-rooms. Pure. */
export function BreakoutRoomCode(main: string, letter: string): string {
  return `${main.toUpperCase()}-${letter.toUpperCase()}`
}

/** A stable, avalanche-free hash of a seat name (FNV-1a) — the sort key
 * that makes the grouping deterministic. Pure. */
export function seatHash(seat: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < seat.length; i++) {
    h ^= seat.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

/** Plan the breakout: `groups` sub-rooms (clamped to 2–8), seats dealt
 * round-robin in seat-name-hash order so the same roster always regroups
 * the same way. Empty seat lists produce empty-but-present sub-rooms (the
 * presenter sees which room has nobody). Pure. */
export function PlanBreakouts(seats: string[], groups: number): BreakoutPlan {
  const n = Math.max(BREAKOUT_MIN, Math.min(BREAKOUT_MAX, Math.floor(groups) || BREAKOUT_MIN))
  const unique = [...new Set(seats.filter((s) => typeof s === 'string' && s.trim().length > 0))]
  // the stable order: hash first, name as the deterministic tie-break
  const ordered = [...unique].sort((a, b) => seatHash(a) - seatHash(b) || a.localeCompare(b))
  const assignments: BreakoutAssignment[] = []
  for (let g = 0; g < n; g++) {
    assignments.push({ room: '', letter: BREAKOUT_LETTERS[g] ?? '?', seats: [] })
  }
  ordered.forEach((seat, i) => {
    assignments[i % n]!.seats.push(seat)
  })
  return { main: '', groups: n, assignments }
}

/** Fill a plan's sub-room codes from the main room code (the plan itself
 * stays pure — the codes are stamped in one sweep). Pure. */
export function stampBreakoutRooms(plan: BreakoutPlan, main: string): BreakoutPlan {
  return {
    main,
    groups: plan.groups,
    assignments: plan.assignments.map((a) => ({ ...a, room: BreakoutRoomCode(main, a.letter) })),
  }
}

/** Which sub-room a seat belongs to under a plan ('' when the seat is not
 * assigned — an unassigned seat stays in the main room). Pure. */
export function breakoutRoomOfSeat(plan: BreakoutPlan, seat: string): string {
  for (const a of plan.assignments) {
    if (a.seats.includes(seat)) return a.room
  }
  return ''
}
