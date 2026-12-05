import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  Background,
  BackgroundVariant,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getBezierPath,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react"
import dagre from "@dagrejs/dagre"
import "@xyflow/react/dist/style.css"
import { useThemeStore } from "@/stores/theme"
import type { FlowEdgeKind, FlowGraphSpec, FlowNodeSpec } from "@/physiology-engine/diagrams"
import { cn } from "@/lib/utils"

/**
 * FlowDiagram — the interactive physiology process graph. Real node-graph
 * machinery (React Flow, the industry-standard engine) with dagre
 * auto-layout: drag nodes, pan, zoom, fit, watch the animated edges trace
 * the flow, and click any structure node to focus it in the 3D stage. The
 * live lab step highlight travels onto its node through `hotId`; the parent
 * card drives `locked` (freeze node drags) and bumps `relayoutKey` to
 * re-flow the dagre layout after hand-tuned drags.
 *
 * The engine-level console adds precision controls over the graph viewport:
 * a live zoom badge with zoomIn / zoomOut / fitView / focusSelection
 * commands (exposed through the imperative handle), and a step-by-step
 * FOLLOW mechanism (`followMode`) that walks the graph's nodes in flow
 * order — each advance highlights the next node (the hot contract) and
 * glides the viewport onto it, so a student can trace a whole cascade one
 * beat at a time.
 */

/** Estimated base node card geometry for the dagre layout pass. */
const NODE_BASE_W = 172
const NODE_BASE_H = 56

/** Gap between graph ranks and between siblings inside a rank. */
const RANK_SEP = 58
const NODE_SEP = 26

/** The follow-mode auto-advance interval in milliseconds. */
const FOLLOW_INTERVAL_MS = 2600

/** The per-node card payload riding on the React Flow node data. */
interface FlowNodeData extends Record<string, unknown> {
  spec: FlowNodeSpec
  /** Where this graph's edges attach (driven by the layout direction). */
  dir: "LR" | "TB"
}

/** Map the spec's nodes through dagre into positioned React Flow nodes. */
function layoutGraph(spec: FlowGraphSpec): Node<FlowNodeData>[] {
  const graph = new dagre.graphlib.Graph({ compound: false })
  // Left-to-right reads like a cascade timeline; top-to-bottom stacks phases.
  graph.setGraph({ rankdir: spec.direction, ranksep: RANK_SEP, nodesep: NODE_SEP, marginx: 8, marginy: 8 })
  graph.setDefaultEdgeLabel(() => ({}))
  for (const n of spec.nodes) {
    // The card grows with its labels — a rough per-character estimate.
    const labelW = Math.min(34, n.label.length) * 5.6
    const subW = n.sub ? Math.min(46, n.sub.length) * 4.4 : 0
    const w = Math.max(NODE_BASE_W, Math.ceil(Math.max(labelW, subW)) + 48)
    const h = n.sub ? NODE_BASE_H + 18 : NODE_BASE_H
    graph.setNode(n.id, { width: w, height: h })
  }
  for (const e of spec.edges) {
    graph.setEdge(e.from, e.to)
  }
  dagre.layout(graph)
  return spec.nodes.map((n) => {
    const pos = graph.node(n.id) as { x: number; y: number; width: number; height: number }
    return {
      id: n.id,
      // dagre centres on the node centre; React Flow wants the top-left corner.
      position: { x: pos.x - pos.width / 2, y: pos.y - pos.height / 2 },
      data: { spec: n, dir: spec.direction } satisfies FlowNodeData,
      // The dagre box sizes the wrapper (the documented auto-layout pattern)
      // so the engine, the edges and the minimap share exact geometry.
      style: { width: pos.width, height: pos.height },
      // Explicit dimensions keep the minimap and bounds correct even before
      // the resize observer has measured the cards.
      width: pos.width,
      height: pos.height,
      // No per-node draggable flag: the card's lock switch drives the global
      // nodesDraggable prop, and a per-node true would override it.
      selectable: true,
      deletable: false,
      connectable: false,
      type: "process",
    } satisfies Node<FlowNodeData>
  })
}

