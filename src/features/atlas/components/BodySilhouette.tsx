import { cn } from '@/lib/utils'

/**
 * BodySilhouette — a code-drawn schematic human figure used on the region
 * cards: each card highlights its slice of the body. Original artwork,
 * drawn as inline SVG so it themes with the app.
 */
export function BodySilhouette({
  highlight,
  className,
}: {
  highlight: string[]
  className?: string
}) {
  const on = (part: string) => highlight.includes(part)
  const base = 'fill-[var(--line)] transition-colors'
  const hot = 'fill-[var(--primary)]'
  return (
    <svg
      viewBox="0 0 120 240"
      className={cn('h-24 w-auto', className)}
      aria-hidden
      role="presentation"
    >
      {/* head */}
      <circle cx="60" cy="24" r="14" className={cn(base, on('head') && hot)} />
      {/* neck */}
      <rect x="54" y="38" width="12" height="10" rx="3" className={cn(base, on('neck') && hot)} />
      {/* chest / thorax */}
      <path
        d="M38 50 C50 44, 70 44, 82 50 L86 74 L84 100 C74 106, 46 106, 36 100 L34 74 Z"
        className={cn(base, on('chest') && hot)}
      />
      {/* abdomen */}
      <path
        d="M36 100 C46 106, 74 106, 84 100 L82 126 C72 132, 48 132, 38 126 Z"
        className={cn(base, on('abdomen') && hot)}
      />
      {/* pelvis */}
      <path
        d="M38 126 C48 132, 72 132, 82 126 L84 140 L74 152 L60 148 L46 152 L36 140 Z"
        className={cn(base, on('pelvis') && hot)}
      />
      {/* arms */}
      <path
        d="M38 52 L28 58 L24 96 L28 130 L34 130 L36 98 L40 66 Z"
        className={cn(base, on('armL') && hot)}
      />
      <path
        d="M82 52 L92 58 L96 96 L92 130 L86 130 L84 98 L80 66 Z"
        className={cn(base, on('armR') && hot)}
      />
      {/* back shading strip (visible on back region) */}
      {on('back') && (
        <rect x="52" y="50" width="16" height="78" rx="7" className={cn(base, 'opacity-40', hot)} />
      )}
      {/* legs */}
      <path
        d="M46 150 L44 196 L46 226 L54 226 L58 196 L60 160 Z"
        className={cn(base, on('legL') && hot)}
      />
      <path
        d="M74 150 L76 196 L74 226 L66 226 L62 196 L60 160 Z"
        className={cn(base, on('legR') && hot)}
      />
    </svg>
  )
}
