import { useI18n } from '@/i18n'
import type { LucideIcon } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { cn } from '@/lib/utils'

type NoticeTone = 'info' | 'warning' | 'danger'

const TONE: Record<NoticeTone, string> = {
  info: 'border-primary/25 bg-card text-info',
  warning: 'border-warning/30 bg-warning/[0.05] text-warning',
  danger: 'border-destructive/30 bg-destructive/[0.05] text-destructive',
}

interface NoticeProps {
  tone: NoticeTone
  icon: LucideIcon
  title: string
  children: React.ReactNode
  /** Buttons on the right. */
  actions?: React.ReactNode
}

/** A banner for a state that needs the reader's attention, built on shadcn Alert. */
export function Notice({ tone, icon: Icon, title, children, actions }: NoticeProps) {
  useI18n()
  return (
    <Alert
      variant={tone === 'danger' ? 'destructive' : 'default'}
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-3',
        TONE[tone],
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <AlertTitle className="text-[13px] font-medium text-foreground">{title}</AlertTitle>
          <AlertDescription className="mt-0.5 text-xs leading-normal text-muted-foreground [&_p:not(:last-child)]:mb-1">{children}</AlertDescription>
        </div>
      </div>
      {actions && <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </Alert>
  )
}
