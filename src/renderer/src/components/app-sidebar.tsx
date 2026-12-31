import {
  Activity,
  Bot,
  ChevronRight,
  CircleAlert,
  CircleHelp,
  Clock,
  Cpu,
  Database,
  FolderClosed,
  GitBranch,
  Info,
  ListFilter,
  MessageSquare,
  PanelLeftClose,
  Plus,
  RotateCw,
  Settings,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { AgentSessionSummary } from '@shared/agent-api'
import { projectKey, projectRef, type ProjectSummary } from '@shared/host-api'

import { LfsProject } from '@/components/lfs-icons'
import { HostStatusBadge } from '@/components/shared/host-status-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ago, when } from '@/data/format'
import { jobCounts } from '@/data/job-progress'
import { chatLive, chatProject, useChatSessions } from '@/host/use-chat-sessions'
import { useStorageJobs } from '@/host/storage-jobs'
import type { ProjectCatalog } from '@/host/use-projects'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import './app-shell.css'

export type NavId = 'chat' | 'projects' | 'machines' | 'storage' | 'settings' | 'activity'
/** A place a window tab shows: a main page, a project key, or one Session's detail page. */
export type Selection =
  | { kind: 'nav'; id: NavId; session?: string; view?: string }
  | { kind: 'project'; id: string }
  | { kind: 'session'; id: string }

const NAV_ITEMS: { id: NavId; label: string; icon: typeof MessageSquare }[] = [
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'projects', label: 'Projects', icon: FolderClosed },
  { id: 'machines', label: 'Machines', icon: Cpu },
  { id: 'storage', label: 'Storage', icon: Database },
  { id: 'settings', label: 'Settings', icon: Settings },
]

interface AppSidebarProps {
  selected: Selection
  projects: ProjectCatalog
  onSelect: (selection: Selection, newTab?: boolean) => void
  onNewProject: () => void
  onDeleteProject: (project: ProjectSummary) => void
  onDeleteChat: (chat: AgentSessionSummary, returnFocus: HTMLElement) => void
  onOpenChat: (session: string, newTab?: boolean) => void
  onOpenSession?: (session: string) => void
  onNewChat: (project: string) => void
  onNewSession: () => void
}

const inNewTab = (e: React.MouseEvent) => e.metaKey || e.ctrlKey
const RECENT_PROJECTS = 4
const RECENT_SESSIONS = 12

