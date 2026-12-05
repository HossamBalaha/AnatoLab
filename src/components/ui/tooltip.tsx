import * as React from 'react'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { cn } from '@/lib/utils'

function TooltipProvider({
  delayDuration = 200,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider delayDuration={delayDuration} {...props} />
}

const Tooltip = TooltipPrimitive.Root
const TooltipTrigger = TooltipPrimitive.Trigger

function TooltipContent({
  className,
  sideOffset = 6,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          'z-50 max-w-64 rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-bg shadow-card',
          'animate-in',
          className,
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  )
}

/**
 * Tip — the one-line tooltip wrapper for buttons and interactive items:
 * wraps its single child in a Radix tooltip (a bold label plus an optional
 * soft-hint second line). Use it anywhere inside the app shell (the shared
 * TooltipProvider is mounted there) so every control teaches itself.
 */
/**
 * Compose two event handlers so a forwarded trigger prop never replaces the
 * child's own handler — the pattern Radix's Slot uses for the same job.
 */
function composeHandlers(
  own: unknown,
  forwarded: unknown,
): ((...args: unknown[]) => void) | undefined {
  if (typeof forwarded !== "function") return own as ((...args: unknown[]) => void) | undefined
  if (typeof own !== "function") return forwarded as (...args: unknown[]) => void
  return (...args: unknown[]) => {
    const result = (own as (...a: unknown[]) => unknown)(...args)
    if (result !== false) {
      ;(forwarded as (...a: unknown[]) => unknown)(...args)
    }
  }
}

/**
 * Tip — the one-line tooltip wrapper for buttons and interactive items:
 * wraps its single child in a Radix tooltip (a bold label plus an optional
 * soft-hint second line). Use it anywhere inside the app shell (the shared
 * TooltipProvider is mounted there) so every control teaches itself.
 *
 * TRANSPARENT TO TRIGGER PROPS: any extra props (an `onClick` a Radix
 * `PopoverTrigger asChild` chains onto Tip, aria attributes, data
 * attributes) are forwarded onto the child with composed event handlers —
 * wrapping a control in a Tip never detaches the outer trigger from it
 * (the export menu's popover used to open onto nothing this way).
 */
function Tip({
  label,
  hint,
  side = "top",
  children,
  contentClassName,
  ...forwarded
}: {
  /** the bold first line — the control's name */
  label: string
  /** the optional soft second line — what the control does */
  hint?: string
  /** the preferred side of the trigger the bubble opens on */
  side?: "top" | "right" | "bottom" | "left"
  /** the single interactive child the tooltip anchors to */
  children: React.ReactNode
  contentClassName?: string
} & Record<string, unknown>) {
  // forward the extra trigger props onto the child (event handlers
  // composed, plain attributes overridden) so outer asChild triggers —
  // popovers, dropdowns — keep working through the tooltip wrapper
  const child = React.isValidElement(children)
    ? React.cloneElement(
        children as React.ReactElement<Record<string, unknown>>,
        Object.fromEntries(
          Object.entries(forwarded).map(([key, value]) => [
            key,
            key.startsWith("on") && typeof value === "function"
              ? composeHandlers((children as React.ReactElement<Record<string, unknown>>).props[key], value)
              : value,
          ]),
        ),
      )
    : children
  return (
    <Tooltip>
      <TooltipTrigger asChild>{child}</TooltipTrigger>
      <TooltipContent side={side} className={hint ? 'max-w-64' : contentClassName}>
        {hint ? (
          <>
            <p className="font-bold">{label}</p>
            <p className="text-[0.6875rem] leading-snug opacity-80">{hint}</p>
          </>
        ) : (
          label
        )}
      </TooltipContent>
    </Tooltip>
  )
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider, Tip }
