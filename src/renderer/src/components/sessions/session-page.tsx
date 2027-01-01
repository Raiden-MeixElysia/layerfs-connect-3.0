// A recorded Session: the versions it is linked to, then what it did, day by day. Read-only. What
// kind of Session it was is behind the header's facts button; keeping its record is in the menu.
import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, AlertTriangle, ArrowsRotate, Database, DownloadSquare, HelpCircle, Hierarchy3, type IconType, MoreH } from '@/components/icons'
import type { SessionRecordDetail } from '@shared/session-api'
import type { JournalPage } from '@shared/connect-data'
import { projectLabel, type TracePage } from '@shared/host-api'

import { ActivityLog } from '@/components/activity/activity-log'
import { journalEntry } from '@/components/activity/read'
import { PageHeader } from '@/components/motion/page-header'
import { AsyncBanner, Empty, LoadError, Loading } from '@/components/projects/states'
import { outcomeOfTrace, type SessionVersion, useSessionVersions } from '@/components/sessions/session-versions'
import { sessionMetrics } from '@/components/sessions/session-metrics'
import { Attribution, AttributionBadge } from '@/components/shared/attribution-badge'
import { CommitDiffSection } from '@/components/shared/commit-diff-view'
import { type FactItem, FactsButton } from '@/components/shared/facts-button'
import { useHostBridgeState } from '@/components/shared/host-status-badge'
import { FactLink, Line, LineFacts, LineGroup, LineName, Lines } from '@/components/shared/lines'
import { Notice } from '@/components/shared/notice'
import { OutcomeBadge } from '@/components/shared/outcome-badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { type ActivityEntry, byDay } from '@/data/activity'
import { ago, dayWords, shortId, when } from '@/data/format'
import { host, type SessionPersistence, uncertainError } from '@/host/client'
import { useHostQuery, usePoll } from '@/host/use-host'
import { t, useI18n } from '@/i18n'
import { useKeptScroll } from '@/lib/use-kept'

function messageOf(value: unknown): string | null {
  if (!value) return null
  if (typeof value === 'string') return value
  if (typeof value === 'object' && 'message' in value && typeof value.message === 'string') return value.message
  return JSON.stringify(value)
}

const reasonError = (reason: unknown): Error => (reason instanceof Error ? reason : new Error(String(reason)))

type Keep = 'save' | 'reconcile'

interface SessionPageProps {
  sessionId: string
  /** Its title as the page before showed it, until the record is read. */
  title?: string
  back: { label: string; onBack: () => void; carry?: string }
  onOpenProject: (project: string) => void
  onOpenCommit: (project: string, branch: string | undefined, commitId: string) => void
}

export function SessionPage({ sessionId, title, back, onOpenProject, onOpenCommit }: SessionPageProps) {
  const { t } = useI18n()
  const query = useHostQuery(async () => {
    const settled = await Promise.allSettled([
      host.session(sessionId),
      host.sessionTrace(sessionId, { limit: 300 }),
      host.journal({ session: sessionId, limit: 500 }),
      host.sessionPersistence(sessionId),
    ] as const)
    return { id: sessionId, settled }
  }, [sessionId], `session:${sessionId}`)

  const answer = query.data?.id === sessionId ? query.data : undefined
  const good = answer?.settled[0].status === 'fulfilled' ? answer : undefined
  const lastGood = useRef<typeof good>(undefined)
  useEffect(() => { if (good) lastGood.current = good }, [good])
  const shown = good ?? (lastGood.current?.id === sessionId ? lastGood.current : undefined)
  const session = shown?.settled[0].status === 'fulfilled' ? shown.settled[0].value : undefined
  const failure = answer?.settled[0].status === 'rejected' ? reasonError(answer.settled[0].reason) : query.error
  usePoll(query.reload, 5000, session?.state === 'running')

  if (!shown || !session)
    return (
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <PageHeader sticky motion={false} size="md" width="max-w-none" back={back} carry={`title:${sessionId}`} title={title ?? t('Session')} />
        <div className="mx-auto w-full min-w-0 max-w-none px-8 pt-2 pb-12 @min-[56rem]/workspace:px-12">
          {failure ? <LoadError error={failure} what={t('Session')} onRetry={query.reload} /> : <Loading label={t('Reading Session…')} />}
        </div>
      </div>
    )

  const [, trace, journal, persistence] = shown.settled
  return (
    <SessionBody
      session={session}
      back={back}
      trace={trace.status === 'fulfilled' ? trace.value : undefined}
      journal={journal.status === 'fulfilled' ? journal.value : undefined}
      persistence={persistence.status === 'fulfilled' ? persistence.value : undefined}
      unread={[
        trace.status === 'rejected' ? `${t('Trace')}: ${reasonError(trace.reason).message}` : null,
        journal.status === 'rejected' ? `${t('Operation journal')}: ${reasonError(journal.reason).message}` : null,
        persistence.status === 'rejected' ? `${t('Persistence')}: ${reasonError(persistence.reason).message}` : null,
        journal.status === 'fulfilled' && journal.value.errors.length > 0 ? t('{n} journal sources could not be read', { n: journal.value.errors.length }) : null,
      ].filter((s): s is string => s !== null)}
      stale={failure}
      loading={query.loading}
      onReload={query.reload}
      onOpenProject={onOpenProject}
      onOpenCommit={onOpenCommit}
    />
  )
}

