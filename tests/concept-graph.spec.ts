import { describe, expect, it } from 'vitest'
import { BuildConceptGraph, type SystemStructure } from '@/lib/conceptGraph'
import { PART_CHILDREN } from '@/three/partGroups'
import type { MasteryEntry } from '@/stores/progress'

/** A minimal anatomy structure for the graph tests — only the fields the
 *  builder reads need to be real. */
function struct(over: Partial<SystemStructure> & { id: string; system?: SystemStructure['system'] }): SystemStructure {
  return {
    name: { en: over.id.replace(/-/g, ' ') },
    latin: { en: '' },
    region: 'trunk',
    layer: 2,
    paired: false,
    summary: { en: 's' },
    function: { en: 'f' },
    deepRef: { en: [] },
    clinical: { en: [] },
    tags: over.tags ?? [],
    relatedIds: over.relatedIds ?? [],
    diagram: '',
    system: over.system ?? 'skeletal',
    ...over,
  } as SystemStructure
}

/** A mastery entry shortcut. */
function entry(seen: number, correct: number): MasteryEntry {
  return { seen, correct, wrong: seen - correct, lastSeen: '2025-01-01' }
}

describe('BuildConceptGraph', () => {
  it('builds nodes from mastery entries that resolve to structures, ordered by seen', () => {
    const structures = [
      struct({ id: 'femur' }),
      struct({ id: 'tibia' }),
      struct({ id: 'hip-bone' }),
    ]
    const mastery = {
      femur: entry(10, 8),
      tibia: entry(3, 1),
      'skeletal:q1': entry(9, 9), // composite key — never a node
    }
    const graph = BuildConceptGraph(mastery, structures, 40)
    expect(graph.nodes.map((n) => n.id)).toEqual(['femur', 'tibia'])
    expect(graph.nodes[0]).toMatchObject({ seen: 10, pct: 0.8, system: 'skeletal' })
  })

  it('caps the node set at the limit (top seen first)', () => {
    const structures = Array.from({ length: 10 }, (_, i) => struct({ id: `s${i}` }))
    const mastery: Record<string, MasteryEntry> = {}
    structures.forEach((s, i) => {
      mastery[s.id] = entry(10 - i, 5)
    })
    const graph = BuildConceptGraph(mastery, structures, 4)
    expect(graph.nodes).toHaveLength(4)
    expect(graph.nodes.map((n) => n.id)).toEqual(['s0', 's1', 's2', 's3'])
  })

  it('draws part-of edges from the 3D family map (only inside the node set)', () => {
    // a real parent/child pair from the generated family map
    const realParent = Object.keys(PART_CHILDREN)[0]!
    const realChild = (PART_CHILDREN[realParent] ?? [])[0]!
    const structures = [struct({ id: realParent }), struct({ id: realChild })]
    const mastery = { [realParent]: entry(2, 2), [realChild]: entry(1, 1) }
    const graph = BuildConceptGraph(mastery, structures, 40)
    expect(graph.edges).toContainEqual({
      from: [realParent, realChild].sort()[0]!,
      to: [realParent, realChild].sort()[1]!,
      kind: 'part-of',
    })
  })

  it('draws related edges from relatedIds and shared tags', () => {
    const structures = [
      struct({ id: 'a', relatedIds: ['b'], tags: ['bone', 'leg', 'lower'] }),
      struct({ id: 'b', tags: ['bone', 'leg', 'lower'] }),
      struct({ id: 'c', relatedIds: [], tags: ['muscle'] }),
    ]
    const mastery = { a: entry(4, 4), b: entry(3, 3), c: entry(2, 2) }
    const graph = BuildConceptGraph(mastery, structures, 40)
    // a↔b rides BOTH evidences (relatedIds + shared tags) — same kind, deduped
    expect(graph.edges.filter((e) => e.from === 'a' && e.to === 'b')).toEqual([
      { from: 'a', to: 'b', kind: 'related' },
    ])
    // c shares nothing with either — no edge touches it
    expect(graph.edges.some((e) => e.from === 'c' || e.to === 'c')).toBe(false)
  })

  it('drops edges whose other endpoint is outside the node set', () => {
    const structures = [
      struct({ id: 'a', relatedIds: ['b'] }),
      struct({ id: 'b' }),
      struct({ id: 'c' }),
    ]
    const mastery = { a: entry(5, 5), b: entry(0, 0), c: entry(1, 1) }
    const graph = BuildConceptGraph(mastery, structures, 1)
    expect(graph.nodes.map((n) => n.id)).toEqual(['a'])
    expect(graph.edges).toHaveLength(0)
  })

  it('is deterministic — two builds return identical output', () => {
    const structures = [
      struct({ id: 'a', relatedIds: ['b'], tags: ['t1', 't2'] }),
      struct({ id: 'b', tags: ['t1', 't2'] }),
      struct({ id: 'd', relatedIds: ['a'], tags: ['t1'] }),
    ]
    const mastery = { a: entry(9, 3), b: entry(8, 8), d: entry(1, 0) }
    const one = BuildConceptGraph(mastery, structures, 40)
    const two = BuildConceptGraph(mastery, structures, 40)
    expect(one).toEqual(two)
  })

  it('an empty mastery map returns an empty graph', () => {
    const graph = BuildConceptGraph({}, [struct({ id: 'x' })], 40)
    expect(graph.nodes).toEqual([])
    expect(graph.edges).toEqual([])
  })
})
