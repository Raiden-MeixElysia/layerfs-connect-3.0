// Workspaces: the Branches checked out in this project's Sandboxes, one line each. A line says
// more only when something needs a look: changes not saved, a merge pending, a mount that is gone.
import { useEffect, useState } from 'react'
import { AlertTriangle, FolderConnection, ForbiddenCircle, HelpCircle, type IconType } from '@/components/icons'
import type { BranchInfo, SandboxInfo, WorkspaceInfo } from '@shared/host-api'

import { ConfirmActionDialog } from '@/components/shared/confirm-action-dialog'
import { FactLink, Line, LineFacts, LineGroup, LineName, Lines } from '@/components/shared/lines'
import { type StatusTone, StatusWord } from '@/components/shared/status-word'
import { Empty, LoadError, Loading, uncertainError } from '@/components/projects/states'
import { Button } from '@/components/ui/button'
import { shortId } from '@/data/format'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { useI18n } from '@/i18n'
import { useKept } from '@/lib/use-kept'

interface StatusEntry {
  data?: Record<string, unknown>
  error?: Error
}

interface WorkspaceRowItem {
  sandbox: SandboxInfo
  ws: WorkspaceInfo
}

export function WorkspacesTab({ project, tick, branches, onOpenCommit }: {
  project: string
  /** Read again when it changes: Sandboxes are asked only when someone wants to know. */
  tick: number
  branches?: BranchInfo[]
  onOpenCommit?: (branch: string | undefined, commitId: string) => void
}) {
  const { t } = useI18n()
  const query = useHostQuery(() => host.projectSandboxes(project), [project, tick], `workspaces:${project}`)
  const [statuses, setStatuses] = useKept<Record<string, StatusEntry>>(`workspaces:${project}:status`, {})
  const [confirm, setConfirm] = useState<{ item: WorkspaceRowItem; mode: 'unmount' | 'discard' } | null>(null)
  const [pending, setPending] = useState(false)
  const [actionError, setActionError] = useState<Error | null>(null)

  const sandboxes = query.data ?? []
  const rows: WorkspaceRowItem[] = sandboxes.flatMap((sandbox) =>
    (sandbox.workspaces ?? []).map((ws) => ({ sandbox, ws })),
  )

  useEffect(() => {
    let cancelled = false
    const all = rows.map((r) => r.ws)
    if (all.length === 0) return
    let index = 0
    const worker = async () => {
      while (index < all.length) {
        const ws = all[index++]
        try {
          const data = await host.workspaceStatus(ws.ws)
          if (!cancelled) setStatuses((prev) => ({ ...prev, [ws.ws]: { data } }))
        } catch (err) {
          if (!cancelled) setStatuses((prev) => ({ ...prev, [ws.ws]: { error: err instanceof Error ? err : new Error(String(err)) } }))
        }
      }
    }
    void Promise.all(Array.from({ length: Math.min(4, all.length) }, worker))
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data])

  const dirtyCountOf = (ws: WorkspaceInfo, status?: StatusEntry): number | null => {
    const direct = ws.dirty
    if (direct && typeof direct.entries === 'number') return direct.entries
    const raw = status?.data?.dirty
    if (raw && typeof raw === 'object' && typeof (raw as { entries?: unknown }).entries === 'number') return (raw as { entries: number }).entries
    if (typeof raw === 'number') return raw
    return null
  }

  const pendingMergeOf = (ws: WorkspaceInfo, status?: StatusEntry): boolean | null => {
    if (typeof ws.pendingMerge === 'boolean') return ws.pendingMerge
    const raw = status?.data?.pending_merge ?? status?.data?.pendingMerge
    return typeof raw === 'boolean' ? raw : null
  }

  const commitOf = (ws: WorkspaceInfo): string | null =>
    ws.root ?? branches?.find((b) => b.name === ws.branch)?.head ?? ws.base ?? null

  const mountOf = (sandbox: SandboxInfo): { label: string; kind: 'mounted' | 'closed' | 'unknown' } => {
    if (sandbox.refusal) return { label: t('Unknown (read refused)'), kind: 'unknown' }
    if (['running', 'ready', 'mounted', 'open'].includes(sandbox.state)) return { label: t('Mounted'), kind: 'mounted' }
    if (['closed', 'stopped', 'gone'].includes(sandbox.state)) return { label: t('Closed'), kind: 'closed' }
    return { label: t(sandbox.state || 'Unknown'), kind: 'unknown' }
  }

  const runAction = async () => {
    if (!confirm || pending) return
    setPending(true)
    setActionError(null)
    try {
      await host.unmountWorkspace(confirm.item.ws.ws, confirm.mode === 'discard')
      setConfirm(null)
      query.reload()
    } catch (err) {
      setActionError(err instanceof Error ? err : new Error(String(err)))
    } finally {
      setPending(false)
    }
  }

  /** What needs a look, in words; nothing for a mounted Workspace with everything saved. */
  const wordsFor = ({ sandbox, ws }: WorkspaceRowItem) => {
    const status = statuses[ws.ws]
    const mount = mountOf(sandbox)
    const dirty = dirtyCountOf(ws, status)
    const words: { tone: StatusTone; icon: IconType; text: string; why?: string }[] = []
    if (mount.kind !== 'mounted') words.push({ tone: 'quiet', icon: mount.kind === 'closed' ? ForbiddenCircle : HelpCircle, text: mount.label })
    if (dirty === null) {
      if (status) words.push({ tone: 'quiet', icon: HelpCircle, text: t('Dirty state unknown'), why: status.error?.message })
    } else if (dirty > 0) words.push({ tone: 'warning', icon: AlertTriangle, text: t('{n} dirty entries', { n: dirty }) })
    if (pendingMergeOf(ws, status)) words.push({ tone: 'warning', icon: AlertTriangle, text: t('Pending Merge') })
    return words
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-8">
      {query.data && query.error && <LoadError error={query.error} what={t('Workspaces')} onRetry={query.reload} title={t('Refresh failed — showing previous Workspace list')} />}
      {!query.data ? (
        query.error ? <LoadError error={query.error} what={t('Project Workspaces')} onRetry={query.reload} /> : <Loading label={t('Reading Sandboxes and Workspaces…')} />
      ) : rows.length === 0 ? (
        <Empty icon={FolderConnection} title={t('No Workspaces mounted')} />
      ) : (
        <Lines>
          <LineGroup label={t('Project Workspaces')}>
            {rows.map((item) => {
              const { sandbox, ws } = item
              const commit = commitOf(ws)
              const pendingMerge = pendingMergeOf(ws, statuses[ws.ws])
              return (
                <Line
                  key={ws.ws}
                  id={ws.ws}
                  columns="grid-cols-[minmax(0,1fr)_minmax(0,14rem)_11rem]"
                  inset="col-span-3"
                  details={
                    <LineFacts
                      facts={[
                        { label: t('Current Commit'), value: commit && (onOpenCommit ? <FactLink mono title={commit} onClick={() => onOpenCommit(ws.branch, commit)}>{shortId(commit)}</FactLink> : <code title={commit}>{shortId(commit)}</code>) },
                        { label: t('Path'), value: ws.path && <code>{ws.path}</code> },
                        { label: 'Sandbox', value: sandbox.name },
                        { label: t('Machine'), value: sandbox.machine },
                        { label: t('Mount status'), value: mountOf(sandbox).label },
                        { label: t('Pending Merge'), value: pendingMerge === null ? t('Unknown') : t(pendingMerge ? 'Pending' : 'None') },
                        { label: t('Last operation'), value: ws.activity || sandbox.op?.name },
                      ]}
                    />
                  }
                >
                  <span className="flex min-w-0 items-center gap-4">
                    <LineName title={ws.ws}>{ws.name || ws.ws}</LineName>
                    {wordsFor(item).map(({ text, why, ...word }) => <StatusWord key={text} title={why} {...word}>{text}</StatusWord>)}
                  </span>
                  <span className="truncate text-sm text-muted-foreground" title={ws.branch}>{ws.branch}</span>
                  <span className="reveal-action relative z-10 flex justify-end gap-1">
                    <Button type="button" variant="ghost" size="sm" onClick={() => { setActionError(null); setConfirm({ item, mode: 'unmount' }) }}>{t('Unmount')}</Button>
                    <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => { setActionError(null); setConfirm({ item, mode: 'discard' }) }}>{t('Discard')}</Button>
                  </span>
                </Line>
              )
            })}
          </LineGroup>
        </Lines>
      )}

      {confirm && (
        <ConfirmActionDialog
          open
          onOpenChange={(next) => { if (!next) { setConfirm(null); setActionError(null) } }}
          destructive={confirm.mode === 'discard'}
          title={confirm.mode === 'discard'
            ? t('Discard changes and unmount {name}?', { name: confirm.item.ws.name || confirm.item.ws.branch })
            : t('Unmount Workspace {name}?', { name: confirm.item.ws.name || confirm.item.ws.branch })}
          description={confirm.mode === 'discard'
            ? t('This permanently discards uncommitted changes in the Workspace and unmounts it. Committed history stays in the Store.')
            : t('This detaches the Workspace from its Sandbox. LayerFS keeps uncommitted changes rather than discarding them.')}
          confirmLabel={t(confirm.mode === 'discard' ? 'Discard & unmount' : 'Unmount')}
          pendingLabel={t(confirm.mode === 'discard' ? 'Discarding…' : 'Unmounting…')}
          pending={pending}
          error={actionError}
          uncertain={uncertainError(actionError)}
          errorTitle={confirm.mode === 'discard' ? t('Could not discard and unmount') : t('Could not unmount Workspace')}
          onConfirm={() => void runAction()}
        />
      )}
    </div>
  )
}
