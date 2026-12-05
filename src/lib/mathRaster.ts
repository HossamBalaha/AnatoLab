/**
 * mathRaster.ts — PDF-EQ: real typeset equations inside the jsPDF exports.
 *
 * The lesson/lab handout PDFs used to flatten every formula to a mangled
 * plain-text approximation (`\frac{a}{b}` → "a / (b)"), which read as
 * broken math. This module rasterizes each LaTeX source through the SAME
 * KaTeX engine the screen uses into a crisp PNG the PDF pipeline can
 * embed:
 *
 *  1. the expression is rendered with `katex.renderToString` (display
 *     mode, HTML output — the screen pipeline's own normalizer runs
 *     first, so authored mini-syntax reaches the typesetter identically);
 *  2. the KaTeX HTML is measured in a hidden offscreen element (the
 *     document already carries katex.min.css, so fonts load normally);
 *  3. an SVG wrapper with a <foreignObject> is assembled around the
 *     measured HTML — self-contained, with the KaTeX fonts inlined as
 *     data: URIs (an SVG rasterized through an <img> cannot fetch
 *     external resources);
 *  4. the SVG is drawn onto a canvas at 3x scale and exported as PNG.
 *
 * Every failure mode degrades honestly: font fetch failure, foreignObject
 * rasterization refusal (older browsers) or a KaTeX parse error each fall
 * back to `mathPlainText` — a careful Unicode rendering (× ÷ ≈ ±,
 * sub/superscripts, a/b fractions) that reads far better than the old
 * regex mangling and never throws.
 */
import katex from "katex"

// The KaTeX font files the HTML output needs — ?url imports let Vite hash
// and emit them as same-origin static assets, exactly like katex.min.css
// already does for the screen pipeline. Plus the stylesheet itself: the
// rasterized SVG needs the FULL KaTeX layout CSS (fractions stack through
// .mfrac/.vlist positioning rules), not just the fonts.
import katexCssUrl from "katex/dist/katex.min.css?url"

/** The rasterized equation — a PNG data URL plus its natural pixel size. */
export interface RasterizedEquation {
  png: string
  width: number
  height: number
}

/** The inline CSS for the SVG: the complete KaTeX stylesheet with every
 *  font refetched as a data: URI (an SVG rasterized through an <img> cannot
 *  load external resources — fonts and layout rules must be self-contained). */
let svgCss: string | null = null

/** Build (once) the self-contained KaTeX CSS for the SVG raster. */
async function ensureSvgCss(): Promise<string | null> {
  if (svgCss != null) return svgCss
  try {
    const cssRes = await fetch(katexCssUrl)
    if (!cssRes.ok) return null
    let cssText = await cssRes.text()
    // replace every url(fonts/...) ref with a fetched data URI
    const refs = Array.from(new Set(cssText.match(/url\(([^)]+\.woff2)\)/g) ?? []))
    for (const ref of refs) {
      const rel = ref.slice(4, -1).replace(/^["']|["']$/g, "")
      const fontUrl = new URL(rel, new URL(katexCssUrl, document.baseURI)).href
      const dataUri = await fontToDataUri(fontUrl)
      if (dataUri == null) return null
      cssText = cssText.split(ref).join(`url(${dataUri})`)
    }
    svgCss = cssText
    return svgCss
  } catch {
    return null
  }
}

/** Fetch one font URL to a data: URI (woff2 base64). */
async function fontToDataUri(url: string): Promise<string | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const buf = await res.arrayBuffer()
    let binary = ""
    const bytes = new Uint8Array(buf)
    const chunk = 0x8000
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
    }
    return `data:font/woff2;base64,${btoa(binary)}`
  } catch {
    return null
  }
}

/** The legacy font-faces-only accessor — the full stylesheet (fonts +
 *  layout rules) is what the raster actually needs now. */
async function ensureFontFaceCss(): Promise<string | null> {
  return ensureSvgCss()
}

/** Normalize the authored mini-syntax to strict KaTeX source — the SAME
 *  mapping the screen Equation component applies (duplicated here because
 *  the rasterizer must not import React components; keep both in sync). */
