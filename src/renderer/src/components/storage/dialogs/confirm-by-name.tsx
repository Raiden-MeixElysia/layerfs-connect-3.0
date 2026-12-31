// Every removal (storage-redesign §3.12), and the pull and unlink
// confirmations: a title, what is lost and what stays, and, where data is
// lost, the name typed before the destructive button wakes up.
import { type LucideIcon, Trash2 } from 'lucide-react'
import { useEffect, useId, useState } from 'react'

import { BTN, FormError, message } from '@/components/storage/dialogs/fields'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogMedia, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { t, useI18n } from '@/i18n'

interface ConfirmByNameProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  body: React.ReactNode
  icon?: LucideIcon
  /** The name to type; omit for a one-click confirmation. */
  name?: string
  /** "Type work to pull". */
  prompt?: string
  /** The confirm button's words. */
  action: string
  busyAction?: string
  /** Between the body and the field: a warning, a fact line. */
  children?: React.ReactNode
  /** Sends the request; a rejection shows under the form. `typed` is the name as typed. */
  onConfirm: (typed: string) => Promise<void>
}

export function ConfirmByName({ open, onOpenChange, title, body, icon = Trash2, name, prompt, action, busyAction, children, onConfirm }: ConfirmByNameProps) {
  useI18n()
  const id = useId()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  useEffect(() => {
    if (open) {
      setTyped('')
      setError(undefined)
    }
  }, [open])
  const matches = name === undefined || typed === name
  const invalid = name !== undefined && typed.length > 0 && !matches
  const go = async () => {
    if (!matches || busy) return
    setBusy(true)
    setError(undefined)
    try {
      await onConfirm(typed)
      onOpenChange(false)
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  const Icon = icon
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (busy && !next) return; onOpenChange(next) }}>
      <AlertDialogContent size="default" className="max-h-[calc(100dvh-3rem)] gap-4 overflow-y-auto rounded-2xl sm:max-w-[460px]">
        <AlertDialogHeader className="gap-3">
          <AlertDialogMedia className="bg-destructive/[0.08] text-destructive">
            <Icon aria-hidden="true" />
          </AlertDialogMedia>
          <AlertDialogTitle className="text-base font-medium [overflow-wrap:anywhere]">{title}</AlertDialogTitle>
          <AlertDialogDescription className="font-sans text-xs leading-relaxed text-pretty text-muted-foreground">
            {body}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        {name !== undefined && (
          <div className="flex flex-col gap-1.5 font-sans">
            <label htmlFor={id} className="text-xs font-medium text-foreground">
              {prompt ?? t('Type {name} to confirm', { name })}
            </label>
            <Input
              id={id}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && matches && !busy) { e.preventDefault(); void go() } }}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              aria-invalid={invalid}
              aria-describedby={`${id}-hint`}
              className="rounded-xl text-sm"
              autoFocus
            />
            <p id={`${id}-hint`} className="text-xs text-muted-foreground">
              {invalid ? t('The name does not match yet.') : t('Confirmation is required before this destructive action can run.')}
            </p>
          </div>
        )}
        <FormError error={error} />
        <AlertDialogFooter>
          <AlertDialogCancel variant="outline" size="sm" className={BTN} onClick={(e) => { if (busy) e.preventDefault() }} disabled={busy}>
            {t('Cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            size="sm"
            className={BTN}
            disabled={!matches || busy}
            autoFocus={name === undefined}
            onClick={(e) => { e.preventDefault(); void go() }}
          >
            {busy ? <Spinner data-icon="inline-start" className="motion-reduce:animate-none" /> : <Icon data-icon="inline-start" />}
            {busy ? (busyAction ?? `${action}…`) : action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
