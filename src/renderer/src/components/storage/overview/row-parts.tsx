// Pieces the board and the detail pages share: the section card and the `…`
// menu button.
import { Ellipsis } from 'lucide-react'
import { type CSSProperties, forwardRef } from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** One clean rounded surface for a band, a section or a detail card. */
export const CARD = 'min-w-0 rounded-2xl bg-card ring-1 ring-foreground/10 reveal'

/** A band or section card with its place in the entrance stagger. */
export function Card({ index = 0, className, children, ...rest }: React.ComponentProps<'section'> & { index?: number }) {
  return (
    <section className={cn(CARD, className)} style={{ '--i': index } as CSSProperties} {...rest}>
      {children}
    </section>
  )
}

/** The `…` button that opens a row's menu. */
export const MoreButton = forwardRef<HTMLButtonElement, React.ComponentProps<typeof Button> & { label: string }>(function MoreButton({ label, className, ...props }, ref) {
  return (
    <Button ref={ref} size="icon-sm" variant="ghost" aria-label={label} className={cn('rounded-xl text-muted-foreground', className)} {...props}>
      <Ellipsis />
    </Button>
  )
})
