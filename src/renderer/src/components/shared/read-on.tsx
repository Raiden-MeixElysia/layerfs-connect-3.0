// The end of something read a page at a time. While there is more it says so and leads on, or says
// why the next page did not come; once everything was read there is nothing to say. While the Host is
// away the page says so, and nothing can be read on.
import type { ReactNode } from 'react'

import { AlertTriangle } from '@/components/icons'
import { refusalOf } from '@/components/refusal'
import { StatusWord } from '@/components/shared/status-word'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import type { Unfinished } from '@/data/paged'
import { lostHost } from '@/host/client'
import { useStart } from '@/host/start'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

interface ReadOnProps {
  list: Unfinished<unknown>
  onMore: () => void
  /** What the button leads to, when "Read on" does not say enough. */
  label?: string
  /** The same after a page that failed, when there is a better way on than the same page again. */
  again?: string
  /** How much was read so far. */
  children?: ReactNode
  className?: string
}

export function ReadOn({ list: { next, reading, error }, onMore, label, again, children, className }: ReadOnProps) {
  const { t } = useI18n()
  const { away } = useStart()
  if (next === null) return null
  const refusal = error && !(away && lostHost(error)) && refusalOf(error)
  const why = refusal && `${refusal.code}: ${refusal.message}`
  return (
    <div role="status" className={cn('flex min-h-8 min-w-0 items-center gap-2 text-sm text-muted-foreground', className)}>
      {children}
      {why && <StatusWord tone="warning" icon={AlertTriangle} title={why}>{why}</StatusWord>}
      {reading
        ? <span className="flex h-8 items-center gap-2"><Spinner aria-hidden="true" className="motion-reduce:animate-none" />{!children && t('Reading…')}</span>
        : <Button type="button" variant="ghost" size="sm" disabled={away} onClick={onMore}>{error ? again ?? t('Try again') : label ?? t('Read on')}</Button>}
    </div>
  )
}
