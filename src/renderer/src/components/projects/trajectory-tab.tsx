import { useMemo, useState } from 'react'
import {
  Bot,
  Box,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  FolderInput,
  FilePen,
  Folder,
  FolderTree,
  GitBranch,
  GitCommitHorizontal,
  RotateCw,
  Search,
  Server,
  Workflow,
  Wrench,
} from 'lucide-react'

import type { JournalRow } from '@shared/connect-data'
import { AttributionBadge, attributionLook } from '@/components/shared/attribution-badge'
import { durationLabel, journalAttribution, shortRef } from '@/components/shared/attribution-utils'
import { OutcomeBadge } from '@/components/shared/outcome-badge'
import { ImportSessionDialog } from '@/components/sessions/import-session-dialog'
import { useHostBridgeState } from '@/components/shared/host-status-badge'
import { AsyncBanner, Empty, LoadError, Loading } from '@/components/projects/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ago, when } from '@/data/format'
import { host } from '@/host/client'
import { useHostQuery, usePoll } from '@/host/use-host'
import { useI18n } from '@/i18n'

const CATEGORY_LOOK: Record<string, { icon: typeof Folder; label: string }> = {
  file: { icon: FilePen, label: 'File' },
  branch: { icon: GitBranch, label: 'Branch' },
  commit: { icon: GitCommitHorizontal, label: 'Commit' },
  workspace: { icon: FolderTree, label: 'Workspace' },
  sandbox: { icon: Box, label: 'Sandbox' },
  project: { icon: Folder, label: 'Project' },
  other: { icon: Wrench, label: 'LayerFS' },
}

const CALLER_LOOK: Record<string, { icon: typeof Bot; label: string }> = {
  agent: { icon: Bot, label: 'Agent' },
  host: { icon: Server, label: 'Host' },
  background: { icon: Cpu, label: 'Background' },
}

