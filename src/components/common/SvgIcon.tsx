import { useEffect, useState } from 'react'
import { asset, cn } from '@/lib/utils'

const cache = new Map<string, string>()

async function fetchSvg(id: string, dir: 'icons' | 'diagrams'): Promise<string> {
  const key = `${dir}/${id}`
  const hit = cache.get(key)
  if (hit) return hit
  const res = await fetch(asset(`assets/${dir}/${id}.svg`))
  // a 404 (or any error status) must NOT be read as text — the SPA fallback
  // would otherwise inline an HTML error page into the DOM as an "icon"
  if (!res.ok) throw new Error(`icon fetch failed: ${dir}/${id} (${res.status})`)
  // SVG-ONLY bodies pass: a dev server or SPA host answers a missing icon
  // with 200 + text/html (its own index page), which would inline the whole
  // app shell into an aria-hidden span — the exact DOM-poisoning the RTL
  // audit caught on a missing sys-general icon. The type check plus the
  // leading <svg sniff refuse anything that is not a real icon.
  const type = res.headers.get('content-type') ?? ''
  if (!/image\/svg|text\/svg/i.test(type)) {
    throw new Error(`icon is not SVG: ${dir}/${id} (${type || 'no content-type'})`)
  }
  const text = await res.text()
  if (!/^\s*<svg[\s>]/i.test(text)) {
    // the sniff is the second gate (a mis-served type with an HTML body)
    throw new Error(`icon body is not an SVG document: ${dir}/${id}`)
  }
  // only successful bodies are cached, so a failed fetch never poisons the
  // cache and a later retry can still succeed (e.g. after a deploy lands)
  cache.set(key, text)
  return text
}

/** Inline a generated icon (stroke=currentColor) so it themes with the page. */
export function GenIcon({ id, className }: { id: string; className?: string }) {
  const [svg, setSvg] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    setFailed(false)
    fetchSvg(id, 'icons')
      .then((s) => {
        if (alive) setSvg(s)
      })
      .catch(() => {
        // graceful fallback instead of an inlined error page
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [id])
  // a missing icon renders a small generic box, never the fetch body
  if (failed) {
    return (
      <span
        aria-hidden
        className={cn('inline-block size-[1em] rounded-[0.2em] border border-current opacity-30', className)}
      />
    )
  }
  // the glyph fills its span exactly (the caller sizes the span) — without
  // this the svg keeps its intrinsic 24x24 box and overflows smaller spans,
  // which is what pushed the lab-bench knob off-centre inside its chip
  return (
    <span
      role="img"
      aria-hidden
      className={cn('inline-block size-[1em] leading-none [&_svg]:block [&_svg]:size-full', className)}
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    />
  )
}