export function normalizeLatex(src: string): string {
  return src
    .replace(/×/g, " \\times ")
    .replace(/÷/g, " \\div ")
    .replace(/−/g, "-")
    .replace(/–/g, "-")
    .replace(/≈/g, " \\approx ")
    .replace(/±/g, " \\pm ")
    .replace(/·/g, " \\cdot ")
    .replace(/→/g, " \\to ")
    .replace(/←/g, " \\leftarrow ")
    .replace(/⇒/g, " \\Rightarrow ")
    .replace(/⇌/g, " \\rightleftharpoons ")
    .replace(/↑/g, " \\uparrow ")
    .replace(/↓/g, " \\downarrow ")
    .replace(/∝/g, " \\propto ")
    .replace(/≤/g, " \\le ")
    .replace(/≥/g, " \\ge ")
    .replace(/≠/g, " \\ne ")
    .replace(/√/g, "\\surd ")
    .replace(/ṁ/g, "\\dot m")
    .replace(/Ø/g, "\\varnothing ")
    .replace(/—/g, "\\text{ -- }")
    .replace(/([_^])([A-Za-z0-9]+)/g, "$1{$2}")
    .replace(/([_^]?)([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)/g, (_m: string, pre: string, run: string) => {
      const digits = run
        .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(d).toString())
        .replace(/⁺/g, "+")
        .replace(/⁻/g, "-")
      return `${pre === "_" ? "_" : "^"}{${digits}}`
    })
    .replace(/([_^]?)([₀₁₂₃₄₅₆₇₈₉]+)/g, (_m: string, pre: string, run: string) => {
      const digits = run.replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (d) => "₀₁₂₃₄₅₆₇₈₉".indexOf(d).toString())
      return `${pre === "^" ? "^" : "_"}{${digits}}`
    })
    .replace(/\}_\{/g, "")
    .replace(/½/g, "\\tfrac{1}{2}")
    .replace(/¼/g, "\\tfrac{1}{4}")
    .replace(/¾/g, "\\tfrac{3}{4}")
    .replace(/⅓/g, "\\tfrac{1}{3}")
    .replace(/⅔/g, "\\tfrac{2}{3}")
    .replace(/µ/g, "\\mu ")
    .replace(/°/g, "^{\\circ}")
    .replace(/(?<!\\)&/g, "\\&")
}

/** The honest fallback: a careful Unicode plain-text rendering of the
 *  LaTeX source (sub/superscripts, ×÷≈±, a/b fractions) — used when the
 *  raster pipeline is unavailable. Never throws. */
export function mathPlainText(src: string): string {
  return normalizeLatex(src)
    .replace(/\\tfrac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)")
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)")
    .replace(/\\d?frac/g, "/")
    .replace(/\\times/g, "×")
    .replace(/\\div/g, "÷")
    .replace(/\\cdot/g, "·")
    .replace(/\\approx/g, "≈")
    .replace(/\\pm/g, "±")
    .replace(/\\le\b/g, "≤")
    .replace(/\\ge\b/g, "≥")
    .replace(/\\ne\b/g, "≠")
    .replace(/\\to/g, "→")
    .replace(/\\propto/g, "∝")
    .replace(/\\sqrt\{([^{}]+)\}/g, "√($1)")
    .replace(/\\surd/g, "√")
    .replace(/\\mu\b/g, "µ")
    .replace(/\\pi\b/g, "π")
    .replace(/\\alpha\b/g, "α")
    .replace(/\\beta\b/g, "β")
    .replace(/\\gamma\b/g, "γ")
    .replace(/\\Delta\b/g, "Δ")
    .replace(/\\theta\b/g, "θ")
    .replace(/\\lambda\b/g, "λ")
    .replace(/\\rho\b/g, "ρ")
    .replace(/\\sigma\b/g, "σ")
    .replace(/\\tau\b/g, "τ")
    .replace(/\\omega\b/g, "ω")
    .replace(/\\Pi\b/g, "Π")
    .replace(/\\pi\b/g, "π")
    .replace(/\\text\{([^{}]*)\}/g, "$1")
    .replace(/\\mathrm\{([^{}]*)\}/g, "$1")
    .replace(/\\left|\\right/g, "")
    .replace(/\\circ/g, "°")
    .replace(/\\%/g, "%")
    .replace(/\\,/g, " ")
    .replace(/\\;/g, " ")
    .replace(/\\\\/g, " ")
    .replace(/\^\{([^{}]+)\}/g, "^($1)")
    .replace(/_\{([^{}]+)\}/g, "_($1)")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

/** Render one LaTeX source to KaTeX HTML (display mode). */
function renderKatexHtml(src: string): string | null {
  try {
    return katex.renderToString(normalizeLatex(src), {
      displayMode: true,
      output: "html",
      throwOnError: true,
      strict: false,
      trust: false,
    })
  } catch {
    return null
  }
}

/** The render scale — 3x keeps fractions crisp in the PDF at print size. */
const RASTER_SCALE = 3

/** The base font size the offscreen measurement renders at (px). */
const BASE_FONT_PX = 22

