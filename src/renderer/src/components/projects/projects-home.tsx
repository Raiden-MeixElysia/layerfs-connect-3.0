import { useI18n } from '@/i18n'
import { FolderOpen, FolderSearch, Plus, RotateCw, Search, X } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { projectKey, type ProjectSummary } from '@shared/host-api'

import { PageHeader } from '@/components/motion/page-header'
import { revealStyle } from '@/components/motion/reveal'
import { type ProjectChats, type ProjectDetailInfo, type ProjectRowData, ProjectTable } from '@/components/projects/home/project-table'
import { AsyncBanner, Empty, LoadError } from '@/components/projects/states'
import { storeFacts, useStorageView } from '@/components/projects/store-facts'
import { MachineChip, runsOn, sandboxesByProject, StoreChip, useMachinesView } from '@/components/projects/where-chips'
import { useHostBridgeState } from '@/components/shared/host-status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { toMs } from '@/data/format'
import { host } from '@/host/client'
import type { ProjectCatalog } from '@/host/use-projects'
import { chatLive, chatProject, useChatSessions } from '@/host/use-chat-sessions'
import { useNow } from '@/lib/use-now'

type Sort = 'recent' | 'name' | 'agents'
type Group = 'none' | 'store' | 'machine'
type StatusFilter = 'all' | 'running' | 'attention' | 'unavailable' | 'unknown'
const IDLE = '\u0000idle'

interface RowGroup {
  key: string
  head: ReactNode
  rows: ProjectRowData[]
}

function groupRows(rows: ProjectRowData[], group: Group, t: (s: string, v?: Record<string, string | number>) => string): RowGroup[] {
  if (group === 'none') return [{ key: 'all', head: null, rows }]
  const by = new Map<string, ProjectRowData[]>()
  const add = (key: string, row: ProjectRowData) => by.set(key, [...(by.get(key) ?? []), row])
  for (const row of rows) {
    if (group === 'store') add(row.facts.name, row)
    else if (!row.runs?.length) add(IDLE, row)
    else for (const r of row.runs) add(r.machine, row)
  }
  const keys = [...by.keys()].sort((a, b) => Number(a === IDLE) - Number(b === IDLE))
  return keys.map((key) => {
    const first = by.get(key)![0]
    const head = group === 'store' ? (
      <>
        <StoreChip store={key} />
        <span className="font-sans text-xs font-normal text-muted-foreground">{first.facts.family === 'postgresql' ? t('PostgreSQL') : first.facts.machine ? t('SQLite · file on {machine}', { machine: first.facts.machine }) : t('SQLite')}</span>
      </>
    ) : key === IDLE ? <span className="font-sans text-xs font-medium text-muted-foreground">{t('Not running')}</span> : <MachineChip machine={key} />
    return { key, head, rows: by.get(key)! }
  })
}

interface ProjectsHomeProps {
  projects: ProjectCatalog
  onOpenProject: (project: string) => void
  onNewProject: () => void
  onDeleteProject: (project: ProjectSummary) => void
  onOpenSession?: (sessionId: string) => void
}

