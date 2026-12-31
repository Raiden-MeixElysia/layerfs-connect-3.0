import { useEffect, useState } from 'react'
import { CheckCircle2, CircleOff, FolderTree, GitBranch, HelpCircle, PlugZap, RefreshCw, Trash2, Unplug } from 'lucide-react'
import type { BranchInfo, SandboxInfo, WorkspaceInfo } from '@shared/host-api'

import { Refusal } from '@/components/refusal'
import { ConfirmActionDialog } from '@/components/shared/confirm-action-dialog'
import { Empty, LoadError, Loading, uncertainError } from '@/components/projects/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { shortId } from '@/data/format'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { useI18n } from '@/i18n'

interface StatusEntry {
  data?: Record<string, unknown>
  error?: Error
}

interface WorkspaceRowItem {
  sandbox: SandboxInfo
  ws: WorkspaceInfo
}

export function WorkspacesTab({ project, branches, onOpenCommit }: {
  project: string
  branches?: BranchInfo[]
  onOpenCommit?: (branch: string | undefined, commitId: string) => void
}) {
  const { t } = useI18n()
  const query = useHostQuery(() => host.projectSandboxes(project), [project])
  const [statuses, setStatuses] = useState<Record<string, StatusEntry>>({})
  const [tick, setTick] = useState(0)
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
    setStatuses({})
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
  }, [query.data, tick])

  const reloadAll = () => {
    setTick((n) => n + 1)
    query.reload()
  }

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
      reloadAll()
    } catch (err) {
      setActionError(err instanceof Error ? err : new Error(String(err)))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {t('Workspaces mounted in this project’s Sandboxes. Dirty and mount state come from LayerFS live reads; unreadable values show as Unknown.')}
        </p>
        <Button type="button" variant="outline" size="sm" className="rounded-lg" disabled={query.loading} onClick={reloadAll}>
          <RefreshCw data-icon="inline-start" className={query.loading ? 'animate-spin motion-reduce:animate-none' : ''} />
          {t('Refresh')}
        </Button>
      </div>

      {query.data && query.error && (
        <LoadError error={query.error} what={t('Workspaces')} onRetry={query.reload} className="rounded-xl px-3 py-2" title={t('Refresh failed — showing previous Workspace list')} />
      )}
      {query.error && !query.data ? (
        <LoadError error={query.error} what={t('Project Workspaces')} onRetry={query.reload} />
      ) : !query.data ? (
        <Loading label={t('Reading Sandboxes and Workspaces…')} />
      ) : rows.length === 0 ? (
        <Empty icon={FolderTree} title={t('No Workspaces mounted')}>
          {sandboxes.length > 0
            ? t('The project has Sandboxes, but none currently mount a Workspace.')
            : t('Start an Agent session or open a Sandbox on this project to mount a Workspace.')}
        </Empty>
      ) : (
        <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
          <Table className="min-w-[72rem] text-xs" aria-label={t('Project Workspaces')}>
            <TableHeader>
              <TableRow>
                <TableHead>{t('Workspace')}</TableHead>
                <TableHead>{t('Project')}</TableHead>
                <TableHead>{t('Branch')}</TableHead>
                <TableHead>{t('Machine')}</TableHead>
                <TableHead>{t('Path')}</TableHead>
                <TableHead>{t('Mount status')}</TableHead>
                <TableHead>{t('Dirty status')}</TableHead>
                <TableHead>{t('Current Commit')}</TableHead>
                <TableHead>{t('Pending Merge')}</TableHead>
                <TableHead>{t('Last operation')}</TableHead>
                <TableHead className="text-right">{t('Actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ sandbox, ws }) => {
                const status = statuses[ws.ws]
                const mount = mountOf(sandbox)
                const dirty = dirtyCountOf(ws, status)
                const pendingMerge = pendingMergeOf(ws, status)
                const commit = commitOf(ws)
                const MountIcon = mount.kind === 'mounted' ? PlugZap : mount.kind === 'closed' ? CircleOff : HelpCircle
                return (
                  <TableRow key={ws.ws} className="align-top text-xs">
                    <TableCell className="max-w-40 py-2.5">
                      <span className="block truncate font-medium" title={ws.name || ws.ws}>{ws.name || ws.ws}</span>
                      <span className="block font-mono text-[10.5px] text-muted-foreground" title={sandbox.name}>{sandbox.name}</span>
                    </TableCell>
                    <TableCell className="max-w-28 truncate py-2.5" title={project}>{project.split('/').pop()}</TableCell>
                    <TableCell className="max-w-32 truncate py-2.5 font-mono text-xs" title={ws.branch}>
                      <span className="inline-flex items-center gap-1"><GitBranch aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />{ws.branch || '—'}</span>
                    </TableCell>
                    <TableCell className="py-2.5 font-sans">{sandbox.machine ?? '—'}</TableCell>
                    <TableCell className="max-w-48 truncate py-2.5 font-mono text-[11px]" title={ws.path}>{ws.path || '—'}</TableCell>
                    <TableCell className="py-2.5">
                      <Badge variant="outline" className="font-normal">
                        <MountIcon aria-hidden="true" />
                        {mount.label}
                      </Badge>
                    </TableCell>
                    <TableCell className="py-2.5">
                      {dirty === null ? (
                        <Badge variant="outline" className="font-normal text-muted-foreground"><HelpCircle aria-hidden="true" />{t('Unknown')}</Badge>
                      ) : dirty > 0 ? (
                        <Badge variant="outline" className="border-warning/35 bg-warning/[0.06] font-normal text-warning">{t('{n} dirty entries', { n: dirty })}</Badge>
                      ) : (
                        <Badge variant="outline" className="font-normal text-success"><CheckCircle2 aria-hidden="true" />{t('Clean')}</Badge>
                      )}
                      {status?.error && <span className="mt-1 block font-sans text-[10.5px] text-muted-foreground" title={status.error.message}>{t('Live status unavailable')}</span>}
                    </TableCell>
                    <TableCell className="py-2.5">
                      {commit ? (
                        <Button type="button" variant="ghost" size="sm" className="h-6 px-1 font-mono text-xs" disabled={!onOpenCommit} onClick={() => onOpenCommit?.(ws.branch, commit)} title={commit}>
                          {shortId(commit)}
                        </Button>
                      ) : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="py-2.5">
                      {pendingMerge === null ? (
                        <Badge variant="outline" className="font-normal text-muted-foreground"><HelpCircle aria-hidden="true" />{t('Unknown')}</Badge>
                      ) : pendingMerge ? (
                        <Badge variant="outline" className="border-warning/35 bg-warning/[0.06] font-normal text-warning">{t('Pending')}</Badge>
                      ) : (
                        <span className="font-sans text-muted-foreground">{t('None')}</span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-36 py-2.5 font-sans text-xs">
                      <span className="block truncate" title={ws.activity || sandbox.op?.name || undefined}>{ws.activity || sandbox.op?.name || '—'}</span>
                    </TableCell>
                    <TableCell className="py-2 text-right whitespace-nowrap">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 rounded-lg px-2 text-xs"
                          onClick={() => { setActionError(null); setConfirm({ item: { sandbox, ws }, mode: 'unmount' }) }}
                        >
                          <Unplug data-icon="inline-start" />{t('Unmount')}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 rounded-lg px-2 text-xs text-destructive hover:text-destructive"
                          onClick={() => { setActionError(null); setConfirm({ item: { sandbox, ws }, mode: 'discard' }) }}
                        >
                          <Trash2 data-icon="inline-start" />{t('Discard')}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {confirm && (
        <ConfirmActionDialog
          open={Boolean(confirm)}
          onOpenChange={(next) => { if (!pending || next) { setConfirm(next ? confirm : null); if (!next) setActionError(null) } }}
          icon={confirm.mode === 'discard' ? Trash2 : Unplug}
          destructive={confirm.mode === 'discard'}
          title={confirm.mode === 'discard'
            ? t('Discard changes and unmount {name}?', { name: confirm.item.ws.name || confirm.item.ws.branch })
            : t('Unmount Workspace {name}?', { name: confirm.item.ws.name || confirm.item.ws.branch })}
          description={confirm.mode === 'discard'
            ? t('This permanently discards uncommitted changes in the Workspace and unmounts it. Committed history stays in the Store.')
            : t('This detaches the Workspace from its Sandbox. LayerFS keeps uncommitted changes rather than discarding them.')}
          subject={`${confirm.item.ws.name || confirm.item.ws.branch} · ${confirm.item.ws.path}`}
          statusText={(() => {
            const d = dirtyCountOf(confirm.item.ws, statuses[confirm.item.ws.ws])
            return `${mountOf(confirm.item.sandbox).label} · ${d === null ? t('Dirty state unknown') : d === 0 ? t('Clean') : t('{n} uncommitted entries', { n: d })}`
          })()}
          impact={confirm.mode === 'discard'
            ? t('Affects Branch {branch} Workspace files in Sandbox {sandbox} on {machine}. Uncommitted edits cannot be recovered.', { branch: confirm.item.ws.branch, sandbox: confirm.item.sandbox.name, machine: confirm.item.sandbox.machine ?? '?' })
            : t('Affects Workspace mount in Sandbox {sandbox}. Chats using this Workspace may need to reopen it.', { sandbox: confirm.item.sandbox.name })}
          confirmLabel={confirm.mode === 'discard' ? 'Discard & unmount' : 'Unmount'}
          pendingLabel={confirm.mode === 'discard' ? 'Discarding…' : 'Unmounting…'}
          pending={pending}
          error={actionError}
          uncertain={uncertainError(actionError)}
          errorTitle={confirm.mode === 'discard' ? t('Could not discard and unmount') : t('Could not unmount Workspace')}
          onConfirm={() => void runAction()}
        >
          {actionError && <Refusal error={actionError} compact />}
        </ConfirmActionDialog>
      )}
    </div>
  )
}
