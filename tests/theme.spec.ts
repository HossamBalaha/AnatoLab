import { describe, expect, it } from 'vitest'
import { customThemeVars, hexToHsl, hslString } from '@/lib/color'
import { sexOfSid, visibleUnderSex } from '@/three/sex'
import { THEMES, FONT_PAIRS, ACCENT_SWATCHES } from '@/stores/theme'

describe('hexToHsl', () => {
  it('converts pure primaries', () => {
    expect(hexToHsl('#ff0000')).toEqual({ h: 0, s: 100, l: 50 })
    expect(hexToHsl('#00ff00')).toEqual({ h: 120, s: 100, l: 50 })
    expect(hexToHsl('#0000ff')).toEqual({ h: 240, s: 100, l: 50 })
  })

  it('converts grays with zero saturation', () => {
    expect(hexToHsl('#808080')).toEqual({ h: 0, s: 0, l: 50 })
  })

  it('accepts a missing hash and rejects garbage', () => {
    expect(hexToHsl('6366f1')?.h).toBeGreaterThan(0)
    expect(hexToHsl('nope')).toBeNull()
    expect(hexToHsl('#12345')).toBeNull()
  })

  it('formats hsl strings with and without alpha', () => {
    expect(hslString({ h: 210, s: 50, l: 40 })).toBe('hsl(210 50% 40%)')
    expect(hslString({ h: 210, s: 50, l: 40 }, 0.16)).toBe('hsl(210 50% 40% / 0.16)')
  })
})

describe('customThemeVars', () => {
  it('derives a full variable set from an accent', () => {
    const vars = customThemeVars('#0e8f86')
    expect(vars).not.toBeNull()
    // hue 176, saturation 82 clamped none, lightness 31 clamped up to 32
    expect(vars!['--primary']).toBe('hsl(176 82% 32%)')
    // the companion accent is hue-rotated by 24 degrees and lightened
    expect(vars!['--accent']).toBe('hsl(200 82% 46%)')
    // soft fills carry an alpha channel
    expect(vars!['--primary-soft']).toBe('hsl(176 82% 32% / 0.16)')
    // dark-enough accent keeps white ink
    expect(vars!['--primary-ink']).toBe('#ffffff')
    const light = customThemeVars('#f5f5dc')
    expect(light!['--primary-ink']).toBe('#101512')
  })

  it('clamps extreme colors into a readable band', () => {
    // near-black (0% saturation, 4% lightness) is pushed into the band
    const vars = customThemeVars('#0a0a0a')
    expect(vars!['--primary']).toBe('hsl(0 38% 32%)')
  })

  it('returns null for invalid input', () => {
    expect(customThemeVars('xyz')).toBeNull()
  })
})

describe('theme catalog', () => {
  it('ships the curated education set with unique ids', () => {
    const ids = THEMES.map((t) => t.id)
    expect(new Set(ids).size).toBe(THEMES.length)
    for (const must of ['minimal', 'paperwhite', 'night', 'sepia', 'forest', 'sunset', 'ocean', 'arctic', 'mono', 'coffee', 'news', 'contrast']) {
      expect(ids).toContain(must)
    }
    // the novelty theme was retired with the refresh
    expect(ids).not.toContain('arcade')
  })

  it('keeps at least one light and one dark theme per scheme', () => {
    expect(THEMES.some((t) => !t.dark)).toBe(true)
    expect(THEMES.some((t) => t.dark)).toBe(true)
  })

  it('offers the three professional font pairings and eight accent swatches', () => {
    expect(FONT_PAIRS.map((f) => f.id)).toEqual(['modern', 'elegant', 'mono'])
    expect(ACCENT_SWATCHES.length).toBe(8)
  })
})

describe('body-model sex map', () => {
  it('classifies the reproductive structures', () => {
    expect(sexOfSid('uterus')).toBe('female')
    expect(sexOfSid('ovaries')).toBe('female')
    expect(sexOfSid('prostate')).toBe('male')
    expect(sexOfSid('testes')).toBe('male')
    expect(sexOfSid('femur')).toBeNull()
  })

  it('hides only the other assembly when a sex is selected', () => {
    expect(visibleUnderSex('uterus', 'female')).toBe(true)
    expect(visibleUnderSex('uterus', 'male')).toBe(false)
    expect(visibleUnderSex('femur', 'male')).toBe(true)
    expect(visibleUnderSex('femur', 'female')).toBe(true)
    expect(visibleUnderSex('uterus', 'both')).toBe(true)
    expect(visibleUnderSex('prostate', 'both')).toBe(true)
  })
})
