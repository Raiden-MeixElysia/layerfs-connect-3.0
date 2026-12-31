import { useMemo, useState } from 'react'
import {
  Activity as ActivityIcon,
  Bot,
  GitCommitHorizontal,
  RotateCw,
  Search,
  Terminal,
  TriangleAlert,
  Workflow,
} from 'lucide-react'
import { classifyAttribution, type AttributionType, type ConnectSource } from '@shared/connect-contracts'
import type { JournalRow } from '@shared/connect-data'

import { PageHeader } from '@/components/motion/page-header'
import { AttributionBadge, AttributionLegendButton, attributionLook } from '@/components/shared/attribution-badge'
import { durationLabel, journalAttribution, shortRef } from '@/components/shared/attribution-utils'
import { OutcomeBadge, normalizeOutcome } from '@/components/shared/outcome-badge'
import { useHostBridgeState } from '@/components/shared/host-status-badge'
import { AsyncBanner, Empty, LoadError, Loading } from '@/components/projects/states'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ago, shortId, when } from '@/data/format'
import { host, type CliActivityAction, type CliActivityInvocation } from '@/host/client'
import { useHostQuery, usePoll } from '@/host/use-host'
import { t, useI18n } from '@/i18n'

type DataSource = 'journal' | 'cli'

interface ActivityRow {
  key: string
  at: number | null
  sessionId: string | null
  sessionTitle: string | null
  agent: string | null
  turnId: string | null
  toolCallId: string | null
  operation: string
  label: string
  project: string | null
  branch: string | null
  workspace: string | null
  outcome: string
  errorCode: string | null
  errorMessage: string | null
  commitId: string | null
  attribution: { type: AttributionType; source: ConnectSource; evidence: string[] }
  duration: number | null
  paths: string[]
  argv?: string[]
  exitCode: number | null
  sourceKind: DataSource
  shared?: boolean
  incompleteNote?: string
}

interface ActivityResult {
  rows: ActivityRow[]
  total: number
  errors: string[]
  warning: string | null
  actionCount?: number
  expandedActions?: number
}

const CLI_EXPANDED_ACTIONS = 40

function errorText(reason: unknown): string {
  if (reason instanceof Error) return reason.message
  return String(reason)
}

async function poolMap<T, R>(list: readonly T[], concurrency: number, run: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results = new Array<PromiseSettledResult<R>>(list.length)
  let cursor = 0
  await Promise.all(
    Array.from({ length: Math.min(concurrency, list.length) }, async () => {
      while (cursor < list.length) {
        const index = cursor++
        try {
          results[index] = { status: 'fulfilled', value: await run(list[index]) }
        } catch (reason) {
          results[index] = { status: 'rejected', reason }
        }
      }
    }),
  )
  return results
}

async function allInvocations(actionId: string): Promise<CliActivityInvocation[]> {
  const items: CliActivityInvocation[] = []
  let after: string | undefined
  for (let page = 0; page < 10; page++) {
    const result = await host.cliActivityInvocations(actionId, 100, after)
    items.push(...result.items)
    if (!result.next) break
    after = result.next
  }
  return items
}

function journalToRow(row: JournalRow): ActivityRow {
  const attribution = journalAttribution(row)
  return {
    key: `journal:${row.sessionId}:${row.id}`,
    at: row.timestamp ?? row.startedAt,
    sessionId: row.sessionId || null,
    sessionTitle: row.agentTitle ?? null,
    agent: row.agentId || null,
    turnId: row.turnId,
    toolCallId: row.toolCallId,
    operation: row.operation,
    label: row.operation,
    project: row.projectKey || row.project || null,
    branch: row.branch,
    workspace: row.workspace,
    outcome: row.outcome || 'unknown',
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    commitId: row.commitId,
    attribution,
    duration: row.duration,
    exitCode: null,
    paths: row.changedFiles,
    sourceKind: 'journal',
  }
}

function cliOutcome(status: string | undefined, fallback: string): string {
  if (!status) return fallback
  if (status === 'interrupted') return 'unknown'
  if (status === 'queued') return 'running'
  return status
}