interface SessionBodyProps {
  session: SessionRecordDetail
  back: SessionPageProps['back']
  trace: TracePage | undefined
  journal: JournalPage | undefined
  persistence: SessionPersistence | undefined
  /** What could not be read, each in a few words. */
  unread: string[]
  stale: Error | undefined
  loading: boolean
  onReload: () => void
  onOpenProject: SessionPageProps['onOpenProject']
  onOpenCommit: SessionPageProps['onOpenCommit']
}

function SessionBody({ session, back, trace, journal, persistence, unread, stale, loading, onReload, onOpenProject, onOpenCommit }: SessionBodyProps) {
  const { t } = useI18n()
  const bridge = useHostBridgeState()
  const project = session.project ?? session.scenario?.project ?? null
  const { versions, error: linksError, failures } = useSessionVersions(session, project, trace, journal)
  const [keeping, setKeeping] = useState<Keep | null>(null)
  const [refused, setRefused] = useState<{ action: Keep; error: Error; uncertain: boolean } | null>(null)
  const keep = async (action: Keep) => {
    setKeeping(action)
    setRefused(null)
    try {
      await host.sessionPersistenceAction(session.id, action)
    } catch (reason) {
      setRefused({ action, error: reasonError(reason), uncertain: uncertainError(reason) })
    } finally {
      setKeeping(null)
      onReload()
    }
  }
  const days = useMemo(() => byDay(journal?.items.length ? journal.items.map(journalEntry) : (trace?.records ?? []).map(traceEntry).reverse()), [journal, trace])
  const openVersion = (owner: string | null, branch: string | null, id: string | null) => {
    const target = owner ?? project
    return target && id ? () => onOpenCommit(target, branch ?? undefined, id) : null
  }
  const branch = session.workspace?.branch
  const scroller = useKeptScroll(`session:${session.id}`)

  return (
    <div {...scroller} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <PageHeader
        sticky
        motion={false}
        size="md"
        width="max-w-none"
        back={back}
        carry={`title:${session.id}`}
        title={session.title || t('Untitled session')}
        badges={
          <>
            {project && <button type="button" title={project} onClick={() => onOpenProject(project)} className="rounded-md text-base text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">{projectLabel(project)}</button>}
            {branch && <span className="text-base text-muted-foreground">{branch}</span>}
            {(session.state === 'running' || session.state === 'error') && <OutcomeBadge outcome={session.state} />}
          </>
        }
        actions={
          <>
            <FactsButton label={t('Session facts')} facts={factsOf(session, trace, persistence)} />
            <SessionMenu persistence={persistence} keeping={keeping} loading={loading} onKeep={keep} onReload={() => { setRefused(null); onReload() }} />
          </>
        }
      />
      <div className="mx-auto flex w-full min-w-0 max-w-none flex-col gap-12 px-8 pt-2 pb-12 @min-[56rem]/workspace:px-12">
        <div className="flex flex-col gap-4 empty:hidden">
          {bridge.state === 'reconnecting' && <AsyncBanner kind="reconnecting" />}
          {stale && <AsyncBanner kind="stale" detail={stale.message} />}
          {(unread.length > 0 || linksError || failures > 0) && (
            <AsyncBanner kind="partial" detail={[...unread.slice(0, 2), linksError?.message, failures > 0 ? t('{n} Commit version-link lookups failed; attribution falls back to session journal/trace evidence.', { n: failures }) : null].filter(Boolean).join(' · ')} />
          )}
          {troublesOf(session, trace, persistence).map((trouble) => <Notice key={trouble.title} tone={trouble.tone} icon={trouble.icon} title={trouble.title}>{trouble.text}</Notice>)}
          {refused && (
            <LoadError
              error={refused.error}
              what={t('Session persistence')}
              title={refused.uncertain ? t('Persistence result is unknown') : t('Persistence action failed')}
              uncertain={refused.uncertain}
              mutation
              onRetry={() => void keep(refused.action)}
            />
          )}
        </div>
        {versions.length > 0 && (
          <Lines>
            <LineGroup heading={t('Versions')} label={t('Session Commits')}>
              {versions.map((v) => <VersionLine key={v.id} version={v} sessionId={session.id} project={project} onOpen={openVersion(v.project, v.branch, v.id)} />)}
            </LineGroup>
          </Lines>
        )}
        {days.length > 0 && (
          <ActivityLog
            groups={days}
            heading={(day) => dayWords(day.entries[0].at)}
            time="clock"
            branch={branch ?? null}
            hide={{ project: true, session: true }}
            openVersion={(entry) => openVersion(entry.project, entry.branch, entry.commitId)}
          />
        )}
        {versions.length === 0 && days.length === 0 && <Empty icon={Hierarchy3} title={t('No Session operations or trace steps have been recorded yet.')} />}
      </div>
    </div>
  )
}

