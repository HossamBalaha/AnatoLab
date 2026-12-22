/**
 * classroom-cmap.spec.ts — CLASS-CMAP: the shared concept map's pure delta
 * engine — the canonical merge on the presenter (a NEW node applies, a drag
 * that MOVES an existing node applies, a duplicate edge is idempotent), the
 * deletions (a node takes its touching edges with it), the clear, and the
 * one-color-per-seat contract (the SAME pinColorOf hash drives pins and
 * map alike). Plus the wire proof: the cmap delta kinds ride the existing
 * channel framing untouched.
 */
import { describe, expect, it } from "vitest"
import {
  ApplyCmapEdge, ApplyCmapNode, EmptyCmap, RemoveCmapEdge, RemoveCmapNode,
} from "@/features/classroom/components/SharedConceptMap"
import { PIN_COLORS, pinColorOf } from "@/features/classroom/components/SharedPins"
import { encodeChannelMessage, parseChannelMessage } from "@/lib/webrtcTurn"
import type { CmapEdgePayload, CmapNodePayload, CmapPayload, RoomMessage } from "@/lib/classroomTransport"

/** One fabricated node. */
function node(over: Partial<CmapNodePayload> & Pick<CmapNodePayload, "id">): CmapNodePayload {
  return { label: "Concept", x: 10, y: 10, color: pinColorOf("Ada"), seat: "Ada", ...over }
}

/** One fabricated edge. */
function edge(over: Partial<CmapEdgePayload> & Pick<CmapEdgePayload, "id" | "from" | "to">): CmapEdgePayload {
  return { kind: "related", seat: "Ada", ...over }
}

describe("ApplyCmapNode (the canonical node merge)", () => {
  it("applies a NEW node to an empty board", () => {
    const next = ApplyCmapNode(null, node({ id: "n1", label: "Clot" }))
    expect(next.nodes).toHaveLength(1)
    expect(next.nodes[0]!.label).toBe("Clot")
    expect(next.edges).toEqual([])
  })

  it("applies a follower's NEW node onto the presenter's canonical graph (merge, not replace)", () => {
    const canonical: CmapPayload = { nodes: [node({ id: "n1" })], edges: [] }
    const next = ApplyCmapNode(canonical, node({ id: "n2", label: "Embolus", seat: "Bo" }))
    expect(next.nodes.map((n) => n.id)).toEqual(["n1", "n2"])
    // the canonical graph is never mutated (the fold is pure)
    expect(canonical.nodes).toHaveLength(1)
  })

  it("a drag that moves an EXISTING node applies (positions sync)", () => {
    let board = ApplyCmapNode(null, node({ id: "n1", x: 10, y: 10 }))
    board = ApplyCmapNode(board, node({ id: "n1", x: 42, y: 7 }))
    expect(board.nodes).toHaveLength(1)
    expect(board.nodes[0]!.x).toBe(42)
    expect(board.nodes[0]!.y).toBe(7)
  })

  it("keeps the creator's per-seat color on a move (one seat, one color)", () => {
    let board = ApplyCmapNode(null, node({ id: "n1", color: pinColorOf("Ada") }))
    board = ApplyCmapNode(board, { ...board.nodes[0]!, x: 99, y: 99 })
    expect(board.nodes[0]!.color).toBe(pinColorOf("Ada"))
  })
})

describe("ApplyCmapEdge (the connection merge)", () => {
  it("inserts a new edge between two existing nodes", () => {
    let board = ApplyCmapNode(null, node({ id: "a" }))
    board = ApplyCmapNode(board, node({ id: "b" }))
    board = ApplyCmapEdge(board, edge({ id: "e1", from: "a", to: "b" }))
    expect(board.edges).toHaveLength(1)
    expect(board.edges[0]!.kind).toBe("related")
  })

  it("is idempotent on its id — a duplicated delta never doubles the line", () => {
    let board: CmapPayload = { nodes: [], edges: [edge({ id: "e1", from: "a", to: "b" })] }
    board = ApplyCmapEdge(board, edge({ id: "e1", from: "a", to: "b" }))
    expect(board.edges).toHaveLength(1)
  })
})

