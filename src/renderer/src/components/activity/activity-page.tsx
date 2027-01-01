// Activity: everything LayerFS was asked to do, by day. On its own page it covers every project;
// as a project's tab, that project's. One search field and one menu narrow it.
import { useMemo } from 'react'
import { AlertTriangle, Hierarchy3, TerminalSquare } from '@/components/icons'

import { ActivityLog } from '@/components/activity/activity-log'
import { type ActivityRead, readCli, readJournal } from '@/components/activity/read'
import { PageHeader } from '@/components/motion/page-header'
import { SearchField } from '@/components/projects/history/parts'
import { AsyncBanner, Empty, LoadError, Loading } from '@/components/projects/states'
import { useHostBridgeState } from '@/components/shared/host-status-badge'
import { normalizeOutcome } from '@/components/shared/outcome-badge'
import { ViewMenu } from '@/components/shared/view-menu'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { type ActivityEntry, byDay, entryMatches } from '@/data/activity'
import { dayWords } from '@/data/format'
import { useHostQuery, usePoll } from '@/host/use-host'
import { useI18n } from '@/i18n'
import { useKept, useKeptScroll } from '@/lib/use-kept'

type Source = 'journal' | 'cli'

const SOURCES = [
  { value: 'journal', label: 'Session operation journal' },
  { value: 'cli', label: 'LayerFS CLI calls' },
]
const ORIGINS = [
  { value: 'all', label: 'All activity' },
  { value: 'user', label: 'Desktop actions' },
  { value: 'background', label: 'Background calls' },
]
export const OUTCOMES = [
  { value: 'all', label: 'All outcomes' },
  { value: 'success', label: 'Success' },
  { value: 'failed', label: 'Failed' },
  { value: 'refused', label: 'Refused' },
  { value: 'running', label: 'Running' },
  { value: 'unknown', label: 'Unknown result' },
]
const NO_CLI = { value: 'no-cli', label: 'No CLI launched' }

interface ActivityPageProps {
  project?: string
  embedded?: boolean
  onOpenSession?: (id: string, title?: string) => void
  onOpenCommit?: (project: string, branch: string | undefined, commitId: string) => void
}

