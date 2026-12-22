import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link2, Network, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"
import type { CmapEdgePayload, CmapNodePayload, CmapPayload, RoomRole } from "@/lib/classroomTransport"
import { downloadTextFile } from "@/lib/srsExport"
import { pinColorOf } from "@/features/classroom/components/SharedPins"

// the classroom's own UI fragment installs before the first render

/**
 * SharedConceptMap — CLASS-CMAP: the room's collaborative concept map, a
 * simple shared SPATIAL WHITEBOARD (honest scope — not a full graph editor).
 * Every client applies the same deltas: 'cmap-node' (a new concept, or a
 * drag that moves one), 'cmap-edge' (a new connection), 'cmap-clear' (the
 * presenter clears the whole map). The presenter holds the canonical graph
 * and rebroadcasts it in every welcome, so late joiners land on the current
 * board; node colors come from the SAME per-seat hash the pins use
 * (pinColorOf), so a seat keeps one color everywhere.
 *
 * Deletions are presenter-scoped by the wire contract itself: the three
 * delta kinds carry no removal, so a delete applies the presenter's local
 * graph and re-syncs the room through the welcome (the full state) — the
 * panel states this honestly rather than inventing a fourth kind.
 */

/** The board's coordinate space (SVG user units, 0..100 × 0..60). */
const BOARD_W = 100
const BOARD_H = 60

/** Upsert one node: a NEW id inserts, an existing id replaces (a drag's
 *  position change syncs this way). Pure. */
export function ApplyCmapNode(state: CmapPayload | null, node: CmapNodePayload): CmapPayload {
  const nodes = [...(state?.nodes ?? []).filter((n) => n.id !== node.id), node]
  return { nodes, edges: [...(state?.edges ?? [])] }
}

/** Insert one edge — idempotent on its id (a duplicated delta from a
 *  double-click never doubles the line). Pure. */
export function ApplyCmapEdge(state: CmapPayload | null, edge: CmapEdgePayload): CmapPayload {
  const edges = [...(state?.edges ?? [])]
  if (!edges.some((e) => e.id === edge.id)) edges.push(edge)
  return { nodes: [...(state?.nodes ?? [])], edges }
}

/** Drop a node AND every edge touching it (the presenter's local delete,
 *  re-synced through the welcome). Pure. */
export function RemoveCmapNode(state: CmapPayload | null, id: string): CmapPayload {
  return {
    nodes: [...(state?.nodes ?? [])].filter((n) => n.id !== id),
    edges: [...(state?.edges ?? [])].filter((e) => e.from !== id && e.to !== id),
  }
}

/** Drop one edge by id (the presenter's local delete). Pure. */
export function RemoveCmapEdge(state: CmapPayload | null, id: string): CmapPayload {
  return { nodes: [...(state?.nodes ?? [])], edges: [...(state?.edges ?? [])].filter((e) => e.id !== id) }
}

/** The presenter's clear-all (broadcast as 'cmap-clear' + a state reset). */
export function EmptyCmap(): CmapPayload {
  return { nodes: [], edges: [] }
}

/** A fresh node id / edge id (time + randomness, matching the pin ids). */
function cmapId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

