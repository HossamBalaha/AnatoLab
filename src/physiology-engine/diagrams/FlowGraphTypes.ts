/**
 * FlowGraphTypes — the authored shape of an interactive physiology process
 * graph (rendered by the React Flow engine in `FlowDiagram.tsx`).
 *
 * A spec is pure data: nodes, edges and a layout direction. The dagre
 * auto-layouter computes the geometry, so authoring a diagram never touches
 * coordinates. Node `struct` ids MUST match the ids the physiology lab steps
 * reference (`step.diagram[0]`) so the live step highlight finds its node.
 */

/** The semantic role of a node — drives its colour in every theme. */
export type FlowNodeKind =
  | "event" // a happening in time (vascular spasm, ejection phase) — amber
  | "process" // an active cascade step (common pathway) — primary
  | "factor" // a molecule, ion or cell (fibrinogen, Ca2+, platelets) — organ
  | "signal" // a nerve or hormone message (afferent fibre, ADH) — nerve
  | "structure" // an anatomical conduit (aorta, PCT, ductus venosus) — venous
  | "outcome" // an end result (stable clot, urine, pain) — accent
  | "state" // a condition or setting (setpoint, normal range) — neutral
  | "control" // a regulatory controller (NTS, PAG gate) — brain

/** How an edge draws and animates. */
export type FlowEdgeKind =
  | "flow" // the main path — animated dashes
  | "stimulate" // activating / promoting — solid primary
  | "inhibit" // suppressing / blocking — accent with a bar end
  | "leak" // a loss, shunt or escape — dashed amber
  | "sense" // a sensory or feedback return — dotted nerve

export interface FlowNodeSpec {
  /** Unique camelCase id within the graph (also the React Flow node id). */
  id: string
  /** The bold primary label on the node card. */
  label: string
  /** One short clarifying line under the label (keep under ~60 chars). */
  sub?: string
  /** Semantic colour role — defaults to "process". */
  kind?: FlowNodeKind
  /**
   * The legacy structure id the lab steps reference (`step.diagram[0]`).
   * Nodes carrying the live step's struct id light up during the walkthrough;
   * omit it on purely decorative nodes.
   */
  struct?: string
}

export interface FlowEdgeSpec {
  /** Source node id. */
  from: string
  /** Target node id. */
  to: string
  /** Small label riding the edge (a factor name, a timing hint). */
  label?: string
  /** Edge drawing style — defaults to "flow". */
  kind?: FlowEdgeKind
}

export interface FlowGraphSpec {
  /** The diagram key this graph replaces (e.g. "clotting-cascade"). */
  key: string
  /** Card title shown in the study card header. */
  title: string
  /** Optional one-line caption under the title. */
  caption?: string
  /** Layout direction: "TB" top-to-bottom, "LR" left-to-right. */
  direction: "TB" | "LR"
  /** Process nodes (struct ids bind to lab steps). */
  nodes: FlowNodeSpec[]
  /** Directed relations. */
  edges: FlowEdgeSpec[]
}