/** The card colour palette per node kind — driven by the theme tokens. */
const KIND_CLASS: Record<string, string> = {
  event: "al-flow-node-kind-event",
  process: "al-flow-node-kind-process",
  factor: "al-flow-node-kind-factor",
  signal: "al-flow-node-kind-signal",
  structure: "al-flow-node-kind-structure",
  outcome: "al-flow-node-kind-outcome",
  state: "al-flow-node-kind-state",
  control: "al-flow-node-kind-control",
}

/** One process card on the graph — theme-tinted, focusable, clickable.
 *  The invisible Handles anchor the edges on the layout's leading side
 *  (left→right graphs attach on the horizontal midline, top→bottom graphs
 *  on the vertical midline). */
function ProcessNode({ data, selected }: NodeProps<Node<FlowNodeData>>) {
  const spec = data.spec
  const horizontal = data.dir !== "TB"
  return (
    <div
      className={cn(
        "al-flow-node",
        KIND_CLASS[spec.kind ?? "process"],
        selected && "al-flow-node-selected",
        spec.struct && "al-flow-node-clickable",
      )}
      title={spec.sub}
    >
      <Handle
        type="target"
        position={horizontal ? Position.Left : Position.Top}
        isConnectable={false}
        className="al-flow-handle"
      />
      <span className="al-flow-node-title">{spec.label}</span>
      {spec.sub && <span className="al-flow-node-sub">{spec.sub}</span>}
      <Handle
        type="source"
        position={horizontal ? Position.Right : Position.Bottom}
        isConnectable={false}
        className="al-flow-handle"
      />
    </div>
  )
}

/** The node renderers the graph engine mounts (stable module identity). */
const NODE_TYPES: NodeTypes = { process: ProcessNode }

/** The per-kind edge drawing style (class + arrow colour). */
const EDGE_STYLE: Record<FlowEdgeKind, { className: string; marker: string }> = {
  flow: { className: "al-flow-edge-flow", marker: "var(--primary)" },
  stimulate: { className: "al-flow-edge-stimulate", marker: "var(--primary)" },
  inhibit: { className: "al-flow-edge-inhibit", marker: "var(--accent)" },
  leak: { className: "al-flow-edge-leak", marker: "var(--amber)" },
  sense: { className: "al-flow-edge-sense", marker: "var(--ink-faint)" },
}

/** The typed edge renderer shared by every edge kind. */
function FlowEdgeView({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
}: EdgeProps) {
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })
  const label = (data as { label?: string }).label
  return (
    <>
      <path id={id} d={path} className="react-flow__edge-path" markerEnd={markerEnd} />
      {label ? (
        <EdgeLabelRenderer>
          <span
            className="al-flow-edge-label nodrag nopan"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {label}
          </span>
        </EdgeLabelRenderer>
      ) : null}
    </>
  )
}

/** The edge renderer map (stable module identity). */
const EDGE_TYPES = { flowEdge: FlowEdgeView }

/** Map the spec's edges into React Flow edges with kind styling. */
function toEdges(spec: FlowGraphSpec): Edge[] {
  return spec.edges.map((e) => {
    const style = EDGE_STYLE[e.kind ?? "flow"]
    return {
      id: `${e.from}->${e.to}`,
      source: e.from,
      target: e.to,
      type: "flowEdge",
      data: { label: e.label },
      animated: (e.kind ?? "flow") === "flow",
      markerEnd: { type: "arrowclosed" as const, color: style.marker, width: 18, height: 18 },
      className: style.className,
      deletable: false,
      selectable: false,
      focusable: false,
    } satisfies Edge
  })
}

/** The follow-walk plan: the graph's nodes in dagre layout order (the flow's
 *  own reading order — left-to-right ranks, top-to-bottom inside a rank),
 *  so each follow step advances to the NEXT beat of the cascade. */