/** The shared concept-map board. */
export function SharedConceptMap({
  role,
  mySeat,
  state,
  onAddNode,
  onMoveNode,
  onAddEdge,
  onRemoveNode,
  onRemoveEdge,
  onClear,
  blocked,
}: {
  role: RoomRole
  /** this tab's seat name — the per-seat color source. */
  mySeat: string
  state: CmapPayload | null
  onAddNode: (node: CmapNodePayload) => void
  /** a drag's committed position (same wire kind as an add). */
  onMoveNode: (node: CmapNodePayload) => void
  onAddEdge: (edge: CmapEdgePayload) => void
  /** the presenter's local delete + full-state re-sync (no wire kind exists). */
  onRemoveNode: (id: string) => void
  onRemoveEdge: (id: string) => void
  onClear: () => void
  /** why editing is blocked (ghost mode) — undefined leaves the board live. */
  blocked?: string
}) {
  const { t } = useTranslation()
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [label, setLabel] = useState("")
  const [selected, setSelected] = useState<string[]>([])
  // the in-flight drag: the node id, where it started, and whether it moved
  // far enough to count as a drag (a jitter under the threshold stays a click)
  const dragRef = useRef<{ id: string; sx: number; sy: number; moved: boolean } | null>(null)

  const nodes = state?.nodes ?? []
  const edges = state?.edges ?? []
  const isPresenter = role === "presenter"
  const readOnly = blocked != null

  /** Pointer event → board coordinates (the SVG's own box). */
  const boardPoint = (e: React.PointerEvent): { x: number; y: number } => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (rect == null || rect.width === 0 || rect.height === 0) return { x: BOARD_W / 2, y: BOARD_H / 2 }
    return {
      x: Math.max(0, Math.min(BOARD_W, ((e.clientX - rect.left) / rect.width) * BOARD_W)),
      y: Math.max(0, Math.min(BOARD_H, ((e.clientY - rect.top) / rect.height) * BOARD_H)),
    }
  }

  const addNode = () => {
    const text = label.trim()
    if (text.length === 0 || readOnly) return
    onAddNode({
      id: cmapId("cn"),
      label: text.slice(0, 48),
      x: 12 + (nodes.length % 5) * 18 + (Math.random() * 6 - 3),
      y: 10 + (nodes.length % 4) * 13 + (Math.random() * 4 - 2),
      color: pinColorOf(mySeat),
      seat: mySeat,
    })
    setLabel("")
  }

  /** Click: select (a second node keeps the pair for Connect). */
  const clickNode = (id: string) => {
    if (readOnly) return
    setSelected((old) => {
      if (old.includes(id)) return old.filter((s) => s !== id)
      return [...old, id].slice(-2)
    })
  }

  const connectPair = () => {
    if (selected.length !== 2 || readOnly) return
    const [from, to] = selected as [string, string]
    onAddEdge({ id: cmapId("ce"), from, to, kind: "related", seat: mySeat })
    setSelected([])
  }

  const exportJson = () => {
    downloadTextFile(
      "classroom-concept-map.json",
      JSON.stringify({ nodes, edges }, null, 2),
      "application/json",
    )
    toast.success(t("classroom.cmap.exported", { count: nodes.length }))
  }

  return (
    <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/40 p-3" data-testid="classroom-cmap">
      <p className="m-0 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
        <Network className="size-3.5 text-primary" aria-hidden />
        {t("classroom.cmap.title")}
        {nodes.length > 0 && (
          <span className="ml-auto rounded-full bg-primary-soft px-2 py-0.5 text-[0.625rem] font-black text-primary">
            {nodes.length} · {edges.length}
          </span>
        )}
      </p>

      {/* the board — one SVG canvas; the connections ride under the nodes */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${BOARD_W} ${BOARD_H}`}
        preserveAspectRatio="none"
        className="h-64 w-full touch-none select-none rounded-xl border border-line bg-surface"
        data-testid="classroom-cmap-board"
        role="img"
        aria-label={t("classroom.cmap.title")}
      >
        {edges.map((e) => {
          const a = nodes.find((n) => n.id === e.from)
          const b = nodes.find((n) => n.id === e.to)
          if (a == null || b == null) return null
          return (
            <line
              key={e.id}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              strokeWidth={0.45}
              stroke="#7c8aa0"
              strokeLinecap="round"
              className={isPresenter && !readOnly ? "cursor-pointer hover:stroke-[#e11d48]" : undefined}
              onClick={() => {
                if (isPresenter && !readOnly) onRemoveEdge(e.id)
              }}
            >
              <title>{e.kind}</title>
            </line>
          )
        })}
        {nodes.map((n) => (
          <g
            key={n.id}
            transform={`translate(${n.x} ${n.y})`}
            className={readOnly ? undefined : "cursor-grab"}
            onPointerDown={(e) => {
              if (readOnly) return
              e.currentTarget.setPointerCapture(e.pointerId)
              const p = boardPoint(e)
              dragRef.current = { id: n.id, sx: p.x, sy: p.y, moved: false }
            }}
            onPointerMove={(e) => {
              const drag = dragRef.current
              if (drag == null || drag.id !== n.id) return
              const p = boardPoint(e)
              // a jitter under ~1.2 board units stays a click, not a drag
              if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) < 1.2) return
              drag.moved = true
              e.currentTarget.setAttribute("transform", `translate(${p.x} ${p.y})`)
            }}
            onPointerUp={(e) => {
              const drag = dragRef.current
              dragRef.current = null
              if (drag == null || drag.id !== n.id) return
              if (drag.moved) {
                const p = boardPoint(e)
                onMoveNode({ ...n, x: p.x, y: p.y })
              } else {
                clickNode(n.id)
              }
            }}
            onDoubleClick={() => {
              if (isPresenter && !readOnly) onRemoveNode(n.id)
            }}
          >
            <circle
              r={2.6}
              fill={n.color}
              fillOpacity={selected.includes(n.id) ? 0.95 : 0.75}
              stroke={selected.includes(n.id) ? "#0f172a" : "#ffffff"}
              strokeWidth={selected.includes(n.id) ? 0.5 : 0.25}
            />
            <text
              y={4.4}
              textAnchor="middle"
              fontSize={2.6}
              fill="currentColor"
              className="text-ink"
              style={{ paintOrder: "stroke", pointerEvents: "none" }}
            >
              {n.label.length > 18 ? `${n.label.slice(0, 17)}…` : n.label}
            </text>
            <title>{`${n.label}${n.seat != null ? ` — ${n.seat}` : ""}`}</title>
          </g>
        ))}
      </svg>

      {/* the controls — add, connect, clear, export */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="al-in w-40 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs"
          placeholder={t("classroom.cmap.newPlaceholder")}
          aria-label={t("classroom.cmap.newLabel")}
          maxLength={48}
          disabled={readOnly}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              addNode()
            }
          }}
        />
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={readOnly || label.trim().length === 0}
          onClick={addNode}
        >
          {t("classroom.cmap.add")}
        </Button>
        <Button
          variant={selected.length === 2 ? "default" : "outline"}
          size="sm"
          className="gap-1.5"
          disabled={readOnly || selected.length !== 2}
          onClick={connectPair}
          title={t("classroom.cmap.connectHint")}
        >
          <Link2 className="size-3.5" aria-hidden />
          {t("classroom.cmap.connect")}
        </Button>
        {isPresenter && nodes.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5"
            disabled={readOnly}
            onClick={onClear}
            title={t("classroom.cmap.clearHint")}
          >
            <Trash2 className="size-3.5" aria-hidden />
            {t("classroom.cmap.clear")}
          </Button>
        )}
        <Button variant="ghost" size="sm" className="gap-1.5" onClick={exportJson}>
          {t("classroom.cmap.export")}
        </Button>
      </div>
      <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">
        {readOnly ?? t("classroom.cmap.deleteHint")}
      </p>
      <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">{t("classroom.cmap.note")}</p>
    </div>
  )
}
