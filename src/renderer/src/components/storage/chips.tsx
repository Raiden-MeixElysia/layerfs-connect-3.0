import { useI18n } from '@/i18n'
import type { LucideIcon } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export type Tone = 'neutral' | 'success' | 'info' | 'warning' | 'danger'

// Literal class names, so Tailwind sees them.
const TONE: Record<Tone, string> = {
  neutral: 'bg-muted text-foreground',
  success: 'bg-success/10 text-success border-success/25',
  info: 'bg-info/10 text-info border-info/25',
  warning: 'bg-warning/10 text-warning border-warning/25',
  danger: 'bg-destructive/10 text-destructive border-destructive/25',
}

/** A dot's fill, and its text colour, which a live dot's ring and glow take (`pulse-ring`). */
export const DOT: Record<Tone, string> = {
  neutral: 'bg-idle text-idle',
  success: 'bg-success text-success',
  info: 'bg-primary text-primary',
  warning: 'bg-warning text-warning',
  danger: 'bg-destructive text-destructive',
}

interface ChipProps {
  tone: Tone
  icon?: LucideIcon
  /** A pulsing dot in place of an icon, for live connections. */
  live?: boolean
  /** A dashed ring: a state that is not known now (Storage's "Sync unknown", a last-known state). */
  dashed?: boolean
  /** The icon turns (a check or transfer in flight); it settles under reduced motion. */
  spin?: boolean
  className?: string
  title?: string
  children: React.ReactNode
}

/** A small status label built on shadcn Badge, with an icon or dot plus words (never colour alone). */
export function Chip({ tone, icon: Icon, live, dashed, spin, className, title, children }: ChipProps) {
  useI18n()
  return (
    <Badge
      variant={tone === 'neutral' ? 'secondary' : tone === 'danger' ? 'destructive' : 'outline'}
      title={title}
      className={cn(
        'h-[22px] gap-1.5 px-2.5 text-xs font-medium tracking-normal',
        TONE[tone],
        dashed && 'border border-dashed border-current/45 bg-transparent',
        className,
      )}
    >
      {live && (
        <span aria-hidden="true" className={cn('pulse-ring mx-0.5 size-1.5 rounded-full', DOT[tone])} />
      )}
      {Icon && <Icon aria-hidden="true" className={cn('size-3', spin && 'motion-safe:animate-spin')} strokeWidth={2.5} />}
      {children}
    </Badge>
  )
}

/** A still state dot, with a soft halo of its own colour. */
export function Dot({ tone, label }: { tone: Tone; label: string }) {
  useI18n()
  return (
    <span
      role="img"
      aria-label={label}
      className={cn('size-2 shrink-0 rounded-full shadow-[0_0_0_3px_color-mix(in_oklab,currentColor_14%,transparent)]', DOT[tone])}
    />
  )
}

/** A state dot; while live it glows and sends out a ring (`pulse-ring`), at rest it is still. */
export function StateDot({ tone, live, label, className }: { tone: Tone; live?: boolean; label: string; className?: string }) {
  const { t } = useI18n()
  return (
    <span role="img" aria-label={t(label)} title={t(label)} className={cn('relative flex size-2 shrink-0', className)}>
      <span
        className={cn(
          'size-2 rounded-full transition-colors duration-(--dur-base)',
          DOT[tone],
          live ? 'pulse-ring' : 'shadow-[0_0_0_2.5px_color-mix(in_oklab,currentColor_13%,transparent)]',
        )}
      />
    </span>
  )
}
