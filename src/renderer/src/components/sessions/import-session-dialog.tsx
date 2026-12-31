import { Download, FolderInput } from 'lucide-react'
import { useState } from 'react'

import { LoadError } from '@/components/projects/states'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { useI18n } from '@/i18n'

interface Props {
  project: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported: (sessionId: string) => void
}

export function ImportSessionDialog({ project, open, onOpenChange, onImported }: Props) {
  const { t } = useI18n()
  const query = useHostQuery(() => (open ? host.portableSessions(project) : Promise.resolve([])), [project, open])
  const [busyId, setBusyId] = useState<string | null>(null)
  const [importError, setImportError] = useState<Error | null>(null)

  const importOne = async (sessionId: string) => {
    setBusyId(sessionId)
    setImportError(null)
    try {
      const result = await host.importSession({ project, sessionId })
      onImported(result.session.id)
    } catch (reason) {
      setImportError(reason instanceof Error ? reason : new Error(String(reason)))
      query.reload()
    } finally {
      setBusyId(null)
    }
  }

  const items = query.data ?? []
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderInput aria-hidden="true" className="size-4 text-muted-foreground" />
            {t('Import session')}
          </DialogTitle>
          <DialogDescription className="font-sans text-xs">
            {t('Import a saved session branch from this project’s LayerFS session store to inspect its turns, tool calls and Commit attribution.')}
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[24rem] min-w-0 flex-col gap-2 overflow-y-auto">
          {importError && (
            <Alert variant="destructive" className="rounded-xl font-sans">
              <AlertDescription className="font-sans text-xs break-words">{importError.message}</AlertDescription>
            </Alert>
          )}
          {query.loading && !query.data ? (
            <div role="status" className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
              <Spinner aria-hidden="true" className="motion-reduce:animate-none" />
              <span>{t('Loading…')}</span>
            </div>
          ) : query.error && !query.data ? (
            <LoadError error={query.error} what={t('Sessions')} onRetry={query.reload} />
          ) : items.length === 0 ? (
            <p className="py-4 text-center font-sans text-xs text-muted-foreground">{t('No saved session branches found in this project')}</p>
          ) : (
            items.map((item) => {
              const title = item.manifest?.title || item.session_id
              return (
                <div key={item.session_id} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-foreground" title={title}>{title}</p>
                    <p className="truncate font-mono text-[11px] text-muted-foreground" title={`${item.session_id} · ${item.branch}`}>
                      {item.session_id} · {item.branch}
                    </p>
                    {!item.valid && item.problem && (
                      <p className="mt-1 font-sans text-[11px] text-destructive">{item.problem}</p>
                    )}
                  </div>
                  {item.local ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge variant="secondary" className="font-normal">{t('On this host')}</Badge>
                      <Button type="button" variant="outline" size="sm" onClick={() => onImported(item.session_id)}>
                        {t('Open')}
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!item.valid || busyId !== null}
                      onClick={() => void importOne(item.session_id)}
                    >
                      {busyId === item.session_id
                        ? <Spinner data-icon="inline-start" className="motion-reduce:animate-none" />
                        : <Download data-icon="inline-start" />}
                      {t('Import')}
                    </Button>
                  )}
                </div>
              )
            })
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('Close')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
