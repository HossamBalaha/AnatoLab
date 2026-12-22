/**
 * conceptGraph.ts — the concept-map graph builder (pure, no DOM).
 *
 * Turns the user's own quiz history into a study graph: every structure the
 * user has actually answered questions about becomes a node (sized by how
 * often it was seen, coloured by mastery), and edges come from the content
 * database's own relationships — `relatedIds` cross-links, `PART_CHILDREN`
 * part-of chains (the same family map the 3D selection pulses use), and
 * shared anatomical tags. Nothing is invented: every edge is backed by a
 * real relationship in the anatomy data.
 */
import { PART_CHILDREN, PART_PARENTS } from "@/three/partGroups"
import type { MasteryEntry, QuestionEvent } from "@/stores/progress"
import type { Structure } from "@/types/content"
import type { SystemId } from "@/lib/utils"

/** An anatomy structure stamped with its owning system (the atlas jump needs it). */
export type SystemStructure = Structure & { system: SystemId }

/** One structure node — size ∝ seen count, colour ∝ mastery pct. */
export interface ConceptNode {
  /** the atlas structure id (the graph node id). */
  id: string
  /** the display label (the structure's English name). */
  label: string
  /** how many quiz verdicts touched this structure. */
  seen: number
  /** mastery fraction 0..1 (correct / seen). */
  pct: number
  /** which system the structure belongs to (for the atlas jump). */
  system: SystemId
  /** how many recently-missed quiz questions mapped onto this structure
   *  (0 when no event log is passed in). */
  missedCount: number
}

/** One relationship edge between two structure nodes. */
export interface ConceptEdge {
  from: string
  to: string
  /** 'related' = relatedIds / shared tags · 'part-of' = the 3D family map ·
   *  'missed' = two structures the same quiz questions keep missing. */
  kind: "related" | "part-of" | "missed"
}

/** The built graph — nodes and edges, both deterministically ordered. */
export interface ConceptGraph {
  nodes: ConceptNode[]
  edges: ConceptEdge[]
}

/** How many shared anatomical tags two structures need for a 'related' edge. */
const SHARED_TAG_MIN = 2

/** How many recently-missed questions a structure needs before it links to
 *  its top co-missed partner with a 'missed' edge. */
const MISSED_MIN = 2

/** The event-log slice the weakness aggregation reads (the log is newest
 *  first, so this is the freshest RECENT_EVENT_WINDOW verdicts). */
const RECENT_EVENT_WINDOW = 120

/** How many structures one bank question may link to (best matches first). */
const LINKS_PER_QUESTION = 3

/** The per-sid aggregates the event log folds into when present. */
interface EventAggregates {
  seen: number
  correct: number
  missed: number
}

/** Fold the recent events into per-sid aggregates (only verdicts that named
 *  a structure count; sid-less events cannot tie to the anatomy pool). */
function AggregateEvents(events: QuestionEvent[]): Map<string, EventAggregates> {
  const out = new Map<string, EventAggregates>()
  for (const event of events.slice(0, RECENT_EVENT_WINDOW)) {
    const sid = event.sid
    if (!sid) continue
    const agg = out.get(sid) ?? { seen: 0, correct: 0, missed: 0 }
    agg.seen += 1
    if (event.correct) agg.correct += 1
    else agg.missed += 1
    out.set(sid, agg)
  }
  return out
}

/** Build the study graph from the user's mastery map and the anatomy pool.
 *
 * Nodes are the top `limit` structures by seen count that exist in the
 * anatomy pool (composite quiz keys like "<system>:<qid>" are not
 * structures and never enter the graph). Edges are only drawn between
 * nodes that made the cut, so the rendered graph stays connected to what
 * the user actually studied.
 *
 * When the per-question event log is passed in, quiz questions join the
 * map honestly: every structure the recent events tie to a bank question
 * becomes a node candidate (sized by its event verdicts when the mastery
 * map has nothing on it), each node carries its missedCount, and
 * structures with ≥2 recent misses link to their top co-missed partner
 * (the shared-tag neighbour with the most missed verdicts) through a
 * 'missed' edge — the weakness overlay the concept map renders. */
