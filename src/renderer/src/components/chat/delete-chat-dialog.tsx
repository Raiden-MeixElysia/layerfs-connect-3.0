import { useRef, useState } from 'react'
import { MessageSquare, Trash2 } from 'lucide-react'
import type { AgentSessionSummary } from '@shared/agent-api'

import { LoadError } from '@/components/projects/states'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Spinner } from '@/components/ui/spinner'
import { chatLive } from '@/host/use-chat-sessions'
import { useI18n } from '@/i18n'

export type DeleteChatTarget = { chat: AgentSessionSummary; returnFocus: HTMLElement }

export function DeleteChatDialog({ target, onClose, onDelete }: {
  target: DeleteChatTarget
  onClose: () => void
  onDelete: (id: string) => Promise<void>
}) {
  const { t } = useI18n()
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [uncertain, setUncertain] = useState(false)
  const inFlight = useRef(false)
  const cancel = useRef<HTMLButtonElement>(null)
  const running = chatLive(target.chat)

  async function remove() {
    if (inFlight.current) return
    inFlight.current = true
    setDeleting(true)
    setError(null)
    setUncertain(false)
    try {
      await onDelete(target.chat.id)
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error(String(cause)))
      setUncertain(Boolean(cause && typeof cause === 'object' && 'status' in cause && (cause as { status?: number }).status === 0))
      inFlight.current = false
      setDeleting(false)
    }
  }

  return (
    <AlertDialog open onOpenChange={(next) => { if (!next && !inFlight.current) onClose() }}>
      <AlertDialogContent
        size="default"
        className="max-h-[calc(100dvh-3rem)] gap-4 overflow-y-auto rounded-2xl sm:max-w-md"
        onOpenAutoFocus={(event) => { event.preventDefault(); cancel.current?.focus() }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const trigger = target.returnFocus
          const next = trigger.isConnected ? trigger : document.querySelector<HTMLElement>('.sidebar-chat-open, .shell-new-chat')
          next?.focus()
        }}
      >
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/[0.08] text-destructive">
            <Trash2 aria-hidden="true" />
          </AlertDialogMedia>
          <AlertDialogTitle className="text-base font-medium">{t('Delete conversation?')}</AlertDialogTitle>
          <AlertDialogDescription className="font-sans text-xs leading-relaxed">
            {t('This conversation will be permanently deleted. Project files and LayerFS history are kept.')}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-xl border bg-muted/30 px-3 py-2.5 text-xs">
          <dt className="text-muted-foreground">{t('Object')}</dt>
          <dd className="flex min-w-0 items-center gap-2 font-medium text-foreground">
            <MessageSquare aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 break-words">{target.chat.title || t('New session')}</span>
          </dd>
          <dt className="text-muted-foreground">{t('Current status')}</dt>
          <dd>
            <Badge variant={running ? 'secondary' : 'outline'}>
              {running ? t('Running — agents will be stopped') : t('Idle')}
            </Badge>
          </dd>
          <dt className="text-muted-foreground">{t('Impact')}</dt>
          <dd className="min-w-0 text-muted-foreground">{t('Removes this conversation transcript only. Workspace files and commits remain.')}</dd>
        </dl>

        {error && <LoadError error={error} what={target.chat.title || t('this conversation')} uncertain={uncertain} className="rounded-xl px-3 py-2.5" />}

        <AlertDialogFooter>
          <AlertDialogCancel
            ref={cancel}
            variant="outline"
            size="sm"
            disabled={deleting}
            onClick={(event) => { if (inFlight.current) event.preventDefault() }}
          >
            {t('Cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            size="sm"
            disabled={deleting}
            onClick={(event) => { event.preventDefault(); void remove() }}
          >
            {deleting ? <Spinner data-icon="inline-start" /> : <Trash2 data-icon="inline-start" />}
            {t(deleting ? 'Deleting…' : running ? 'Stop & delete' : 'Delete conversation')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