/** A trace step as a log entry: what a Session without an operation journal still tells. */
const traceEntry = (record: TracePage['records'][number]): ActivityEntry => ({
  key: `trace:${record.id}`,
  at: record.start,
  sessionId: null,
  sessionTitle: null,
  agent: null,
  turnId: `turn-${record.turn}`,
  toolCallId: null,
  operation: record.tool ?? record.kind,
  title: record.title,
  project: null,
  branch: null,
  workspace: null,
  outcome: outcomeOfTrace(record.status),
  errorCode: null,
  errorMessage: record.error ?? null,
  commitId: null,
  attribution: { type: 'unknown', source: 'layerfs-connect', evidence: [] },
  duration: record.ms ?? null,
  paths: [],
  exitCode: null,
})

const RELATION: Record<SessionVersion['relation'], string | null> = {
  created: null,
  referenced: 'Referenced',
  reported: 'Reported link',
  'workspace-head': 'Workspace head',
}

interface VersionLineProps {
  version: SessionVersion
  sessionId: string
  project: string | null
  onOpen: (() => void) | null
}

/** A version: its id, and how it is linked. A link that is not plainly "made here" says what it is. */
function VersionLine({ version: v, sessionId, project, onOpen }: VersionLineProps) {
  const { t } = useI18n()
  const relation = RELATION[v.relation]
  const elsewhere = v.producerSessionId && v.producerSessionId !== sessionId ? v.producerSessionId : null
  const owner = v.project ?? project
  return (
    <Line
      id={`${sessionId}:${v.id}`}
      columns="grid-cols-[minmax(0,1fr)_minmax(0,11rem)_6rem]"
      inset="col-span-3"
      details={
        <>
          <LineFacts
            facts={[
              { label: t('Commit'), value: onOpen ? <FactLink mono title={t('Open in History')} onClick={onOpen}>{v.id}</FactLink> : <code>{v.id}</code> },
              { label: t('Branch'), value: v.branch },
              { label: t('Operations'), value: v.methods.length > 0 && <code>{v.methods.join(', ')}</code> },
              { label: t('Tool call'), value: v.toolCallId && <code>{v.toolCallId}</code> },
              { label: t('Workspace'), value: v.workspace && <code>{v.workspace}</code> },
              { label: t('Other producer'), value: elsewhere && <code>{elsewhere}</code> },
              { label: t('Attribution type'), value: <Attribution attribution={v.attribution} versionId={v.id} /> },
            ]}
          />
          {v.branch && owner && <CommitDiffSection project={owner} branch={v.branch} commitId={v.id} />}
        </>
      }
    >
      <span className="flex min-w-0 items-center gap-4">
        <LineName className="font-mono text-sm" title={v.id}>{shortId(v.id)}</LineName>
        {relation && <span className="truncate text-sm text-muted-foreground">{t(relation)}</span>}
        {v.outcome !== null && v.outcome !== 'success' && <OutcomeBadge outcome={v.outcome} errorCode={v.errorCode} />}
      </span>
      <AttributionBadge type={v.attribution.type} source={v.attribution.source} evidence={v.attribution.evidence} compact />
      <span className="truncate text-right text-sm text-muted-foreground tabular-nums" title={when(v.at)}>{v.at ? ago(v.at) : ''}</span>
    </Line>
  )
}

interface SessionMenuProps {
  persistence: SessionPersistence | undefined
  keeping: Keep | null
  loading: boolean
  onKeep: (action: Keep) => void
  onReload: () => void
}

