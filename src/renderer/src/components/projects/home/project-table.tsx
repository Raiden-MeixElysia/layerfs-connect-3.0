import { useI18n } from '@/i18n'
import { CheckCircle2, CircleAlert, Clock, FolderGit2, GitBranch, HelpCircle, MessageSquare, PowerOff, RefreshCw, ServerOff, ShieldAlert, Trash2 } from 'lucide-react'
import type { ProjectSummary } from '@shared/host-api'

import type { StoreFacts } from '@/components/projects/store-facts'
import { type RunsOn, StoreChip } from '@/components/projects/where-chips'
import { StateChip } from '@/components/state-chip'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ago, shortId, when } from '@/data/format'

const QUIET = new Set(['idle', 'in_use', 'ready'])
export const storeNeedsWord = (facts: StoreFacts) => (!!facts.state && !QUIET.has(facts.state)) || !!facts.op

export interface ProjectChats {
  count: number
  updated: number | null
}

export interface ProjectDetailInfo {
  state: 'loading' | 'loaded' | 'error'
  branch: string | null
  workspace: string | null
  workspacePath: string | null
  lastCommit: { id: string; message: string; at: number | null } | null
  branchHead: string | null
  error?: Error | null
}

export interface ProjectRowData {
  project: ProjectSummary
  facts: StoreFacts
  chats: ProjectChats | undefined
  lastSession?: { id: string; title: string; updated: number | null; state: string } | null
  runs: RunsOn[] | null
  activity: number | null
  detail: ProjectDetailInfo
}

export function ProjectRowStatus({ row }: { row: ProjectRowData }) {
  const { t } = useI18n()
  const { project, detail } = row
  const st = project.storeState
  if (st === 'down' || project.storeDown)
    return <Badge variant="outline" className="border-destructive/30 font-normal text-destructive" title={detail.error?.message ?? project.storeDown ?? undefined}>{st === 'down' ? <ServerOff aria-hidden="true" /> : <PowerOff aria-hidden="true" />}{t('Store down')}</Badge>
  if (st === 'busy' || project.storeOp || project.refusal?.code === 'Busy')
    return <Badge variant="outline" className="border-warning/35 font-normal text-warning"><RefreshCw aria-hidden="true" />{t('Busy')}</Badge>
  if (st === 'unresolved')
    return <Badge variant="outline" className="font-normal text-muted-foreground"><HelpCircle aria-hidden="true" />{t('Unknown')}</Badge>
  if (detail.state === 'error')
    return <Badge variant="outline" className="border-destructive/30 font-normal text-destructive" title={detail.error?.message}><ServerOff aria-hidden="true" />{t('Unavailable')}</Badge>
  if (project.refusal)
    return <Badge variant="outline" className="border-warning/35 font-normal text-warning"><ShieldAlert aria-hidden="true" />{t('Refused')}</Badge>
  if (detail.state === 'loading' && detail.branch === null)
    return <Badge variant="outline" className="font-normal text-muted-foreground"><Clock aria-hidden="true" />{t('Reading…')}</Badge>
  return <Badge variant="outline" className="border-success/30 font-normal text-success"><CheckCircle2 aria-hidden="true" />{t('Ready')}</Badge>
}

interface ProjectTableProps {
  rows: ProjectRowData[]
  now: number
  onOpen: (key: string) => void
  onDeleteProject: (project: ProjectSummary) => void
  onOpenSession?: (sessionId: string) => void
  heading?: React.ReactNode
}

