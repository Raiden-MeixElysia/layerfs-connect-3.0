import { useEffect, useMemo, useRef, useState } from 'react'
import { Bot, CheckCircle2, Cpu, Ellipsis, FolderTree, GitBranch, HelpCircle, MessageSquarePlus, PowerOff, RotateCw, ServerOff, ShieldAlert, Trash2, TriangleAlert } from 'lucide-react'
import { projectLabel, type ProjectState, type ProjectSummary } from '@shared/host-api'

import { ActivityPage } from '@/components/activity/activity-page'
import { LfsProject } from '@/components/lfs-icons'
import { PageHeader } from '@/components/motion/page-header'
import { FilesTab } from '@/components/projects/files-tab'
import { HistoryTab, type HistoryView } from '@/components/projects/history-tab'
import { ProjectSandboxesContent } from '@/components/projects/project-storage'
import { AsyncBanner, LoadError, Loading } from '@/components/projects/states'
import { isProject } from '@/components/projects/store-facts'
import { StoreBanner } from '@/components/projects/store-banner'
import { TrajectoryTab } from '@/components/projects/trajectory-tab'
import { WorkspacesTab } from '@/components/projects/workspaces-tab'
import { useHostBridgeState } from '@/components/shared/host-status-badge'
import { go } from '@/components/tabs/go'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ago, shortId } from '@/data/format'
import { host, onHostEvent } from '@/host/client'
import { chatLive, chatProject, useChatSessions } from '@/host/use-chat-sessions'
import { useHostQuery } from '@/host/use-host'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

import '@/components/projects/history/history.css'

export type ProjectTab = 'files' | 'history' | 'trajectory' | 'workspaces' | 'activity'
/** The views a page that holds the project (such as Chat) embeds without this page's header. */
export type EmbeddedProjectView = 'files' | 'history' | 'sandboxes'

const PROJECT_TABS: { id: ProjectTab; label: string }[] = [
  { id: 'files', label: 'Files' },
  { id: 'history', label: 'History' },
  { id: 'trajectory', label: 'Trajectory' },
  { id: 'workspaces', label: 'Workspaces' },
  { id: 'activity', label: 'Activity' },
]

function askedTab(initial?: string): ProjectTab | undefined {
  if (!initial) return undefined
  if (initial === 'work' || initial === 'worktree' || initial === 'worktrees' || initial === 'sandboxes' || initial === 'storage') return 'workspaces'
  if (initial === 'live' || initial === 'chats' || initial === 'sessions' || initial === 'runs') return 'trajectory'
  if (initial === 'blame') return 'files'
  if (initial === 'map') return 'history'
  return PROJECT_TABS.find((item) => item.id === initial)?.id
}

interface ProjectViewProps {
  project: string
  initialTab?: string
  initialBranch?: string
  initialCommit?: string
  onBack: () => void
  backLabel?: string
  onNewChat: () => void
  onOpenChat: (session: string) => void
  onOpenSession?: (sessionId: string) => void
  onOpenProjectCommit?: (project: string, branch: string | undefined, commitId: string) => void
  onLocationChange?: (location: { tab?: string; branch?: string; commit?: string }) => void
  onDeleteProject?: (project: ProjectSummary) => void
  embedded?: EmbeddedProjectView
  onEmbeddedView?: (view: EmbeddedProjectView) => void
}

function ProjectStatusBadge({ state, error, loading, working }: { state?: ProjectState; error?: Error; loading: boolean; working: boolean }) {
  const { t } = useI18n()
  const storeState = state?.project.storeState
  if (!state && error)
    return <Badge variant="outline" className="border-destructive/30 font-normal text-destructive"><ServerOff aria-hidden="true" />{t('Unavailable')}</Badge>
  if (!state && loading)
    return <Badge variant="outline" className="font-normal text-muted-foreground"><RotateCw aria-hidden="true" className="animate-spin motion-reduce:animate-none" />{t('Loading…')}</Badge>
  if (error || storeState === 'busy' || state?.project.storeOp)
    return <Badge variant="outline" className="border-warning/35 font-normal text-warning"><TriangleAlert aria-hidden="true" />{error ? t('Stale') : t('Busy')}</Badge>
  if (storeState === 'down')
    return <Badge variant="outline" className="border-destructive/30 font-normal text-destructive"><PowerOff aria-hidden="true" />{t('Store down')}</Badge>
  if (storeState === 'unresolved')
    return <Badge variant="outline" className="font-normal text-muted-foreground"><HelpCircle aria-hidden="true" />{t('Unresolved')}</Badge>
  if (state?.project.refusal)
    return <Badge variant="outline" className="border-warning/35 font-normal text-warning"><ShieldAlert aria-hidden="true" />{t('Refused')}</Badge>
  if (working)
    return <Badge variant="outline" className="border-info/30 font-normal text-info"><Bot aria-hidden="true" />{t('Agent running')}</Badge>
  return <Badge variant="outline" className="border-success/30 font-normal text-success"><CheckCircle2 aria-hidden="true" />{t('Ready')}</Badge>
}