function SessionMenu({ persistence, keeping, loading, onKeep, onReload }: SessionMenuProps) {
  const { t } = useI18n()
  const cannot = keeping !== null || !persistence?.portable
  const why = persistence && !persistence.portable ? t('Only Sessions attached to a project can be saved to a Session branch.') : undefined
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={t('More actions')} title={t('More actions')}><MoreH aria-hidden="true" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuItem disabled={cannot} title={why} onSelect={() => onKeep('save')}><DownloadSquare aria-hidden="true" />{t('Save now')}</DropdownMenuItem>
          <DropdownMenuItem disabled={cannot} title={why} onSelect={() => onKeep('reconcile')}><Database aria-hidden="true" />{t('Reconcile')}</DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem disabled={loading} onSelect={onReload}><ArrowsRotate aria-hidden="true" />{t('Refresh')}</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const KEPT: Record<string, string> = {
  saved: 'Saved',
  saving: 'Saving',
  conflict: 'Ownership conflict',
  'save-unknown': 'Save result unknown',
  failed: 'Save failed',
}
const keptWords = (state: string) => t(KEPT[state] ?? 'Local changes pending')

const LOCAL_ONLY: Record<string, string> = {
  simulation: 'Simulation Session (local record only)',
  scenario: 'Scenario Session before project binding',
  'no-project': 'Session is not attached to a project',
}

function factsOf(session: SessionRecordDetail, trace: TracePage | undefined, persistence: SessionPersistence | undefined): FactItem[] {
  const { turns, toolCalls } = sessionMetrics(session, trace)
  const lastStep = trace?.records.findLast((row) => row.start !== null)
  const ended = lastStep?.start != null ? lastStep.start + (lastStep.ms ?? 0) : session.updated
  const kept = persistence && (persistence.local_only ? t(LOCAL_ONLY[persistence.local_only] ?? persistence.local_only) : keptWords(persistence.state))
  const facts: { label: string; value: FactItem['value'] | false | undefined }[] = [
    { label: t('Agent'), value: [session.provider, session.modelId].filter(Boolean).join(' ') || trace?.agents.find((agent) => agent.parent === null)?.name || t('Unknown') },
    { label: t('Started'), value: when(session.created) },
    { label: t('Ended'), value: session.state === 'running' ? t('Running (not ended)') : when(ended) },
    { label: t('Turns'), value: String(turns) },
    { label: t('Tool calls'), value: String(toolCalls) },
    { label: t('Workspace'), value: session.workspace?.path ? <code>{session.workspace.path}</code> : session.workspace?.sandbox },
    { label: t('Persistence'), value: kept && persistence && `${kept} · ${persistence.saved_through} / ${persistence.last_seq}` },
    { label: t('Session Branch'), value: persistence?.branch ?? persistence?.store?.branch },
    { label: 'id', value: <code>{session.id}</code> },
  ]
  return facts.filter((fact): fact is FactItem => Boolean(fact.value))
}

interface Trouble {
  tone: 'warning' | 'danger'
  icon: IconType
  title: string
  text?: string
}

/** What went wrong in the Session or in keeping its record; a Session that ended well has none. */
function troublesOf(session: SessionRecordDetail, trace: TracePage | undefined, persistence: SessionPersistence | undefined): Trouble[] {
  const failed = (trace?.records ?? []).filter((row) => row.status === 'failed' && row.error)
  const kept = persistence && messageOf(persistence.error ?? persistence.conflict)
  const troubles: (Trouble | false | '' | null | undefined)[] = [
    session.recovery.required && { tone: 'warning', icon: AlertTriangle, title: t('Recovery required') },
    session.error && { tone: 'danger', icon: AlertCircle, title: t('Session error'), text: session.error },
    session.workspace?.error && { tone: 'danger', icon: AlertCircle, title: t('Workspace error'), text: session.workspace.error },
    failed.length > 0 && { tone: 'danger', icon: AlertCircle, title: t('{n} failed trace steps in loaded trace', { n: failed.length }), text: failed.slice(-4).reverse().map((row) => `${row.tool ?? row.kind}: ${row.error}`).join('\n') },
    persistence && ['conflict', 'failed', 'save-unknown'].includes(persistence.state) && {
      tone: persistence.state === 'failed' ? 'danger' : 'warning',
      icon: persistence.state === 'save-unknown' ? HelpCircle : AlertTriangle,
      title: keptWords(persistence.state),
      text: kept ?? undefined,
    },
  ]
  return troubles.filter((trouble): trouble is Trouble => Boolean(trouble))
}