export function AppSidebar({
  selected,
  projects,
  onSelect,
  onNewProject,
  onDeleteProject,
  onDeleteChat,
  onOpenChat,
  onOpenSession,
  onNewChat,
  onNewSession,
}: AppSidebarProps) {
  const { t } = useI18n()
  const { open, setOpen } = useSidebar()
  const isMac = window.connect.platform === 'darwin'
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 1023px)').matches)
  const [chatRetry, setChatRetry] = useState(0)
  const closeButton = useRef<HTMLButtonElement>(null)
  const prevOpen = useRef(open)

  useEffect(() => {
    if (prevOpen.current === open) return
    prevOpen.current = open
    if (open) closeButton.current?.focus()
    else document.getElementById('sidebar-toggle')?.focus()
  }, [open])

  useEffect(() => {
    const mql = window.matchMedia('(max-width: 1023px)')
    const onChange = () => setCompact(mql.matches)
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!open || !compact) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, compact, setOpen])

  const activePage = selected.kind === 'project'
    ? 'projects'
    : selected.kind === 'nav'
      ? selected.id
      : undefined

  const chats = useChatSessions(`sidebar:${selected.kind}:${selected.kind === 'nav' ? selected.id : selected.id}:${chatRetry}`)
  const sessions = useMemo(
    () => (chats.sessions ?? []).filter((chat) => !chat.archived).sort((a, b) => b.updated - a.updated),
    [chats.sessions],
  )
  const runningAgents = sessions.filter(chatLive).length
  const activeChat = selected.kind === 'nav' && selected.id === 'chat' && selected.session
    ? sessions.find((chat) => chat.id === selected.session)
    : selected.kind === 'session'
      ? sessions.find((chat) => chat.id === selected.id)
      : undefined
  const workspaceSession = activeChat ?? sessions.find((chat) => chat.workspace)
  const workspaceState = workspaceSession?.workspace?.state ?? null

  // Local read markers: chats present at mount start read; newer updates while away show Unread.
  const seen = useRef<Map<string, number>>(new Map())
  const seeded = useRef(false)
  if (chats.sessions && !seeded.current) {
    seeded.current = true
    for (const chat of chats.sessions) seen.current.set(chat.id, chat.updated)
  }
  if (activeChat) seen.current.set(activeChat.id, Math.max(seen.current.get(activeChat.id) ?? 0, activeChat.updated))
  const unreadCount = sessions.filter((chat) => (seen.current.get(chat.id) ?? chat.updated) < chat.updated).length

  const recentProjects = useMemo(() => {
    const list = projects.data ?? []
    const latest = new Map<string, number>()
    for (const chat of sessions) {
      const key = chatProject(chat)
      if (key) latest.set(key, Math.max(latest.get(key) ?? 0, chat.updated))
    }
    return [...list]
      .sort((a, b) => (latest.get(projectKey(b)) ?? 0) - (latest.get(projectKey(a)) ?? 0) || (b.created ?? 0) - (a.created ?? 0) || a.name.localeCompare(b.name))
      .slice(0, RECENT_PROJECTS)
  }, [projects.data, sessions])

  const navigate = (selection: Selection, newTab = false) => {
    onSelect(selection, newTab)
    if (compact && !newTab) setOpen(false)
  }

  return (
    <>
      {open && compact && (
        <div
          aria-hidden="true"
          data-slot="sidebar-scrim"
          onClick={() => {
            setOpen(false)
          }}
          className="shell-sidebar-dismiss app-no-drag"
        />
      )}
      <div
        inert={!open}
        data-open={open}
        data-compact={compact}
        style={{ width: open ? 'var(--sidebar-width)' : 0 }}
        className="shell-sidebar-wrap relative z-10 h-svh shrink-0 overflow-hidden transition-[width] duration-200 ease-out motion-reduce:transition-none"
      >
        <Sidebar collapsible="none" className="shell-sidebar sidebar-glass relative z-10 h-svh w-(--sidebar-width) shrink-0">
          <SidebarHeader className="shell-sidebar-header shrink-0 gap-2 px-3 pt-3 pb-2 app-drag">
            <div className="flex min-w-0 items-center gap-2 px-1.5 app-no-drag">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-primary/[0.09] text-primary">
                <LfsProject className="size-3.5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground" title="LayerFS Connect">LayerFS Connect</span>
              <Button
                ref={closeButton}
                id="sidebar-close"
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setOpen(false)}
                aria-label={t('Hide sidebar')}
                title={`${t('Hide sidebar')} (${isMac ? '⌘B' : 'Ctrl+B'})`}
                className="size-7 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <PanelLeftClose aria-hidden="true" />
              </Button>
            </div>
            <Button type="button" variant="outline" onClick={() => { onNewSession(); if (compact) setOpen(false) }} className="shell-new-chat app-no-drag h-9 justify-start gap-2 rounded-lg px-3 text-sm font-medium">
              <Plus data-icon="inline-start" />
              <span>{t('New chat')}</span>
            </Button>
          </SidebarHeader>

          <SidebarContent className="min-h-0 flex-1 gap-1 overflow-y-auto overscroll-contain px-2 pb-2">
            <SidebarGroup className="px-1 py-1">
              <SidebarMenu aria-label={t('Main navigation')} className="gap-0.5">
                {NAV_ITEMS.map((item) => {
                  const active = activePage === item.id
                  const Icon = item.icon
                  return (
                    <SidebarMenuItem key={item.id}>
                      <SidebarMenuButton
                        isActive={active}
                        onClick={(e) => navigate({ kind: 'nav', id: item.id }, inNewTab(e))}
                        onAuxClick={(e) => { if (e.button === 1) navigate({ kind: 'nav', id: item.id }, true) }}
                        className="h-10 gap-2.5 rounded-lg px-3 text-sm font-normal [&_svg]:size-4"
                      >
                        <Icon aria-hidden="true" />
                        <span className="truncate">{t(item.label)}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroup>

            <SidebarGroup className="px-1 pt-1 pb-0">
              <Collapsible defaultOpen className="group/coll">
                <div className="flex min-w-0 items-center pr-1">
                  <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost" size="sm" className="h-8 min-w-0 flex-1 justify-start gap-1 px-2 text-xs font-medium text-muted-foreground hover:text-foreground">
                      <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 transition-transform duration-150 group-data-[state=open]/coll:rotate-90" />
                      <span className="truncate">{t('Recent projects')}</span>
                      <span className="ml-auto tabular-nums text-muted-foreground">{projects.data?.length ?? 0}</span>
                    </Button>
                  </CollapsibleTrigger>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={t('New project')} onClick={onNewProject} className="size-7 rounded-md text-muted-foreground hover:text-foreground">
                        <Plus aria-hidden="true" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t('New project')}</TooltipContent>
                  </Tooltip>
                </div>
                <CollapsibleContent className="pt-1">
                  {projects.error ? (
                    <div className="mx-1 mb-1 flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-2 py-1.5 text-xs text-muted-foreground">
                      <span>{t('Projects unavailable')}</span>
                      <Button type="button" variant="ghost" size="sm" onClick={projects.reload} className="h-6 px-1.5 text-xs text-primary">
                        <RotateCw data-icon="inline-start" />{t('Retry')}
                      </Button>
                    </div>
                  ) : !projects.data ? (
                    <div className="flex flex-col gap-1 px-1 py-1" aria-busy="true" aria-label={t('Loading projects')}>
                      <Skeleton className="h-8 rounded-lg" />
                      <Skeleton className="h-8 rounded-lg" />
                    </div>
                  ) : recentProjects.length === 0 ? (
                    <p className="px-2 py-1 text-xs text-muted-foreground">{t('No projects yet')}</p>
                  ) : (
                    <SidebarMenu className="gap-0.5">
                      {recentProjects.map((project) => {
                        const key = projectKey(project)
                        const active = selected.kind === 'project' && selected.id === key
                        const running = sessions.filter((chat) => chatProject(chat) === key && chatLive(chat)).length
                        return (
                          <SidebarMenuItem key={key} className="group/project relative min-w-0">
                            <SidebarMenuButton
                              type="button"
                              isActive={active}
                              onClick={(e) => navigate({ kind: 'project', id: key }, inNewTab(e))}
                              title={projectRef(key).store ? `${project.name} · ${projectRef(key).store}` : project.name}
                              className="h-8 gap-2 pr-12 pl-2.5 text-[13px] [&_svg]:size-3.5"
                            >
                              <FolderClosed aria-hidden="true" />
                              <span className="min-w-0 flex-1 truncate">{project.name}</span>
                            </SidebarMenuButton>
                            {running > 0 && (
                              <span className="pointer-events-none absolute top-1.5 right-10 inline-flex items-center gap-0.5 rounded-md bg-muted px-1 text-[10px] text-muted-foreground" title={t('{n} running', { n: running })}>
                                <Bot aria-hidden="true" className="size-2.5" />
                                {running}
                              </span>
                            )}
                            <SidebarMenuAction
                              type="button"
                              aria-label={t('Delete project {name}', { name: project.name })}
                              title={t('Delete project')}
                              onClick={() => onDeleteProject(project)}
                              className="top-1 right-1 flex size-6 items-center justify-center rounded-md text-muted-foreground opacity-70 hover:text-destructive focus-visible:opacity-100 group-hover/project:opacity-100 [&>svg]:size-3"
                            >
                              <Trash2 aria-hidden="true" />
                            </SidebarMenuAction>
                          </SidebarMenuItem>
                        )
                      })}
                    </SidebarMenu>
                  )}
                </CollapsibleContent>
              </Collapsible>
            </SidebarGroup>

            <RecentSessions
              sessions={sessions}
              loading={!chats.sessions && !chats.error}
              error={!!chats.error}
              onRetry={() => setChatRetry((n) => n + 1)}
              selected={selected}
              unread={(chat) => (seen.current.get(chat.id) ?? chat.updated) < chat.updated}
              onOpenChat={(id, newTab) => {
                onOpenChat(id, newTab)
                if (compact) setOpen(false)
              }}
              onOpenSession={onOpenSession}
              onDeleteChat={onDeleteChat}
              onNewChat={() => onNewChat('')}
            />
          </SidebarContent>

          <SidebarFooter className="shell-sidebar-footer flex shrink-0 flex-col gap-1.5 p-3">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
              <HostStatusBadge />
              <Badge variant="outline" className="font-normal text-muted-foreground" title={t('Agent sessions currently running')}>
                {runningAgents > 0 ? <Bot aria-hidden="true" /> : <Clock aria-hidden="true" />}
                <span>{runningAgents > 0 ? t('{n} agents running', { n: runningAgents }) : t('Agents idle')}</span>
              </Badge>
            </div>
            <div className="flex min-w-0 items-center gap-1.5 px-0.5 text-xs text-muted-foreground" title={workspaceSession?.workspace?.path ?? undefined}>
              <GitBranch aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="shrink-0">{t('Workspace')}:</span>
              <span className="min-w-0 truncate font-medium text-foreground/85">
                {workspaceState ? t(workspaceState) : t('None open')}
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={(e) => navigate({ kind: 'nav', id: 'activity' }, inNewTab(e))}
              className={cn('h-8 w-full justify-start gap-2 rounded-lg px-2 text-xs font-normal text-muted-foreground hover:text-foreground', activePage === 'activity' && 'bg-sidebar-accent text-foreground')}
            >
              <Activity data-icon="inline-start" aria-hidden="true" />
              <span className="truncate">{t('Activity')}</span>
              {(unreadCount > 0) && (
                <Badge variant="secondary" className="ml-auto h-5 px-1.5 text-[10px] font-medium">
                  {t('{n} unread', { n: unreadCount })}
                </Badge>
              )}
            </Button>
            <StorageActivityLine />
          </SidebarFooter>
        </Sidebar>
      </div>
    </>
  )
}

function StorageActivityLine() {
  const { t } = useI18n()
  const { jobs, dismissed } = useStorageJobs()
  const counts = jobCounts(jobs, dismissed)
  if (counts.running === 0 && counts.failed === 0 && counts.unknown === 0) return null
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5 px-0.5 text-[11px] text-muted-foreground" role="status">
      {counts.running > 0 && (
        <Badge variant="outline" className="font-normal">
          <RotateCw aria-hidden="true" className="motion-safe:animate-spin" />
          {t(counts.running === 1 ? '1 storage job running' : '{n} storage jobs running', { n: counts.running })}
        </Badge>
      )}
      {counts.failed > 0 && (
        <Badge variant="outline" className="border-destructive/30 font-normal text-destructive">
          <CircleAlert aria-hidden="true" />
          {t('{n} failed', { n: counts.failed })}
        </Badge>
      )}
      {counts.unknown > 0 && (
        <Badge variant="outline" className="border-warning/35 font-normal text-warning">
          <CircleHelp aria-hidden="true" />
          {t(counts.unknown === 1 ? '1 unknown job' : '{n} unknown jobs', { n: counts.unknown })}
        </Badge>
      )}
    </div>
  )
}

