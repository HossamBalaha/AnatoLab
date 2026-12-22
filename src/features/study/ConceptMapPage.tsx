import { useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"
import { toast } from "sonner"
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react"
import dagre from "@dagrejs/dagre"
import "@xyflow/react/dist/style.css"
import { Card, CardContent } from "@/components/ui/card"
import { loadAnatomyOnly } from "@/content/loader"
import { SYSTEMS } from "@/lib/utils"
import { useProgressStore } from "@/stores/progress"
import { useThemeStore } from "@/stores/theme"
import { BuildConceptGraph, type ConceptGraph, type SystemStructure } from "@/lib/conceptGraph"
import { QUIZ_CARD_BODY } from "@/features/quiz/QuizHubPage"

/**
 * ConceptMapPage — the auto-generated concept map of the student's own
 * quiz history.
 *
 * Every structure the student has answered questions about becomes a node
 * (sized by how often it was seen, coloured red→green by mastery), and the
 * edges come from the anatomy data's own relationships: relatedIds
 * cross-links, part-of family chains (the same map the 3D atlas pulses),
 * and shared anatomical tags. The graph is built by the pure
 * BuildConceptGraph and rendered with React Flow + dagre — drag nodes, pan,
 * zoom, and click any structure to open it in the atlas.
 */

/** The per-node payload riding on the React Flow node data. */
interface ConceptNodeData extends Record<string, unknown> {
  id: string
  label: string
  seen: number
  pct: number
  system: string
  /** how many recently-missed quiz questions mapped onto this structure. */
  missedCount: number
}

/** The per-edge payload (the relationship kind drives the stroke). */
interface ConceptEdgeData extends Record<string, unknown> {
  kind: "related" | "part-of" | "missed"
}

/** Base card geometry for the dagre layout pass. */
const NODE_W = 150
const NODE_H = 54
const RANK_SEP = 64
const NODE_SEP = 28

/** Lay the graph out with dagre (top-to-bottom reads like a hierarchy). */
function layoutGraph(graph: ConceptGraph): Node<ConceptNodeData>[] {
  const g = new dagre.graphlib.Graph({ compound: false })
  g.setGraph({ rankdir: "TB", ranksep: RANK_SEP, nodesep: NODE_SEP, marginx: 12, marginy: 12 })
  g.setDefaultEdgeLabel(() => ({}))
  for (const n of graph.nodes) {
    g.setNode(n.id, { width: NODE_W, height: NODE_H })
  }
  for (const e of graph.edges) {
    g.setEdge(e.from, e.to)
  }
  dagre.layout(g)
  return graph.nodes.map((n) => {
    const pos = g.node(n.id) as { x: number; y: number }
    return {
      id: n.id,
      // dagre centres on the node centre; React Flow wants the top-left corner
      position: { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 },
      data: { id: n.id, label: n.label, seen: n.seen, pct: n.pct, system: n.system, missedCount: n.missedCount } satisfies ConceptNodeData,
      style: { width: NODE_W, height: NODE_H },
      width: NODE_W,
      height: NODE_H,
      type: "concept",
      selectable: true,
      deletable: false,
      connectable: false,
    } satisfies Node<ConceptNodeData>
  })
}

/** The mastery colour: 0% red → 100% green (hsl hue 0 → 145). */
function masteryColor(pct: number): string {
  return `hsl(${Math.round(pct * 145)} 62% 46%)`
}

/** One structure card on the map — the colour carries the mastery, the
 *  dotted-rose chip counts the recently-missed quiz questions. */
function ConceptNodeCard({ data }: NodeProps<Node<ConceptNodeData>>) {
  return (
    <div
      className="al-flow-node al-concept-node flex size-full flex-col items-center justify-center rounded-xl border px-2 text-center"
      style={{ borderColor: `${masteryColor(data.pct)}66`, background: `${masteryColor(data.pct)}1a` }}
      title={`${data.label} — ${Math.round(data.pct * 100)}%${data.missedCount > 0 ? ` · ${data.missedCount} missed` : ""}`}
    >
      <Handle type="target" position={Position.Top} isConnectable={false} className="al-flow-handle" />
      <span className="w-full truncate text-[0.6875rem] font-bold text-ink">{data.label}</span>
      <span className="flex items-center gap-1 text-[0.625rem] font-semibold" style={{ color: masteryColor(data.pct) }}>
        {Math.round(data.pct * 100)}% · {data.seen}×
        {data.missedCount > 0 && (
          <span
            className="inline-flex items-center rounded-full border border-wrong/50 bg-wrong-soft px-1 text-[0.5rem] font-black text-wrong"
            title="recently missed"
          >
            {data.missedCount}✗
          </span>
        )}
      </span>
      <Handle type="source" position={Position.Bottom} isConnectable={false} className="al-flow-handle" />
    </div>
  )
}

/** The typed edge renderer — 'related' strokes solid, 'part-of' dashed,
 *  'missed' dotted in the danger colour (the weakness overlay). */
function ConceptEdgeView({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps) {
  const kind = (data as ConceptEdgeData).kind
  const midY = sourceY + (targetY - sourceY) / 2
  // a simple rounded corner path — enough for a study map
  const path = `M ${sourceX} ${sourceY} L ${sourceX} ${midY} L ${targetX} ${midY} L ${targetX} ${targetY}`
  return (
    <path
      id={id}
      d={path}
      className="react-flow__edge-path"
      stroke={kind === "missed" ? "var(--wrong)" : kind === "part-of" ? "var(--accent)" : "var(--ink-faint)"}
      strokeWidth={1.4}
      strokeDasharray={kind === "missed" ? "2 3" : kind === "part-of" ? "5 4" : undefined}
      fill="none"
    />
  )
}

const NODE_TYPES: NodeTypes = { concept: ConceptNodeCard }

/** The inner canvas (needs the ReactFlowProvider context). */
function ConceptCanvas({
  graph,
  onNodeClick,
}: {
  graph: ConceptGraph
  onNodeClick: (node: Node<ConceptNodeData>) => void
}) {
  const reduceMotion = useThemeStore((s) => s.reduceMotion)
  const nodes = useMemo(() => layoutGraph(graph), [graph])
  const edges = useMemo<Edge[]>(
    () =>
      graph.edges.map((e) => ({
        id: `${e.from}->${e.to}`,
        source: e.from,
        target: e.to,
        type: "conceptEdge",
        data: { kind: e.kind } satisfies ConceptEdgeData,
        deletable: false,
        selectable: false,
        focusable: false,
      })),
    [graph],
  )
  return (
    <div className="h-[560px] w-full overflow-hidden rounded-2xl border border-line bg-surface" role="group" aria-label="concept map">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={{ conceptEdge: ConceptEdgeView }}
        onNodeClick={(_event, node) => onNodeClick(node as Node<ConceptNodeData>)}
        fitView
        fitViewOptions={{ padding: 0.12 }}
        minZoom={0.15}
        maxZoom={2.2}
        nodesConnectable={false}
        nodesDraggable
        nodesFocusable
        elementsSelectable
        deleteKeyCode={null}
        zoomOnDoubleClick={false}
        proOptions={{ hideAttribution: true }}
        className={reduceMotion ? "al-flow-reduced" : undefined}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.6} />
        <Controls className="al-flow-controls" showInteractive={false} position="bottom-left" />
        {nodes.length > 20 && (
          <MiniMap
            className="al-flow-minimap"
            pannable
            zoomable
            nodeClassName={() => "al-flow-mm al-flow-mm-structure"}
          />
        )}
      </ReactFlow>
    </div>
  )
}

export function ConceptMapPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const mastery = useProgressStore((s) => s.mastery)
  const questionEvents = useProgressStore((s) => s.questionEvents)
  const [structures, setStructures] = useState<SystemStructure[] | null>(null)
  /** the mastery filter: nodes under this percentage leave the map. */
  const [minPct, setMinPct] = useState(0)
  /** the weakness overlay switch: when on, the per-question event log rides
   *  the build (quiz-only structures join, missed edges draw, missed counts
   *  show); when off the map renders exactly the mastery-driven graph. */
  const [showWeakness, setShowWeakness] = useState(true)

  // the whole atlas anatomy — the graph's node pool (the shared cache)
  useEffect(() => {
    let alive = true
    Promise.all(SYSTEMS.map((s) => loadAnatomyOnly(s).catch(() => null)))
      .then((files) => {
        if (!alive) return
        const out: SystemStructure[] = []
        files.forEach((file, i) => {
          if (!file) return
          for (const s of file.structures) out.push({ ...s, system: SYSTEMS[i]! })
        })
        setStructures(out)
      })
      .catch(() => {
        if (alive) setStructures([])
      })
    return () => {
      alive = false
    }
  }, [])

  /** The filtered graph: mastery entries below the slider's bar drop out
   *  before the build, so the map's edges stay connected to what shows. The
   *  event log rides only under the weaknesses toggle. */
  const graph = useMemo(() => {
    if (structures == null) return null
    const filtered: Record<string, (typeof mastery)[string]> = {}
    for (const [key, entry] of Object.entries(mastery)) {
      if (entry.seen > 0 && entry.correct / entry.seen >= minPct / 100) filtered[key] = entry
    }
    return BuildConceptGraph(filtered, structures, 40, showWeakness ? questionEvents : undefined)
  }, [mastery, structures, minPct, showWeakness, questionEvents])

  const onNodeClick = useCallback(
    (node: Node<ConceptNodeData>) => {
      // fly to the structure's own atlas plate
      navigate(`/atlas/${node.data.system}/${node.data.id}`)
    },
    [navigate],
  )

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <h1 className="text-2xl font-black tracking-tight">{t("study.conceptmapTitle")}</h1>
        <span className="text-sm font-semibold text-ink-faint">
          {graph != null
            ? t("study.cmap.nodeCount", { nodes: graph.nodes.length, edges: graph.edges.length })
            : t("common.loading")}
        </span>
      </div>
      <p className="max-w-3xl pb-6 text-sm text-ink-soft">{t("study.conceptmapDesc")}</p>

      {structures == null ? (
        <p role="status" className="py-24 text-center text-sm text-ink-faint">
          {t("common.loading")}
        </p>
      ) : graph == null || graph.nodes.length === 0 ? (
        /* the honest empty state — no quiz history, nothing to map */
        <Card>
          <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY} text-center`}>
            <h2 className="text-lg font-black tracking-tight">{t("study.cmap.emptyTitle")}</h2>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-ink-soft">
              {t("study.cmap.emptyDesc")}
            </p>
            <div className="flex justify-center">
              <a
                href="#/quiz"
                className="inline-flex h-11 items-center rounded-xl bg-primary px-6 text-sm font-bold text-primary-ink shadow-sm transition-all hover:brightness-110"
              >
                {t("study.cmap.emptyCta")}
              </a>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {/* the mastery filter + the weakness overlay switch + the legend */}
          <Card>
            <CardContent className={`grid gap-3 ${QUIZ_CARD_BODY} sm:grid-cols-[minmax(0,1fr)_auto]`}>
              <div className="grid content-center gap-2">
                <label htmlFor="cmap-minpct" className="text-xs font-bold uppercase tracking-wider text-ink-faint">
                  {t("study.cmap.filterLabel")}: {minPct}%
                </label>
                <input
                  id="cmap-minpct"
                  type="range"
                  min={0}
                  max={95}
                  step={5}
                  value={minPct}
                  onChange={(e) => {
                    const value = Number(e.target.value)
                    setMinPct(value)
                    if (graph.nodes.length > 0 && value > 0) {
                      // an over-tight filter can empty the map — say it once
                      const keep = graph.nodes.filter((n) => n.pct >= value / 100)
                      if (keep.length === 0) toast.info(t("study.cmap.filterEmpty"))
                    }
                  }}
                  className="h-2 w-full max-w-sm cursor-pointer accent-[var(--primary)]"
                />
                {/* the weaknesses overlay — the per-question event log decides
                    which structures join and which "missed" edges draw */}
                <label
                  className="inline-flex w-fit cursor-pointer select-none items-center gap-2 text-xs font-bold text-ink-soft"
                  title={t("study.cmap.missedToggleHint")}
                >
                  <input
                    type="checkbox"
                    className="size-3.5 cursor-pointer accent-[var(--primary)]"
                    checked={showWeakness}
                    onChange={(e) => setShowWeakness(e.target.checked)}
                    aria-label={t("study.cmap.missedToggle")}
                    data-testid="cmap-weakness-toggle"
                  />
                  {t("study.cmap.missedToggle")}
                </label>
              </div>
              <div className="grid gap-1.5 text-[0.6875rem] font-semibold text-ink-soft sm:justify-self-end">
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full" style={{ background: masteryColor(0) }} aria-hidden />
                  {t("study.cmap.legendLow")}
                  <span className="mx-1 text-ink-faint">→</span>
                  <span className="size-2.5 rounded-full" style={{ background: masteryColor(1) }} aria-hidden />
                  {t("study.cmap.legendHigh")}
                </span>
                <span className="flex items-center gap-1.5">
                  <svg width="26" height="6" aria-hidden className="shrink-0">
                    <line x1="0" y1="3" x2="26" y2="3" stroke="var(--ink-faint)" strokeWidth="1.4" />
                  </svg>
                  {t("study.cmap.edgeRelated")}
                  <svg width="26" height="6" aria-hidden className="ml-2 shrink-0">
                    <line x1="0" y1="3" x2="26" y2="3" stroke="var(--accent)" strokeWidth="1.4" strokeDasharray="5 4" />
                  </svg>
                  {t("study.cmap.edgePartOf")}
                  <svg width="26" height="6" aria-hidden className="ml-2 shrink-0">
                    <line x1="0" y1="3" x2="26" y2="3" stroke="var(--wrong)" strokeWidth="1.4" strokeDasharray="2 3" />
                  </svg>
                  {t("study.cmap.edgeMissed")}
                </span>
                <span className="text-ink-faint">{t("study.cmap.nodeHint")}</span>
              </div>
            </CardContent>
          </Card>
          <ReactFlowProvider>
            <ConceptCanvas graph={graph} onNodeClick={onNodeClick} />
          </ReactFlowProvider>
        </div>
      )}
    </section>
  )
}