export function ActivityPage({ project, embedded = false, onOpenSession, onOpenCommit }: ActivityPageProps) {
  const { t } = useI18n()
  const bridge = useHostBridgeState()
  const place = `activity:${project ?? ''}`
  const [source, setSource] = useKept<Source>(`${place}:source`, 'journal')
  const [origin, setOrigin] = useKept(`${place}:origin`, 'all')
  const [outcome, setOutcome] = useKept(`${place}:outcome`, 'all')
  const [query, setQuery] = useKept(`${place}:query`, '')
  const scroller = useKeptScroll(place)

  const sig = JSON.stringify([source, project, source === 'cli' && origin, outcome])
  const page = useHostQuery<{ sig: string; value: ActivityRead }>(async () => ({
    sig,
    value: source === 'journal'
      ? await readJournal({ project, limit: 500, outcome: outcome === 'all' ? undefined : outcome })
      : await readCli(project, origin),
  }), [sig], `activity:${sig}`)
  usePoll(page.reload, 10_000, !page.error)

  const value = page.data?.sig === sig ? page.data.value : undefined
  const entries = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (value?.entries ?? []).filter((entry) => {
      // An action over several projects lists them all; one of its calls names its own.
      if (project && source === 'cli' && !entry.project?.split(', ').includes(project)) return false
      if (outcome !== 'all' && entry.outcome !== outcome && normalizeOutcome(entry.outcome, entry.errorCode) !== outcome) return false
      return entryMatches(entry, needle)
    })
  }, [value, query, outcome, project, source])
  const days = useMemo(() => byDay(entries), [entries])

  const openVersion = (entry: ActivityEntry) => {
    // Several projects on one entry: which one holds the version is not known.
    const target = project ?? (entry.project?.includes(', ') ? null : entry.project)
    const { commitId } = entry
    return target && commitId && onOpenCommit ? () => onOpenCommit(target, entry.branch ?? undefined, commitId) : null
  }
  const narrowed = outcome !== 'all' || origin !== 'all'
  const clear = () => { setQuery(''); setOutcome('all'); setOrigin('all') }
  const changeSource = (next: string) => {
    setSource(next as Source)
    setOrigin('all')
    if (next === 'journal' && outcome === NO_CLI.value) setOutcome('all')
  }

  const controls = (
    <div className="flex items-center gap-3">
      <SearchField label={t('Search activity')} value={query} onChange={setQuery} className="w-56" />
      <ViewMenu
        label={t('Source and filters')}
        narrowed={narrowed || source !== 'journal'}
        parts={[
          { label: t('Source'), value: source, options: SOURCES, onChange: changeSource },
          ...(source === 'cli' ? [{ label: t('Caller'), value: origin, options: ORIGINS, onChange: setOrigin }] : []),
          { label: t('Outcome'), value: outcome, options: source === 'cli' ? [...OUTCOMES, NO_CLI] : OUTCOMES, onChange: setOutcome },
        ]}
        loading={page.loading}
        onRefresh={page.reload}
      />
    </div>
  )
  const body = (
    <>
      {bridge.state === 'reconnecting' && <AsyncBanner kind="reconnecting" />}
      {value && page.error && <AsyncBanner kind="stale" detail={page.error.message} action={<Button variant="outline" size="sm" onClick={page.reload}>{t('Retry')}</Button>} />}
      {value?.warning && <Note icon={AlertTriangle}>{value.warning}</Note>}
      {value && value.errors.length > 0 && <AsyncBanner kind="partial" detail={value.errors.slice(0, 3).join(' · ')} />}
      {value?.actions && value.actions.matching > value.actions.read && (
        <Note icon={TerminalSquare}>{t('Showing every CLI invocation from the newest {n} matching actions ({total} actions match). Narrow the search or origin to inspect older actions.', { n: value.actions.read, total: value.actions.matching })}</Note>
      )}
      {!value ? (
        page.error ? <LoadError error={page.error} what={t('Activity')} onRetry={page.reload} /> : <Loading label={t('Reading activity…')} />
      ) : days.length === 0 ? (
        <Empty
          icon={Hierarchy3}
          title={query || narrowed ? t('No activity matches these filters') : source === 'journal' ? t('No session operations recorded yet') : t('No CLI calls recorded yet')}
          action={query || narrowed
            ? <Button variant="outline" size="sm" onClick={clear}>{t('Clear filters')}</Button>
            : source === 'journal' ? <Button variant="outline" size="sm" onClick={() => changeSource('cli')}>{t('Check LayerFS CLI calls')}</Button> : undefined}
        />
      ) : (
        <ActivityLog
          groups={days}
          heading={(day) => dayWords(day.entries[0].at)}
          time="clock"
          hide={{ project: !!project }}
          onOpenSession={onOpenSession}
          openVersion={openVersion}
        />
      )}
    </>
  )

  if (embedded) return <div className="flex min-w-0 flex-col gap-8">{controls}{body}</div>
  return (
    <div {...scroller} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <PageHeader sticky width="max-w-none" title={t('Activity')} carry="title:activity" actions={controls} />
      <div className="mx-auto flex w-full min-w-0 max-w-none flex-col gap-8 px-8 pt-2 pb-12 @min-[56rem]/workspace:px-12">{body}</div>
    </div>
  )
}

function Note({ icon: Icon, children }: { icon: typeof AlertTriangle; children: string }) {
  return (
    <Alert role="status" className="border-0 bg-transparent p-0">
      <Icon aria-hidden="true" />
      <AlertDescription className="text-sm break-words">{children}</AlertDescription>
    </Alert>
  )
}
