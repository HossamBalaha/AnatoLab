/**
 * color.ts — pure helpers for the custom-theme accent (no DOM, testable).
 * Converts hex colors to HSL and derives a readable companion accent from a
 * single user-chosen color, the way print designers build a two-hue palette.
 */

export interface Hsl {
  h: number
  s: number
  l: number
}

/** Parse "#rrggbb" (case-insensitive, leading # optional) into HSL (0–360 / 0–100 / 0–100). */
export function hexToHsl(hex: string): Hsl | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? '')
  if (!m) return null
  const n = parseInt(m[1]!, 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0)
        break
      case g:
        h = (b - r) / d + 2
        break
      default:
        h = (r - g) / d + 4
    }
    h = Math.round(h * 60)
  }
  return { h, s: Math.round(s * 100), l: Math.round(l * 100) }
}

/** Format HSL parts as a CSS hsl() string. */
export function hslString({ h, s, l }: Hsl, alpha?: number): string {
  if (alpha == null) return `hsl(${h} ${s}% ${l}%)`
  return `hsl(${h} ${s}% ${l}% / ${alpha})`
}

/** A text color (near-black or near-white) that stays readable on a fill.
 *  55% lightness is the crossover — pastels and clamped-light accents get
 *  dark ink, mid and dark tones get white. */
export function inkOn(hsl: Hsl): string {
  return hsl.l > 55 ? '#101512' : '#ffffff'
}

/**
 * Derive the full custom-theme variable set from one accent hex:
 * primary = the accent itself, companion accent = hue-rotated 24° and
 * lightened, soft = the accent at 14% alpha over any surface.
 */
export function customThemeVars(hex: string): Record<string, string> | null {
  const base = hexToHsl(hex)
  if (!base) return null
  const sat = Math.max(38, Math.min(96, base.s))
  const light = Math.max(32, Math.min(58, base.l))
  const primary = hslString({ h: base.h, s: sat, l: light })
  const companion = hslString({ h: (base.h + 24) % 360, s: sat, l: Math.min(72, light + 14) })
  return {
    '--primary': primary,
    '--primary-ink': inkOn({ h: base.h, s: sat, l: light }),
    '--primary-soft': hslString({ h: base.h, s: sat, l: light }, 0.16),
    '--accent': companion,
    '--accent-ink': inkOn({ h: (base.h + 24) % 360, s: sat, l: Math.min(72, light + 14) }),
    '--accent-soft': hslString({ h: (base.h + 24) % 360, s: sat, l: light }, 0.16),
    '--ring': hslString({ h: base.h, s: sat, l: light }, 0.5),
  }
}
