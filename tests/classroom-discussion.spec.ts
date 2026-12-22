/**
 * classroom-discussion.spec.ts — CLASS-THREAD: the threaded asynchronous
 * discussion's pure engine — the board fold (dedupe, ordering, the 500 cap),
 * vote toggling (one seat, one toggle), the author-or-presenter removal
 * rule, the subtree removal, the anchor-grouped forest — plus the wire
 * proof: a welcome carrying the full threads list AND the concept map rides
 * the existing channel framing untouched (the relay is payload-blind, so
 * late joiners sync through the same bytes).
 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  ApplyThreadVote, BuildThreadForest, CanRemoveThread, RemoveThread, THREAD_CAP, UpsertThread,
  loadThreads, saveThreads,
  type ThreadGroup, type ThreadPost,
} from "@/features/classroom/components/DiscussionBoard"
import { encodeChannelMessage, parseChannelMessage } from "@/lib/webrtcTurn"
import type { RoomMessage, ThreadPayload } from "@/lib/classroomTransport"

/** One fabricated post. */
function post(over: Partial<ThreadPayload> & Pick<ThreadPayload, "id" | "seat" | "text">): ThreadPayload {
  return { at: 1000, votes: [], ...over }
}

/** A minimal in-memory Storage for the node test environment. */
function makeLocalStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.get(key) ?? null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    },
  }
}

describe("UpsertThread (the board fold)", () => {
  it("inserts posts time-ordered and dedupes by id", () => {
    const a = post({ id: "a", seat: "Ada", text: "later", at: 2000 })
    const b = post({ id: "b", seat: "Bo", text: "earlier", at: 1000 })
    const board = UpsertThread(UpsertThread([], a), b)
    expect(board.map((p) => p.id)).toEqual(["b", "a"])
    // a duplicate id replaces (an edit / a rebroadcast), never doubles
    const again = UpsertThread(board, { ...a, text: "replaced" })
    expect(again).toHaveLength(2)
    expect(again.find((p) => p.id === "a")?.text).toBe("replaced")
  })

  it(`keeps the newest ${THREAD_CAP} posts (the oldest fall off the capped board)`, () => {
    let board: ThreadPayload[] = []
    for (let i = 0; i < THREAD_CAP + 20; i++) {
      board = UpsertThread(board, post({ id: `p${i}`, seat: "Ada", text: `t${i}`, at: i }))
    }
    expect(board).toHaveLength(THREAD_CAP)
    expect(board[0]!.id).toBe("p20")
    expect(board[board.length - 1]!.id).toBe(`p${THREAD_CAP + 19}`)
  })
})

describe("ApplyThreadVote (one seat, one toggle)", () => {
  it("adds the first vote and withdraws the second", () => {
    let board = [post({ id: "root", seat: "Ada", text: "question?" })]
    board = ApplyThreadVote(board, { id: "root", seat: "Bo" })
    expect(board[0]!.votes).toEqual(["Bo"])
    board = ApplyThreadVote(board, { id: "root", seat: "Bo" })
    expect(board[0]!.votes).toEqual([])
  })

  it("aggregates one entry per seat and ignores unknown ids", () => {
    let board = [post({ id: "root", seat: "Ada", text: "hi" })]
    board = ApplyThreadVote(board, { id: "root", seat: "Ada" })
    board = ApplyThreadVote(board, { id: "root", seat: "Bo" })
    board = ApplyThreadVote(board, { id: "root", seat: "Cy" })
    expect(board[0]!.votes).toHaveLength(3)
    const unchanged = ApplyThreadVote(board, { id: "missing", seat: "Ada" })
    expect(unchanged).toEqual(board)
  })
})