/** Rasterize ONE LaTeX source to a PNG. Returns null on any failure —
 *  callers then use mathPlainText(). */
async function rasterizeOne(src: string): Promise<RasterizedEquation | null> {
  const fonts = await ensureFontFaceCss()
  if (fonts == null) return null
  const html = renderKatexHtml(src)
  if (html == null) return null

  // measure with the DOCUMENT's katex css (fonts already loadable)
  const host = document.createElement("div")
  host.style.position = "absolute"
  host.style.left = "-10000px"
  host.style.top = "0"
  host.style.fontSize = `${BASE_FONT_PX}px`
  host.style.background = "#ffffff"
  host.innerHTML = html
  document.body.appendChild(host)
  let width = 0
  let height = 0
  try {
    // let the fonts settle before measuring
    if ("fonts" in document && document.fonts != null && "ready" in document.fonts) {
      await document.fonts.ready
    }
    width = Math.ceil(host.offsetWidth)
    height = Math.ceil(host.offsetHeight)
    if (width === 0 || height === 0 || width > 4000) return null
  } finally {
    host.remove()
  }

  // assemble the self-contained SVG (fonts inline, white background)
  const inner = document.createElement("div")
  inner.setAttribute("xmlns", "http://www.w3.org/1999/xhtml")
  inner.style.cssText = `font-size:${BASE_FONT_PX}px;background:#ffffff;margin:0;padding:0;`
  inner.innerHTML = html
  const serializer = new XMLSerializer()
  const xhtml = serializer.serializeToString(inner)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width * RASTER_SCALE}" height="${height * RASTER_SCALE}">` +
    `<foreignObject width="100%" height="100%">` +
    `<style type="text/css">${fonts}</style>` +
    xhtml +
    `</foreignObject></svg>`

  // rasterize through an Image + canvas
  return new Promise<RasterizedEquation | null>((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas")
        canvas.width = width * RASTER_SCALE
        canvas.height = height * RASTER_SCALE
        const ctx = canvas.getContext("2d")
        if (ctx == null) {
          resolve(null)
          return
        }
        ctx.fillStyle = "#ffffff"
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        // trim the display-mode margins (1em above and below) so the
        // embedded image hugs its ink — a tight equation block in the PDF
        // instead of a small formula floating in a white field
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
        let minX = canvas.width
        let minY = canvas.height
        let maxX = -1
        let maxY = -1
        for (let py = 0; py < canvas.height; py++) {
          for (let px = 0; px < canvas.width; px++) {
            const idx = (py * canvas.width + px) * 4
            if (data[idx] < 160 || data[idx + 1] < 160 || data[idx + 2] < 160) {
              if (px < minX) minX = px
              if (px > maxX) maxX = px
              if (py < minY) minY = py
              if (py > maxY) maxY = py
            }
          }
        }
        if (maxX < 0) {
          resolve(null)
          return
        }
        const pad = 8
        const cx0 = Math.max(0, minX - pad)
        const cy0 = Math.max(0, minY - pad)
        const cx1 = Math.min(canvas.width, maxX + pad)
        const cy1 = Math.min(canvas.height, maxY + pad)
        const cw = cx1 - cx0
        const ch = cy1 - cy0
        if (cw <= 0 || ch <= 0) {
          resolve(null)
          return
        }
        const trimmed = document.createElement("canvas")
        trimmed.width = cw
        trimmed.height = ch
        const tctx = trimmed.getContext("2d")
        if (tctx == null) {
          resolve(null)
          return
        }
        tctx.fillStyle = "#ffffff"
        tctx.fillRect(0, 0, cw, ch)
        tctx.drawImage(canvas, cx0, cy0, cw, ch, 0, 0, cw, ch)
        const png = trimmed.toDataURL("image/png")
        resolve(png.length > 128 ? { png, width: cw, height: ch } : null)
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
}


/** The per-expression cache — a lesson exports once; re-exports reuse. */
const cache = new Map<string, RasterizedEquation | null>()

/** Rasterize MANY expressions at once (deduplicated). Entries that fail
 *  rasterize as null — callers fall back to mathPlainText per entry. */
export async function rasterizeEquations(
  sources: string[],
): Promise<(RasterizedEquation | null)[]> {
  const unique = Array.from(new Set(sources))
  const entries = await Promise.all(
    unique.map(async (src) => {
      if (cache.has(src)) return [src, cache.get(src)] as const
      const raster = await rasterizeOne(src)
      cache.set(src, raster)
      return [src, raster] as const
    }),
  )
  const map = new Map(entries)
  return sources.map((src) => map.get(src) ?? null)
}
