/**
 * classroom-ghost.spec.ts — CLASS-GHOST: the presenter-privilege invisible
 * observation. The presenter-side roster fold skips a ghost's hello (its
 * seat never lands on the roster, so the room's seat count never bumps),
 * the ghost flag rides the existing channel framing untouched, and the
 * pure fold keeps the honest behaviors (duplicates, empty seats) it
 * already had.
 */
import { describe, expect, it } from "vitest"
import { FoldHelloIntoStudents } from "@/lib/classroomTransport"
import { encodeChannelMessage, parseChannelMessage } from "@/lib/webrtcTurn"
import type { RoomMessage } from "@/lib/classroomTransport"

describe("FoldHelloIntoStudents (the presenter-side roster fold)", () => {
  it("adds a regular seat to the roster", () => {
    expect(FoldHelloIntoStudents([], { seat: "Ada" })).toEqual(["Ada"])
    expect(FoldHelloIntoStudents(["Ada"], { seat: "Bo" })).toEqual(["Ada", "Bo"])
  })

  it("never duplicates a seat that is already seated", () => {
    expect(FoldHelloIntoStudents(["Ada"], { seat: "Ada" })).toEqual(["Ada"])
  })

  it("ignores an empty seat (a malformed hello never lands)", () => {
    expect(FoldHelloIntoStudents(["Ada"], { seat: "" })).toEqual(["Ada"])
    expect(FoldHelloIntoStudents([], {})).toEqual([])
  })

  it("EXCLUDES a ghost's hello — the roster never sees it", () => {
    expect(FoldHelloIntoStudents([], { seat: "Instructor", ghost: true })).toEqual([])
    expect(FoldHelloIntoStudents(["Ada"], { seat: "Instructor", ghost: true })).toEqual(["Ada"])
  })

  it("ghost hellos never bump the room's seat count (the count derives from the roster)", () => {
    let students: string[] = []
    students = FoldHelloIntoStudents(students, { seat: "Ada" })
    students = FoldHelloIntoStudents(students, { seat: "Bo" })
    expect(students).toHaveLength(2)
    students = FoldHelloIntoStudents(students, { seat: "Ghost Instructor", ghost: true })
    students = FoldHelloIntoStudents(students, { seat: "Ghost Instructor", ghost: true })
    expect(students).toHaveLength(2)
    expect(students).toEqual(["Ada", "Bo"])
  })

  it("returns a fresh array (the fold is pure — the input list is never mutated)", () => {
    const input = ["Ada"]
    const out = FoldHelloIntoStudents(input, { seat: "Bo" })
    expect(input).toEqual(["Ada"])
    expect(out).toEqual(["Ada", "Bo"])
    // even a no-op fold returns a new list reference
    expect(FoldHelloIntoStudents(input, { seat: "Ada" })).not.toBe(input)
  })
})

describe("the ghost flag on the wire", () => {
  it("rides the existing channel framing untouched (the relay is payload-blind)", () => {
    const hello: RoomMessage = {
      kind: "hello",
      code: "AB12CD",
      role: "presenter",
      seat: "Instructor",
      ghost: true,
      activity: { labsCompleted: 3, casesSeen: 12, quizzesPct: 88, name: "Instructor" },
      at: 42,
    }
    const parsed = parseChannelMessage(encodeChannelMessage(hello), "AB12CD")
    expect(parsed).not.toBeNull()
    expect(parsed!.ghost).toBe(true)
    expect(parsed!.seat).toBe("Instructor")
    expect(parsed!.activity?.quizzesPct).toBe(88)
  })

  it("a regular hello carries no ghost flag (backwards compatible)", () => {
    const parsed = parseChannelMessage(
      encodeChannelMessage({ kind: "hello", code: "AB12CD", role: "follower", seat: "Ada", at: 1 }),
      "AB12CD",
    )
    expect(parsed!.ghost).toBeUndefined()
  })

  it("the RoomRole union carries the ghost variant (compile-time, exercised through the wire)", () => {
    const ghostMsg: RoomMessage = { kind: "hello", code: "AB12CD", role: "ghost", seat: "I", ghost: true }
    expect(parseChannelMessage(encodeChannelMessage(ghostMsg), "AB12CD")!.role).toBe("ghost")
  })
})