describe("the removal rules (author or presenter only)", () => {
  const authors = post({ id: "root", seat: "Ada", text: "why does the valve leak?" })
  it("lets the author remove their own post", () => {
    expect(CanRemoveThread(authors, { seat: "Ada", role: "follower" })).toBe(true)
  })
  it("lets the presenter remove anyone's post", () => {
    expect(CanRemoveThread(authors, { seat: "Presenter", role: "presenter" })).toBe(true)
  })
  it("refuses another follower and a ghost", () => {
    expect(CanRemoveThread(authors, { seat: "Bo", role: "follower" })).toBe(false)
    expect(CanRemoveThread(authors, { seat: "Ada", role: "ghost" })).toBe(false)
  })
  it("removes the post AND its whole reply subtree, keeping the rest", () => {
    const board = [
      post({ id: "keep", seat: "Bo", text: "stays" }),
      post({ id: "root", seat: "Ada", text: "root" }),
      post({ id: "r1", seat: "Bo", text: "reply 1", parentId: "root" }),
      post({ id: "r1a", seat: "Cy", text: "nested", parentId: "r1" }),
      post({ id: "r2", seat: "Cy", text: "reply 2", parentId: "root" }),
    ]
    const next = RemoveThread(board, "root")
    expect(next.map((p) => p.id)).toEqual(["keep"])
    // an unknown id changes nothing
    expect(RemoveThread(next, "missing")).toEqual(next)
  })
})

describe("BuildThreadForest (anchor groups + nested replies)", () => {
  it("groups by anchor, nests replies under their roots, orders by latest activity", () => {
    const board = [
      post({ id: "g1", seat: "Ada", text: "general old", at: 1000 }),
      post({ id: "s1", seat: "Ada", text: "about the femur", at: 2000, sid: "femur" }),
      post({ id: "s1r", seat: "Bo", text: "me too", at: 3000, parentId: "s1", sid: "femur" }),
      post({ id: "c1", seat: "Cy", text: "case question", at: 4000, labTopic: "dvt-pe" }),
    ]
    const groups = BuildThreadForest(board)
    expect(groups.map((g) => g.kind)).toEqual(["lab", "sid", "general"])
    const caseGroup = groups[0] as ThreadGroup
    expect(caseGroup.anchor).toBe("dvt-pe")
    const sidGroup = groups[1] as ThreadGroup
    // the reply with the newest timestamp carries the group's latestAt
    expect(sidGroup.latestAt).toBe(3000)
    expect(sidGroup.posts[0]!.post.id).toBe("s1")
    expect(sidGroup.posts[0]!.replies.map((r: ThreadPost) => r.post.id)).toEqual(["s1r"])
  })

  it("renders an orphaned reply (its parent fell off the capped board) as a root of its own group", () => {
    const board = [post({ id: "orphan", seat: "Bo", text: "parent is gone", at: 1000, parentId: "vanished" })]
    const groups = BuildThreadForest(board)
    expect(groups).toHaveLength(1)
    expect(groups[0]!.posts[0]!.post.id).toBe("orphan")
  })
})

describe("the welcome wire (late joiners receive the board + the map)", () => {
  it("carries the full thread list and the concept map through the channel framing", () => {
    const welcome: RoomMessage = {
      kind: "welcome",
      code: "AB12CD",
      role: "presenter",
      phase: "diagnose",
      caseId: "dvt-pe",
      students: ["Ada", "Bo"],
      threads: [post({ id: "t1", seat: "Ada", text: "late joiner must see me" })],
      cmapState: {
        nodes: [{ id: "n1", label: "Clot", x: 10, y: 12, color: "#e11d48", seat: "Ada" }],
        edges: [],
      },
      at: 1234,
    }
    const parsed = parseChannelMessage(encodeChannelMessage(welcome), "AB12CD")
    expect(parsed).not.toBeNull()
    expect(parsed!.threads).toHaveLength(1)
    expect(parsed!.threads![0]!.text).toBe("late joiner must see me")
    expect(parsed!.cmapState!.nodes[0]!.label).toBe("Clot")
    // a foreign room code still drops the frame (the code filter holds)
    expect(parseChannelMessage(encodeChannelMessage(welcome), "ZZZZZZ")).toBeNull()
  })
})

describe("the presenter's capped local board copy", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", makeLocalStorage())
  })

  it("saves and reloads the board (a mid-class reload keeps the discussion)", () => {
    const board = [post({ id: "t1", seat: "Ada", text: "kept across reload" })]
    saveThreads(board)
    const loaded = loadThreads()
    expect(loaded.map((p) => p.id)).toEqual(["t1"])
  })

  it("reads an absent or corrupted store as an empty board", () => {
    expect(loadThreads()).toEqual([])
    vi.stubGlobal("localStorage", {
      ...makeLocalStorage(),
      getItem: () => "{not json",
    })
    expect(loadThreads()).toEqual([])
  })
})
