import { useRef, type ReactNode } from 'react'
import { TriangleAlert, type LucideIcon } from 'lucide-react'

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogMedia, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Spinner } from '@/components/ui/spinner'
import { LoadError, uncertainError } from '@/components/projects/states'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

export interface ConfirmActionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  subject: string
  impact: string
  statusText: string
  confirmLabel: string
  pendingLabel?: string
  destructive?: boolean
  icon?: LucideIcon
  pending?: boolean
  confirmDisabled?: boolean
  error?: Error | null
  uncertain?: boolean
  errorTitle?: string
  onConfirm: () => void
  children?: ReactNode
  className?: string
}

export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  subject,
  impact,
  statusText,
  confirmLabel,
  pendingLabel,
  destructive = true,
  icon: Icon = TriangleAlert,
  pending = false,
  confirmDisabled = false,
  error,
  uncertain = false,
  errorTitle,
  onConfirm,
  children,
  className,
}: ConfirmActionDialogProps) {
  const { t } = useI18n()
  const networkUncertain = uncertain || uncertainError(error)
  const returnFocusRef = useRef<HTMLElement | null>(document.activeElement as HTMLElement | null)
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!pending || next) onOpenChange(next) }}>
      <AlertDialogContent
        size="default"
        className={cn('max-h-[calc(100dvh-3rem)] gap-4 overflow-y-auto rounded-2xl pb-0 sm:max-w-md', className)}
        onCloseAutoFocus={(event) => {
          if (returnFocusRef.current?.isConnected) {
            event.preventDefault()
            returnFocusRef.current.focus()
          }
        }}
      >
        <AlertDialogHeader>
          <AlertDialogMedia className={cn('bg-muted text-foreground', destructive && 'bg-destructive/[0.08] text-destructive')}>
            <Icon aria-hidden="true" />
          </AlertDialogMedia>
          <AlertDialogTitle className="text-base font-medium">{title}</AlertDialogTitle>
          <AlertDialogDescription className="font-sans text-sm leading-relaxed text-muted-foreground">
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-xl bg-muted/30 px-3 py-2.5 text-sm">
          <dt className="text-muted-foreground">{t('Object')}</dt>
          <dd className="min-w-0 break-words font-medium text-foreground">{subject}</dd>
          <dt className="text-muted-foreground">{t('Current status')}</dt>
          <dd className="min-w-0 break-words text-foreground">{statusText}</dd>
          <dt className="text-muted-foreground">{t('Impact')}</dt>
          <dd className="min-w-0 break-words text-muted-foreground">{impact}</dd>
        </dl>
        {children}
        {error && (
          <LoadError
            error={error}
            what={subject}
            uncertain={networkUncertain} mutation
            title={errorTitle}
            className="rounded-xl px-3 py-2.5"
          />
        )}
        <AlertDialogFooter className="sticky bottom-0 rounded-b-2xl bg-popover pt-1 pb-5">
          <AlertDialogCancel variant="outline" size="sm" disabled={pending}>{t('Cancel')}</AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? 'destructive' : 'default'}
            size="sm"
            disabled={pending || confirmDisabled}
            onClick={(event) => {
              event.preventDefault()
              if (!pending && !confirmDisabled) onConfirm()
            }}
          >
            {pending ? <Spinner data-icon="inline-start" className="motion-reduce:animate-none" /> : null}
            {pending && pendingLabel ? t(pendingLabel) : t(confirmLabel)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
