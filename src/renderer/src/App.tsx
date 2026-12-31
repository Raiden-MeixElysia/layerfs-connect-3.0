import { useCallback, useEffect, useRef, useState } from 'react'
import { projectKey, projectLabel, type ProjectSummary } from '@shared/host-api'
import { parseHash, serializeHash, type RouteTarget } from '@shared/hash-route'

import { AppSidebar, type NavId, type Selection } from '@/components/app-sidebar'
import { ActivityPage } from '@/components/activity/activity-page'
import { ChatHome } from '@/components/chat/chat-home'
import { discardSessionDraft } from '@/components/chat/chat-drafts'
import { DeleteChatDialog, type DeleteChatTarget } from '@/components/chat/delete-chat-dialog'
import { ComputePage } from '@/components/compute/compute-page'
import { viewTransition } from '@/components/motion/view-transition'
import { DeleteProjectDialog } from '@/components/projects/delete-project-dialog'
import { NewProjectDialog } from '@/components/projects/new-project-dialog'
import { ProjectView } from '@/components/projects/project-view'
import { ProjectsHome } from '@/components/projects/projects-home'
import { SessionPage } from '@/components/sessions/session-page'
import { SettingsContext, type SettingsSection } from '@/components/settings/settings-context'
import { SettingsDialog, SettingsView } from '@/components/settings/settings-dialog'
import { StoragePage } from '@/components/storage/storage-page'
import { TabErrorBoundary } from '@/components/tabs/tab-error-boundary'
import { setGo } from '@/components/tabs/go'
import { sameTarget, useTabs, type ProjectLocation, type TabPlace, type TabTarget } from '@/components/tabs/use-tabs'
import { Button } from '@/components/ui/button'
import { SidebarProvider } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { UpgradeScreen, useConversion } from '@/components/upgrade-screen'
import { WindowBar } from '@/components/window-bar'
import { agentHost, onChatRemoved } from '@/host/agent-client'
import { useProjects } from '@/host/use-projects'
import { useI18n } from '@/i18n'

/** Where the sidebar's desktop open/folded preference is kept. */
const SIDEBAR_STORE = 'connect.sidebar'
const COMPACT_SIDEBAR_QUERY = '(max-width: 1023px)'

const PAGE_LABELS: Record<NavId, string> = {
  chat: 'Chat',
  projects: 'Projects',
  storage: 'Storage',
  machines: 'Machines',
  settings: 'Settings',
  activity: 'Activity',
}

let chatNonce = Date.now()
const home = (): TabTarget => ({ selected: { kind: 'nav', id: 'chat' }, chat: { id: ++chatNonce, fresh: true } })

function hydrateRoute(route: RouteTarget): TabTarget {
  if (route.selected.kind === 'nav' && route.selected.id === 'chat') {
    const session = route.selected.session ?? route.chat?.session
    return {
      selected: { kind: 'nav', id: 'chat', ...(session ? { session } : {}) },
      ...(route.location ? { location: route.location } : {}),
      chat: session ? { id: ++chatNonce, session } : { id: ++chatNonce, fresh: true },
    }
  }
  return {
    selected: route.selected,
    ...(route.location ? { location: route.location } : {}),
  }
}

const initialRoute = parseHash(window.location.hash)
const initialTarget = initialRoute ? hydrateRoute(initialRoute) : undefined

function readDesktopSidebarPreference(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORE) !== 'closed'
  } catch {
    return true
  }
}

