import { useEffect, useRef, useState } from 'react'
import { CircleAlert, FolderClosed, Trash2, TriangleAlert } from 'lucide-react'
import { projectKey, type ProjectSummary, type SandboxInfo } from '@shared/host-api'

import { StoreLine, storeFacts, useStorageView } from '@/components/projects/store-facts'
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
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Spinner } from '@/components/ui/spinner'
import { host, HostError } from '@/host/client'
import { t, useI18n } from '@/i18n'

interface DeleteProjectDialogProps {
  project: ProjectSummary
  onClose: () => void
  /** Deletes the project with this key (`<store>/<project>`). */
  onDelete: (key: string) => Promise<void>
}

export function DeleteProjectDialog({ project, onClose, onDelete }: DeleteProjectDialogProps) {
  useI18n()
  const store = storeFacts(project, useStorageView())
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [uncertain, setUncertain] = useState(false)
  const inFlight = useRef(false)
  const cancel = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<HTMLElement | null>(document.activeElement as HTMLElement | null)
  const [sandboxes, setSandboxes] = useState<SandboxInfo[] | null>(null)
  const [unknown, setUnknown] = useState<string[]>([])
  const readSandboxes = () =>
    host.projectSandboxes(projectKey(project)).then(
      (list) => setSandboxes(list),
      () => setSandboxes([]),
    )
  useEffect(() => {
    void readSandboxes()
  }, [project.key]) // eslint-disable-line react-hooks/exhaustive-deps

  async function remove(close: boolean, force = false) {
    if (inFlight.current) return
    inFlight.current = true
    setDeleting(true)
    setError(null)
    setErrorMessage('')
    setUncertain(false)
    try {
      if (close) {
        const closed = await host.closeSandboxes(projectKey(project), force)
        setUnknown(closed.flatMap((c) => c.unknown ?? []))
      }
      await onDelete(projectKey(project))
      onClose()
    } catch (cause) {
      const code = cause instanceof HostError ? cause.code : ''
      const failure = cause instanceof Error ? cause : new Error(String(cause))
      setError(failure)
      setUncertain(close || (cause instanceof HostError && cause.status === 0))
      setErrorMessage(
        code === 'InUse'
          ? 'A Sandbox of this project is still open. Close its Sandboxes, then delete.'
          : code === 'Unsupported' && store.family === 'postgresql'
            ? 'A project in a PostgreSQL Store cannot be deleted by LayerFS 2.0 yet. Disconnect the Store on Storage to drop it from this home.'
            : failure.message,
      )
      void readSandboxes()
      inFlight.current = false
      setDeleting(false)
    }
  }
  const open = sandboxes ?? []

  return (
    <AlertDialog open onOpenChange={(next) => { if (!next && !inFlight.current) onClose() }}>
      <AlertDialogContent
        size="default"
        className="max-h-[calc(100dvh-3rem)] gap-4 overflow-y-auto rounded-2xl pb-0 sm:max-w-md"
        onOpenAutoFocus={(event) => { event.preventDefault(); cancel.current?.focus() }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const target = returnFocus.current?.isConnected
            ? returnFocus.current
            : document.querySelector<HTMLElement>('[data-slot="sidebar-menu-button"][data-active="true"]')
          target?.focus()
        }}
      >
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/[0.08] text-destructive">
            <Trash2 aria-hidden="true" />
          </AlertDialogMedia>
          <AlertDialogTitle className="text-base font-medium">{t('Delete project?')}</AlertDialogTitle>
          <AlertDialogDescription className="font-sans text-sm leading-relaxed">
            {t('This permanently deletes the project and its history from the Store {store}. This cannot be undone.', { store: store.name })}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-xl bg-muted/30 px-3 py-2.5 text-sm">
          <dt className="text-muted-foreground">{t('Object')}</dt>
          <dd className="flex min-w-0 items-center gap-2">
            <FolderClosed aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="max-w-full shrink-0 truncate font-medium text-foreground" title={project.name}>{project.name}</span>
            <span className="min-w-0 truncate font-mono text-sm text-muted-foreground" title={project.key}>{project.key}</span>
          </dd>
          <dt className="text-muted-foreground">{t('Current status')}</dt>
          <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
            <Badge variant="outline">{t('Store: {state}', { state: store.state ? t(store.state) : t('Unknown') })}</Badge>
            <Badge variant="outline">
              {sandboxes === null
                ? t('Reading Sandboxes…')
                : t('{count} Sandboxes', { count: sandboxes.length })}
            </Badge>
          </dd>
          <dt className="text-muted-foreground">{t('Impact')}</dt>
          <dd className="min-w-0 text-muted-foreground">
            {t('Deletes project records and LayerFS history. Source folder and saved conversations stay.')}
          </dd>
        </dl>

        {store.name && (
          <div className="flex min-w-0 flex-col gap-2">
            <StoreLine facts={store} />
            {store.others.length > 0 && (
              <p className="text-sm leading-relaxed text-muted-foreground">
                {t(store.others.length === 1 ? 'The Store and its 1 other project stay.' : 'The Store and its {count} other projects stay.', { count: store.others.length })}
              </p>
            )}
          </div>
        )}

        {open.length > 0 && (
          <Alert role="status" className="rounded-xl px-3 py-2.5 text-sm">
            <AlertTitle className="font-sans text-sm font-medium">
              {t(open.length === 1 ? 'It has 1 Sandbox, which must close first:' : 'It has {count} Sandboxes, which must close first:', { count: open.length })}
            </AlertTitle>
            <AlertDescription className="font-sans text-sm">
              <ul className="mt-1 flex flex-col gap-1">
                {open.map((s) => (
                  <li key={s.name} className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-sm">{s.name}</span>
                    <span>· {s.machine ?? '?'}</span>
                    <Badge variant="outline">{t(s.state)}</Badge>
                  </li>
                ))}
              </ul>
              {unknown.length > 0 && (
                <p className="mt-1.5 text-destructive">{t('Closed by force; Workspaces of unknown state: {list}', { list: unknown.join(', ') })}</p>
              )}
            </AlertDescription>
          </Alert>
        )}

        {error && (
          <Alert ref={(el) => { if (el) requestAnimationFrame(() => { const c = el.closest<HTMLElement>('[data-slot="alert-dialog-content"]'); if (c) c.scrollTop = c.scrollHeight }) }} variant="destructive" className="rounded-xl px-3 py-2.5 font-sans">
            <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <AlertTitle className="font-sans text-sm font-medium">{t('Could not delete {name}', { name: project.name })}</AlertTitle>
              {(error instanceof HostError && error.code) && (
                <Badge variant="outline" className="font-sans font-normal">
                  {error.code}{error.status > 0 ? ` · ${error.status}` : ''}
                </Badge>
              )}
            </div>
            <AlertDescription className="flex min-w-0 flex-col items-start gap-1.5 font-sans text-sm text-foreground">
              <span className="break-words">{t(errorMessage)}</span>
              {error.message && error.message !== errorMessage && <span className="break-words text-muted-foreground">{error.message}</span>}
              {uncertain && (
                <span className="flex items-start gap-1.5 rounded-lg bg-warning/10 px-2.5 py-2 text-warning">
                  <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                  <span>{t('This operation may already have completed, but its result is unknown. Inspect the current state before retrying.')}</span>
                </span>
              )}
            </AlertDescription>
          </Alert>
        )}

        <AlertDialogFooter className="sticky bottom-0 rounded-b-2xl bg-popover pt-2 pb-5">
          <AlertDialogCancel
            ref={cancel}
            variant="outline"
            size="sm"
            disabled={deleting}
            onClick={(event) => { if (inFlight.current) event.preventDefault() }}
          >
            {t('Cancel')}
          </AlertDialogCancel>
          {open.length > 0 && error && (
            <AlertDialogAction
              variant="outline"
              size="sm"
              disabled={deleting}
              onClick={(event) => { event.preventDefault(); void remove(true, true) }}
              title={t('Closes them even with Workspaces whose state LayerFS cannot learn')}
            >
              {t('Force close and delete')}
            </AlertDialogAction>
          )}
          <AlertDialogAction
            variant="destructive"
            size="sm"
            disabled={deleting || sandboxes === null}
            onClick={(event) => { event.preventDefault(); void remove(open.length > 0) }}
          >
            {deleting ? <Spinner data-icon="inline-start" /> : <Trash2 data-icon="inline-start" />}
            {deleting
              ? t('Deleting…')
              : open.length
                ? t(open.length === 1 ? 'Close 1 Sandbox and delete' : 'Close {count} Sandboxes and delete', { count: open.length })
                : t('Delete project')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