function followOrderOf(spec: FlowGraphSpec, nodes: Node<FlowNodeData>[]): string[] {
  // The topological rank map from the spec's own edges (Kahn's pass).
  const incoming = new Map<string, string[]>()
  const outgoing = new Map<string, string[]>()
  for (const n of spec.nodes) {
    incoming.set(n.id, [])
    outgoing.set(n.id, [])
  }
  for (const e of spec.edges) {
    outgoing.get(e.from)?.push(e.to)
    incoming.get(e.to)?.push(e.from)
  }
  // Kahn's algorithm layered over the dagre positions for a stable reading order.
  const depth = new Map<string, number>()
  const queue: string[] = []
  for (const n of spec.nodes) {
    const deg = incoming.get(n.id)?.length ?? 0
    depth.set(n.id, 0)
    if (deg === 0) queue.push(n.id)
  }
  // A defensive cycle guard: a spec with a cycle still orders (the remaining
  // nodes append by dagre position), so the walk never stalls.
  const seen = new Set<string>()
  while (queue.length > 0) {
    const cur = queue.shift()!
    if (seen.has(cur)) continue
    seen.add(cur)
    for (const next of outgoing.get(cur) ?? []) {
      const nextDepth = Math.max(depth.get(next) ?? 0, (depth.get(cur) ?? 0) + 1)
      depth.set(next, nextDepth)
      const idx = queue.indexOf(next)
      if (idx >= 0) queue.splice(idx, 1)
      queue.push(next)
    }
  }
  for (const n of spec.nodes) {
    if (!seen.has(n.id)) depth.set(n.id, (depth.get(n.id) ?? 0) + 1)
  }
  // Order by (rank, then the dagre position on the cross axis) — the reading order.
  const positionOf = new Map(nodes.map((n) => [n.id, n.position] as const))
  return [...spec.nodes]
    .map((n) => {
      const pos = positionOf.get(n.id) ?? { x: 0, y: 0 }
      return { id: n.id, rank: depth.get(n.id) ?? 0, x: pos.x, y: pos.y }
    })
    .sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.y !== b.y ? a.y - b.y : a.x - b.x))
    .map((n) => n.id)
}

/** Imperative console commands the parent card drives through a ref. */
export interface FlowDiagramHandle {
  /** Zoom the graph in by one tactile step. */
  zoomIn: () => void
  /** Zoom the graph out by one tactile step. */
  zoomOut: () => void
  /** Fit the whole graph into the viewport. */
  fitView: () => void
  /** Glide the viewport onto the currently selected / hot node. */
  focusSelection: () => void
  /** Advance the follow walk by one step (returns the new hot id). */
  followStep: () => string | null
  /** Step the follow walk back by one beat. */
  followBack: () => string | null
}

