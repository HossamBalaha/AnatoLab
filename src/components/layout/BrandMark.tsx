/**
 * The AnatoLab brand mark — the "AnatoSlice A" — as an inline SVG.
 *
 * Inline (not an <img>) so the app can theme it: every stroke follows
 * currentColor, which text-primary tints per theme, while the coral
 * specimen heart stays the fixed brand accent and anchors the anatomy
 * focus at the center of the CT-slice ring.
 * Geometry mirrors the original 64x64-grid brand.mjs exactly.
 *
 * Micro-interaction (group/al-brand): a hover/focus anywhere on the mark
 * gives the specimen heart a gentle heartbeat — two soft scale beats
 * around its own center (transform-box/transform-origin) — and the
 * stroke ring draws itself once on first hover (stroke-dashoffset sweep).
 * All motion respects the app-wide reduce-motion switches via the CSS
 * layer's animation kill-switch.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    // focusable="false" keeps IE/legacy Edge from adding a second tab stop
    // inside the already-focusable brand link.
    <svg aria-hidden viewBox="0 0 64 64" className={className} focusable="false">
      {/* CT-slice ring — the bowl of the A. */}
      <circle
        cx="32"
        cy="23"
        r="14.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="9"
        className="al-brand-ring"
      />
      {/* Legs of the A, merging into the ring flanks. */}
      <path d="M20.4 31.7 L11 58" fill="none" stroke="currentColor" strokeWidth="9.5" strokeLinecap="round" />
      <path d="M43.6 31.7 L53 58" fill="none" stroke="currentColor" strokeWidth="9.5" strokeLinecap="round" />
      {/* Crossbar — the measurement level of the A. */}
      <path d="M18 50.5 L46 50.5" fill="none" stroke="currentColor" strokeWidth="8" strokeLinecap="round" />
      {/* Specimen heart (#e8604c — --accent) centered in the slice. */}
      <path
        d="M32 29.2C26.9 25.7 25.1 22.2 26.6 19.9C27.8 18 30.6 18.3 31.8 20.3L32 20.8L32.2 20.3C33.4 18.3 36.2 18 37.4 19.9C38.9 22.2 37.1 25.7 32 29.2Z"
        fill="#e8604c"
        className="al-brand-heart"
      />
    </svg>
  )
}
