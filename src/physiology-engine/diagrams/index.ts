import type { FlowGraphSpec } from "./FlowGraphTypes"
import { ActionPotentialGraph } from "./graphs/ActionPotentialGraph"
import { BaroreflexArcGraph } from "./graphs/BaroreflexArcGraph"
import { CalciumLoopGraph } from "./graphs/CalciumLoopGraph"
import { ChemoreceptionMapGraph } from "./graphs/ChemoreceptionMapGraph"
import { ClottingCascadeGraph } from "./graphs/ClottingCascadeGraph"
import { DigestionPathGraph } from "./graphs/DigestionPathGraph"
import { EndocrineAxisGraph } from "./graphs/EndocrineAxisGraph"
import { FetalShuntsGraph } from "./graphs/FetalShuntsGraph"
import { HearingPathGraph } from "./graphs/HearingPathGraph"
import { HeartFlowGraph } from "./graphs/HeartFlowGraph"
import { NephronFlowGraph } from "./graphs/NephronFlowGraph"
import { OvarianCycleGraph } from "./graphs/OvarianCycleGraph"
import { PainGateGraph } from "./graphs/PainGateGraph"
import { RespiratoryMechanicsGraph } from "./graphs/RespiratoryMechanicsGraph"
import { SomaticSensesGraph } from "./graphs/SomaticSensesGraph"
import { WiggersGraph } from "./graphs/WiggersGraph"

/**
 * The authored interactive process graphs. Keyed by diagram key — when a
 * lab's diagram key carries a spec here, its study card renders the live
 * React Flow graph instead of the flat schematic SVG. Diagrams without a
 * spec (structural illustrations like eye-optics or the sarcomere) keep the
 * original SVG pipeline, and real-photo keys keep the licensed image.
 */
const SPECS: FlowGraphSpec[] = [
  ActionPotentialGraph,
  BaroreflexArcGraph,
  CalciumLoopGraph,
  ChemoreceptionMapGraph,
  ClottingCascadeGraph,
  DigestionPathGraph,
  EndocrineAxisGraph,
  FetalShuntsGraph,
  HearingPathGraph,
  HeartFlowGraph,
  NephronFlowGraph,
  OvarianCycleGraph,
  PainGateGraph,
  RespiratoryMechanicsGraph,
  SomaticSensesGraph,
  WiggersGraph,
]

/** The graph spec behind a diagram key, or null when the key has none. */
export function getFlowGraph(key: string): FlowGraphSpec | null {
  return SPECS.find((g) => g.key === key) ?? null
}

export type { FlowGraphSpec, FlowNodeSpec, FlowEdgeSpec, FlowNodeKind, FlowEdgeKind } from "./FlowGraphTypes"