/** Project workbench: Files, History, Trajectory, Workspaces, Activity over one persistent context. */
export function ProjectView({
  project,
  initialTab,
  initialBranch,
  initialCommit,
  onBack,
  backLabel,
  onNewChat,
  onOpenSession,
  onOpenProjectCommit,
  onLocationChange,
  onDeleteProject,
  embedded,
  onEmbeddedView,
}: ProjectViewProps) {
  const { t } = useI18n()
  const bridge = useHostBridgeState()
  const [ownTab, setTab] = useState<ProjectTab>(() => askedTab(initialTab) ?? (initialCommit ? 'history' : 'files'))
  const [branch, setBranch] = useState<string>(initialBranch ?? 'main')
  const [historyFocus, setHistoryFocus] = useState<{ kind: 'commit' | 'layer'; id: string } | undefined>(() =>
    initialCommit ? { kind: 'commit', id: initialCommit } : undefined)
  const [historyView, setHistoryView] = useState<HistoryView>(initialTab === 'map' ? 'map' : 'lineage')
  const urlCommitRef = useRef<string | undefined>(initialCommit)
  const lastViewedCommitRef = useRef<string | undefined>(initialCommit)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (initialBranch && initialBranch !== branch) setBranch(initialBranch)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialBranch])

  const asked = askedTab(initialTab)
  useEffect(() => {
    if (embedded) return
    setTab(asked ?? (initialCommit ? 'history' : 'files'))
    if (initialTab === 'map') setHistoryView('map')
  }, [asked, initialTab, initialCommit, embedded])

  useEffect(() => {
    if (initialCommit === urlCommitRef.current) return
    urlCommitRef.current = initialCommit
    lastViewedCommitRef.current = initialCommit
    if (initialCommit) {
      setHistoryFocus({ kind: 'commit', id: initialCommit })
      setTab('history')
    } else {
      setHistoryFocus(undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCommit])

  const tab = embedded ?? ownTab
  const state = useHostQuery(() => host.project(project), [project, revision], `project:${project}`)
  const s = state.data && isProject(state.data.project, project) ? state.data : undefined
  const label = projectLabel(project)
  const slash = project.indexOf('/')
  const storeName = slash > 0 ? project.slice(0, slash) : null
  const refresh = () => setRevision((value) => value + 1)

  const chats = useChatSessions(revision)
  const sessions = useMemo(
    () => (chats.sessions ?? []).filter((c) => !c.archived && chatProject(c) === project).sort((a, b) => b.updated - a.updated),
    [chats.sessions, project],
  )
  const working = sessions.some((c) => chatLive(c))
  const wsSession = sessions.find((c) => c.workspace && c.workspace.state !== 'closed')
  const firstWs = s?.sandboxes.flatMap((box) => (box.workspaces ?? []).map((ws) => ({ ws, box })))[0]
  const workspaceLabel = wsSession?.workspace?.branch || wsSession?.workspace?.path || firstWs?.ws.branch || firstWs?.ws.name || null
  const workspaceTitle = wsSession?.workspace?.path || (firstWs ? `${firstWs.ws.path} (${firstWs.box.name})` : undefined)
  const machineName = s?.project.machine ?? s?.sandboxes.find((box) => box.machine)?.machine ?? sessions.find((c) => c.scenario?.machine)?.scenario?.machine ?? null

  useEffect(() => {
    const seen = new Map<string, { updated: number; signature: string }>()
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      if (timer) return
      timer = setTimeout(() => { timer = undefined; refresh() }, 250)
    }
    const unsubscribe = onHostEvent((event) => {
      if (event.type !== 'chat' || (event.session.project ?? event.session.scenario?.project) !== project) return
      const session = event.session
      const previous = seen.get(session.id)
      if (previous && session.updated < previous.updated) return
      const workspace = session.workspace
      const signature = JSON.stringify([workspace?.head, workspace?.lastSaved, workspace?.state, session.state])
      seen.set(session.id, { updated: session.updated, signature })
      if (previous?.signature !== signature && (workspace || session.state !== 'running')) schedule()
    }, schedule)
    return () => { unsubscribe(); if (timer) clearTimeout(timer) }
  }, [project])

  const branchOptions = useMemo(() => {
    const names = new Set<string>(['main', ...((s?.branches ?? []).map((b) => b.name)), branch])
    return [...names]
  }, [s?.branches, branch])
  const currentBranchInfo = s?.branches.find((b) => b.name === branch)
  const branchHead = currentBranchInfo?.head ?? (branch === 'main' ? s?.layers[0]?.id ?? null : null)

  const recentQ = useHostQuery(
    () => (s ? host.history(project, { branch }).then((res) => res.items?.[0] ?? null) : Promise.resolve(null)),
    [project, branch, !!s, revision, branchHead],
  )
  const recentCommit = recentQ.data ?? (branchHead ? { id: branchHead, message: '', at: null } : null)

  const select = (next: string) => {
    const nextTab = askedTab(next) ?? 'files'
    const commit = nextTab === 'history' ? lastViewedCommitRef.current : undefined
    urlCommitRef.current = commit
    if (nextTab === 'history') setHistoryFocus(commit ? { kind: 'commit', id: commit } : undefined)
    setTab(nextTab)
    onLocationChange?.({ tab: nextTab, branch, commit })
  }
  const changeBranch = (next: string) => {
    setBranch(next)
    setHistoryFocus(undefined)
    urlCommitRef.current = undefined
    lastViewedCommitRef.current = undefined
    onLocationChange?.({ tab, branch: next, commit: undefined })
  }
  const openCommit = (branchName: string | undefined, commitId: string) => {
    const targetBranch = branchName || branch
    setBranch(targetBranch)
    urlCommitRef.current = commitId
    lastViewedCommitRef.current = commitId
    setHistoryFocus({ kind: 'commit', id: commitId })
    setHistoryView('lineage')
    setTab('history')
    onLocationChange?.({ tab: 'history', branch: targetBranch, commit: commitId })
  }
  const startStoreMachine = (machine: string) => host.startMachine(machine).then(refresh, refresh)

  const filesView = s ? (
    s.project.storeState === 'down' ? (
      <p className="rounded-xl border bg-card px-4 py-6 font-sans text-sm text-muted-foreground">
        {t('{machine} is stopped. Start it to browse this Store’s files.', { machine: s.project.machine ?? t('Its machine') })}
      </p>
    ) : (
      <FilesTab
        project={project}
        branches={s.branches}
        tick={revision}
        branch={branch}
        initialBranch={branch}
        onBranchChange={changeBranch}
        onOpenCommit={(b, id) => openCommit(b, id)}
      />
    )
  ) : state.error ? (
    <LoadError error={state.error} what={label} onRetry={refresh} />
  ) : (
    <Loading label={t('Reading {value1}', { value1: label })} />
  )

  const historyViewNode = s ? (
    <HistoryTab
      key={`${project}:${historyFocus?.id ?? 'none'}`}
      project={project}
      state={s}
      tick={revision}
      branch={branch}
      initialBranch={branch}
      onBranchChange={(name) => {
        if (name === branch) return
        setBranch(name)
        if (!embedded) onLocationChange?.({ tab: 'history', branch: name })
      }}
      onItemChange={(item) => {
        if (embedded) return
        urlCommitRef.current = item?.id
        lastViewedCommitRef.current = item?.id
        onLocationChange?.({ tab: 'history', branch, commit: item?.id })
      }}
      initialView={historyView}
      initialItem={historyFocus}
      onOpenSession={onOpenSession}
    />
  ) : state.error ? (
    <LoadError error={state.error} what={t("this project's history")} onRetry={refresh} />
  ) : (
    <Loading label={t('Reading Branches and Commits')} />
  )

  if (embedded) {
    const embeddedBody = embedded === 'files'
      ? (s ? filesView : (state.error ? <LoadError error={state.error} what={label} onRetry={refresh} /> : <Loading label={t('Reading files')} />))
      : embedded === 'history'
        ? historyViewNode
        : s
          ? (
            <ProjectSandboxesContent
              project={project}
              state={s}
              tick={revision}
              onBrowseFiles={(name) => { setBranch(name); onEmbeddedView?.('files') }}
            />
          )
          : (state.error ? <LoadError error={state.error} what={label} onRetry={refresh} /> : <Loading label={t('Reading Sandboxes')} />)
    return (
      <div className="project-workspace min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full min-w-0 max-w-none flex-col gap-3 px-4 pt-3 pb-6 @min-[56rem]/workspace:px-6">
          {s && state.error && <AsyncBanner kind="stale" detail={state.error.message} />}
          {bridge.state === 'reconnecting' && <AsyncBanner kind="reconnecting" />}
          {s && <StoreBanner state={s} onStart={(machine) => startStoreMachine(machine)} />}
          {embeddedBody}
        </div>
      </div>
    )
  }

  const contextFacts = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 font-sans text-xs text-muted-foreground">
      <code className="max-w-52 truncate font-mono text-xs text-muted-foreground" title={project}>{project}</code>
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <GitBranch aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="sr-only">{t('Current Branch')}</span>
        <Select value={branch} onValueChange={changeBranch}>
          <SelectTrigger size="sm" aria-label={t('Current Branch')} title={branchHead ?? branch} className="h-7 w-auto max-w-48 rounded-lg font-mono text-xs">
            <SelectValue>{branch}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>{t('Branches')}</SelectLabel>
              {branchOptions.map((name) => {
                const info = s?.branches.find((b) => b.name === name)
                return (
                  <SelectItem key={name} value={name}>
                    <span className="font-mono text-xs">{name}</span>
                    {info?.head && <span className="font-mono text-[11px] text-muted-foreground">{shortId(info.head)}</span>}
                  </SelectItem>
                )
              })}
            </SelectGroup>
          </SelectContent>
        </Select>
      </span>
      <span className="inline-flex min-w-0 items-center gap-1" title={workspaceTitle}>
        <FolderTree aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="shrink-0">{t('Workspace')}:</span>
        {workspaceLabel ? (
          <button
            type="button"
            onClick={() => select('workspaces')}
            className="max-w-36 truncate rounded font-mono text-xs text-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {workspaceLabel}
          </button>
        ) : (
          <span className="text-muted-foreground">{t('Not mounted')}</span>
        )}
      </span>
      <span className="inline-flex min-w-0 items-center gap-1">
        <Cpu aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="shrink-0">{t('Machine')}:</span>
        <button
          type="button"
          onClick={() => (machineName ? go.machine(machineName) : go.page('machines'))}
          title={machineName ? t('Open {machine} on Machines', { machine: machineName }) : t('Open Machines')}
          className="max-w-32 truncate rounded px-0.5 text-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {machineName ?? t('Machines')}
        </button>
      </span>
      <span className="inline-flex min-w-0 max-w-72 items-center gap-1" title={recentCommit ? `${recentCommit.id}${recentCommit.message ? ` · ${recentCommit.message}` : ''}` : undefined}>
        <span className="shrink-0">{t('Recent commit')}:</span>
        {recentCommit ? (
          <>
            <button
              type="button"
              onClick={() => openCommit(branch, recentCommit.id)}
              className="shrink-0 rounded font-mono text-xs text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              {shortId(recentCommit.id)}
            </button>
            {recentCommit.message && <span className="min-w-0 truncate text-muted-foreground">{recentCommit.message}</span>}
            {recentCommit.at !== null && <span className="shrink-0 text-[11px] text-muted-foreground" title={new Date(recentCommit.at).toLocaleString()}>{ago(recentCommit.at)}</span>}
          </>
        ) : (
          <span className="text-muted-foreground">{recentQ.error ? t('Unknown') : t('No Commits yet')}</span>
        )}
      </span>
      {storeName && (
        <button type="button" onClick={() => go.store(storeName)} className="inline-flex min-w-0 items-center gap-1 rounded text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring">
          {t('Store')}: <span className="max-w-28 truncate font-mono text-[11.5px]">{storeName}</span>
        </button>
      )}
    </div>
  )

  return (
    <Tabs value={tab} onValueChange={select} className="project-workspace flex min-h-0 min-w-0 flex-1 flex-col gap-0">
      <PageHeader
        motion={false}
        size="md"
        width="max-w-none"
        back={{ label: backLabel ?? t('Projects'), onBack }}
        title={
          <span className="inline-flex min-w-0 max-w-full items-center gap-2" title={project}>
            <LfsProject className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="max-w-[22rem] truncate">{label}</span>
          </span>
        }
        badges={<ProjectStatusBadge state={s} error={state.error} loading={state.loading} working={working} />}
        description={contextFacts}
        actions={
          <div className="flex max-w-full flex-wrap items-center gap-2">
            <Button size="sm" className="rounded-lg" disabled={!s} onClick={onNewChat}>
              <MessageSquarePlus data-icon="inline-start" />{t('New chat')}
            </Button>
            <Button variant="outline" size="icon-sm" aria-label={t('Refresh project')} title={t('Refresh')} disabled={state.loading} onClick={refresh}>
              <RotateCw data-icon="inline-start" className={state.loading ? 'animate-spin motion-reduce:animate-none' : ''} />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon-sm" aria-label={t('More project actions')} title={t('More actions')}>
                  <Ellipsis data-icon="inline-start" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuGroup>
                  <DropdownMenuItem onSelect={() => select('files')}>{t('Open Files')}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => go.store(storeName ?? s?.project.store ?? '')} disabled={!storeName && !s}>{t('Open Store on Storage')}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => (machineName ? go.machine(machineName) : go.page('machines'))}>{t('Open Machine on Machines')}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => select('activity')}>{t('Open Activity')}</DropdownMenuItem>
                </DropdownMenuGroup>
                {onDeleteProject && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      <DropdownMenuItem variant="destructive" disabled={!s} onSelect={() => s && onDeleteProject(s.project)}>
                        <Trash2 aria-hidden="true" />{t('Delete project')}
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
        tabs={
          <TabsList variant="line" aria-label={t('Project views')} className="h-9 w-full justify-start gap-1 overflow-x-auto rounded-none px-0">
            {PROJECT_TABS.map((item) => (
              <TabsTrigger key={item.id} value={item.id} className="h-8 flex-none px-3 text-xs font-medium">
                {t(item.label)}
              </TabsTrigger>
            ))}
          </TabsList>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full min-w-0 flex-col gap-3 px-6 pt-3 pb-6 @min-[56rem]/workspace:px-8">
          {bridge.state === 'reconnecting' && <AsyncBanner kind="reconnecting" />}
          {s && state.error && <AsyncBanner kind="stale" detail={state.error.message} action={<Button variant="outline" size="sm" onClick={refresh}>{t('Retry')}</Button>} />}
          {s && <StoreBanner state={s} onStart={(machine) => startStoreMachine(machine)} />}
          {!s && state.error && tab !== 'files' && tab !== 'history' && tab !== 'trajectory' && tab !== 'activity' && (
            <LoadError error={state.error} what={label} onRetry={refresh} />
          )}
          <TabsContent value="files" className={cn('mt-0 flex min-h-[24rem] flex-1 flex-col outline-none')}>
            {filesView}
          </TabsContent>
          <TabsContent value="history" className="mt-0 flex min-h-[24rem] flex-1 flex-col outline-none">
            {historyViewNode}
          </TabsContent>
          <TabsContent value="trajectory" className="mt-0 flex min-h-[24rem] flex-1 flex-col outline-none">
            <TrajectoryTab
              key={project}
              project={project}
              onOpenSession={onOpenSession}
              onOpenCommit={(b, id) => openCommit(b, id)}
              onNewChat={onNewChat}
            />
          </TabsContent>
          <TabsContent value="workspaces" className="mt-0 flex min-h-[24rem] flex-1 flex-col outline-none">
            <WorkspacesTab project={project} branches={s?.branches} onOpenCommit={(b, id) => openCommit(b, id)} />
          </TabsContent>
          <TabsContent value="activity" className="mt-0 flex min-h-[24rem] flex-1 flex-col outline-none">
            <ActivityPage
              project={project}
              embedded
              onOpenSession={onOpenSession}
              onOpenCommit={(p, b, id) => (p === project || !onOpenProjectCommit ? openCommit(b, id) : onOpenProjectCommit(p, b, id))}
            />
          </TabsContent>
        </div>
      </div>
    </Tabs>
  )

}