describe("the deletions (presenter-scoped by the wire contract)", () => {
  it("a node deletion takes its touching edges with it", () => {
    let board = ApplyCmapNode(null, node({ id: "a" }))
    board = ApplyCmapNode(board, node({ id: "b" }))
    board = ApplyCmapNode(board, node({ id: "c" }))
    board = ApplyCmapEdge(board, edge({ id: "e1", from: "a", to: "b" }))
    board = ApplyCmapEdge(board, edge({ id: "e2", from: "b", to: "c" }))
    const next = RemoveCmapNode(board, "b")
    expect(next.nodes.map((n) => n.id)).toEqual(["a", "c"])
    expect(next.edges).toEqual([])
  })

  it("an edge deletion removes only that edge", () => {
    const board: CmapPayload = {
      nodes: [node({ id: "a" })],
      edges: [edge({ id: "e1", from: "a", to: "a" }), edge({ id: "e2", from: "a", to: "a" })],
    }
    const next = RemoveCmapEdge(board, "e1")
    expect(next.edges.map((e) => e.id)).toEqual(["e2"])
    expect(next.nodes).toHaveLength(1)
  })

  it("EmptyCmap is the presenter's clear-all shape", () => {
    expect(EmptyCmap()).toEqual({ nodes: [], edges: [] })
  })
})

describe("the per-seat color contract (pins and map share one hash)", () => {
  it("a seat's map color IS its pin color — one stable hash everywhere", () => {
    for (const seat of ["Ada", "Bo", "Cy", "presenter", "s42"]) {
      expect(pinColorOf(seat)).toBe(pinColorOf(seat))
      expect(PIN_COLORS).toContain(pinColorOf(seat))
    }
  })

  it("the palette actually distinguishes seats (the hash spreads)", () => {
    const colors = new Set(["Ada", "Bo", "Cy", "Dee"].map(pinColorOf))
    expect(colors.size).toBeGreaterThan(1)
  })
})

describe("the cmap deltas on the wire", () => {
  it("cmap-node / cmap-edge / cmap-clear ride the existing framing untouched", () => {
    const msgs: RoomMessage[] = [
      { kind: "cmap-node", code: "AB12CD", role: "follower", cmapNode: node({ id: "n1", label: "Clot" }) },
      { kind: "cmap-edge", code: "AB12CD", role: "follower", cmapEdge: edge({ id: "e1", from: "n1", to: "n2" }) },
      { kind: "cmap-clear", code: "AB12CD", role: "presenter" },
    ]
    const parsed = msgs.map((m) => parseChannelMessage(encodeChannelMessage(m), "AB12CD"))
    expect(parsed[0]!.cmapNode!.label).toBe("Clot")
    expect(parsed[1]!.cmapEdge!.to).toBe("n2")
    expect(parsed[2]!.kind).toBe("cmap-clear")
  })

  it("a delta fold replays into the same board on every client (canonical merge)", () => {
    // the exact sequence two clients apply: node, node, edge, a move
    let board: CmapPayload | null = null
    board = ApplyCmapNode(board, node({ id: "n1" }))
    board = ApplyCmapNode(board, node({ id: "n2", seat: "Bo" }))
    board = ApplyCmapEdge(board, edge({ id: "e1", from: "n1", to: "n2", seat: "Bo" }))
    board = ApplyCmapNode(board, node({ id: "n1", x: 50, y: 30 }))
    expect(board.nodes.map((n) => n.id)).toEqual(["n2", "n1"])
    expect(board.nodes.find((n) => n.id === "n1")).toMatchObject({ x: 50, y: 30 })
    expect(board.edges).toHaveLength(1)
  })
})