function RecentSessions({ sessions, loading, error, onRetry, selected, unread, onOpenChat, onOpenSession, onDeleteChat, onNewChat }: {
  sessions: AgentSessionSummary[]
  loading: boolean
  error: boolean
  onRetry: () => void
  selected: Selection
  unread: (chat: AgentSessionSummary) => boolean
  onOpenChat: (id: string, newTab: boolean) => void
  onOpenSession?: (id: string) => void
  onDeleteChat: (chat: AgentSessionSummary, returnFocus: HTMLElement) => void
  onNewChat: () => void
}) {
  const { t } = useI18n()
  const [runningOnly, setRunningOnly] = useState(false)
  const openChat = selected.kind === 'nav' && selected.id === 'chat' ? selected.session : undefined
  const filtered = runningOnly ? sessions.filter(chatLive) : sessions
  const shown = filtered.slice(0, RECENT_SESSIONS)

  return (
    <SidebarGroup aria-label={t('Recent sessions')} className="px-1 pt-1 pb-0">
      <Collapsible defaultOpen className="group/coll">
        <div className="flex min-w-0 items-center pr-1">
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="h-8 min-w-0 flex-1 justify-start gap-1 px-2 text-xs font-medium text-muted-foreground hover:text-foreground">
              <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 transition-transform duration-150 group-data-[state=open]/coll:rotate-90" />
              <span className="truncate">{t('Recent sessions')}</span>
              <span className="ml-auto tabular-nums">{sessions.length}</span>
            </Button>
          </CollapsibleTrigger>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-pressed={runningOnly}
            aria-label={runningOnly ? t('Show all sessions') : t('Show running sessions only')}
            title={runningOnly ? t('Showing running sessions') : t('Filter to running sessions')}
            onClick={() => setRunningOnly((v) => !v)}
            className={cn('size-7 rounded-md', runningOnly ? 'text-primary' : 'text-muted-foreground')}
          >
            <ListFilter aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={t('New chat')} title={t('New chat')} onClick={onNewChat} className="size-7 rounded-md text-muted-foreground">
            <Plus aria-hidden="true" />
          </Button>
        </div>
        <CollapsibleContent className="pt-1">
          {error ? (
            <div role="status" className="mx-1 mb-1 flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-2 py-1.5 text-xs text-muted-foreground">
              <span>{t('Could not load chats.')}</span>
              <Button type="button" variant="ghost" size="sm" onClick={onRetry} className="h-6 px-1.5 text-xs text-primary">{t('Retry')}</Button>
            </div>
          ) : loading ? (
            <div aria-busy="true" aria-label={t('Loading chats')} className="flex flex-col gap-1.5 px-1 py-1">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-11 rounded-lg" />)}
            </div>
          ) : shown.length === 0 ? (
            <p className="px-2 py-1 text-xs text-muted-foreground">
              {runningOnly && sessions.length > 0 ? t('No sessions running now') : t('No chats yet')}
            </p>
          ) : (
            <ul className="flex flex-col gap-0.5" aria-label={t('Recent session list')}>
              {shown.map((chat) => {
                const active = openChat === chat.id || (selected.kind === 'session' && selected.id === chat.id)
                const live = chatLive(chat)
                const failed = chat.state === 'error'
                const isUnread = unread(chat)
                const projectName = chatProject(chat) ? projectRef(chatProject(chat)!).name : null
                return (
                  <li key={chat.id} className={cn('group/session relative min-w-0 rounded-lg', active && 'bg-sidebar-accent')}>
                    <div className="flex min-w-0 items-start gap-0.5 pr-1">
                      <button
                        type="button"
                        onClick={(e) => onOpenChat(chat.id, inNewTab(e))}
                        aria-current={active ? 'page' : undefined}
                        title={`${chat.title || t('New session')}${projectName ? ` · ${projectName}` : ''}`}
                        className="min-w-0 flex-1 rounded-lg px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className={cn('min-w-0 flex-1 truncate text-[13px]', active ? 'font-medium text-foreground' : 'text-foreground/85')}>
                            {chat.title || t('New session')}
                          </span>
                          {isUnread && (
                            <Badge variant="secondary" className="h-4 shrink-0 px-1 text-[9.5px] font-medium">· {t('Unread')}</Badge>
                          )}
                        </span>
                        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-muted-foreground">
                          <span className={cn('inline-flex shrink-0 items-center gap-1', failed && 'text-destructive', live && 'text-primary')}>
                            {live
                              ? <RotateCw aria-hidden="true" className="size-2.5 motion-safe:animate-spin" />
                              : failed
                                ? <CircleAlert aria-hidden="true" className="size-2.5" />
                                : <MessageSquare aria-hidden="true" className="size-2.5" />}
                            {t(live ? 'Working' : failed ? 'Error' : 'Idle')}
                          </span>
                          <span aria-hidden="true" className="shrink-0 text-faint">·</span>
                          <span className="truncate" title={when(chat.updated)}>{ago(chat.updated)}</span>
                        </span>
                      </button>
                      <div className="flex shrink-0 flex-col gap-0.5 pt-1">
                        {onOpenSession && (
                          <Button type="button" variant="ghost" size="icon-sm" aria-label={t('Open session details for {name}', { name: chat.title || t('New session') })} title={t('Session details')} onClick={() => onOpenSession(chat.id)} className="size-6 rounded text-muted-foreground hover:text-foreground">
                            <Info aria-hidden="true" className="size-3" />
                          </Button>
                        )}
                        <Button type="button" variant="ghost" size="icon-sm" aria-label={t('Delete conversation {name}', { name: chat.title || t('New session') })} title={t('Delete conversation')} onClick={(e) => onDeleteChat(chat, e.currentTarget)} className="size-6 rounded text-muted-foreground hover:text-destructive">
                          <X aria-hidden="true" className="size-3" />
                        </Button>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </CollapsibleContent>
      </Collapsible>
    </SidebarGroup>
  )
}