export function ProjectsHome({ projects, onOpenProject, onNewProject, onDeleteProject, onOpenSession }: ProjectsHomeProps) {
  const { t } = useI18n()
  const bridge = useHostBridgeState()
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<Group>('none')
  const [sort, setSort] = useState<Sort>('recent')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [details, setDetails] = useState<Record<string, ProjectDetailInfo>>({})
  const [detailTick, setDetailTick] = useState(0)
  const storage = useStorageView()
  const sessions = useChatSessions('projects-home').sessions
  const machines = useMachinesView()
  const sandboxes = useMemo(() => sandboxesByProject(machines), [machines])
  const data = projects.data
  const error = projects.error

  const sessionsByProject = useMemo(() => {
    const map = new Map<string, NonNullable<typeof sessions>>()
    for (const chat of sessions ?? []) {
      const key = chatProject(chat)
      if (!key || chat.archived) continue
      map.set(key, [...(map.get(key) ?? []), chat])
    }
    for (const list of map.values()) list.sort((a, b) => b.updated - a.updated)
    return map
  }, [sessions])
  const sessionsRef = useRef(sessionsByProject)
  sessionsRef.current = sessionsByProject

  useEffect(() => {
    let cancelled = false
    const list = data ?? []
    if (!list.length) return
    let index = 0
    const worker = async () => {
      while (index < list.length) {
        const summary = list[index++]
        const key = projectKey(summary)
        const chats = sessionsRef.current.get(key) ?? []
        try {
          const st = await host.project(key)
          if (cancelled) return
          const branches = st.branches ?? []
          const chatBranch = chats[0]?.workspace?.branch ?? null
          const branch = chatBranch ?? (branches.some((b) => b.name === 'main') ? 'main' : branches[0]?.name ?? null)
          const wsFromChat = chats.find((c) => c.workspace && c.workspace.state !== 'closed')?.workspace
          const wsFromSandbox = st.sandboxes.flatMap((box) => (box.workspaces ?? []).map((w) => w))[0]
          const workspace = wsFromChat?.branch || wsFromChat?.path || wsFromSandbox?.branch || wsFromSandbox?.path || null
          const workspacePath = wsFromChat?.path || wsFromSandbox?.path || null
          const branchHead = branches.find((b) => b.name === branch)?.head ?? null
          setDetails((prev) => ({
            ...prev,
            [key]: {
              state: prev[key]?.lastCommit ? 'loaded' : 'loading',
              branch,
              workspace,
              workspacePath,
              lastCommit: prev[key]?.lastCommit ?? null,
              branchHead,
            },
          }))
          let lastCommit: ProjectDetailInfo['lastCommit'] = null
          let historyError: Error | null = null
          if (branch && !st.project.refusal) {
            try {
              const page = await host.history(key, { branch })
              const first = page.items?.[0]
              lastCommit = first ? { id: first.id, message: first.message ?? '', at: first.at } : null
            } catch (err) {
              historyError = err instanceof Error ? err : new Error(String(err))
            }
          }
          if (cancelled) return
          setDetails((prev) => ({
            ...prev,
            [key]: {
              state: st.project.refusal || (historyError && !branchHead) ? 'error' : 'loaded',
              branch,
              workspace,
              workspacePath,
              lastCommit,
              branchHead: branchHead ?? lastCommit?.id ?? null,
              error: historyError,
            },
          }))
        } catch (err) {
          if (cancelled) return
          const errorObj = err instanceof Error ? err : new Error(String(err))
          setDetails((prev) => ({
            ...prev,
            [key]: {
              state: 'error',
              branch: chats[0]?.workspace?.branch ?? null,
              workspace: chats[0]?.workspace?.branch ?? null,
              workspacePath: chats[0]?.workspace?.path ?? null,
              lastCommit: null,
              branchHead: null,
              error: errorObj,
            },
          }))
        }
      }
    }
    void Promise.all(Array.from({ length: Math.min(4, Math.max(1, list.length)) }, worker))
    return () => { cancelled = true }
  }, [data, detailTick])

  const chats = useMemo(() => {
    const by = new Map<string, ProjectChats>()
    for (const [key, list] of sessionsByProject) {
      by.set(key, { count: list.length, working: list.filter(chatLive).length, updated: list[0]?.updated ?? null })
    }
    return by
  }, [sessionsByProject])
  const working = [...chats.values()].some((c) => c.working > 0)
  const now = useNow(true, working ? 5000 : 30_000)

  const all = data ?? []
  const rows: ProjectRowData[] = all.map((project) => {
    const key = projectKey(project)
    const list = sessionsByProject.get(key) ?? []
    const c = chats.get(key)
    const d = details[key]
    const session = list[0]
    const activity = Math.max(c?.updated ?? 0, toMs(d?.lastCommit?.at) ?? 0, toMs(project.created) ?? 0) || null
    return {
      project,
      facts: storeFacts(project, storage),
      chats: c,
      lastSession: session ? { id: session.id, title: session.title, updated: session.updated, state: session.state } : null,
      runs: sandboxes ? runsOn(sandboxes.get(key)) : null,
      activity,
      detail: d ?? { state: 'loading', branch: session?.workspace?.branch ?? null, workspace: session?.workspace?.branch ?? null, workspacePath: session?.workspace?.path ?? null, lastCommit: null, branchHead: null },
    }
  })

  const needsAttention = (row: ProjectRowData) =>
    ['down', 'busy', 'unresolved'].includes(String(row.project.storeState)) || !!row.project.storeOp || !!row.project.refusal
  const q = query.trim().toLowerCase()
  const shown = rows
    .filter((row) => {
      const text = `${row.project.name} ${row.project.key} ${row.project.store} ${row.detail.branch ?? ''} ${row.runs?.map((r) => r.machine).join(' ') ?? ''} ${row.lastSession?.title ?? ''}`.toLowerCase()
      if (q && !text.includes(q)) return false
      if (statusFilter === 'running') return (row.chats?.working ?? 0) > 0
      if (statusFilter === 'attention') return needsAttention(row)
      if (statusFilter === 'unavailable') return row.detail.state === 'error' || row.project.storeState === 'down'
      if (statusFilter === 'unknown') return row.project.storeState === 'unresolved' || (row.detail.state !== 'loaded' && row.detail.state !== 'loading')
      return true
    })
    .sort((a, b) => {
      if (sort === 'name') return a.project.name.localeCompare(b.project.name) || a.project.key.localeCompare(b.project.key)
      if (sort === 'agents') return (b.chats?.working ?? 0) - (a.chats?.working ?? 0) || (b.activity ?? 0) - (a.activity ?? 0)
      return (b.activity ?? 0) - (a.activity ?? 0) || a.project.name.localeCompare(b.project.name) || a.project.key.localeCompare(b.project.key)
    })
  const groups = groupRows(shown, sandboxes ? group : group === 'machine' ? 'none' : group, t)
  const clear = () => { setQuery(''); setStatusFilter('all') }
  const failedDetails = rows.filter((r) => r.detail.state === 'error').length
  const filtersActive = q.length > 0 || statusFilter !== 'all'

  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <PageHeader
        sticky
        width="max-w-none"
        title={t('Projects')}
        description={t('Each project is stored in one Store and runs in Sandboxes on any of your machines.')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="rounded-lg" disabled={projects.loading} onClick={projects.reload}>
              <RotateCw data-icon="inline-start" className={projects.loading ? 'animate-spin motion-reduce:animate-none' : ''} />{t('Refresh')}
            </Button>
            <Button size="sm" className="rounded-lg" onClick={onNewProject}>
              <Plus data-icon="inline-start" />{t('New project')}
            </Button>
          </div>
        }
      />
      <div className="mx-auto flex w-full min-w-0 max-w-none flex-col gap-4 px-6 pt-1 pb-12 @min-[56rem]/workspace:px-8">
        {bridge.state === 'reconnecting' && <AsyncBanner kind="reconnecting" />}
        {data && error && <AsyncBanner kind="stale" detail={error.message} action={<Button variant="outline" size="sm" onClick={projects.reload}>{t('Retry')}</Button>} />}
        {data && failedDetails > 0 && (
          <AsyncBanner
            kind="partial"
            detail={t('{n} projects could not be fully read (their Store may be down or the runtime unavailable); those cells show Unknown.', { n: failedDetails })}
            action={<Button variant="outline" size="sm" onClick={() => setDetailTick((v) => v + 1)}>{t('Retry details')}</Button>}
          />
        )}
        {error && !data ? (
          <LoadError error={error} what={t('Projects')} onRetry={projects.reload} />
        ) : !data ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label={t('Loading projects')}>
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="reveal h-14 rounded-xl" style={revealStyle(i)} />
            ))}
          </div>
        ) : all.length === 0 ? (
          <Empty
            icon={FolderOpen}
            title={t('No projects yet')}
            className="rounded-2xl py-16"
            action={<Button size="sm" className="rounded-lg" onClick={onNewProject}><Plus data-icon="inline-start" />{t('Create project')}</Button>}
          >
            {t('Start with an empty workspace or import an existing folder.')}
          </Empty>
        ) : (
          <>
            <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2.5">
              <div className="relative min-w-44 flex-1 basis-60">
                <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  aria-label={t('Search projects')}
                  placeholder={t('Search projects, keys, branches, sessions…')}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => { if (event.key === 'Escape' && query) { event.preventDefault(); setQuery('') } }}
                  className="h-8 rounded-lg pl-8 pr-8 text-xs"
                />
                {query && (
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={t('Clear search')} onClick={() => setQuery('')} className="absolute top-1/2 right-0.5 size-7 -translate-y-1/2 rounded-md">
                    <X aria-hidden="true" />
                  </Button>
                )}
              </div>
              <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as StatusFilter)}>
                <SelectTrigger size="sm" aria-label={t('Filter by status')} className="w-auto min-w-36 rounded-lg text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>{t('Filter')}</SelectLabel>
                    <SelectItem value="all">{t('All statuses')}</SelectItem>
                    <SelectItem value="running">{t('Running agents')}</SelectItem>
                    <SelectItem value="attention">{t('Needs attention')}</SelectItem>
                    <SelectItem value="unavailable">{t('Unavailable')}</SelectItem>
                    <SelectItem value="unknown">{t('Unknown')}</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
              <Select value={group} onValueChange={(value) => setGroup(value as Group)}>
                <SelectTrigger size="sm" aria-label={t('Group')} className="w-auto min-w-32 rounded-lg text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>{t('Group')}</SelectLabel>
                    <SelectItem value="none">{t('No grouping')}</SelectItem>
                    <SelectItem value="store">{t('By Store')}</SelectItem>
                    <SelectItem value="machine" disabled={!sandboxes}>{t('By machine')}</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
              <Select value={sort} onValueChange={(value) => setSort(value as Sort)}>
                <SelectTrigger size="sm" aria-label={t('Sort')} className="w-auto min-w-36 rounded-lg text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>{t('Sort')}</SelectLabel>
                    <SelectItem value="recent">{t('Recent activity')}</SelectItem>
                    <SelectItem value="name">{t('Name')}</SelectItem>
                    <SelectItem value="agents">{t('Running agents first')}</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <p aria-live="polite" className="sr-only">
              {shown.length < all.length ? t('{value1} of {value2} projects', { value1: shown.length, value2: all.length }) : t(all.length === 1 ? '{count} project' : '{count} projects', { count: all.length })}
            </p>
            {shown.length === 0 ? (
              <Empty icon={FolderSearch} title={t('No projects match')} action={<Button variant="outline" size="sm" className="rounded-lg" onClick={clear}>{t('Clear search')}</Button>} className="rounded-2xl">
                {filtersActive ? t('Nothing matches the current search and filter. Try clearing them.') : null}
              </Empty>
            ) : (
              groups.map((g) => (
                <section key={g.key} aria-label={g.head ? undefined : t('Projects')} className="flex min-w-0 flex-col gap-2">
                  {g.head && (
                    <h2 className="flex min-w-0 flex-wrap items-center gap-2 px-1 pt-1 text-xs font-medium text-foreground">
                      {g.head}
                      <span className="tabular-nums text-muted-foreground">{g.rows.length}</span>
                    </h2>
                  )}
                  <ProjectTable rows={g.rows} now={now} onOpen={onOpenProject} onDeleteProject={onDeleteProject} onOpenSession={onOpenSession} />
                </section>
              ))
            )}
          </>
        )}
      </div>
    </div>
  )
}