function cliAttribution(sessionId: string | null, toolCallId: string | null, commitId: string | null, source: ConnectSource, extra: string[]) {
  const type = classifyAttribution({ sessionId, toolCallId, commitId, source })
  const evidence = [
    type === 'direct'
      ? t('Session, tool call and Commit id were recorded together on this CLI invocation.')
      : type === 'reconciled'
        ? t('Linked through LayerFS call-log reconciliation.')
        : type === 'manual'
          ? t('Explicit user binding.')
          : type === 'imported'
            ? t('Recorded on an imported or legacy session.')
            : t('CLI activity does not carry a complete session + tool call + Commit link; not Direct.'),
    sessionId ? t('Session recorded: {id}', { id: sessionId }) : t('Session missing on CLI invocation'),
    toolCallId ? t('Tool call recorded: {id}', { id: toolCallId }) : t('Tool call missing on CLI invocation'),
    commitId ? t('Commit recorded: {id}', { id: commitId }) : t('Commit id not recorded on CLI invocation (see Commit output / History)'),
    ...extra,
  ]
  return { type, source, evidence }
}

function cliRow(action: CliActivityAction, inv: CliActivityInvocation | null, index: number, note?: string): ActivityRow {
  const sessionId = inv?.sessionId ?? action.sessionId ?? null
  const toolCallId = inv?.toolCallId ?? action.toolCallId ?? null
  const commitId = inv?.commitId ?? action.commitId ?? null
  const source: ConnectSource = action.caller === 'agent' || action.origin === 'agent' ? 'local-agent' : 'layerfs-connect'
  const fallbackOutcome = action.outcome ?? action.status ?? 'unknown'
  const outcome = inv ? cliOutcome(inv.status, fallbackOutcome) : fallbackOutcome
  const project = inv?.project ?? (action.projects?.length ? action.projects.join(', ') : action.target && action.target.includes('/') ? action.target : null)
  const argv = inv?.argv
  const command = argv?.length ? argv.slice(0, 3).join(' ') : action.name
  return {
    key: `cli:${action.id}:${inv?.id ?? `action-${index}`}`,
    at: inv?.at ?? action.at ?? null,
    sessionId,
    sessionTitle: null,
    agent: inv?.agentId ?? action.agentId ?? null,
    turnId: inv?.turnId ?? action.turnId ?? null,
    toolCallId,
    operation: command || action.label,
    label: action.label || action.name,
    project,
    branch: inv?.branch ?? action.branch ?? null,
    workspace: inv?.workspace ?? action.workspace ?? null,
    outcome,
    errorCode: inv?.code ?? action.errorCode ?? null,
    errorMessage: inv?.message ?? null,
    commitId,
    attribution: cliAttribution(sessionId, toolCallId, commitId, source, [t('CLI action: {name}', { name: action.name }), ...(note ? [note] : [])]),
    duration: inv?.durationMs ?? (inv?.started && inv?.ended ? Math.max(0, inv.ended - inv.started) : null),
    paths: [],
    argv,
    exitCode: typeof inv?.exit_code === 'number' ? inv.exit_code : null,
    sourceKind: 'cli',
    shared: inv?.shared,
    incompleteNote: note,
  }
}

async function loadCli(source: DataSource, project: string | undefined, origin: string): Promise<ActivityResult> {
  void source
  const summary = await host.cliActivity({ origin, status: 'all', search: '', limit: 100 })
  const prefiltered = project
    ? summary.items.filter((action) => action.target === project || action.projects?.includes(project))
    : summary.items
  const expanded = prefiltered.slice(0, CLI_EXPANDED_ACTIONS)
  const settled = await poolMap(expanded, 4, async (action) => ({ action, invocations: await allInvocations(action.id) }))
  const rows: ActivityRow[] = []
  const errors: string[] = []
  settled.forEach((result, index) => {
    const action = expanded[index]
    if (result.status === 'rejected') {
      errors.push(`${action.label}: ${errorText(result.reason)}`)
      const note = t('Invocation list could not be read; showing action-level facts only (outcome kept unconfirmed when invocations are missing).')
      rows.push(cliRow(action, null, index, note))
      return
    }
    const { invocations } = result.value
    if (invocations.length > 0) {
      invocations.forEach((inv, invIndex) => rows.push(cliRow(action, inv, invIndex)))
      return
    }
    if (action.invocationCount && action.invocationCount > 0 && action.status !== 'running') {
      rows.push(cliRow(action, null, index, t('{count} invocation(s) counted, but none were returned; outcome is Unknown.', { count: action.invocationCount })))
      rows[rows.length - 1].outcome = 'unknown'
      return
    }
    rows.push(cliRow(action, null, index))
  })
  rows.sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
  return {
    rows,
    total: summary.items.length,
    errors,
    warning: summary.warning,
    actionCount: prefiltered.length,
    expandedActions: expanded.length,
  }
}

