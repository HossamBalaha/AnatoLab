import * as React from 'react'
import { cn } from '@/lib/utils'

function ScrollArea({
  className,
  children,
  viewportRef,
  ...props
}: React.ComponentProps<'div'> & { viewportRef?: React.Ref<HTMLDivElement> }) {
  // Flex-based internal scrolling (no percentage heights): the root is a
  // flex column (definite height from its flex parent via flex-1 + min-h-0)
  // and the viewport fills it with flex-1 + min-h-0. Percentage heights
  // (the old h-full chain) resolved to auto whenever an ancestor's height
  // came from a max-height clamp instead of a definite height — the tree
  // then rendered 37,000px tall with no scrollbar at all.
  // SCROLL-FRAME: the root owns the rounded frame and the viewport owns
  // the scroll — the scrollbar lane stays inside the frame's padding box
  // and never crashes the corner arcs (the rounded-2xl on the viewport was
  // the rounded-rectangle scrollbar defect). */}
  return (
    <div
      className={cn('al-scroll-frame relative flex min-h-0 flex-col overflow-hidden rounded-2xl p-0.5', className)}
      {...props}
    >
      <div
        ref={viewportRef}
        className="al-scroll-soft min-h-0 w-full flex-1 overflow-y-auto"
      >
        {children}
      </div>
    </div>
  )
}

export { ScrollArea }