export function ProjectTable({ rows, now, onOpen, onDeleteProject, onOpenSession, heading }: ProjectTableProps) {
  const { t } = useI18n()
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="border-b px-4 py-3">
        <CardTitle role="heading" aria-level={2} className="flex flex-wrap items-center gap-2">
          {heading ?? t('Projects')}
          <Badge variant="secondary" className="font-normal tabular-nums">{rows.length}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
      <Table aria-label={t('Projects')} className="min-w-[104rem] text-sm">
        <TableHeader>
          <TableRow className="bg-muted/25 hover:bg-muted/25">
            <TableHead className="min-w-56">{t('Project')}</TableHead>
            <TableHead className="min-w-40">{t('Project key')}</TableHead>
            <TableHead className="min-w-36">{t('Branch')}</TableHead>
            <TableHead className="min-w-36">{t('Workspace')}</TableHead>
            <TableHead className="min-w-64">{t('Recent commit')}</TableHead>
            <TableHead className="min-w-28">{t('Last activity')}</TableHead>
            <TableHead className="min-w-28">{t('Machine')}</TableHead>
            <TableHead className="min-w-40">{t('Store')}</TableHead>
            <TableHead className="min-w-32">{t('Sessions')}</TableHead>
            <TableHead className="min-w-48">{t('Recent session')}</TableHead>
            <TableHead className="w-14 text-right"><span className="sr-only">{t('Actions')}</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const { project, facts, chats, detail } = row
            const key = project.key
            const machineLabel = project.machine ?? row.runs?.[0]?.machine ?? (facts.family === 'postgresql' ? t('Any machine') : null)
            const last = detail.lastCommit
            const session = row.lastSession
            return (
              <TableRow key={key} className="cursor-pointer align-middle text-sm" onClick={() => onOpen(key)}>
                <TableCell className="max-w-64 py-2.5">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <FolderGit2 aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                    <button
                      type="button"
                      onClick={(event) => { event.stopPropagation(); onOpen(key) }}
                      title={key}
                      className="max-w-44 truncate rounded font-sans text-sm font-medium text-foreground underline-offset-2 outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {project.name}
                    </button>
                    <ProjectRowStatus row={row} />
                  </div>
                </TableCell>
                <TableCell className="max-w-48 py-2.5">
                  <code className="block truncate font-mono text-sm text-muted-foreground" title={key}>{key}</code>
                </TableCell>
                <TableCell className="max-w-40 py-2.5" onClick={(event) => event.stopPropagation()}>
                  {detail.branch ? (
                    <button
                      type="button"
                      onClick={() => onOpen(key)}
                      title={detail.branch}
                      className="inline-flex max-w-full items-center gap-1 rounded font-mono text-sm text-foreground underline-offset-2 outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <GitBranch aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />
                      <span className="truncate">{detail.branch}</span>
                    </button>
                  ) : (
                    <span className="font-sans text-muted-foreground" title={detail.error?.message}>{detail.state === 'loading' ? t('Reading…') : t('Unknown')}</span>
                  )}
                </TableCell>
                <TableCell className="max-w-44 py-2.5">
                  {detail.workspace ? (
                    <span className="block truncate font-mono text-sm text-foreground" title={`${detail.workspace}${detail.workspacePath ? ` · ${detail.workspacePath}` : ''}`}>{detail.workspace}</span>
                  ) : (
                    <span className="font-sans text-muted-foreground">{detail.state === 'error' ? t('Unknown') : t('Not mounted')}</span>
                  )}
                </TableCell>
                <TableCell className="max-w-72 py-2.5">
                  {last ? (
                    <div className="flex min-w-0 items-center gap-1.5 font-sans text-sm">
                      <code className="shrink-0 font-mono text-sm text-foreground" title={last.id}>{shortId(last.id)}</code>
                      <span className="min-w-0 flex-1 truncate text-muted-foreground" title={last.message}>{last.message || t('(no message)')}</span>
                      <span className="shrink-0 text-sm text-muted-foreground tabular-nums" title={last.at !== null ? when(last.at) : undefined}>{ago(last.at, now)}</span>
                    </div>
                  ) : detail.branchHead ? (
                    <div className="flex min-w-0 items-center gap-1.5">
                      <code className="font-mono text-sm text-foreground" title={detail.branchHead}>{shortId(detail.branchHead)}</code>
                      <span className="truncate font-sans text-sm text-muted-foreground" title={detail.error?.message}>{detail.error ? t('Message unavailable') : '—'}</span>
                    </div>
                  ) : (
                    <span className="font-sans text-muted-foreground">{detail.state === 'error' ? t('Unknown') : detail.state === 'loading' ? t('Reading…') : t('No Commits yet')}</span>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap py-2.5 font-sans text-sm text-muted-foreground tabular-nums" title={row.activity !== null ? when(row.activity) : undefined}>
                  {row.activity !== null ? ago(row.activity, now) : '—'}
                </TableCell>
                <TableCell className="max-w-32 py-2.5 font-sans text-sm">
                  {machineLabel ? (
                    <span className="block truncate" title={machineLabel}>{machineLabel}</span>
                  ) : (
                    <span className="text-muted-foreground">{project.kind === 'postgresql' ? t('Any machine') : t('Unknown')}</span>
                  )}
                </TableCell>
                <TableCell className="py-2.5" onClick={(event) => event.stopPropagation()}>
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <StoreChip store={facts.name} />
                    {storeNeedsWord(facts) && <StateChip entity="store" state={facts.state} op={facts.op} className="max-w-36 shrink" />}
                  </div>
                </TableCell>
                <TableCell className="py-2.5">
                  {chats?.count ? (
                    <span className="font-sans text-sm tabular-nums text-foreground">{chats.count}</span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="max-w-56 py-2.5" onClick={(event) => event.stopPropagation()}>
                  {session ? (
                    <button
                      type="button"
                      onClick={() => (onOpenSession ? onOpenSession(session.id) : onOpen(key))}
                      title={`${session.title || session.id} · ${when(session.updated)}`}
                      className="flex w-full min-w-0 items-center gap-1.5 rounded text-left outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {session.state === 'error'
                        ? <CircleAlert aria-hidden="true" className="size-3.5 shrink-0 text-destructive" />
                        : session.state === 'running'
                          ? <RefreshCw aria-hidden="true" className="size-3.5 shrink-0 animate-spin text-info motion-reduce:animate-none" />
                          : <MessageSquare aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />}
                      <span className="min-w-0 flex-1 truncate font-sans text-sm text-foreground">{session.title || session.id}</span>
                    </button>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="py-2.5 text-right" onClick={(event) => event.stopPropagation()}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('Delete project {name}', { name: project.name })}
                    title={t('Delete project')}
                    onClick={() => onDeleteProject(project)}
                    className="rounded-lg text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
      </CardContent>
    </Card>
  )
}