export function App() {
  const conversion = useConversion()
  const { locale, t } = useI18n()
  const tabs = useTabs(home, initialTarget)
  const tab = tabs.active
  const selected = tab.selected
  const page = selected.kind === 'nav' ? selected.id : undefined
  const [newProjectOpen, setNewProjectOpen] = useState(false)
  const [newProjectStore, setNewProjectStore] = useState<string | undefined>()
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null)
  const [deleteChatTarget, setDeleteChatTarget] = useState<DeleteChatTarget | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('models')
  const [settings] = useState(() => ({
    open: (section?: SettingsSection) => {
      if (section) setSettingsSection(section)
      setSettingsOpen(true)
    },
  }))
  const projects = useProjects()
  const mainRef = useRef<HTMLElement>(null)

  const desktopSidebarPref = useRef(readDesktopSidebarPreference())
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    window.matchMedia(COMPACT_SIDEBAR_QUERY).matches ? false : desktopSidebarPref.current)
  const showSidebar = useCallback((open: boolean) => {
    setSidebarOpen(open)
    if (!window.matchMedia(COMPACT_SIDEBAR_QUERY).matches) {
      desktopSidebarPref.current = open
      try {
        localStorage.setItem(SIDEBAR_STORE, open ? 'open' : 'closed')
      } catch {
        // preference lasts for this window only
      }
    }
  }, [])

  useEffect(() => {
    const media = window.matchMedia(COMPACT_SIDEBAR_QUERY)
    const onChange = (event: MediaQueryListEvent) => {
      setSidebarOpen(event.matches ? false : desktopSidebarPref.current)
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => onChatRemoved((id) => {
    tabs.forgetSession(id)
    void discardSessionDraft(id)
  }), [tabs.forgetSession])

  const canonicalHash = serializeHash({
    selected,
    ...(tab.location ? { location: tab.location } : {}),
    ...(tab.chat ? { chat: { session: tab.chat.session, project: tab.chat.project } } : {}),
  })
  const canonicalRef = useRef(canonicalHash)
  canonicalRef.current = canonicalHash

  useEffect(() => {
    if (window.location.hash !== canonicalHash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${canonicalHash}`)
    }
  }, [canonicalHash])

  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash
      const route = parseHash(hash)
      if (!route) return
      const next = hydrateRoute(route)
      if (serializeHash(next) === canonicalRef.current) {
        if (hash !== canonicalRef.current) {
          window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${canonicalRef.current}`)
        }
        return
      }
      viewTransition(() => tabs.openHere(next))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [tabs.openHere])

  const open = (target: TabTarget) => {
    if (sameTarget(selected, target.selected) && !target.chat && !target.location) return
    viewTransition(() => tabs.open(target))
  }
  const select = (next: Selection, _newTab?: boolean) =>
    next.kind === 'nav' && next.id === 'machines' && page === 'machines' && tab.location?.focus ? openMachine(null)
      : next.kind === 'nav' && next.id === 'storage' && page === 'storage' && tab.location?.focus ? openStore(null)
        : open({ selected: next })
  const openSession = (sessionId: string) => open({ selected: { kind: 'session', id: sessionId } })
  const openProject = (id: string, branch?: string) =>
    open({ selected: { kind: 'project', id }, ...(branch ? { location: { tab: 'history', branch } } : {}) })
  const openProjectCommit = (project: string, branch: string | undefined, commitId: string) =>
    open({
      selected: { kind: 'project', id: project },
      location: { tab: 'history', ...(branch ? { branch } : {}), commit: commitId },
    })
  const openChatProject = (id: string, branch?: string, from?: string) =>
    viewTransition(() => tabs.openHere({ selected: { kind: 'project', id }, ...(branch ? { location: { tab: 'history', branch } } : {}) }, from))
  const openStorageProject = (id: string, from?: string) =>
    viewTransition(() => tabs.openHere({ selected: { kind: 'project', id } }, from ?? t('Storage')))
  const openMachinesProject = (id: string, projectTab?: string) =>
    viewTransition(() => tabs.openHere({ selected: { kind: 'project', id }, ...(projectTab ? { location: { tab: projectTab } } : {}) }, t('Machines')))

  useEffect(() =>
    setGo((place) => {
      if ('page' in place) open({ selected: { kind: 'nav', id: place.page }, ...(place.focus ? { location: { focus: place.focus } } : {}) })
      else open({ selected: { kind: 'project', id: place.project }, ...(place.tab ? { location: { tab: place.tab } } : {}) })
    }),
  )

  const cameFrom: TabPlace | undefined = tab.back?.at(-1)
  const placeLabel = (place: TabPlace): string =>
    place.selected.kind === 'project'
      ? projectLabel(place.selected.id)
      : place.selected.kind === 'session'
        ? t('Session')
        : t(PAGE_LABELS[place.selected.id])
  const backLabel = cameFrom?.label ?? (cameFrom ? placeLabel(cameFrom) : undefined)
  const pageBack = (board: NavId) =>
    cameFrom && backLabel && !(cameFrom.selected.kind === 'nav' && cameFrom.selected.id === board && !cameFrom.location?.focus)
      ? { label: backLabel, onBack: () => viewTransition(() => tabs.go(-1)) }
      : undefined

  const openMachine = (name: string | null) => {
    if (name) return viewTransition(() => tabs.openHere({ selected: { kind: 'nav', id: 'machines' }, location: { focus: `machine:${name}` } }, t('Machines')))
    if (cameFrom?.selected.kind === 'nav' && cameFrom.selected.id === 'machines' && !cameFrom.location?.focus) viewTransition(() => tabs.go(-1))
    else viewTransition(() => tabs.openHere({ selected: { kind: 'nav', id: 'machines' } }))
  }
  const openStore = (name: string | null) => {
    if (name) return viewTransition(() => tabs.openHere({ selected: { kind: 'nav', id: 'storage' }, location: { focus: `store:${name}` } }, t('Storage')))
    if (cameFrom?.selected.kind === 'nav' && cameFrom.selected.id === 'storage' && !cameFrom.location?.focus) viewTransition(() => tabs.go(-1))
    else viewTransition(() => tabs.openHere({ selected: { kind: 'nav', id: 'storage' } }))
  }
  const newProjectChat = (project: string) =>
    open({ selected: { kind: 'nav', id: 'chat' }, chat: { id: ++chatNonce, ...(project ? { project } : {}), fresh: true } })
  const newChat = () => open(home())
  const openChat = (session: string) =>
    open({ selected: { kind: 'nav', id: 'chat', session }, chat: { id: ++chatNonce, session } })

  useEffect(() => {
    const go = (delta: -1 | 1) => viewTransition(() => tabs.go(delta))
    const onKey = (e: KeyboardEvent) => {
      const mod = window.connect.platform === 'darwin' ? e.metaKey && !e.ctrlKey && !e.altKey : e.altKey && !e.ctrlKey && !e.metaKey
      if (!mod || e.shiftKey) return
      const [backKey, forwardKey] = window.connect.platform === 'darwin' ? ['BracketLeft', 'BracketRight'] : ['ArrowLeft', 'ArrowRight']
      const delta = e.code === backKey ? -1 : e.code === forwardKey ? 1 : 0
      if (!delta || (window.connect.platform !== 'darwin' && e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable]'))) return
      e.preventDefault()
      go(delta)
    }
    const onMouse = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return
      e.preventDefault()
      go(e.button === 3 ? -1 : 1)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mouseup', onMouse)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mouseup', onMouse)
    }
  }, [tabs.go])

  useEffect(() => {
    if (window.connect.platform === 'darwin') {
      document.title = ''
      return
    }
    const label = selected.kind === 'project'
      ? projectLabel(selected.id)
      : selected.kind === 'session'
        ? t('Session')
        : t(PAGE_LABELS[selected.id])
    document.title = `${label} · LayerFS Connect`
  }, [selected, locale, t])

  const updateProjectLocation = (location: { tab?: string; branch?: string; commit?: string }) => {
    tabs.updateLocation(tab.id, (previous: ProjectLocation | undefined) => {
      const next: ProjectLocation = { ...previous, ...location }
      if ('commit' in location && location.commit === undefined) delete next.commit
      if ('branch' in location && location.branch === undefined) delete next.branch
      return next
    })
  }

  if (conversion) return <UpgradeScreen refusal={conversion} />

  return (
    <SettingsContext.Provider value={settings}>
      <TooltipProvider>
        <Button asChild className="fixed top-3 left-1/2 z-50 -translate-x-1/2 -translate-y-[200%] shadow-md focus-visible:translate-y-0 motion-reduce:transition-none">
          <a
            href="#main-content"
            onClick={(event) => {
              event.preventDefault()
              const main = mainRef.current
              if (!main) return
              main.focus({ preventScroll: true })
              main.scrollIntoView({ block: 'nearest' })
            }}
          >
            {t('Skip to main content')}
          </a>
        </Button>
        <SidebarProvider open={sidebarOpen} onOpenChange={showSidebar} className="app-shell relative isolate h-svh min-h-0 w-full overflow-hidden">
          <AppSidebar
            selected={selected}
            projects={projects}
            onSelect={select}
            onNewProject={() => setNewProjectOpen(true)}
            onDeleteProject={setDeleteTarget}
            onDeleteChat={(chat, returnFocus) => setDeleteChatTarget({ chat, returnFocus })}
            onOpenChat={openChat}
            onOpenSession={openSession}
            onNewChat={newProjectChat}
            onNewSession={newChat}
          />
          <div className="canvas relative z-10 flex h-svh min-w-0 flex-1 flex-col">
            <WindowBar />
            <main ref={mainRef} id="main-content" tabIndex={-1} className="vt-page tab-body @container/workspace relative flex min-h-0 min-w-0 flex-1 flex-col outline-none">
              <TabErrorBoundary key={`${tab.id}:${selected.kind}:${selected.id}`}>
                {page === 'chat' && (
                  <ChatHome
                    key={`${tab.id}:${tab.chat?.id ?? 0}`}
                    initialProject={selected.kind === 'nav' && selected.session ? undefined : tab.chat?.project}
                    initialSession={(selected.kind === 'nav' && selected.session) || tab.chat?.session}
                    startNew={tab.chat?.fresh}
                    projects={projects}
                    onOpenProject={openChatProject}
                    initialView={selected.kind === 'nav' ? selected.view : undefined}
                    onView={(view) => tabs.update(tab.id, (s) => (s.kind === 'nav' && s.id === 'chat' && s.view !== view ? { ...s, view } : s))}
                    onActiveSession={(id) => tabs.update(tab.id, (s) => (s.kind === 'nav' && s.id === 'chat' && s.session !== (id ?? undefined) ? { ...s, session: id ?? undefined } : s))}
                  />
                )}
                {page === 'storage' && (
                  <StoragePage
                    key={tab.id}
                    focus={tab.location?.focus}
                    catalog={projects}
                    onOpenProject={openStorageProject}
                    onOpenStore={openStore}
                    back={pageBack('storage')}
                    onAddProject={(store) => { setNewProjectStore(store); setNewProjectOpen(true) }}
                  />
                )}
                {page === 'projects' && (
                  <ProjectsHome
                    key={tab.id}
                    projects={projects}
                    onOpenProject={openProject}
                    onNewProject={() => setNewProjectOpen(true)}
                    onDeleteProject={setDeleteTarget}
                    onOpenSession={openSession}
                  />
                )}
                {selected.kind === 'project' && (
                  <ProjectView
                    key={`${tab.id}:${selected.id}`}
                    project={selected.id}
                    backLabel={backLabel}
                    onBack={() => (cameFrom ? viewTransition(() => tabs.go(-1)) : select({ kind: 'nav', id: 'projects' }))}
                    onNewChat={() => newProjectChat(selected.id)}
                    onOpenChat={openChat}
                    onOpenSession={openSession}
                    onOpenProjectCommit={openProjectCommit}
                    onDeleteProject={setDeleteTarget}
                    initialTab={tab.location?.tab}
                    initialBranch={tab.location?.branch}
                    initialCommit={tab.location?.commit}
                    onLocationChange={updateProjectLocation}
                  />
                )}
                {selected.kind === 'session' && (
                  <SessionPage
                    key={selected.id}
                    sessionId={selected.id}
                    onBack={() => (cameFrom ? viewTransition(() => tabs.go(-1)) : select({ kind: 'nav', id: 'chat' }))}
                    onOpenChat={openChat}
                    onOpenProject={(projectId) => openProject(projectId)}
                    onOpenCommit={openProjectCommit}
                  />
                )}
                {page === 'machines' && (
                  <ComputePage
                    key={tab.id}
                    focus={tab.location?.focus}
                    onOpenProject={openMachinesProject}
                    onOpenMachine={openMachine}
                    back={pageBack('machines')}
                    onOpenChat={openChat}
                  />
                )}
                {page === 'activity' && <ActivityPage key={tab.id} onOpenSession={openSession} onOpenCommit={openProjectCommit} />}
                {page === 'settings' && <SettingsView section={settingsSection} onSection={setSettingsSection} mode="page" />}
              </TabErrorBoundary>
            </main>
          </div>
        </SidebarProvider>
        <NewProjectDialog
          open={newProjectOpen}
          initialStore={newProjectStore}
          onOpenChange={(openNext) => { setNewProjectOpen(openNext); if (!openNext) setNewProjectStore(undefined) }}
          onCreated={(project) => { projects.add(project); openProject(projectKey(project)) }}
        />
        {deleteChatTarget && (
          <DeleteChatDialog
            target={deleteChatTarget}
            onClose={() => setDeleteChatTarget(null)}
            onDelete={async (id) => { await agentHost.remove(id) }}
          />
        )}
        {deleteTarget && (
          <DeleteProjectDialog
            project={deleteTarget}
            onClose={() => setDeleteTarget(null)}
            onDelete={async (key) => {
              await projects.remove(key)
              if (localStorage.getItem('connect.agent.project') === key) localStorage.removeItem('connect.agent.project')
              tabs.closeWhere((x) => x.selected.kind === 'project' && x.selected.id === key)
            }}
          />
        )}
        <SettingsDialog open={settingsOpen} section={settingsSection} onOpenChange={setSettingsOpen} onSection={setSettingsSection} />
      </TooltipProvider>
    </SettingsContext.Provider>
  )
}
