import { describe, expect, it } from 'vitest'
import {
  SCAN_SELECTOR,
  SwitchScanner,
  advanceIndex,
  candidateLabel,
  collectCandidates,
  nextScanState,
  visibleOrder,
} from '@/lib/switchAccess'

/** A minimal Element-shaped stub for the label tests (node has no DOM). */
function el(shape: Partial<HTMLElement>): HTMLElement {
  return {
    tagName: 'BUTTON',
    textContent: '',
    getAttribute: () => null,
    ...shape,
  } as unknown as HTMLElement
}

describe('switch-control selector', () => {
  it('covers links, buttons, form fields and tabindex targets', () => {
    expect(SCAN_SELECTOR).toContain('a[href]')
    expect(SCAN_SELECTOR).toContain('button:not([disabled])')
    expect(SCAN_SELECTOR).toContain('input:not([disabled])')
    expect(SCAN_SELECTOR).toContain('select:not([disabled])')
    expect(SCAN_SELECTOR).toContain('textarea:not([disabled])')
    expect(SCAN_SELECTOR).toContain('[tabindex]:not([tabindex="-1"])')
  })
})

describe('element ordering', () => {
  it('keeps DOM order and drops invisible items', () => {
    const items = ['a', 'b', 'c', 'd']
    const visible = visibleOrder(items, (s) => s !== 'c')
    expect(visible).toEqual(['a', 'b', 'd'])
  })

  it('returns an empty sweep without a root (node has no DOM)', () => {
    expect(collectCandidates(null)).toEqual([])
    expect(collectCandidates((typeof document === 'undefined' ? undefined : document.body) ?? null)).toEqual([])
  })
})

describe('candidate labels', () => {
  it('prefers the aria-label, then text, then the tag name', () => {
    expect(candidateLabel(el({ getAttribute: (n: string) => (n === 'aria-label' ? 'Search the atlas' : null) }))).toBe('Search the atlas')
    expect(candidateLabel(el({ textContent: '  Heart  ' }))).toBe('Heart')
    expect(candidateLabel(el({ tagName: 'CANVAS' }))).toBe('canvas')
  })

  it('resolves aria-labelledby ids to their text', () => {
    const owner = {
      getAttribute: (n: string) =>
        n === 'aria-labelledby' ? 'l1 l2' : null,
      textContent: '',
      tagName: 'DIV',
      ownerDocument: {
        getElementById: (id: string) =>
          id === 'l1' ? el({ textContent: 'Zoom' }) : id === 'l2' ? el({ textContent: 'In' }) : null,
      },
    } as unknown as HTMLElement
    expect(candidateLabel(owner)).toBe('Zoom In')
  })
})

describe('wrap-around advance', () => {
  it('starts before the first item and wraps at the end', () => {
    expect(advanceIndex(0, -1)).toBe(-1)
    expect(advanceIndex(3, -1)).toBe(0)
    expect(advanceIndex(3, 0)).toBe(1)
    expect(advanceIndex(3, 2)).toBe(0)
  })
})

describe('timing state machine', () => {
  it('arms from off and disarms from anywhere', () => {
    expect(nextScanState('off', 'start')).toBe('scanning')
    expect(nextScanState('off', 'tick')).toBe('off')
    expect(nextScanState('scanning', 'stop')).toBe('off')
    expect(nextScanState('paused', 'stop')).toBe('off')
  })

  it('pauses on activation and resumes on the next tick', () => {
    expect(nextScanState('scanning', 'activate')).toBe('paused')
    expect(nextScanState('paused', 'tick')).toBe('scanning')
    expect(nextScanState('scanning', 'tick')).toBe('scanning')
  })

  it('start while running re-arms the sweep (idempotent arm)', () => {
    expect(nextScanState('scanning', 'start')).toBe('scanning')
    expect(nextScanState('paused', 'start')).toBe('scanning')
  })
})

describe('SwitchScanner', () => {
  it('highlights nothing and activates nothing without a DOM (node runner)', () => {
    const highlighted: (Element | null)[] = []
    const scanner = new SwitchScanner((el) => highlighted.push(el))
    expect(scanner.state).toBe('off')
    scanner.start()
    // no candidates exist under node — the sweep is armed but empty
    expect(scanner.state).toBe('scanning')
    expect(highlighted.every((h) => h === null)).toBe(true)
    expect(scanner.activate()).toBeNull()
    scanner.stop()
    expect(scanner.state).toBe('off')
  })
})