/** The inner graph canvas — needs the ReactFlowProvider context. */
function FlowCanvas({
  spec,
  hotId,
  onNodeClick,
  onFollowHot,
  locked,
  relayoutKey,
  className,
  ref,
}: {
  spec: FlowGraphSpec
  hotId?: string | null
  onNodeClick?: (sid: string) => void
  /** reports every follow-mode highlight change upstream (the hot contract). */
  onFollowHot?: (sid: string | null) => void
  locked: boolean
  relayoutKey: number
  className?: string
  ref?: React.Ref<FlowDiagramHandle>
}) {
  const { t } = useTranslation()
  const reduceMotion = useThemeStore((s) => s.reduceMotion)
  const [nodes, setNodes] = useState<Node<FlowNodeData>[]>(() => layoutGraph(spec))
  const [edges] = useState<Edge[]>(() => toEdges(spec))
  const instance = useReactFlow()
  // The live instance rides a ref: useReactFlow() returns a fresh object on
  // store updates, so depending on it directly would re-run the layout effect
  // after every measurement and wipe the step highlight classes.
  const instanceRef = useRef(instance)
  instanceRef.current = instance
  // The live zoom level (the badge readout) — driven by the engine's viewport.
  const [zoomLevel, setZoomLevel] = useState(1)
  // The id of the node the viewport last glided onto (focus dedup).
  const focusedIdRef = useRef<string | null>(null)

  // A new diagram (or a relayout request) re-flows and refits the graph.
  useEffect(() => {
    setNodes(layoutGraph(spec))
    // Fit after the fresh nodes have painted.
    const raf = requestAnimationFrame(() => {
      instanceRef.current?.fitView({ padding: 0.14, duration: 320 })
    })
    return () => cancelAnimationFrame(raf)
  }, [spec, relayoutKey])

  // The follow-walk plan in the flow's own reading order (memoized per spec).
  const followOrder = useMemo(
    () => followOrderOf(spec, layoutGraph(spec)),
    [spec],
  )
  // The follow-walk cursor — which beat of the cascade the walk stands on.
  const [followIdx, setFollowIdx] = useState(0)
  // The follow-mode play state (auto-advance) and its interval handle.
  const [followPlaying, setFollowPlaying] = useState(false)

  // The effective hot id: the parent's live step highlight, or the follow
  // walk's own cursor while the follow mode owns the walkthrough.
  const effectiveHot = followPlaying || followIdx > 0 ? (followOrder[followIdx] ?? null) : hotId ?? null
   
  const followHot = followOrder[followIdx] ?? null

  // A new diagram resets the follow walk to its start.
  useEffect(() => {
    setFollowIdx(0)
    setFollowPlaying(false)
  }, [spec])

  // Report the follow walk's highlight upstream so the parent card can
  // surface the same beat (the shared hot contract).
  useEffect(() => {
    if (followPlaying || followIdx > 0) {
      onFollowHot?.(followHot)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followHot, followPlaying, followIdx])

  // The auto-advance heartbeat of the follow mode.
  useEffect(() => {
    if (!followPlaying) {
      return
    }
    const timer = window.setInterval(() => {
      setFollowIdx((i) => (i + 1) % Math.max(1, followOrder.length))
    }, FOLLOW_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [followPlaying, followOrder.length])

  // The live step highlight — the hot node glows, the other structure nodes
  // dim (the is-hot/is-dim contract of the old SVG pipeline, preserved so
  // the guided walkthrough still leads the eye through the graph).
  useEffect(() => {
    setNodes((current) =>
      current.map((n) => {
        const struct = n.data.spec.struct ?? null
        const isHot = effectiveHot != null && (n.id === effectiveHot || struct === effectiveHot)
        return {
          ...n,
          className: cn(
            "al-flow-node-wrap",
            isHot && "is-hot",
            effectiveHot != null && !isHot && struct != null && "is-dim",
          ),
        }
      }),
    )
  }, [effectiveHot, spec, relayoutKey])

  // The follow walk glides the viewport onto the highlighted node — the
  // step-by-step following mechanism (each beat centers its card).
  useEffect(() => {
    if (followHot == null || (!followPlaying && followIdx === 0)) {
      return
    }
    instanceRef.current?.setCenter(
      // The node's centre in graph coordinates.
      ...((): [number, number] => {
        const node = instanceRef.current?.getNodes().find((n) => n.id === followHot)
        if (node == null) {
          return [0, 0]
        }
        return [node.position.x + (node.width ?? 0) / 2, node.position.y + (node.height ?? 0) / 2]
      })(),
      { zoom: Math.max(instanceRef.current?.getZoom() ?? 1, 1), duration: reduceMotion ? 0 : 420 },
    )
    focusedIdRef.current = followHot
     
  }, [followHot, followPlaying, followIdx, reduceMotion])

  // Clicking a structure node reports its id upstream (focus in the 3D stage).
  const handleNodeClick = useCallback(
    (_event: React.MouseEvent, node: Node<FlowNodeData>) => {
      const struct = node.data.spec.struct
      if (struct) onNodeClick?.(struct)
    },
    [onNodeClick],
  )

  // The live zoom badge follows the engine's viewport changes.
  const onMoveEnd = useCallback(() => {
    setZoomLevel(instanceRef.current?.getZoom() ?? 1)
  }, [])

  // The minimap mirrors each node's kind colour.
  const minimapNodeClass = useCallback((n: Node) => {
    const kind = (n as Node<FlowNodeData>).data.spec.kind ?? "process"
    return `al-flow-mm al-flow-mm-${kind}`
  }, [])

  // The imperative console the parent card drives (React 19 ref-as-prop).
  useImperativeHandle(
    ref,
    () => ({
      zoomIn: () => {
        // One tactile 25% zoom step onto the viewport centre.
        instanceRef.current?.zoomIn({ duration: reduceMotion ? 0 : 240 })
      },
      zoomOut: () => {
        // One tactile 25% zoom step out from the viewport centre.
        instanceRef.current?.zoomOut({ duration: reduceMotion ? 0 : 240 })
      },
      fitView: () => {
        // The whole graph back inside the viewport.
        instanceRef.current?.fitView({ padding: 0.14, duration: reduceMotion ? 0 : 320 })
      },
      focusSelection: () => {
        // Glide onto the highlighted (hot) node — nothing to do without one.
        const target = effectiveHot
        if (target == null) {
          return
        }
        const node = instanceRef.current?.getNodes().find((n) => n.id === target)
        if (node == null) {
          return
        }
        instanceRef.current?.setCenter(node.position.x + (node.width ?? 0) / 2, node.position.y + (node.height ?? 0) / 2, {
          zoom: Math.max(instanceRef.current?.getZoom() ?? 1, 1.15),
          duration: reduceMotion ? 0 : 420,
        })
      },
      followStep: () => {
        // Advance the walk by one beat (wrapping at the end).
        setFollowPlaying(false)
        setFollowIdx((i) => (i + 1) % Math.max(1, followOrder.length))
        return followOrder[(followIdx + 1) % Math.max(1, followOrder.length)] ?? null
      },
      followBack: () => {
        // Step the walk back one beat (wrapping at the start).
        setFollowPlaying(false)
        const next = (followIdx - 1 + followOrder.length) % Math.max(1, followOrder.length)
        setFollowIdx(next)
        return followOrder[next] ?? null
      },
    }),
    [effectiveHot, followIdx, followOrder, reduceMotion],
  )

  return (
    <div className={cn("al-flow", className)} role="group" aria-label={spec.title}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onNodeClick={handleNodeClick}
        onMoveEnd={onMoveEnd}
        fitView
        fitViewOptions={{ padding: 0.14 }}
        minZoom={0.2}
        maxZoom={2.2}
        nodesConnectable={false}
        nodesDraggable={!locked}
        nodesFocusable
        elementsSelectable
        edgesFocusable={false}
        deleteKeyCode={null}
        zoomOnDoubleClick={false}
        className={reduceMotion ? "al-flow-reduced" : undefined}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.6} />
        <Controls
          className="al-flow-controls"
          showInteractive={false}
          fitViewOptions={{ padding: 0.14 }}
          position="bottom-left"
        />
        <MiniMap
          className="al-flow-minimap"
          pannable
          zoomable
          nodeClassName={minimapNodeClass}
          aria-label={t("diagram.minimap")}
        />
      </ReactFlow>
      {/* the live zoom badge — the graph's own scale readout, always readable */}
      <span className="al-figzoom" aria-live="off" title={t("diagram.zoomHint")}>
        {Math.round(zoomLevel * 100)}%
      </span>
    </div>
  )
}

/** FlowDiagram — the exported engine (wraps the provider for safe nesting). */
export function FlowDiagram(props: {
  spec: FlowGraphSpec
  hotId?: string | null
  onNodeClick?: (sid: string) => void
  /** reports every follow-mode highlight change upstream (the hot contract). */
  onFollowHot?: (sid: string | null) => void
  /** true freezes node dragging (pan and zoom keep working). */
  locked?: boolean
  /** Bumping this number re-runs the dagre layout and refits the view. */
  relayoutKey?: number
  className?: string
  /** imperative console: zoom / fit / focus / follow commands. */
  ref?: React.Ref<FlowDiagramHandle>
}) {
  return (
    <ReactFlowProvider>
      <FlowCanvas {...props} locked={props.locked ?? false} relayoutKey={props.relayoutKey ?? 0} />
    </ReactFlowProvider>
  )
}
