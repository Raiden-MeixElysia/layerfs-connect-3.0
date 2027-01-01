// Workspaces: what is mounted for this project right now. That there is nothing is said only once
// every Sandbox said so itself; one that does not say keeps a line of its own.
import { useEffect, useRef, useState } from 'react'

import { FolderConnection } from '@/components/icons'
import { useFlip } from '@/components/motion/flip'
import { MountLine, nameOf, needsLine, SandboxLine } from '@/components/projects/mount-lines'
import { Empty, LoadError, Loading } from '@/components/projects/states'
import { ConfirmActionDialog } from '@/components/shared/confirm-action-dialog'
import { LineGroup, Lines } from '@/components/shared/lines'
import { asError } from '@/data/paged'
import { handleOf } from '@/data/workspaces'
import { uncertainError } from '@/host/client'
import { askAgain, dismiss, isEmpty, type MountRow, openMounts, readMounts, rowsOf, unmount, useMounts } from '@/host/use-mounts'
import { useI18n } from '@/i18n'

interface WorkspacesTabProps {
  project: string
  /** Goes up when the reader asks for what is newest: Sandboxes are asked only when someone wants to know. */
  asks?: number
  onOpenCommit?: (branch: string | undefined, commitId: string) => void
}

/** The mount a question is about, as it was when it was asked. */
interface Ending {
  row: MountRow
  discard: boolean
}

export function WorkspacesTab({ project, asks = 0, onOpenCommit }: WorkspacesTabProps) {
  const { t } = useI18n()
  const mounts = useMounts(project)
  const [ending, setEnding] = useState<Ending | null>(null)
  const list = useRef<HTMLUListElement>(null)
  useFlip(list, { leave: true })

  useEffect(() => { void openMounts(project) }, [project])
  const heard = useRef(asks)
  useEffect(() => {
    if (asks === heard.current) return
    heard.current = asks
    void readMounts(project)
  }, [asks, project])

  const sandboxes = mounts?.sandboxes
  const rows = mounts ? rowsOf(mounts) : []
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-8">
      {sandboxes && mounts.error && <LoadError error={mounts.error} what={t('Workspaces')} onRetry={() => void readMounts(project)} retrying={mounts.listing} title={t('Refresh failed — showing previous Workspace list')} />}
      {!sandboxes ? (
        mounts?.error ? <LoadError error={mounts.error} what={t('Project Workspaces')} onRetry={() => void readMounts(project)} retrying={mounts.listing} /> : <Loading label={t('Reading Sandboxes and Workspaces…')} />
      ) : sandboxes.every(isEmpty) && !rows.length ? (
        <Empty icon={FolderConnection} title={t('No Workspaces mounted')} />
      ) : (
        <Lines>
          <LineGroup label={t('Project Workspaces')} list={list}>
            {rows.map((row) => <MountLine key={row.id} row={row} onEnd={(discard) => setEnding({ row, discard })} onCheck={() => void askAgain(project, row.in.key)} onDismiss={() => dismiss(project, row.id)} onOpenCommit={onOpenCommit} />)}
            {sandboxes.filter(needsLine).map((state) => <SandboxLine key={state.key} state={state} onCheck={() => void askAgain(project, state.key)} />)}
          </LineGroup>
        </Lines>
      )}
      {ending && (
        <EndMount
          key={`${ending.row.id}:${ending.discard}`}
          project={project}
          ending={ending}
          now={rows.find((row) => row.id === ending.row.id)}
          onClose={() => setEnding(null)}
        />
      )}
    </div>
  )
}

interface EndMountProps {
  project: string
  ending: Ending
  /** That very mount as it is now; left out when it is not listed any more. */
  now?: MountRow
  onClose: () => void
}

/** Asks before a mount ends, and ends that one only: when it is gone or was mounted anew meanwhile, nothing is sent. */
function EndMount({ project, ending: { row, discard }, now, onClose }: EndMountProps) {
  const { t } = useI18n()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const { id, ws } = row
  const may = discard ? now?.may.discard : now?.may.unmount
  const end = async () => {
    setPending(true)
    setError(null)
    try {
      await unmount(project, id, discard)
      onClose()
    } catch (reason) {
      setError(asError(reason))
      setPending(false)
    }
  }
  const name = nameOf(ws)
  const which = [handleOf(ws), ws.branch, ws.path].filter(Boolean).join(' · ')
  const unsure = !!error && uncertainError(error)
  // It was unmounted, and only the cleanup after that failed: the question is answered.
  if (now?.unclean && !pending) return <ConfirmActionDialog open over onOpenChange={onClose} title={t('{name} is unmounted', { name })} description={which} error={now.unclean} errorTitle={t('The cleanup after it failed')} />
  return (
    <ConfirmActionDialog
      open
      onOpenChange={(next) => { if (!next) onClose() }}
      destructive={discard}
      title={discard ? t('Discard changes and unmount {name}?', { name }) : t('Unmount Workspace {name}?', { name })}
      description={
        discard ? t('This permanently discards uncommitted changes in the Workspace and unmounts it. Committed history stays in the Store.')
          : (now ?? row).dirty ? t('It has unsaved changes: LayerFS refuses to unmount it until they are saved.')
            : t('Saved versions stay. If anything in it is not saved, LayerFS refuses.')
      }
      confirmLabel={t(discard ? 'Discard & unmount' : 'Unmount')}
      pendingLabel={t(discard ? 'Discarding…' : 'Unmounting…')}
      pending={pending}
      confirmDisabled={!pending && !may}
      error={error}
      uncertain={unsure}
      errorTitle={t(unsure ? 'Unmount not confirmed' : discard ? 'Could not discard and unmount' : 'Could not unmount Workspace')}
      onConfirm={() => void end()}
    >
      <p className="text-sm break-words text-muted-foreground">{which}</p>
      {!may && !unsure && !pending && <p role="status" className="text-sm">{t('What is mounted here has changed since. Close this and look again.')}</p>}
    </ConfirmActionDialog>
  )
}
