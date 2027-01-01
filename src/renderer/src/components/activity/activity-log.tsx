// What LayerFS was asked to do, one line each: when, what in plain words, and where. A line says
// how it ended only when that was not a plain success; the rest of what was recorded is inside it.
// A log is long and little of it changes at a time: a line is drawn again only when its entry is another.
import { memo, type ReactNode, useMemo, useRef } from 'react'

import { Attribution } from '@/components/shared/attribution-badge'
import { durationLabel } from '@/components/shared/attribution-utils'
import { Ago } from '@/components/shared/ago'
import { FactLink, Line, LineFacts, LineGroup, LineName, Lines } from '@/components/shared/lines'
import { normalizeOutcome, OutcomeBadge } from '@/components/shared/outcome-badge'
import type { ActivityEntry, EntryGroup } from '@/data/activity'
import { shortId, when } from '@/data/format'
import { operationWords } from '@/data/operations'
import { localeTag, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

interface LogProps {
  groups: readonly EntryGroup[]
  heading: (group: EntryGroup) => ReactNode
  aside?: 'narrow' | 'wide'
  /** A line's time: the clock under a day's heading, or how long ago under any other. */
  time: 'clock' | 'ago'
  /** Left out where the page or the heading already says it. */
  hide?: { project?: boolean; session?: boolean }
  /** One Session keeps to a Branch for long: name it only where it changes from this one, or from the line above. */
  branch?: string | null
  onOpenSession?: (sessionId: string, title?: string) => void
  /** Opens an entry's version in History; null when it has none that can be opened. */
  openVersion: (entry: ActivityEntry) => (() => void) | null
}

const clock = (at: number) => new Intl.DateTimeFormat(localeTag(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at)

export function ActivityLog({ groups, heading, aside, branch, time, hide, onOpenSession, openVersion }: LogProps) {
  const quiet = branch !== undefined
  // The lines get the same ways on all along, which lead where the page leads now.
  const latest = useRef({ onOpenSession, openVersion })
  latest.current = { onOpenSession, openVersion }
  const open = useMemo((): Ways => ({ session: (id, title) => latest.current.onOpenSession?.(id, title), version: (entry) => latest.current.openVersion(entry) }), [])
  const times = new Map<string, number>()
  return (
    <Lines>
      {groups.map((group) => {
        // A day may come twice where entries are not in the order of their time.
        const nth = times.get(group.key) ?? 0
        times.set(group.key, nth + 1)
        return (
          <LineGroup key={`${group.key}:${nth}`} heading={heading(group)} aside={aside}>
            {group.entries.map((e, i) => <Entry key={e.key} entry={e} branch={quiet && e.branch === (group.entries[i - 1]?.branch ?? branch) ? null : e.branch} time={time} noProject={!!hide?.project} noSession={!!hide?.session} leads={!!onOpenSession} open={open} />)}
          </LineGroup>
        )
      })}
    </Lines>
  )
}

interface Ways {
  session: (sessionId: string, title?: string) => void
  version: LogProps['openVersion']
}

interface EntryProps {
  entry: ActivityEntry
  /** As the line names it; null when it does not. */
  branch: string | null
  time: LogProps['time']
  noProject: boolean
  noSession: boolean
  /** A Session can be opened from here. */
  leads: boolean
  open: Ways
}

const CLOCK = 'grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,12rem)]'

const Entry = memo(function Entry({ entry: e, branch, time, noProject, noSession, leads, open }: EntryProps) {
  const { t } = useI18n()
  const known = operationWords(e.operation)
  const words = known ? t(known) : e.title
  const project = noProject ? null : e.project?.slice(e.project.lastIndexOf('/') + 1)
  const session = noSession ? null : e.sessionId
  return (
    <Line
      id={e.key}
      columns={time === 'ago' ? 'grid-cols-[7rem_minmax(0,1fr)_minmax(0,10rem)]' : noSession ? CLOCK : cn(CLOCK, '@min-[52rem]/lines:grid-cols-[4.5rem_minmax(0,1fr)_13rem_minmax(0,9rem)]')}
      inset="col-span-2 col-start-2 @min-[52rem]/lines:col-end-[-1]"
      details={<Recorded entry={e} session={session} onOpenSession={leads ? open.session : undefined} onOpenVersion={open.version(e)} branch={branch} />}
    >
      <time dateTime={e.at === null ? undefined : new Date(e.at).toISOString()} title={when(e.at)} className="truncate text-sm text-muted-foreground tabular-nums">
        {e.at === null ? '—' : time === 'ago' ? <Ago at={e.at} /> : clock(e.at)}
      </time>
      <span className="flex min-w-0 items-center gap-3">
        <LineName className={words ? 'shrink-0' : 'font-mono text-sm font-normal'}>{words ?? e.operation.replace(/^layerfs /, '')}</LineName>
        {normalizeOutcome(e.outcome, e.errorCode) !== 'success' && <OutcomeBadge outcome={e.outcome} className="shrink-0" />}
        {e.paths.length > 0 && (
          <span className="min-w-0 truncate font-mono text-sm text-muted-foreground" title={e.paths.join('\n')}>
            {e.paths[0]}{e.paths.length > 1 && ` +${e.paths.length - 1}`}
          </span>
        )}
      </span>
      <span className="flex min-w-0 gap-2 text-sm" title={[e.project, e.branch].filter(Boolean).join(' · ')}>
        {project && <span className="truncate">{project}</span>}
        {branch && <span className="truncate text-muted-foreground">{branch}</span>}
      </span>
      {!noSession && (
        <span className="relative z-10 hidden min-w-0 justify-self-end @min-[52rem]/lines:block">
          {session && (
            <button type="button" disabled={!leads} title={session} onClick={() => open.session(session, e.sessionTitle ?? undefined)} className="block max-w-full truncate rounded-md text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring enabled:hover:text-foreground">
              <span data-carry={`title:${session}`}>{e.sessionTitle || session}</span>
            </button>
          )}
        </span>
      )}
    </Line>
  )
})

interface RecordedProps extends Pick<EntryProps, 'entry' | 'branch'> {
  session: string | null
  onOpenSession: LogProps['onOpenSession']
  onOpenVersion: (() => void) | null
}

function Recorded({ entry: e, session, onOpenSession, onOpenVersion, branch }: RecordedProps) {
  const { t } = useI18n()
  return (
    <>
      {(e.errorMessage || e.errorCode) && (
        <p className="text-destructive [overflow-wrap:anywhere]">{e.errorCode && <span className="font-medium">{e.errorCode} </span>}{e.errorMessage}</p>
      )}
      {e.note && <p className="text-muted-foreground">{e.note}</p>}
      <LineFacts
        facts={[
          { label: t('Commit'), value: e.commitId && (onOpenVersion ? <FactLink mono title={e.commitId} onClick={onOpenVersion}>{shortId(e.commitId)}</FactLink> : <code title={e.commitId}>{shortId(e.commitId)}</code>) },
          { label: t('Session'), value: session && (onOpenSession ? <FactLink title={session} onClick={() => onOpenSession(session, e.sessionTitle ?? undefined)}>{e.sessionTitle || session}</FactLink> : e.sessionTitle || session) },
          { label: t('Attribution type'), value: e.commitId && <Attribution attribution={e.attribution} versionId={e.commitId} /> },
          { label: t(e.argv ? 'Command' : 'Operation'), value: <code>{e.argv ? e.argv.join(' ') : e.operation}</code> },
          { label: t('Branch'), value: branch === null && e.branch },
          { label: t('Workspace'), value: e.workspace },
          { label: t('Agent'), value: e.agent },
          { label: t('Turn'), value: e.turnId && <code>{e.turnId}</code> },
          { label: t('Tool call'), value: e.toolCallId && <code>{e.toolCallId}</code> },
          { label: t('Duration'), value: e.duration !== null && durationLabel(e.duration) },
          { label: t('Exit code'), value: e.exitCode !== null && String(e.exitCode) },
          { label: t('Changed files'), value: e.paths.length > 1 && <ul className="max-h-40 overflow-y-auto font-mono">{e.paths.map((path) => <li key={path}>{path}</li>)}</ul> },
        ]}
      />
    </>
  )
}