export function BuildConceptGraph(
  mastery: Record<string, MasteryEntry>,
  structures: SystemStructure[],
  limit = 40,
  events?: QuestionEvent[],
): ConceptGraph {
  const byId = new Map(structures.map((s) => [s.id, s] as const))
  const eventAgg = events != null ? AggregateEvents(events) : null
  // every mastery entry that resolves to a real structure in the pool
  const candidates: ConceptNode[] = []
  for (const [key, entry] of Object.entries(mastery)) {
    // composite quiz keys ("<system>:<qid>") are not structures
    if (key.includes(":")) continue
    const structure = byId.get(key)
    if (!structure) continue
    const seen = entry.seen
    const pct = seen > 0 ? entry.correct / seen : 0
    candidates.push({
      id: structure.id,
      label: structure.name.en,
      seen,
      pct,
      system: structure.system,
      missedCount: eventAgg?.get(structure.id)?.missed ?? 0,
    })
  }
  // quiz-only structures: the event log ties bank questions back to atlas
  // structures, so a structure the mastery map never saw (every quiz answer
  // landed in a composite key) still enters the map on its event verdicts
  if (eventAgg != null) {
    for (const [sid, agg] of eventAgg) {
      if (agg.seen === 0 || mastery[sid] != null) continue
      const structure = byId.get(sid)
      if (!structure) continue
      candidates.push({
        id: structure.id,
        label: structure.name.en,
        seen: agg.seen,
        pct: agg.seen > 0 ? agg.correct / agg.seen : 0,
        system: structure.system,
        missedCount: agg.missed,
      })
    }
  }
  // the heaviest-studied structures first — the graph's node budget
  candidates.sort((a, b) => b.seen - a.seen || a.id.localeCompare(b.id))
  const nodes = candidates.slice(0, Math.max(0, limit))
  const nodeIds = new Set(nodes.map((n) => n.id))

  // ——— edges, three evidence sources, deduped by unordered pair ———
  const seenPairs = new Set<string>()
  const edges: ConceptEdge[] = []
  const add = (a: string, b: string, kind: ConceptEdge["kind"]) => {
    if (a === b) return
    const [lo, hi] = a < b ? [a, b] : [b, a]
    const key = `${lo}|${hi}|${kind}`
    if (seenPairs.has(key)) return
    seenPairs.add(key)
    edges.push({ from: lo, to: hi, kind })
  }

  for (const n of nodes) {
    const structure = byId.get(n.id)!
    // (1) part-of parent-child edges from the 3D family map — the same map
    // the atlas uses to pulse whole structures with their parts
    const parent = PART_PARENTS[n.id]
    if (parent != null && nodeIds.has(parent)) {
      add(n.id, parent, "part-of")
    }
    for (const child of PART_CHILDREN[n.id] ?? []) {
      if (nodeIds.has(child)) add(n.id, child, "part-of")
    }
    // (2) relatedIds cross-links — the content database's own relationships
    for (const rel of structure.relatedIds ?? []) {
      if (nodeIds.has(rel)) add(n.id, rel, "related")
    }
  }

  // (3) shared anatomical tags — two structures that carry ≥2 of the same
  // tags are studied together; only pairs that are BOTH in the node set
  const withTags = nodes
    .map((n) => ({ node: n, tags: new Set(byId.get(n.id)!.tags ?? []) }))
    .filter((x) => x.tags.size > 0)
  for (let i = 0; i < withTags.length; i++) {
    for (let j = i + 1; j < withTags.length; j++) {
      const a = withTags[i]!
      const b = withTags[j]!
      let shared = 0
      for (const tag of a.tags) if (b.tags.has(tag)) shared++
      if (shared >= SHARED_TAG_MIN) add(a.node.id, b.node.id, "related")
    }
  }

  // (4) missed edges — the weakness overlay: every node with ≥2 recent
  // misses links to its top co-missed partner, ranked by shared tags first
  // (the concepts the same questions keep catching together), then by the
  // partner's own miss count, then by id. Only pairs inside the node set.
  if (eventAgg != null) {
    const weak = nodes.filter((n) => n.missedCount >= MISSED_MIN)
    for (const node of weak) {
      const tags = new Set(byId.get(node.id)?.tags ?? [])
      let best: { id: string; shared: number; missed: number } | null = null
      for (const other of nodes) {
        if (other.id === node.id || other.missedCount < 1) continue
        let shared = 0
        for (const tag of tags) if ((byId.get(other.id)?.tags ?? []).includes(tag)) shared++
        if (shared === 0) continue
        const candidate = { id: other.id, shared, missed: other.missedCount }
        if (
          best == null ||
          candidate.shared > best.shared ||
          (candidate.shared === best.shared && candidate.missed > best.missed) ||
          (candidate.shared === best.shared && candidate.missed === best.missed && candidate.id < best.id)
        ) {
          best = candidate
        }
      }
      if (best != null) add(node.id, best.id, "missed")
    }
  }

  // deterministic output order (stable tests, stable graph layout)
  nodes.sort((a, b) => b.seen - a.seen || a.id.localeCompare(b.id))
  edges.sort(
    (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.kind.localeCompare(b.kind),
  )
  return { nodes, edges }
}

// ——— qid → structure links (the quiz banks tied back to the atlas) ——————

/** A quiz bank question, minimally — only the id and tags drive the link. */
export interface LinkableQuestion {
  id: string
  tags?: string[]
}

/** One already-loaded quiz bank, as the pure mapper takes it (the callers
 *  pass the exact bundles the content loader handed them). */
export interface QuizBankSlice {
  system: string
  mcq: LinkableQuestion[]
}

/** Hyphens to spaces, lowercased — how a tag reads as plain words. */
function TagWords(tag: string): string {
  return tag.replace(/-/g, " ").toLowerCase().trim()
}

/** Rank the structures one bank question is about — the question's own tags
 *  matched against the structure pool: an exact structure-id hit scores 6,
 *  a tag the structure's NAME contains scores 4, a shared structure tag
 *  scores 3. Only structures with real evidence (≥3) link, at most
 *  LINKS_PER_QUESTION of them, best first — pure and deterministic. */
export function StructureLinksForQuestion(
  q: LinkableQuestion,
  structures: SystemStructure[],
): string[] {
  const tags = q.tags ?? []
  if (tags.length === 0) return []
  const scored: { id: string; score: number; nameLen: number }[] = []
  for (const structure of structures) {
    const name = structure.name.en.toLowerCase()
    let score = 0
    for (const tag of tags) {
      if (structure.id === tag) score += 6
      const words = TagWords(tag)
      if (words.length >= 3 && name.includes(words)) score += 4
      if ((structure.tags ?? []).includes(tag)) score += 3
    }
    if (score >= 3) scored.push({ id: structure.id, score, nameLen: name.length })
  }
  scored.sort((a, b) => b.score - a.score || a.nameLen - b.nameLen || a.id.localeCompare(b.id))
  return scored.slice(0, LINKS_PER_QUESTION).map((x) => x.id)
}

/** The in-module memo for QuestionStructureLinks — one mutable slot,
 *  reference-keyed: the same events array + structures map + banks list
 *  (the objects the pages hold stable across renders) hit the cache; any
 *  new reference recomputes. */
let linksMemo: {
  events: QuestionEvent[]
  structuresBySystem: Record<string, SystemStructure[]>
  banks: QuizBankSlice[]
  out: Map<string, string[]>
} | null = null

/** Build the qid → sid[] mapping for the event log's questions — every
 *  event whose bank item is present links to its structures through
 *  StructureLinksForQuestion. Takes the ALREADY-LOADED quiz banks (the
 *  caller passes loadSystem bundles) so it stays pure, and memoizes the
 *  last call's three references so re-renders never recompute. */
export function QuestionStructureLinks(
  events: QuestionEvent[],
  structuresBySystem: Record<string, SystemStructure[]>,
  banks: QuizBankSlice[],
): Map<string, string[]> {
  if (
    linksMemo != null &&
    linksMemo.events === events &&
    linksMemo.structuresBySystem === structuresBySystem &&
    linksMemo.banks === banks
  ) {
    return linksMemo.out
  }
  const bankBySystem = new Map(banks.map((b) => [b.system, b] as const))
  const bankItemByQid = new Map<string, LinkableQuestion>()
  for (const bank of banks) {
    for (const q of bank.mcq) {
      if (!bankItemByQid.has(q.id)) bankItemByQid.set(q.id, q)
    }
  }
  const out = new Map<string, string[]>()
  const seenQids = new Set<string>()
  for (const event of events) {
    const key = event.qid
    if (seenQids.has(key)) continue
    seenQids.add(key)
    // only events whose system's bank was actually loaded can resolve
    if (!bankBySystem.has(event.system)) continue
    const q = bankItemByQid.get(key)
    if (q == null) continue
    const sids = StructureLinksForQuestion(q, structuresBySystem[event.system] ?? [])
    if (sids.length > 0) out.set(key, sids)
  }
  linksMemo = { events, structuresBySystem, banks, out }
  return out
}