export function ActivityPage({ project, embedded = false, onOpenSession, onOpenCommit }: {
  project?: string
  embedded?: boolean
  onOpenSession?: (id: string) => void
  onOpenCommit?: (project: string, branch: string | undefined, commitId: string) => void
}) {
  const { t } = useI18n()
  const bridge = useHostBridgeState()
  const [source, setSource] = useState<DataSource>('journal')
  const [origin, setOrigin] = useState('all')
  const [outcome, setOutcome] = useState('all')
  const [query, setQuery] = useState('')
  const [detail, setDetail] = useState<ActivityRow | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)

  const sig = JSON.stringify([source, project ?? '', source === 'cli' ? origin : '', outcome])
  const page = useHostQuery(
    async () => {
      const currentSig = JSON.stringify([source, project ?? '', source === 'cli' ? origin : '', outcome])
      if (source === 'journal') {
        const result = await host.journal({
          project,
          limit: 500,
          outcome: outcome === 'all' || outcome === 'no-cli' ? undefined : outcome,
        })
        const value: ActivityResult = {
          rows: result.items.map(journalToRow),
          total: result.total,
          errors: result.errors.map((item) => `${shortRef(item.sessionId, 8)}: ${item.code}`),
          warning: null,
        }
        return { sig: currentSig, value }
      }
      return { sig: currentSig, value: await loadCli(source, project, origin) }
    },
    [source, project, origin, outcome],
  )
  usePoll(page.reload, 10000, !page.error)

  const value = page.data?.sig === sig ? page.data.value : undefined
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (value?.rows ?? []).filter((row) => {
      if (project && source === 'cli') {
        const projects = row.project?.split(', ') ?? []
        if (row.project !== project && !projects.includes(project)) return false
      }
      if (outcome !== 'all') {
        const kind = normalizeOutcome(row.outcome, row.errorCode)
        if (outcome === 'no-cli' ? kind !== 'no-cli' : row.outcome !== outcome && kind !== outcome) return false
      }
      if (!needle) return true
      return [
        row.sessionId, row.sessionTitle, row.agent, row.turnId, row.toolCallId, row.operation, row.label,
        row.project, row.branch, row.workspace, row.commitId, row.errorCode, row.errorMessage, ...row.paths, ...(row.argv ?? []),
      ].filter(Boolean).join(' ').toLowerCase().includes(needle)
    })
  }, [value, query, outcome, project, source])

  const openRow = (row: ActivityRow) => {
    setDetail(row)
    setDetailOpen(true)
  }
  const activeDetail = detail ? rows.find((row) => row.key === detail.key) ?? detail : null
  const canOpenCommit = (row: ActivityRow) => Boolean(row.commitId && (row.project || project) && onOpenCommit)
  const commitProjectOf = (row: ActivityRow) => project ?? (row.project && !row.project.includes(', ') ? row.project : undefined)
  const openCommitOf = (row: ActivityRow) => {
    const targetProject = commitProjectOf(row)
    if (targetProject && row.commitId && onOpenCommit) onOpenCommit(targetProject, row.branch ?? undefined, row.commitId)
  }

  const filters = (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="relative min-w-44 flex-1 basis-56">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label={t('Search activity')}
          placeholder={t('Search session, tool, branch, commit…')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-8 rounded-lg pl-8 text-xs"
        />
      </div>
      <Select value={source} onValueChange={(next) => setSource(next as DataSource)}>
        <SelectTrigger size="sm" aria-label={t('Activity source')} className="h-8 w-auto min-w-36 rounded-lg text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value="journal">{t('Session operation journal')}</SelectItem>
            <SelectItem value="cli">{t('LayerFS CLI calls')}</SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>
      {source === 'cli' && (
        <Select value={origin} onValueChange={setOrigin}>
          <SelectTrigger size="sm" aria-label={t('Source')} className="h-8 w-auto min-w-28 rounded-lg text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">{t('All activity')}</SelectItem>
              <SelectItem value="user">{t('Desktop actions')}</SelectItem>
              <SelectItem value="background">{t('Background calls')}</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      )}
      <Select value={outcome} onValueChange={setOutcome}>
        <SelectTrigger size="sm" aria-label={t('Outcome filter')} className="h-8 w-auto min-w-32 rounded-lg text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value="all">{t('All outcomes')}</SelectItem>
            <SelectItem value="success">{t('Success')}</SelectItem>
            <SelectItem value="failed">{t('Failed')}</SelectItem>
            <SelectItem value="refused">{t('Refused')}</SelectItem>
            <SelectItem value="running">{t('Running')}</SelectItem>
            <SelectItem value="unknown">{t('Unknown result')}</SelectItem>
            {source === 'cli' && <SelectItem value="no-cli">{t('No CLI launched')}</SelectItem>}
          </SelectGroup>
        </SelectContent>
      </Select>
      <AttributionLegendButton />
      <Button type="button" variant="outline" size="sm" className="h-8 rounded-lg" disabled={page.loading} onClick={page.reload}>
        <RotateCw data-icon="inline-start" className={page.loading ? 'animate-spin motion-reduce:animate-none' : ''} />
        {t('Refresh')}
      </Button>
    </div>
  )

  return (
    <div className={embedded ? 'flex min-w-0 flex-col gap-3' : 'flex min-h-0 min-w-0 flex-1 flex-col'}>
      {!embedded ? (
        <PageHeader
          size="lg"
          width="max-w-none"
          title={t('Activity')}
          description={t('Agent sessions, tool calls, LayerFS operations, outcomes, and Commit attribution evidence.')}
          actions={
            <Badge variant="outline" className="font-normal text-muted-foreground">
              <ActivityIcon aria-hidden="true" />
              {value ? t('{shown} rows', { shown: rows.length }) : t('Activity')}
            </Badge>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 font-sans text-xs text-muted-foreground">
          <span>{t('Operations recorded for this project’s sessions and LayerFS calls.')}</span>
          {value && <span>{t('{shown} of {total} entries', { shown: rows.length, total: value.total })}</span>}
        </div>
      )}

      <div className={embedded ? 'flex min-w-0 flex-col gap-3' : 'min-h-0 flex-1 overflow-y-auto'}>
        <div className={embedded ? 'flex min-w-0 flex-col gap-3' : 'mx-auto flex w-full min-w-0 flex-col gap-3 px-6 pt-1 pb-8 @min-[56rem]/workspace:px-8'}>
          {filters}

          {bridge.state === 'reconnecting' && <AsyncBanner kind="reconnecting" />}
          {value && page.error && <AsyncBanner kind="stale" detail={page.error.message} action={<Button variant="outline" size="sm" onClick={page.reload}>{t('Retry')}</Button>} />}
          {value && value.warning && (
            <Alert role="status" className="rounded-xl font-sans">
              <TriangleAlert aria-hidden="true" />
              <AlertTitle className="text-xs font-medium">{t('CLI activity index notice')}</AlertTitle>
              <AlertDescription className="font-sans text-xs break-words">{value.warning}</AlertDescription>
            </Alert>
          )}
          {value && value.errors.length > 0 && (
            <AsyncBanner kind="partial" detail={value.errors.slice(0, 3).join(' · ')} />
          )}
          {source === 'cli' && value && (value.actionCount ?? 0) > (value.expandedActions ?? 0) && (
            <Alert role="status" className="rounded-xl font-sans">
              <Terminal aria-hidden="true" />
              <AlertDescription className="font-sans text-xs">
                {t('Showing every CLI invocation from the newest {n} matching actions ({total} actions match). Narrow the search or origin to inspect older actions.', { n: value.expandedActions ?? 0, total: value.actionCount ?? 0 })}
              </AlertDescription>
            </Alert>
          )}

          {!value && page.error ? (
            <LoadError error={page.error} what={t('Activity')} onRetry={page.reload} />
          ) : !value ? (
            <Loading label={t('Reading activity…')} />
          ) : rows.length === 0 ? (
            <Empty
              icon={Workflow}
              title={query || outcome !== 'all' || origin !== 'all' ? t('No activity matches these filters') : source === 'journal' ? t('No session operations recorded yet') : t('No CLI calls recorded yet')}
              action={
                query || outcome !== 'all' || origin !== 'all'
                  ? <Button variant="outline" size="sm" onClick={() => { setQuery(''); setOutcome('all'); setOrigin('all') }}>{t('Clear filters')}</Button>
                  : source === 'journal'
                    ? <Button variant="outline" size="sm" onClick={() => { setSource('cli'); setOutcome('all') }}>{t('Check LayerFS CLI calls')}</Button>
                    : undefined
              }
            >
              {query || outcome !== 'all' || origin !== 'all'
                ? t('Clear a filter or broaden the search. Unknown outcomes are never counted as success.')
                : source === 'journal'
                  ? t('Agent tool calls that reach LayerFS appear here with Session, Turn, Tool call, Branch, Workspace, Commit and outcome.')
                  : t('Real LayerFS CLI invocations appear here. Actions that never launched a CLI are shown separately as No CLI launched.')}
            </Empty>
          ) : (
            <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/25 px-3 py-1.5 font-sans text-xs text-muted-foreground">
                <span>{source === 'journal' ? t('Agent Session operation journal') : t('One row per real CLI invocation; No CLI actions stay separate')}</span>
                <span>{t('Select a row for full ids, files and attribution evidence')}</span>
              </div>
              <Table className="min-w-[88rem] text-xs" aria-label={t('Activity')}>
                <TableHeader>
                  <TableRow>
                    <TableHead className="whitespace-nowrap">{t('Time')}</TableHead>
                    <TableHead>{t('Session')}</TableHead>
                    <TableHead>{t('Agent')}</TableHead>
                    <TableHead>{t('Operation')}</TableHead>
                    <TableHead>{t('Project')}</TableHead>
                    <TableHead>{t('Branch')}</TableHead>
                    <TableHead>{t('Workspace')}</TableHead>
                    <TableHead>{t('Outcome')}</TableHead>
                    <TableHead>{t('Commit')}</TableHead>
                    <TableHead>{t('Attribution type')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow
                      key={row.key}
                      tabIndex={0}
                      data-state={detailOpen && activeDetail?.key === row.key ? 'selected' : undefined}
                      onClick={() => openRow(row)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          openRow(row)
                        }
                      }}
                      className="cursor-pointer align-top outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                    >
                      <TableCell className="whitespace-nowrap py-2.5 font-sans text-xs text-muted-foreground" title={when(row.at)}>
                        <span className="block text-foreground">{ago(row.at)}</span>
                        <span className="block text-[11px] tabular-nums">{row.at ? new Date(row.at).toLocaleTimeString() : t('Unknown time')}</span>
                      </TableCell>
                      <TableCell className="max-w-40 py-2.5" onClick={(event) => event.stopPropagation()}>
                        {row.sessionId ? (
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            disabled={!onOpenSession}
                            onClick={() => onOpenSession?.(row.sessionId!)}
                            title={row.sessionId}
                            className="h-auto max-w-full justify-start px-0 py-0 font-mono text-xs font-normal text-primary"
                          >
                            <span className="truncate">{shortRef(row.sessionId, 12)}</span>
                          </Button>
                        ) : <span className="font-sans text-muted-foreground">{t('None recorded')}</span>}
                        {row.sessionTitle && <span className="block max-w-36 truncate font-sans text-[11px] text-muted-foreground" title={row.sessionTitle}>{row.sessionTitle}</span>}
                      </TableCell>
                      <TableCell className="max-w-28 py-2.5 font-mono text-xs" title={row.agent ?? undefined}>
                        <span className="block truncate">{row.agent ?? '—'}</span>
                      </TableCell>
                      <TableCell className="max-w-52 py-2.5">
                        <code className="block truncate font-mono text-xs text-foreground" title={row.operation}>{row.operation}</code>
                        <span className="block truncate font-sans text-[11px] text-muted-foreground" title={`${row.label} · Turn ${row.turnId ?? '—'} · Tool ${row.toolCallId ?? '—'}`}>
                          <span className="font-mono text-[10.5px]">{shortRef(row.turnId, 8)}</span>
                          {' · '}
                          <span className="font-mono text-[10.5px]">{shortRef(row.toolCallId, 8)}</span>
                          {row.duration !== null && ` · ${durationLabel(row.duration)}`}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-36 py-2.5 font-mono text-[11px] break-all" title={row.project ?? undefined}>{row.project ?? '—'}</TableCell>
                      <TableCell className="max-w-32 py-2.5 font-mono text-xs break-all" title={row.branch ?? undefined}>{row.branch ?? '—'}</TableCell>
                      <TableCell className="max-w-36 py-2.5 font-mono text-[11px] break-all" title={row.workspace ?? undefined}>{row.workspace ?? '—'}</TableCell>
                      <TableCell className="py-2.5" onClick={(event) => event.stopPropagation()}>
                        <div className="flex flex-col items-start gap-1">
                          <OutcomeBadge outcome={row.outcome} errorCode={row.errorCode} />
                          {row.outcome === 'unknown' && row.incompleteNote && <span className="max-w-40 font-sans text-[10.5px] text-muted-foreground">{t('Unconfirmed invocation result')}</span>}
                        </div>
                      </TableCell>
                      <TableCell className="py-2.5" onClick={(event) => event.stopPropagation()}>
                        {row.commitId ? (
                          canOpenCommit(row) ? (
                            <Button
                              type="button"
                              variant="link"
                              size="sm"
                              onClick={() => openCommitOf(row)}
                              title={`${row.commitId} · ${t('Open in History')}`}
                              className="h-auto px-0 py-0 font-mono text-xs text-primary"
                            >
                              {shortId(row.commitId)}
                            </Button>
                          ) : <code className="font-mono text-xs" title={row.commitId}>{shortId(row.commitId)}</code>
                        ) : <span className="font-sans text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="py-2.5">
                        <AttributionBadge type={row.attribution.type} source={row.attribution.source} evidence={row.attribution.evidence} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </div>

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent side="right" className="w-full max-w-none overflow-y-auto sm:max-w-xl">
          {activeDetail && (
            <>
              <SheetHeader className="pr-12">
                <div className="flex flex-wrap items-center gap-2 pb-1">
                  <OutcomeBadge outcome={activeDetail.outcome} errorCode={activeDetail.errorCode} />
                  <Badge variant="outline" className="font-normal">
                    {activeDetail.sourceKind === 'journal' ? t('Session journal') : t('CLI invocation')}
                  </Badge>
                </div>
                <SheetTitle className="font-mono text-sm">{activeDetail.operation}</SheetTitle>
                <SheetDescription className="font-sans text-xs">
                  {activeDetail.label} · {activeDetail.at ? when(activeDetail.at) : t('Time not recorded')}
                </SheetDescription>
              </SheetHeader>

              <div className="flex flex-col gap-4 px-4 pb-6 font-sans text-xs">
                <AttributionBadge type={activeDetail.attribution.type} source={activeDetail.attribution.source} evidence={activeDetail.attribution.evidence} />

                {(activeDetail.errorMessage || (activeDetail.errorCode && activeDetail.outcome !== 'success')) && (
                  <Alert variant={activeDetail.outcome === 'failed' || activeDetail.outcome === 'refused' ? 'destructive' : 'default'} className="rounded-xl font-sans">
                    <TriangleAlert aria-hidden="true" />
                    <AlertTitle className="flex flex-wrap items-center gap-2 font-sans text-xs font-medium">
                      <span>{t('Operation error or refusal')}</span>
                      {activeDetail.errorCode && <Badge variant="outline" className="font-sans font-normal">{activeDetail.errorCode}</Badge>}
                    </AlertTitle>
                    <AlertDescription className="font-sans text-xs leading-relaxed break-words">
                      {activeDetail.errorMessage ?? t('No error message was recorded; the outcome is not shown as success.')}
                    </AlertDescription>
                  </Alert>
                )}

                {activeDetail.incompleteNote && (
                  <Alert role="status" className="rounded-xl font-sans">
                    <AlertDescription className="font-sans text-xs">{activeDetail.incompleteNote}</AlertDescription>
                  </Alert>
                )}

                <section className="flex flex-col gap-2">
                  <h3 className="text-sm font-medium text-foreground">{t('Operation context')}</h3>
                  <dl className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-xl border bg-card p-3 text-xs">
                    <Fact label={t('Session')} value={activeDetail.sessionId} mono />
                    <Fact label={t('Turn')} value={activeDetail.turnId} mono />
                    <Fact label={t('Tool call')} value={activeDetail.toolCallId} mono />
                    <Fact label={t('Agent')} value={activeDetail.agent} mono />
                    <Fact label={t('Operation')} value={activeDetail.operation} mono />
                    <Fact label={t('Project')} value={activeDetail.project} mono />
                    <Fact label={t('Branch')} value={activeDetail.branch} mono />
                    <Fact label={t('Workspace')} value={activeDetail.workspace} mono />
                    <Fact label={t('Commit')} value={activeDetail.commitId} mono />
                    <Fact label={t('Duration')} value={durationLabel(activeDetail.duration)} mono />
                    {activeDetail.exitCode !== null && <Fact label={t('Exit code')} value={String(activeDetail.exitCode)} mono />}
                  </dl>
                </section>

                {activeDetail.argv && (
                  <section className="flex flex-col gap-1.5">
                    <h3 className="text-sm font-medium text-foreground">{t('Command arguments (redacted)')}</h3>
                    <div className="max-h-36 overflow-auto rounded-xl border bg-(--code-background) p-3 font-mono text-xs whitespace-pre-wrap break-all">
                      {activeDetail.argv.join(' ')}
                    </div>
                  </section>
                )}

                <section className="flex flex-col gap-1.5">
                  <h3 className="text-sm font-medium text-foreground">
                    {activeDetail.sourceKind === 'journal' ? t('Recorded file paths') : t('Commit file changes')}
                  </h3>
                  {activeDetail.paths.length > 0 ? (
                    <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto rounded-xl border bg-card p-3 font-mono text-xs">
                      {activeDetail.paths.map((file) => <li key={file} className="break-all">{file}</li>)}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">
                      {activeDetail.commitId
                        ? t('Paths are not listed on this row; open the Commit in History to inspect its confirmed file diff.')
                        : t('No file paths were recorded for this operation.')}
                    </p>
                  )}
                </section>

                <section className="flex flex-col gap-1.5">
                  <h3 className="text-sm font-medium text-foreground">{t('Attribution evidence')} · {t(attributionLook(activeDetail.attribution.type).label)}</h3>
                  <ul className="list-disc pl-4 font-sans text-xs text-muted-foreground">
                    {activeDetail.attribution.evidence.map((item) => <li key={item} className="font-sans leading-relaxed">{item}</li>)}
                  </ul>
                </section>

                <div className="flex flex-wrap gap-2 pt-1">
                  {activeDetail.sessionId && onOpenSession && (
                    <Button size="sm" className="rounded-lg" onClick={() => { setDetailOpen(false); onOpenSession(activeDetail.sessionId!) }}>
                      <Bot data-icon="inline-start" />{t('Open Session page')}
                    </Button>
                  )}
                  {canOpenCommit(activeDetail) && (
                    <Button size="sm" variant="outline" className="rounded-lg" onClick={() => { setDetailOpen(false); openCommitOf(activeDetail) }}>
                      <GitCommitHorizontal data-icon="inline-start" />{t('Open Commit in History')}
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

function Fact({ label, value, mono }: { label: string; value: string | null; mono?: boolean }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={mono ? 'font-mono text-xs break-all' : 'font-sans break-words'}>{value ?? '—'}</dd>
    </>
  )
}
