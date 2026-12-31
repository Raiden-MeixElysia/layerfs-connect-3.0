import { useMemo, useState } from 'react'
import {
  Bot,
  CheckCircle2,
  CircleAlert,
  Database,
  ExternalLink,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  MessageSquare,
  RotateCw,
  Save,
  ShieldQuestion,
  TriangleAlert,
  Workflow,
} from 'lucide-react'
import type { AgentSessionDetail } from '@shared/agent-api'
import type { JournalPage, JournalRow, VersionLinksResult } from '@shared/connect-data'
import type { TracePage } from '@shared/host-api'

import { PageHeader } from '@/components/motion/page-header'
import { AsyncBanner, Empty, LoadError, Loading, uncertainError } from '@/components/projects/states'
import { AttributionBadge, AttributionLegendButton, attributionLook } from '@/components/shared/attribution-badge'
import { linkAttribution, journalAttribution, shortRef } from '@/components/shared/attribution-utils'
import { CommitDiffSection } from '@/components/shared/commit-diff-view'
import { useHostBridgeState } from '@/components/shared/host-status-badge'
import { OutcomeBadge } from '@/components/shared/outcome-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Spinner } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ago, shortId, when } from '@/data/format'
import { agentHost } from '@/host/agent-client'
import { host, type SessionPersistence } from '@/host/client'
import { useHostQuery, usePoll } from '@/host/use-host'
import { t, useI18n } from '@/i18n'
import { sessionMetrics } from '@/components/sessions/session-metrics'

type LinkLookup = Map<string, { ok: true; value: VersionLinksResult } | { ok: false; error: Error }>

interface SessionCommitRow {
  id: string
  branch: string | null
  project: string | null
  workspace: string | null
  at: number | null
  methods: string[]
  outcome: string | null
  errorCode: string | null
  paths: string[]
  headOnly: boolean
  journalRow?: JournalRow
}

type Relation = 'created' | 'referenced' | 'reported' | 'workspace-head'

function messageOf(value: unknown): string | null {
  if (!value) return null
  if (typeof value === 'string') return value
  if (typeof value === 'object' && 'message' in value && typeof (value as { message?: unknown }).message === 'string') {
    return (value as { message: string }).message
  }
  try { return JSON.stringify(value) } catch { return String(value) }
}

function reasonError(reason: unknown): Error {
  return reason instanceof Error ? reason : new Error(String(reason))
}

function outcomeOfTrace(status: string, outcome?: string | null): string {
  if (outcome) return outcome === 'ok' || outcome === 'succeeded' ? 'success' : outcome
  if (status === 'ok') return 'success'
  if (status === 'running' || status === 'starting') return 'running'
  if (status === 'failed') return 'failed'
  return 'unknown'
}

function isFullCommitId(id: string): boolean {
  return /^[0-9a-f]{40,66}$/i.test(id)
}

export function SessionPage({ sessionId, onBack, onOpenChat, onOpenProject, onOpenCommit }: {
  sessionId: string
  onBack?: () => void
  onOpenChat: (id: string) => void
  onOpenProject?: (project: string) => void
  onOpenCommit: (project: string, branch: string | undefined, commitId: string) => void
}) {
  const { t } = useI18n()
  const bridge = useHostBridgeState()
  const [busyAction, setBusyAction] = useState<'save' | 'reconcile' | null>(null)
  const [actionError, setActionError] = useState<{ action: 'save' | 'reconcile'; error: Error; uncertain: boolean } | null>(null)
  const [selectedCommitId, setSelectedCommitId] = useState<string | null>(null)
  const [commitSheetOpen, setCommitSheetOpen] = useState(false)

  const query = useHostQuery(async () => {
    const settled = await Promise.allSettled([
      agentHost.session(sessionId),
      agentHost.trace(sessionId, { limit: 300 }),
      host.journal({ session: sessionId, limit: 500 }),
      host.sessionPersistence(sessionId),
    ] as const)
    return { id: sessionId, settled }
  }, [sessionId])

  const session = query.data?.id === sessionId && query.data.settled[0].status === 'fulfilled' ? query.data.settled[0].value : undefined
  usePoll(query.reload, 5000, session?.state === 'running')

  if (query.data?.id === sessionId && query.data.settled[0].status === 'rejected') {
    const error = reasonError(query.data.settled[0].reason)
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <PageHeader sticky motion={false} size="md" width="max-w-3xl" title={t('Session')} />
          <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-3 px-6 py-4 @min-[56rem]/workspace:px-8">
            <LoadError error={error} what={t('Session')} onRetry={query.reload} />
            {onBack && (
              <Button variant="outline" size="sm" className="w-fit rounded-lg" onClick={onBack}>
                {t('Back')}
              </Button>
            )}
          </div>
        </div>
      </div>
    )
  }
  if (!session) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <PageHeader sticky motion={false} size="md" width="max-w-3xl" title={t('Session')} />
          <div className="mx-auto w-full min-w-0 max-w-3xl px-6 py-4 @min-[56rem]/workspace:px-8">
            <Loading label={t('Reading Session…')} />
          </div>
        </div>
      </div>
    )
  }

  const traceResult = query.data?.id === sessionId ? query.data.settled[1] : undefined
  const journalResult = query.data?.id === sessionId ? query.data.settled[2] : undefined
  const persistenceResult = query.data?.id === sessionId ? query.data.settled[3] : undefined
  const trace: TracePage | undefined = traceResult?.status === 'fulfilled' ? traceResult.value : undefined
  const journal: JournalPage | undefined = journalResult?.status === 'fulfilled' ? journalResult.value : undefined
  const persistence: SessionPersistence | undefined = persistenceResult?.status === 'fulfilled' ? persistenceResult.value : undefined

  const partialErrors: string[] = []
  if (traceResult?.status === 'rejected') partialErrors.push(`${t('Trace')}: ${reasonError(traceResult.reason).message}`)
  if (journalResult?.status === 'rejected') partialErrors.push(`${t('Operation journal')}: ${reasonError(journalResult.reason).message}`)
  if (persistenceResult?.status === 'rejected') partialErrors.push(`${t('Persistence')}: ${reasonError(persistenceResult.reason).message}`)
  if (journal && journal.errors.length > 0) partialErrors.push(t('{n} journal sources could not be read', { n: journal.errors.length }))

  return (
    <SessionBody
      session={session}
      trace={trace}
      journal={journal}
      persistence={persistence}
      journalError={journalResult?.status === 'rejected' ? reasonError(journalResult.reason) : undefined}
      persistenceError={persistenceResult?.status === 'rejected' ? reasonError(persistenceResult.reason) : undefined}
      partialErrors={partialErrors}
      loading={query.loading}
      reconnecting={bridge.state === 'reconnecting'}
      stale={query.error}
      busyAction={busyAction}
      actionError={actionError}
      selectedCommitId={selectedCommitId}
      commitSheetOpen={commitSheetOpen}
      onCloseCommitSheet={() => setCommitSheetOpen(false)}
      onReload={() => { setActionError(null); query.reload() }}
      onOpenChat={() => onOpenChat(session.id)}
      onOpenProject={onOpenProject}
      onOpenCommit={onOpenCommit}
      onOpenCommitDetails={(id) => { setSelectedCommitId(id); setCommitSheetOpen(true) }}
      onPersistenceAction={async (action) => {
        setBusyAction(action)
        setActionError(null)
        try {
          await host.sessionPersistenceAction(session.id, action)
          query.reload()
        } catch (reason) {
          setActionError({ action, error: reasonError(reason), uncertain: uncertainError(reason) })
          query.reload()
        } finally {
          setBusyAction(null)
        }
      }}
    />
  )
}

