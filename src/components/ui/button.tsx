import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size])]:size-4 shrink-0',
  {
    variants: {
      variant: {
        // Hover contrast (button revision): the primary/accent backgrounds use
        // arbitrary-value twins of bg-primary/bg-accent so the hover shade can
        // darken toward the ink (>= 4.5:1) instead of the old brightness filter
        // that lifted the background under the text; the bs-fix !important lock
        // on the literal bg-primary class would otherwise freeze the background.
        // The accent mix darkens further (78/22 vs 85/15): the coral accent is
        // lighter, so white ink needs the deeper shade to clear AA everywhere.
        default:
          'bg-[color:var(--primary)] text-primary-ink shadow-sm hover:bg-[color:color-mix(in_srgb,var(--primary)_85%,var(--ink))] hover:text-primary-ink active:bg-[color:color-mix(in_srgb,var(--primary)_78%,var(--ink))]',
        accent:
          'bg-[color:var(--accent)] text-accent-ink shadow-sm hover:bg-[color:color-mix(in_srgb,var(--accent)_78%,var(--ink))] hover:text-accent-ink active:bg-[color:color-mix(in_srgb,var(--accent)_72%,var(--ink))]',
        outline:
          'border border-line-strong bg-surface text-ink hover:bg-surface-2 active:bg-bg-soft',
        ghost: 'text-ink hover:bg-surface-2 active:bg-bg-soft',
        // The soft variant deepens its tint on hover and darkens the label with
        // it (arbitrary text twin — the literal text-primary class is locked by
        // the bs-fix !important rule and would never retint). The 50/50 label
        // on the 92/8 tint holds >= 4.73:1 in every palette (button revision).
        soft: 'bg-primary-soft text-[color:color-mix(in_srgb,var(--primary)_55%,var(--ink))] hover:bg-[color:color-mix(in_srgb,var(--primary-soft)_92%,var(--primary)_8%)] hover:text-[color:color-mix(in_srgb,var(--primary)_45%,var(--ink))]',
        link: 'text-primary transition-colors hover:text-accent',
      },
      size: {
        sm: 'h-8 px-3 text-xs',
        default: 'h-11 px-5',
        lg: 'h-12 px-6 text-base',
        icon: 'size-11',
        'icon-sm': 'size-8 p-0 text-xs',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

function Button({ className, variant, size, ...props }: ButtonProps) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />
}

export { Button, buttonVariants }
