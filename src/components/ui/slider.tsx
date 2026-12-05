import * as React from 'react'
import * as SliderPrimitive from '@radix-ui/react-slider'
import { cn } from '@/lib/utils'

function Slider({
  className,
  ariaLabel,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root> & {
  /** the accessible name for the draggable thumb (callers pass their
   *  translated label, e.g. t("common.sliderThumbA11y")) */
  ariaLabel?: string
}) {
  return (
    <SliderPrimitive.Root
      className={cn('relative flex h-11 w-full touch-none select-none items-center', className)}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-2 w-full grow overflow-hidden rounded-full bg-bg-soft">
        <SliderPrimitive.Range className="absolute h-full bg-primary" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        className="block size-6 rounded-full border-2 border-primary bg-surface shadow-sm transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={ariaLabel ?? "slider thumb"}
      />
    </SliderPrimitive.Root>
  )
}

export { Slider }