function SessionBody({ session, trace, journal, persistence, journalError, persistenceError, partialErrors, loading, reconnecting, stale, busyAction, actionError, selectedCommitId, commitSheetOpen, onCloseCommitSheet, onReload, onOpenChat, onOpenProject, onOpenCommit, onOpenCommitDetails, onPersistenceAction }: {
  session: AgentSessionDetail
  trace?: TracePage
  journal?: JournalPage
  persistence?: SessionPersistence
  journalError?: Error
  persistenceError?: Error
  partialErrors: string[]
  loading: boolean
  reconnecting: boolean
  stale?: Error
  busyAction: 'save' | 'reconcile' | null
  actionError: { action: 'save' | 'reconcile'; error: Error; uncertain: boolean } | null
  selectedCommitId: string | null
  commitSheetOpen: boolean
  onCloseCommitSheet: () => void
  onReload: () => void
  onOpenChat: () => void
  onOpenProject?: (project: string) => void
  onOpenCommit: (project: string, branch: string | undefined, commitId: string) => void
  onOpenCommitDetails: (id: string) => void
  onPersistenceAction: (action: 'save' | 'reconcile') => void
}) {
  const { t } = useI18n()
  const records = trace?.records ?? []
  const { turns, toolCalls, turnsSource, toolCallsSource } = sessionMetrics(session, trace)
  const lastTimedTrace = [...records].reverse().find((row) => row.start !== null)
  const traceEnd = lastTimedTrace?.start !== null && lastTimedTrace?.start !== undefined
    ? lastTimedTrace.start + (lastTimedTrace.ms ?? 0)
    : null
  const rootAgent = trace?.agents.find((agent) => agent.parent === null)?.name ?? trace?.agent ?? 'root'
  const branch = session.workspace?.branch ?? null
  const project = session.project ?? session.scenario?.project ?? null

  const baseCommits = useMemo(() => {
    const byId = new Map<string, SessionCommitRow>()
    for (const row of journal?.items ?? []) {
      if (!row.commitId) continue
      const existing = byId.get(row.commitId)
      if (existing) {
        if (!existing.methods.includes(row.operation)) existing.methods.push(row.operation)
        existing.at = Math.max(existing.at ?? 0, row.timestamp ?? 0) || existing.at
        existing.branch ??= row.branch
        existing.project ??= row.projectKey || row.project || null
        existing.paths = [...new Set([...existing.paths, ...row.changedFiles])]
        continue
      }
      byId.set(row.commitId, {
        id: row.commitId,
        branch: row.branch,
        project: row.projectKey || row.project || null,
        workspace: row.workspace,
        at: row.timestamp ?? row.startedAt,
        methods: [row.operation],
        outcome: row.outcome,
        errorCode: row.errorCode,
        paths: [...row.changedFiles],
        headOnly: false,
        journalRow: row,
      })
    }
    for (const record of records) {
      for (const write of record.writes ?? []) {
        if (!write.commit) continue
        const existing = byId.get(write.commit)
        if (existing) {
          if (!existing.methods.includes(write.method)) existing.methods.push(write.method)
          if (!existing.branch && write.branch) existing.branch = write.branch
          continue
        }
        byId.set(write.commit, {
          id: write.commit,
          branch: write.branch ?? branch,
          project,
          workspace: write.workspace ?? session.workspace?.path ?? null,
          at: write.start ?? record.start,
          methods: [write.method],
          outcome: outcomeOfTrace(write.status, write.outcome),
          errorCode: null,
          paths: write.path ? [write.path] : [],
          headOnly: false,
        })
      }
    }
    const head = session.workspace?.head
    if (head && !byId.has(head)) {
      byId.set(head, {
        id: head,
        branch,
        project,
        workspace: session.workspace?.path ?? null,
        at: session.workspace?.lastSaved ?? null,
        methods: [],
        outcome: null,
        errorCode: null,
        paths: [],
        headOnly: true,
      })
    }
    return [...byId.values()].sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
  }, [journal, records, branch, project, session.workspace?.head, session.workspace?.lastSaved, session.workspace?.path])

  const linkIds = useMemo(() => [...new Set(baseCommits.map((row) => row.id).filter(isFullCommitId))].sort().slice(0, 40), [baseCommits])
  const linksSig = JSON.stringify([project, linkIds])
  const linksQuery = useHostQuery(async () => {
    if (!project || !project.includes('/') || linkIds.length === 0) return { sig: linksSig, lookup: new Map() as LinkLookup }
    const lookup: LinkLookup = new Map()
    for (let offset = 0; offset < linkIds.length; offset += 4) {
      const chunk = linkIds.slice(offset, offset + 4)
      const settled = await Promise.allSettled(chunk.map((id) => host.versionLinks(project, id)))
      settled.forEach((result, index) => {
        lookup.set(chunk[index], result.status === 'fulfilled' ? { ok: true, value: result.value } : { ok: false, error: reasonError(result.reason) })
      })
    }
    return { sig: linksSig, lookup }
  }, [project, linksSig])
  const lookup = linksQuery.data?.sig === linksSig ? linksQuery.data.lookup : undefined
  const linkFailures = lookup ? [...lookup.values()].filter((entry) => !entry.ok).length : 0

  const enriched = useMemo(() => baseCommits.map((row) => decorateCommit(row, session.id, lookup)), [baseCommits, session.id, lookup])
  const selectedCommit = selectedCommitId ? enriched.find((row) => row.id === selectedCommitId) ?? null : null

  const stateBadge = session.state === 'running' ? (
    <Badge variant="outline" className="border-info/30 bg-info/[0.06] font-medium text-info"><Spinner aria-hidden="true" className="motion-reduce:animate-none" />{t('Running')}</Badge>
  ) : session.state === 'error' ? (
    <Badge variant="outline" className="border-destructive/30 bg-destructive/[0.06] font-medium text-destructive"><CircleAlert aria-hidden="true" />{t('Error')}</Badge>
  ) : (
    <Badge variant="outline" className="font-medium text-muted-foreground"><MessageSquare aria-hidden="true" />{t('Idle')}</Badge>
  )

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <PageHeader
          sticky
          motion={false}
          size="md"
          width="max-w-6xl"
          title={session.title || t('Untitled session')}
          badges={stateBadge}
          description={
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 font-sans text-xs text-muted-foreground">
              <span className="font-mono text-xs" title={session.id}>{shortRef(session.id, 18)}</span>
              {project && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  disabled={!onOpenProject}
                  onClick={() => onOpenProject?.(project)}
                  className="h-auto px-0 py-0 font-mono text-xs"
                >
                  {project}
                </Button>
              )}
              <span className="inline-flex items-center gap-1">
                <GitBranch className="size-3.5" aria-hidden="true" />
                <span className="font-mono text-xs text-foreground">{branch ?? t('No Branch')}</span>
              </span>
              <span>{t('Last activity')} · {ago(session.updated)}</span>
            </div>
          }
          actions={
            <>
              <Button size="sm" className="rounded-lg" onClick={onOpenChat}>
                <MessageSquare data-icon="inline-start" />{t('Open in chat')}
              </Button>
              {project && onOpenProject && (
                <Button size="sm" variant="outline" className="rounded-lg" onClick={() => onOpenProject(project)}>
                  <FolderGit2 data-icon="inline-start" />{t('Open project')}
                </Button>
              )}
              <AttributionLegendButton />
              <Button variant="outline" size="icon-sm" aria-label={t('Refresh session')} title={t('Refresh')} disabled={loading} onClick={onReload}>
                <RotateCw className={loading ? 'animate-spin motion-reduce:animate-none' : ''} />
              </Button>
            </>
          }
        />

        <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-4 px-6 pt-2 pb-10 @min-[56rem]/workspace:px-8">
          {reconnecting && <AsyncBanner kind="reconnecting" />}
          {stale && <AsyncBanner kind="stale" detail={stale.message} />}
          {partialErrors.length > 0 && <AsyncBanner kind="partial" detail={partialErrors.slice(0, 2).join(' · ')} />}
          {linksQuery.error && <AsyncBanner kind="partial" detail={linksQuery.error.message} />}
          {linkFailures > 0 && (
            <AsyncBanner kind="partial" detail={t('{n} Commit version-link lookups failed; attribution falls back to session journal/trace evidence.', { n: linkFailures })} />
          )}
          {actionError && (
            <LoadError
              error={actionError.error}
              what={t('Session persistence')}
              title={actionError.uncertain ? t('Persistence result is unknown') : t('Persistence action failed')}
              uncertain={actionError.uncertain}
              onRetry={() => onPersistenceAction(actionError.action)}
            />
          )}
          {actionError?.uncertain && <AsyncBanner kind="unknown" />}

          <Card size="sm" className="gap-3 py-3 ring-foreground/10">
            <CardHeader className="px-4 pb-0">
              <CardTitle className="text-base font-medium">{t('Session summary')}</CardTitle>
              <CardDescription className="text-xs">{t('Identity, timing, execution counts, and Workspace context.')}</CardDescription>
            </CardHeader>
            <CardContent className="px-4">
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
                <SummaryFact label={t('Agent')}>
                  <span className="text-xs font-medium">{session.provider ?? t('Unknown')}</span>
                  <span className="block font-mono text-xs text-muted-foreground">{session.modelId ?? t('Unknown')}</span>
                  <span className="block text-[11px] text-muted-foreground">{t('Root agent')}: <span className="font-mono">{rootAgent}</span></span>
                </SummaryFact>
                <SummaryFact label={t('Started')}>
                  <span className="font-sans text-xs tabular-nums">{when(session.created)}</span>
                  <span className="block text-[11px] text-muted-foreground">{ago(session.created)}</span>
                </SummaryFact>
                <SummaryFact label={t('Ended')}>
                  {session.state === 'running' ? (
                    <Badge variant="outline" className="border-info/30 font-normal text-info"><Spinner aria-hidden="true" className="motion-reduce:animate-none" />{t('Running (not ended)')}</Badge>
                  ) : traceEnd !== null ? (
                    <>
                      <span className="font-sans text-xs tabular-nums">{when(traceEnd)}</span>
                      <span className="block text-[11px] text-muted-foreground">{t('End of last recorded trace')}</span>
                    </>
                  ) : (
                    <>
                      <span className="font-sans text-xs tabular-nums">{when(session.updated)}</span>
                      <span className="block text-[11px] text-muted-foreground">{t('Last activity (trace unavailable)')}</span>
                    </>
                  )}
                </SummaryFact>
                <SummaryFact label={t('Recent activity')}>
                  <span className="font-sans text-xs">{ago(session.updated)}</span>
                  <span className="block font-sans text-[11px] text-muted-foreground" title={when(session.updated)}>{when(session.updated)}</span>
                  <span className="block text-[11px] text-muted-foreground">{t('Phase')}: <span className="font-mono">{session.execution?.phase ?? 'idle'}</span></span>
                </SummaryFact>
                <SummaryFact label={t('Turns')}>
                  <span className="font-sans text-base font-medium tabular-nums">{turns}</span>
                  <span className="block font-sans text-[11px] text-muted-foreground">
                    {turnsSource === 'trace' ? t('Counted from trace user turns') : turnsSource === 'trace-window' ? t('Counted in loaded trace window') : t('Current execution turns')}
                    {session.execution && turnsSource !== 'execution' ? ` · ${t('Runtime total: {n}', { n: session.execution.turns })}` : ''}
                  </span>
                </SummaryFact>
                <SummaryFact label={t('Tool calls')}>
                  <span className="font-sans text-base font-medium tabular-nums">{toolCalls}</span>
                  <span className="block font-sans text-[11px] text-muted-foreground">
                    {toolCallsSource === 'trace' ? t('Counted from trace tool rows') : toolCallsSource === 'trace-window' ? t('Counted in loaded trace window') : t('Reported usage')}
                    {session.usage && toolCallsSource !== 'usage' ? ` · ${t('Reported total: {n}', { n: session.usage.toolCalls })}` : ''}
                  </span>
                </SummaryFact>
                <SummaryFact label={t('Workspace')}>
                  {session.workspace ? (
                    <>
                      <Badge variant="outline" className="font-normal">{workspaceStateIcon(session.workspace.state)}{workspaceStateLabel(session.workspace.state, t)}</Badge>
                      <span className="mt-1 block font-mono text-[11px] leading-relaxed break-all text-muted-foreground" title={session.workspace.path ?? undefined}>
                        {session.workspace.path ?? session.workspace.sandbox ?? t('Path not reported')}
                      </span>
                    </>
                  ) : <span className="font-sans text-xs text-muted-foreground">{t('No Workspace attached')}</span>}
                </SummaryFact>
                <SummaryFact label={t('Branch and Workspace head')}>
                  <span className="font-mono text-xs break-all">{branch ?? '—'}</span>
                  {session.workspace?.head && (
                    <button
                      type="button"
                      onClick={() => onOpenCommitDetails(session.workspace!.head!)}
                      title={`${session.workspace.head} · ${t('View Commit details')}`}
                      className="mt-1 block rounded font-mono text-xs text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {shortId(session.workspace.head)} · {t('{n} commits', { n: session.workspace.commitCount })}
                    </button>
                  )}
                </SummaryFact>
              </dl>
            </CardContent>
          </Card>

          <Card className="gap-0 overflow-hidden py-0 ring-foreground/10">
            <CardHeader className="border-b px-4 py-3">
              <CardTitle className="flex flex-wrap items-center gap-2 text-base font-medium">
                <GitCommitHorizontal className="size-4 text-muted-foreground" aria-hidden="true" />
                {t('Commits and attribution')}
                <Badge variant="secondary" className="font-normal">{enriched.length}</Badge>
              </CardTitle>
              <CardDescription className="text-xs">
                {t('Links this Session to Commits it produced, referenced in LayerFS writes, or holds at its Workspace head. Select a Commit for evidence and diff.')}
              </CardDescription>
              <CardAction>
                <AttributionLegendButton />
              </CardAction>
            </CardHeader>
            <CardContent className="p-0">
              {journalError && !trace ? (
                <div className="p-4"><LoadError error={journalError} what={t('Session Commit links')} onRetry={onReload} /></div>
              ) : enriched.length === 0 ? (
                <div className="p-4">
                  <Empty icon={GitCommitHorizontal} title={t('No Commits linked to this Session yet')}>
                    {t('Commits appear here when a LayerFS operation checkpoint, trace write, or Workspace head records a Commit id.')}
                  </Empty>
                </div>
              ) : (
                <Table className="min-w-[72rem] text-xs" aria-label={t('Session Commits')}>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('Commit')}</TableHead>
                      <TableHead>{t('Relationship')}</TableHead>
                      <TableHead>{t('Branch')}</TableHead>
                      <TableHead>{t('Source / operation')}</TableHead>
                      <TableHead>{t('Outcome')}</TableHead>
                      <TableHead>{t('Attribution type')}</TableHead>
                      <TableHead>{t('Time')}</TableHead>
                      <TableHead><span className="sr-only">{t('Actions')}</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {enriched.map((row) => (
                      <SessionCommitTableRow
                        key={row.id}
                        row={row}
                        sessionId={session.id}
                        canOpen={Boolean(row.project && onOpenCommit)}
                        onDetails={() => onOpenCommitDetails(row.id)}
                        onOpenHistory={() => row.project && onOpenCommit(row.project, row.branch ?? undefined, row.id)}
                      />
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card size="sm" className="gap-3 py-3 ring-foreground/10">
              <CardHeader className="px-4 pb-0">
                <CardTitle className="text-base font-medium">{t('Errors and recovery')}</CardTitle>
                <CardDescription className="text-xs">{t('Session recovery requirements and recent execution failures.')}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2.5 px-4 font-sans text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {session.recovery?.required ? (
                    <Badge variant="outline" className="border-warning/35 bg-warning/[0.08] text-warning"><TriangleAlert aria-hidden="true" />{t('Recovery required')}</Badge>
                  ) : (
                    <Badge variant="outline" className="font-normal text-muted-foreground"><CheckCircle2 aria-hidden="true" />{t('No recovery required')}</Badge>
                  )}
                  <Badge variant="outline" className={session.recovery?.canContinue ? 'border-success/30 text-success' : 'font-normal text-muted-foreground'}>
                    {session.recovery?.canContinue ? <CheckCircle2 aria-hidden="true" /> : <ShieldQuestion aria-hidden="true" />}
                    {session.recovery?.canContinue ? t('Can continue') : t('Continue not confirmed')}
                  </Badge>
                </div>
                <p className="text-muted-foreground">
                  {t('Recovery lets a saved Session continue after an interruption. Continue availability also depends on whether the Session has messages and is idle.')}
                </p>
                {session.error && (
                  <Alert variant="destructive" className="rounded-xl font-sans">
                    <CircleAlert aria-hidden="true" />
                    <AlertTitle className="font-sans text-xs font-medium">{t('Session error')}</AlertTitle>
                    <AlertDescription className="font-sans text-xs leading-relaxed break-words">{session.error}</AlertDescription>
                  </Alert>
                )}
                {session.workspace?.error && (
                  <Alert variant="destructive" className="rounded-xl font-sans">
                    <CircleAlert aria-hidden="true" />
                    <AlertTitle className="font-sans text-xs font-medium">{t('Workspace error')}</AlertTitle>
                    <AlertDescription className="font-sans text-xs leading-relaxed break-words">{session.workspace.error}</AlertDescription>
                  </Alert>
                )}
                {(() => {
                  const failed = records.filter((row) => row.status === 'failed' && row.error)
                  return failed.length > 0 ? (
                    <div className="rounded-xl border bg-muted/30 p-2.5">
                      <p className="font-medium text-foreground">{t('{n} failed trace steps in loaded trace', { n: failed.length })}</p>
                      <ul className="mt-1.5 flex flex-col gap-1 text-muted-foreground">
                        {failed.slice(-4).reverse().map((row) => (
                          <li key={row.id} className="font-sans text-xs break-words">
                            <span className="text-foreground">Turn {row.turn} · {row.tool ?? row.kind}:</span> {row.error}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : !session.error && !session.workspace?.error ? (
                    <p className="text-muted-foreground">{t('No Session or Workspace error is recorded on this page.')}</p>
                  ) : null
                })()}
                {session.children.length > 0 && (
                  <p className="text-muted-foreground">{t('{n} child agent runs belong to this Session.', { n: session.children.length })}</p>
                )}
              </CardContent>
            </Card>

            <Card size="sm" className="gap-3 py-3 ring-foreground/10">
              <CardHeader className="px-4 pb-0">
                <CardTitle className="text-base font-medium">{t('Recovery and persistence')}</CardTitle>
                <CardDescription className="text-xs">{t('Local journal durability and project Session branch synchronization.')}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2.5 px-4 font-sans text-xs">
                {persistenceError ? (
                  <LoadError error={persistenceError} what={t('Session persistence')} onRetry={onReload} />
                ) : !persistence ? (
                  <Loading label={t('Reading persistence…')} />
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <PersistenceBadge state={persistence.state} />
                      <Badge variant="outline" className="font-normal">
                        {persistence.portable ? t('Saved to project journal') : t('Local-only Session')}
                      </Badge>
                    </div>
                    <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1">
                      <dt className="text-muted-foreground">{t('Saved / last seq')}</dt>
                      <dd className="font-mono text-xs tabular-nums">{persistence.saved_through} / {persistence.last_seq}</dd>
                      <dt className="text-muted-foreground">{t('Pending events')}</dt>
                      <dd className="font-sans text-xs tabular-nums">{persistence.pending}</dd>
                      <dt className="text-muted-foreground">{t('Session Branch')}</dt>
                      <dd className="font-mono text-xs break-all">{persistence.branch ?? persistence.store?.branch ?? '—'}</dd>
                      {persistence.local_only && (
                        <>
                          <dt className="text-muted-foreground">{t('Local-only reason')}</dt>
                          <dd className="font-sans">{localOnlyLabel(persistence.local_only, t)}</dd>
                        </>
                      )}
                    </dl>
                    {(messageOf(persistence.error) || messageOf(persistence.conflict)) && (
                      <Alert variant={persistence.state === 'conflict' ? 'default' : 'destructive'} className="rounded-xl font-sans">
                        <AlertDescription className="font-sans text-xs leading-relaxed break-words">
                          {messageOf(persistence.error) ?? messageOf(persistence.conflict)}
                        </AlertDescription>
                      </Alert>
                    )}
                    {persistence.state === 'save-unknown' && <AsyncBanner kind="unknown" />}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button size="sm" variant="outline" className="rounded-lg" disabled={busyAction !== null || !persistence.portable} onClick={() => onPersistenceAction('save')}>
                        {busyAction === 'save' ? <Spinner data-icon="inline-start" /> : <Save data-icon="inline-start" />}
                        {t('Save now')}
                      </Button>
                      <Button size="sm" variant="outline" className="rounded-lg" disabled={busyAction !== null || !persistence.portable} onClick={() => onPersistenceAction('reconcile')}>
                        {busyAction === 'reconcile' ? <Spinner data-icon="inline-start" /> : <Database data-icon="inline-start" />}
                        {t('Reconcile')}
                      </Button>
                      {!persistence.portable && <span className="self-center text-xs text-muted-foreground">{t('Only Sessions attached to a project can be saved to a Session branch.')}</span>}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          <Card size="sm" className="gap-3 py-3 ring-foreground/10">
            <CardHeader className="px-4 pb-0">
              <CardTitle className="flex items-center gap-2 text-base font-medium"><Workflow className="size-4 text-muted-foreground" aria-hidden="true" />{t('Recent activity')}</CardTitle>
              <CardDescription className="text-xs">{t('Most recent operations recorded for this Session. Open Session Trajectory or Activity for full history.')}</CardDescription>
            </CardHeader>
            <CardContent className="px-4">
              {journal && journal.items.length > 0 ? (
                <ul className="divide-y rounded-xl border">
                  {journal.items.slice(0, 6).map((row) => (
                    <li key={`${row.sessionId}:${row.id}`} className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                      <div className="flex min-w-0 items-center gap-2">
                        <Bot className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <code className="truncate font-mono text-xs" title={row.operation}>{row.operation}</code>
                        {row.commitId && (
                          <button type="button" onClick={() => onOpenCommitDetails(row.commitId!)} className="shrink-0 rounded font-mono text-xs text-primary underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                            {shortId(row.commitId)}
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-sans text-[11px] text-muted-foreground" title={when(row.timestamp)}>{ago(row.timestamp)}</span>
                        <OutcomeBadge outcome={row.outcome} errorCode={row.errorCode} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : trace && records.length > 0 ? (
                <ul className="divide-y rounded-xl border">
                  {[...records].slice(-6).reverse().map((row) => (
                    <li key={row.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                      <span className="min-w-0 truncate font-sans"><span className="text-muted-foreground">Turn {row.turn} · </span>{row.title}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-sans text-[11px] text-muted-foreground">{ago(row.start)}</span>
                        <OutcomeBadge outcome={outcomeOfTrace(row.status)} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="font-sans text-xs text-muted-foreground">{t('No Session operations or trace steps have been recorded yet.')}</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Sheet open={commitSheetOpen} onOpenChange={(open) => { if (!open) onCloseCommitSheet() }}>
        <SheetContent side="right" className="w-full max-w-none overflow-y-auto sm:max-w-3xl">
          {selectedCommit && (
            <>
              <SheetHeader className="pr-12">
                <div className="flex flex-wrap items-center gap-2 pb-1">
                  <RelationBadge relation={selectedCommit.relation} />
                  <AttributionBadge type={selectedCommit.attribution.type} source={selectedCommit.attribution.source} />
                </div>
                <SheetTitle className="font-mono text-sm break-all">{selectedCommit.id}</SheetTitle>
                <SheetDescription className="font-sans text-xs">
                  {selectedCommit.branch ?? t('Branch not recorded')} · {selectedCommit.at ? when(selectedCommit.at) : t('Time not recorded')}
                </SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-4 px-4 pb-6 font-sans text-xs">
                {selectedCommit.producerSessionId && selectedCommit.producerSessionId !== session.id && (
                  <Alert role="status" className="rounded-xl font-sans">
                    <AlertDescription className="font-sans text-xs">
                      {t('This Commit was produced by Session {session}, not this Session; this Session references or holds it.', { session: selectedCommit.producerSessionId })}
                    </AlertDescription>
                  </Alert>
                )}
                <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-xl border bg-card p-3 text-xs">
                  <dt className="text-muted-foreground">{t('Branch')}</dt>
                  <dd className="font-mono text-xs break-all">{selectedCommit.branch ?? '—'}</dd>
                  <dt className="text-muted-foreground">{t('Workspace')}</dt>
                  <dd className="font-mono text-xs break-all">{selectedCommit.workspace ?? '—'}</dd>
                  <dt className="text-muted-foreground">{t('Project')}</dt>
                  <dd className="font-mono text-xs break-all">{selectedCommit.project ?? '—'}</dd>
                  <dt className="text-muted-foreground">{t('Operations')}</dt>
                  <dd className="font-mono text-xs break-all">{selectedCommit.methods.join(', ') || '—'}</dd>
                  <dt className="text-muted-foreground">{t('Tool call')}</dt>
                  <dd className="font-mono text-xs break-all">{selectedCommit.toolCallId ?? '—'}</dd>
                  {selectedCommit.paths.length > 0 && (
                    <>
                      <dt className="text-muted-foreground">{t('Recorded paths')}</dt>
                      <dd><ul className="flex flex-col gap-0.5 font-mono text-xs">{selectedCommit.paths.map((path) => <li key={path} className="break-all">{path}</li>)}</ul></dd>
                    </>
                  )}
                </dl>

                <section className="flex flex-col gap-1.5">
                  <h3 className="text-sm font-medium text-foreground">{t('Attribution evidence')}</h3>
                  <ul className="list-disc pl-4 text-xs text-muted-foreground">
                    {selectedCommit.attribution.evidence.map((item) => <li key={item} className="font-sans leading-relaxed">{item}</li>)}
                  </ul>
                </section>

                <Separator />

                {selectedCommit.branch && (selectedCommit.project ?? project) ? (
                  <CommitDiffSection project={(selectedCommit.project ?? project)!} branch={selectedCommit.branch} commitId={selectedCommit.id} />
                ) : (
                  <p className="text-muted-foreground">{t('Project or Branch is not recorded for this Commit, so its diff cannot be read here. Open it in History to read by Commit id.')}</p>
                )}

                <div className="flex flex-wrap gap-2">
                  {selectedCommit.project && (
                    <Button size="sm" className="rounded-lg" onClick={() => { onCloseCommitSheet(); onOpenCommit(selectedCommit.project!, selectedCommit.branch ?? undefined, selectedCommit.id) }}>
                      <ExternalLink data-icon="inline-start" />{t('Open Commit in History')}
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}

interface DecoratedCommit extends SessionCommitRow {
  relation: Relation
  attribution: { type: 'direct' | 'reconciled' | 'imported' | 'manual' | 'unknown'; source: 'layerfs-connect' | 'local-agent' | 'imported-session' | 'reconciliation' | 'legacy-harness'; evidence: string[] }
  producerSessionId: string | null
  toolCallId: string | null
}

function decorateCommit(row: SessionCommitRow, sessionId: string, lookup?: LinkLookup): DecoratedCommit {
  const linksEntry = lookup?.get(row.id)
  const links = linksEntry?.ok ? linksEntry.value : undefined
  const ownProducer = links?.producers.find((link) => link.session_id === sessionId)
  const ownReference = links?.references.find((link) => link.session_id === sessionId)
  const otherProducer = links?.producers.find((link) => link.session_id !== sessionId)

  if (row.headOnly && !ownProducer && !ownReference && !row.journalRow) {
    return {
      ...row,
      relation: 'workspace-head',
      producerSessionId: otherProducer?.session_id ?? null,
      toolCallId: otherProducer?.tool_call_id ?? null,
      attribution: {
        type: 'unknown',
        source: 'layerfs-connect',
        evidence: [
          t('Commit is the current Workspace head reported by the Session.'),
          otherProducer
            ? t('Producer link recorded for Session {session}; Workspace head alone does not prove this Session created it.', { session: otherProducer.session_id })
            : t('Workspace head has no producer link in the Session version catalog; not Direct.'),
          ...(linksEntry && !linksEntry.ok ? [t('Version-link lookup failed: {error}', { error: linksEntry.error.message })] : []),
        ],
      },
    }
  }

  if (ownProducer) {
    const linked = linkAttribution(ownProducer, row.id)
    return {
      ...row,
      relation: 'created',
      producerSessionId: ownProducer.session_id,
      toolCallId: ownProducer.tool_call_id ?? row.journalRow?.toolCallId ?? null,
      attribution: { ...linked, evidence: [...linked.evidence, t('Version catalog records this Session as a producer of this Commit.')] },
    }
  }

  if (row.journalRow) {
    const fromJournal = journalAttribution(row.journalRow)
    const isRef = Boolean(ownReference && !ownProducer)
    const evidence = [
      ...fromJournal.evidence,
      ...(isRef ? [otherProducer
        ? t('This Commit is linked to this Session as a reference; producer is Session {session}, not confirmed as its producer.', { session: otherProducer.session_id })
        : t('This Commit is linked to this Session as a reference, not confirmed as its producer.')] : []),
      ...(linksEntry && !linksEntry.ok ? [t('Version-link lookup failed: {error}', { error: linksEntry.error.message })] : []),
    ]
    return {
      ...row,
      relation: isRef ? 'referenced' : 'reported',
      producerSessionId: otherProducer?.session_id ?? null,
      toolCallId: row.journalRow.toolCallId,
      attribution: { ...fromJournal, evidence },
    }
  }

  if (ownReference) {
    const linked = linkAttribution(ownReference, row.id)
    return {
      ...row,
      relation: 'referenced',
      producerSessionId: otherProducer?.session_id ?? null,
      toolCallId: ownReference.tool_call_id ?? null,
      attribution: { ...linked, evidence: [...linked.evidence, otherProducer ? t('Reference link to this Session; produced by Session {session}.', { session: otherProducer.session_id }) : t('Reference link to this Session.')] },
    }
  }

  if (otherProducer) {
    const linked = linkAttribution(otherProducer, row.id)
    return {
      ...row,
      relation: 'referenced',
      producerSessionId: otherProducer.session_id,
      toolCallId: otherProducer.tool_call_id ?? null,
      attribution: {
        type: 'unknown',
        source: linked.source,
        evidence: [
          t('Version catalog producer of this Commit is another Session ({session}); attribution to this Session is Unknown, not Direct.', { session: otherProducer.session_id }),
          t('Producer link attribution (other Session): {type}.', { type: t(attributionLook(linked.type).label) }),
        ],
      },
    }
  }

  return {
    ...row,
    relation: 'reported',
    producerSessionId: null,
    toolCallId: null,
    attribution: {
      type: 'unknown',
      source: 'layerfs-connect',
      evidence: [
        t('Commit id appears in trace/journal, but no Session + tool call + Commit producer link was verified.'),
        ...(linksEntry && !linksEntry.ok ? [t('Version-link lookup failed: {error}', { error: linksEntry.error.message })] : [t('No matching version-catalog link for this Session.')]),
      ],
    },
  }
}


function SessionCommitTableRow({ row, sessionId, canOpen, onDetails, onOpenHistory }: {
  row: DecoratedCommit
  sessionId: string
  canOpen: boolean
  onDetails: () => void
  onOpenHistory: () => void
}) {
  const { t } = useI18n()
  return (
    <TableRow
      tabIndex={0}
      onClick={onDetails}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onDetails()
        }
      }}
      className="cursor-pointer align-top outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <TableCell className="py-2.5" onClick={(event) => event.stopPropagation()}>
        <button type="button" onClick={onDetails} title={row.id} className="rounded font-mono text-xs font-medium text-primary underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          {shortId(row.id)}
        </button>
        {row.producerSessionId && row.producerSessionId !== sessionId && (
          <span className="block max-w-40 truncate font-sans text-[10.5px] text-muted-foreground" title={row.producerSessionId}>{t('Other producer')}</span>
        )}
      </TableCell>
      <TableCell className="py-2.5"><RelationBadge relation={row.relation} /></TableCell>
      <TableCell className="max-w-32 py-2.5 font-mono text-xs break-all" title={row.branch ?? undefined}>{row.branch ?? '—'}</TableCell>
      <TableCell className="max-w-52 py-2.5">
        <code className="block truncate font-mono text-xs" title={row.methods.join(', ')}>{row.methods[0] ?? t('Workspace head')}</code>
        {row.methods.length > 1 && <span className="font-sans text-[10.5px] text-muted-foreground">{t('+{n} more operations', { n: row.methods.length - 1 })}</span>}
      </TableCell>
      <TableCell className="py-2.5">
        {row.headOnly && row.outcome === null
          ? <Badge variant="outline" className="font-normal text-muted-foreground"><GitBranch aria-hidden="true" />{t('Current head')}</Badge>
          : <OutcomeBadge outcome={row.outcome ?? 'unknown'} errorCode={row.errorCode} />}
      </TableCell>
      <TableCell className="py-2.5">
        <AttributionBadge type={row.attribution.type} source={row.attribution.source} evidence={row.attribution.evidence} />
      </TableCell>
      <TableCell className="whitespace-nowrap py-2.5 font-sans text-xs text-muted-foreground" title={when(row.at)}>{row.at ? ago(row.at) : '—'}</TableCell>
      <TableCell className="py-2.5" onClick={(event) => event.stopPropagation()}>
        <Button size="sm" variant="outline" className="rounded-lg" disabled={!canOpen} onClick={onOpenHistory}>
          {t('Open in History')}
        </Button>
      </TableCell>
    </TableRow>
  )
}

function RelationBadge({ relation }: { relation: Relation }) {
  const { t } = useI18n()
  if (relation === 'created') return <Badge variant="outline" className="font-normal"><GitCommitHorizontal aria-hidden="true" />{t('Created here')}</Badge>
  if (relation === 'referenced') return <Badge variant="outline" className="font-normal text-muted-foreground"><ExternalLink aria-hidden="true" />{t('Referenced')}</Badge>
  if (relation === 'workspace-head') return <Badge variant="outline" className="font-normal text-muted-foreground"><GitBranch aria-hidden="true" />{t('Workspace head')}</Badge>
  return <Badge variant="outline" className="font-normal text-muted-foreground"><Workflow aria-hidden="true" />{t('Reported link')}</Badge>
}

function PersistenceBadge({ state }: { state: string }) {
  const { t } = useI18n()
  if (state === 'saved') return <Badge variant="outline" className="border-success/30 font-normal text-success"><CheckCircle2 aria-hidden="true" />{t('Saved')}</Badge>
  if (state === 'saving') return <Badge variant="outline" className="border-info/30 font-normal text-info"><Spinner aria-hidden="true" />{t('Saving')}</Badge>
  if (state === 'conflict') return <Badge variant="outline" className="border-warning/35 font-normal text-warning"><TriangleAlert aria-hidden="true" />{t('Ownership conflict')}</Badge>
  if (state === 'save-unknown') return <Badge variant="outline" className="border-warning/35 font-normal text-warning"><ShieldQuestion aria-hidden="true" />{t('Save result unknown')}</Badge>
  if (state === 'failed') return <Badge variant="outline" className="border-destructive/30 font-normal text-destructive"><CircleAlert aria-hidden="true" />{t('Save failed')}</Badge>
  return <Badge variant="outline" className="font-normal text-muted-foreground"><Database aria-hidden="true" />{t('Local changes pending')}</Badge>
}

function SummaryFact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="mb-1 font-sans text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 font-sans">{children}</dd>
    </div>
  )
}

function workspaceStateIcon(state: string) {
  if (state === 'ready' || state === 'running') return <CheckCircle2 aria-hidden="true" />
  if (state === 'error') return <CircleAlert aria-hidden="true" />
  if (state === 'closed') return <GitBranch aria-hidden="true" />
  return <Spinner aria-hidden="true" className="motion-reduce:animate-none" />
}

function workspaceStateLabel(state: string, t: (key: string) => string): string {
  const labels: Record<string, string> = {
    pending: 'Pending',
    preparing: 'Preparing',
    ready: 'Ready',
    running: 'Running',
    saving: 'Saving',
    closed: 'Closed',
    error: 'Error',
  }
  return t(labels[state] ?? 'Unknown')
}

function localOnlyLabel(reason: string, t: (key: string) => string): string {
  if (reason === 'simulation') return t('Simulation Session (local record only)')
  if (reason === 'scenario') return t('Scenario Session before project binding')
  if (reason === 'no-project') return t('Session is not attached to a project')
  return reason
}
