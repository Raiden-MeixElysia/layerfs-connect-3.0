// Trajectory: what each Session did in this project, step by step, the Session with the newest
// step first. One search field and one menu narrow it; a saved Session can be imported.
import { useMemo, useState } from 'react'
import { FolderMove, Hierarchy3 } from '@/components/icons'

import { ActivityLog } from '@/components/activity/activity-log'
import { OUTCOMES } from '@/components/activity/activity-page'
import { readJournal } from '@/components/activity/read'
import { SearchField } from '@/components/projects/history/parts'
import { AsyncBanner, Empty, LoadError, Loading } from '@/components/projects/states'
import { ImportSessionDialog } from '@/components/sessions/import-session-dialog'
import { useHostBridgeState } from '@/components/shared/host-status-badge'
import { ViewMenu } from '@/components/shared/view-menu'
import { Button } from '@/components/ui/button'
import { bySession, type EntryGroup, entryMatches } from '@/data/activity'
import { useHostQuery, usePoll } from '@/host/use-host'
import { useI18n } from '@/i18n'
import { useKept } from '@/lib/use-kept'

const CALLERS = [
  { value: 'all', label: 'All callers' },
  { value: 'agent', label: 'Agent' },
  { value: 'host', label: 'Host' },
  { value: 'background', label: 'Background' },
]
const KINDS = [
  { value: 'all', label: 'All kinds' },
  { value: 'file', label: 'File operations' },
  { value: 'branch', label: 'Branch operations' },
  { value: 'commit', label: 'Commit operations' },
  { value: 'workspace', label: 'Workspace operations' },
  { value: 'sandbox', label: 'Sandbox operations' },
  { value: 'other', label: 'Other LayerFS calls' },
]

interface TrajectoryTabProps {
  project: string
  onOpenSession?: (sessionId: string, title?: string) => void
  onOpenCommit?: (branch: string | undefined, commitId: string) => void
}

export function TrajectoryTab({ project, onOpenSession, onOpenCommit }: TrajectoryTabProps) {
  const { t } = useI18n()
  const bridge = useHostBridgeState()
  const place = `trajectory:${project}`
  const [outcome, setOutcome] = useKept(`${place}:outcome`, 'all')
  const [caller, setCaller] = useKept(`${place}:caller`, 'all')
  const [category, setCategory] = useKept(`${place}:category`, 'all')
  const [query, setQuery] = useKept(`${place}:query`, '')
  const [importOpen, setImportOpen] = useState(false)

  const asked = (value: string) => (value === 'all' ? undefined : value)
  const page = useHostQuery(
    () => readJournal({ project, limit: 300, outcome: asked(outcome), caller: asked(caller), category: asked(category) }),
    [project, outcome, caller, category],
    [place, outcome, caller, category].join(':'),
  )
  usePoll(page.reload, 8000, !page.error)
  const sessions = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return bySession((page.data?.entries ?? []).filter((entry) => entryMatches(entry, needle)))
  }, [page.data, query])
  const narrowed = [outcome, caller, category].some((value) => value !== 'all')

  const heading = ({ key, entries }: EntryGroup) => {
    if (!key) return t('No Session')
    const title = entries[0].sessionTitle || key
    if (!onOpenSession) return title
    return (
      <button type="button" title={key} onClick={() => onOpenSession(key, entries[0].sessionTitle ?? undefined)} className="max-w-full rounded-md text-left outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">
        <span data-carry={`title:${key}`}>{title}</span>
      </button>
    )
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-8">
      <div className="flex min-w-0 items-center gap-3">
        <SearchField label={t('Search trajectory')} value={query} onChange={setQuery} className="w-56" />
        <ViewMenu
          label={t('Filters')}
          narrowed={narrowed}
          parts={[
            { label: t('Caller'), value: caller, options: CALLERS, onChange: setCaller },
            { label: t('Operation kind'), value: category, options: KINDS, onChange: setCategory },
            { label: t('Outcome'), value: outcome, options: OUTCOMES, onChange: setOutcome },
          ]}
          loading={page.loading}
          onRefresh={page.reload}
        />
        <Button variant="ghost" className="ml-auto text-muted-foreground" onClick={() => setImportOpen(true)}><FolderMove data-icon="inline-start" />{t('Import session')}</Button>
      </div>
      <ImportSessionDialog
        project={project}
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={(sessionId) => {
          setImportOpen(false)
          page.reload()
          onOpenSession?.(sessionId)
        }}
      />

      {bridge.state === 'reconnecting' && <AsyncBanner kind="reconnecting" />}
      {page.data && page.error && <AsyncBanner kind="stale" detail={page.error.message} />}
      {page.data && page.data.errors.length > 0 && <AsyncBanner kind="partial" detail={page.data.errors.join(' · ')} />}

      {!page.data ? (
        page.error ? <LoadError error={page.error} what={t('Trajectory')} onRetry={page.reload} /> : <Loading label={t('Reading agent trajectory…')} />
      ) : sessions.length === 0 ? (
        <Empty
          icon={Hierarchy3}
          title={query || narrowed ? t('No operations match these filters') : t('No agent operations recorded yet')}
          action={query || narrowed ? <Button variant="outline" size="sm" onClick={() => { setQuery(''); setOutcome('all'); setCaller('all'); setCategory('all') }}>{t('Clear filters')}</Button> : undefined}
        />
      ) : (
        <ActivityLog
          groups={sessions}
          heading={heading}
          aside="wide"
          time="ago"
          branch={null}
          hide={{ project: true, session: true }}
          onOpenSession={onOpenSession}
          openVersion={(entry) => { const { commitId } = entry; return commitId && onOpenCommit ? () => onOpenCommit(entry.branch ?? undefined, commitId) : null }}
        />
      )}
    </div>
  )
}