export function TrajectoryTab({ project, onOpenSession, onOpenCommit }: {
  project: string
  onOpenSession?: (sessionId: string) => void
  onOpenCommit?: (branch: string | undefined, commitId: string) => void
}) {
  const { t } = useI18n()
  const bridge = useHostBridgeState()
  const [outcome, setOutcome] = useState('all')
  const [caller, setCaller] = useState('all')
  const [category, setCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [importOpen, setImportOpen] = useState(false)

  const page = useHostQuery(
    () => host.journal({
      project,
      limit: 300,
      outcome: outcome === 'all' ? undefined : outcome,
      caller: caller === 'all' ? undefined : caller,
      category: category === 'all' ? undefined : category,
    }),
    [project, outcome, caller, category],
  )
  usePoll(page.reload, 8000, !page.error)

  const q = query.trim().toLowerCase()
  const items = useMemo(() => {
    const list = page.data?.items ?? []
    if (!q) return list
    return list.filter((row) => [
      row.agentTitle, row.sessionId, row.operation, row.branch, row.workspace, row.commitId, row.project,
      ...row.changedFiles,
    ].filter(Boolean).join(' ').toLowerCase().includes(q))
  }, [page.data, q])
  const hasUnknown = items.some((row) => row.outcome === 'unknown')

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="relative min-w-44 flex-1 basis-56">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label={t('Search trajectory')}
            placeholder={t('Search session, operation, branch, file…')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-8 rounded-lg pl-8 text-xs"
          />
        </div>
        <Select value={caller} onValueChange={setCaller}>
          <SelectTrigger size="sm" aria-label={t('Caller')} className="w-auto min-w-28 rounded-lg">
            <SelectValue placeholder={t('Caller')} />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">{t('All callers')}</SelectItem>
              <SelectItem value="agent">{t('Agent')}</SelectItem>
              <SelectItem value="host">{t('Host')}</SelectItem>
              <SelectItem value="background">{t('Background')}</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger size="sm" aria-label={t('Operation kind')} className="w-auto min-w-28 rounded-lg">
            <SelectValue placeholder={t('Category')} />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">{t('All kinds')}</SelectItem>
              <SelectItem value="file">{t('File operations')}</SelectItem>
              <SelectItem value="branch">{t('Branch operations')}</SelectItem>
              <SelectItem value="commit">{t('Commit operations')}</SelectItem>
              <SelectItem value="workspace">{t('Workspace operations')}</SelectItem>
              <SelectItem value="sandbox">{t('Sandbox operations')}</SelectItem>
              <SelectItem value="other">{t('Other LayerFS calls')}</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
        <Select value={outcome} onValueChange={setOutcome}>
          <SelectTrigger size="sm" aria-label={t('Outcome filter')} className="w-auto min-w-28 rounded-lg">
            <SelectValue placeholder={t('Outcome')} />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">{t('All outcomes')}</SelectItem>
              <SelectItem value="success">{t('Success')}</SelectItem>
              <SelectItem value="failed">{t('Failed')}</SelectItem>
              <SelectItem value="refused">{t('Refused')}</SelectItem>
              <SelectItem value="running">{t('Running')}</SelectItem>
              <SelectItem value="unknown">{t('Unknown result')}</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
        <Button type="button" variant="outline" size="sm" className="h-8 rounded-lg" onClick={() => setImportOpen(true)}>
          <FolderInput data-icon="inline-start" />
          {t('Import session')}
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-8 rounded-lg" disabled={page.loading} onClick={page.reload}>
          <RotateCw data-icon="inline-start" className={page.loading ? 'animate-spin motion-reduce:animate-none' : ''} />
          {t('Refresh')}
        </Button>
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
      {page.data && page.data.errors.length > 0 && (
        <AsyncBanner
          kind="partial"
          detail={page.data.errors.map((item) => `${shortRef(item.sessionId)} (${item.code})`).join(', ')}
        />
      )}
      {page.data && hasUnknown && <AsyncBanner kind="unknown" />}

      {page.error && !page.data ? (
        <LoadError error={page.error} what={t('Trajectory')} onRetry={page.reload} />
      ) : !page.data ? (
        <Loading label={t('Reading agent trajectory…')} />
      ) : items.length === 0 ? (
        <Empty
          icon={Workflow}
          title={q || outcome !== 'all' || caller !== 'all' || category !== 'all' ? t('No operations match these filters') : t('No agent operations recorded yet')}
          action={
            q || outcome !== 'all' || caller !== 'all' || category !== 'all'
              ? <Button variant="outline" size="sm" onClick={() => { setQuery(''); setOutcome('all'); setCaller('all'); setCategory('all') }}>{t('Clear filters')}</Button>
              : undefined
          }
        >
          {q || outcome !== 'all' || caller !== 'all' || category !== 'all'
            ? t('Try a broader search or clear one of the filters.')
            : t('Trajectory lists LayerFS calls made by external Agent sessions on this project (with Session, Turn, Tool call, Branch, Workspace, Commit, and outcome). Saved session branches can be imported from this project.')}
        </Empty>
      ) : (
        <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
          <Table className="min-w-[88rem] text-xs" aria-label={t('Agent operation trajectory')}>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8"><span className="sr-only">{t('Expand')}</span></TableHead>
                <TableHead className="whitespace-nowrap">{t('Time')}</TableHead>
                <TableHead>{t('Session')}</TableHead>
                <TableHead>{t('Turn')}</TableHead>
                <TableHead>{t('Tool call')}</TableHead>
                <TableHead>{t('Caller')}</TableHead>
                <TableHead>{t('Category')}</TableHead>
                <TableHead>{t('Operation')}</TableHead>
                <TableHead>{t('Project')}</TableHead>
                <TableHead>{t('Branch')}</TableHead>
                <TableHead>{t('Workspace')}</TableHead>
                <TableHead>{t('Outcome')}</TableHead>
                <TableHead>{t('Commit')}</TableHead>
                <TableHead>{t('Changed files')}</TableHead>
                <TableHead>{t('Duration')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((row) => {
                const isOpen = expanded === row.id
                const callerLook = CALLER_LOOK[row.caller] ?? { icon: Clock, label: row.caller || 'Unknown' }
                const CallerIcon = callerLook.icon
                const categoryLook = CATEGORY_LOOK[row.category] ?? CATEGORY_LOOK.other
                const CategoryIcon = categoryLook.icon
                return (
                  <TrajectoryRows
                    key={row.id}
                    row={row}
                    open={isOpen}
                    onToggle={() => setExpanded(isOpen ? null : row.id)}
                    callerLabel={t(callerLook.label)}
                    CallerIcon={CallerIcon}
                    categoryLabel={t(categoryLook.label)}
                    CategoryIcon={CategoryIcon}
                    onOpenSession={onOpenSession}
                    onOpenCommit={onOpenCommit}
                  />
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}

function TrajectoryRows({ row, open, onToggle, callerLabel, CallerIcon, categoryLabel, CategoryIcon, onOpenSession, onOpenCommit }: {
  row: JournalRow
  open: boolean
  onToggle: () => void
  callerLabel: string
  CallerIcon: typeof Bot
  categoryLabel: string
  CategoryIcon: typeof Folder
  onOpenSession?: (sessionId: string) => void
  onOpenCommit?: (branch: string | undefined, commitId: string) => void
}) {
  const { t } = useI18n()
  const attribution = journalAttribution(row)
  const projectName = row.project.includes('/') ? row.project.slice(row.project.lastIndexOf('/') + 1) : row.project
  return (
    <>
      <TableRow data-state={open ? 'selected' : undefined} onClick={onToggle} className="cursor-pointer align-top text-xs">
        <TableCell className="py-2 pr-0 pl-2">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-expanded={open}
            aria-label={open ? t('Collapse operation details') : t('Expand operation details')}
            onClick={(event) => { event.stopPropagation(); onToggle() }}
            className="size-6"
          >
            {open ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
          </Button>
        </TableCell>
        <TableCell className="whitespace-nowrap py-2.5 text-muted-foreground" title={when(row.timestamp)}>
          <span className="block">{ago(row.timestamp)}</span>
          <span className="block text-[10.5px] text-faint">{row.timestamp ? new Date(row.timestamp).toLocaleTimeString() : '—'}</span>
        </TableCell>
        <TableCell className="max-w-44 py-2.5" onClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            onClick={() => onOpenSession?.(row.sessionId)}
            disabled={!onOpenSession}
            title={`${row.agentTitle ?? ''} · ${row.sessionId}`}
            className="block max-w-40 truncate rounded text-left font-medium text-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring disabled:no-underline"
          >
            {row.agentTitle || shortRef(row.sessionId)}
          </button>
          <span className="block font-mono text-[10.5px] text-muted-foreground">{shortRef(row.sessionId, 8)}</span>
        </TableCell>
        <TableCell className="py-2.5 font-mono text-[11px]" title={row.turnId ?? undefined}>{shortRef(row.turnId, 10)}</TableCell>
        <TableCell className="py-2.5 font-mono text-[11px]" title={row.toolCallId ?? undefined}>{shortRef(row.toolCallId, 10)}</TableCell>
        <TableCell className="py-2.5">
          <Badge variant="outline" className="font-normal"><CallerIcon aria-hidden="true" />{callerLabel}</Badge>
        </TableCell>
        <TableCell className="py-2.5">
          <Badge variant="outline" className="font-normal"><CategoryIcon aria-hidden="true" />{categoryLabel}</Badge>
        </TableCell>
        <TableCell className="max-w-48 py-2.5">
          <code className="block truncate font-mono text-xs" title={row.operation}>{row.operation}</code>
        </TableCell>
        <TableCell className="max-w-28 truncate py-2.5" title={row.project}>{projectName || '—'}</TableCell>
        <TableCell className="max-w-32 truncate py-2.5 font-mono text-xs" title={row.branch ?? undefined}>{row.branch ?? '—'}</TableCell>
        <TableCell className="max-w-36 truncate py-2.5 font-mono text-[11px]" title={row.workspace ?? undefined}>{row.workspace ?? '—'}</TableCell>
        <TableCell className="py-2.5" onClick={(event) => event.stopPropagation()}>
          <div className="flex flex-col items-start gap-1">
            <OutcomeBadge outcome={row.outcome} errorCode={row.errorCode} />
            <AttributionBadge type={attribution.type} compact />
          </div>
        </TableCell>
        <TableCell className="py-2.5" onClick={(event) => event.stopPropagation()}>
          {row.commitId ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!onOpenCommit}
              onClick={() => onOpenCommit?.(row.branch ?? undefined, row.commitId!)}
              title={`${row.commitId} · ${t('Open in History')}`}
              className="h-7 px-1.5 font-mono text-xs text-primary"
            >
              {shortRef(row.commitId, 8)}
            </Button>
          ) : <span className="text-muted-foreground">—</span>}
        </TableCell>
        <TableCell className="max-w-40 py-2.5">
          {row.changedFiles.length === 0 ? <span className="text-muted-foreground">{row.outcome === 'success' ? t('No paths recorded') : '—'}</span> : (
            <span className="block truncate font-mono text-[11px]" title={row.changedFiles.join('\n')}>
              {t('{n} files', { n: row.changedFiles.length })} · {row.changedFiles[0]}
            </span>
          )}
        </TableCell>
        <TableCell className="py-2.5 font-mono text-[11px] tabular-nums whitespace-nowrap">{durationLabel(row.duration)}</TableCell>
      </TableRow>
      {open && (
        <TableRow className="bg-muted/20 hover:bg-muted/20">
          <TableCell colSpan={15} className="p-0" onClick={(event) => event.stopPropagation()}>
            <div className="grid grid-cols-1 gap-3 px-4 py-3 font-sans text-xs sm:grid-cols-2">
              <dl className="grid grid-cols-[7rem_minmax(0,1fr)] content-start gap-x-3 gap-y-1.5">
                <dt className="text-muted-foreground">{t('Full Session id')}</dt>
                <dd className="font-mono text-[11px] break-all">{row.sessionId}</dd>
                <dt className="text-muted-foreground">{t('Agent')}</dt>
                <dd className="font-mono text-[11px] break-all">{row.agentId}{row.parentAgentId ? ` · parent ${row.parentAgentId}` : ''}{row.model ? ` · ${row.model}` : ''}</dd>
                <dt className="text-muted-foreground">{t('Tool call')}</dt>
                <dd className="font-mono text-[11px] break-all">{row.toolCallId ?? t('None (not a tool invocation)')}</dd>
                <dt className="text-muted-foreground">{t('Workspace')}</dt>
                <dd className="font-mono text-[11px] break-all">{row.workspace ?? '—'}</dd>
                <dt className="text-muted-foreground">{t('Project key')}</dt>
                <dd className="font-mono text-[11px] break-all">{row.project || '—'}</dd>
                <dt className="text-muted-foreground">{t('Source')}</dt>
                <dd className="font-sans">{attribution.source}</dd>
              </dl>
              <div className="flex min-w-0 flex-col gap-2">
                {row.errorMessage && (
                  <div className="rounded-lg border border-destructive/25 bg-destructive/[0.04] px-2.5 py-2 text-xs text-destructive">
                    <span className="font-medium">{row.errorCode ?? t('Error')}: </span>
                    <span className="font-sans break-words">{row.errorMessage}</span>
                  </div>
                )}
                <div>
                  <p className="mb-1 font-medium text-foreground">{t('Changed files')} ({row.changedFiles.length})</p>
                  {row.changedFiles.length === 0 ? (
                    <p className="text-muted-foreground">{t('No changed file paths were recorded for this operation.')}</p>
                  ) : (
                    <ul className="flex max-h-28 flex-col gap-0.5 overflow-y-auto rounded-lg border bg-card p-2 font-mono text-[11px]">
                      {row.changedFiles.map((file) => <li key={file} className="break-all">{file}</li>)}
                    </ul>
                  )}
                </div>
                <div>
                  <p className="mb-1 font-medium text-foreground">{t('Attribution evidence')} ({t(attributionLook(attribution.type).label)})</p>
                  <ul className="list-inside list-disc text-[11px] text-muted-foreground">
                    {attribution.evidence.map((item) => <li key={item} className="font-sans">{item}</li>)}
                  </ul>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {onOpenSession && <Button type="button" variant="outline" size="sm" onClick={() => onOpenSession(row.sessionId)}>{t('Open Session page')}</Button>}
                  {row.commitId && onOpenCommit && <Button type="button" variant="outline" size="sm" onClick={() => onOpenCommit(row.branch ?? undefined, row.commitId!)}>{t('Open Commit in History')}</Button>}
                </div>
              </div>
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  )
}
