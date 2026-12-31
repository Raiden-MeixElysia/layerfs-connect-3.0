import { t, useI18n } from '@/i18n'
// Machines (docs/ui/machines.md): the machines this Connect's LayerFS
// home runs on, the home of machines, Sandboxes and Workspaces. The board: a
// header with New machine and Refresh, one line of facts, a notice per
// machine that needs you, and a grid of machine cards (those that need you
// first), ending with a New machine card. A card opens the machine's page
// (machine-page.tsx: its Sandboxes and Workspaces, Stores and facts) in the
// same tab, so Back returns to the board.
// Stores are only linked here: Storage pushes, pulls and moves them. Machines
// come with LayerFS 2.0; linked to an older LayerFS the page says so and shows
import { CheckCircle2, CircleAlert, Plus, RotateCw, Server, ServerOff, TriangleAlert } from 'lucide-react'
import { type CSSProperties, useEffect, useMemo, useState } from 'react'

import { focusOf, go } from '@/components/tabs/go'
import { AddMachineDialog } from '@/components/compute/add-machine'
import { MachineTile, NewMachineTile } from '@/components/compute/machine-card'
import { MachinePage } from '@/components/compute/machine-page'
import type { SandboxOps } from '@/components/compute/machine-sandboxes'
import { PageHeader } from '@/components/motion/page-header'
import { HostStatusBadge, useHostBridgeState } from '@/components/shared/host-status-badge'
import { AsyncBanner, Empty, LoadError, Loading } from '@/components/projects/states'
import { Notice } from '@/components/storage/notice'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'
import { clearingCall, opWords } from '@/data/states'
import { ago } from '@/data/format'
import { addable, downReason, factsOf, type MachineKey, machineOrder, machineState, type Os } from '@/data/compute'
import type { MachineAction } from '@/data/machine-actions'
import { host } from '@/host/client'
import { useChatSessions } from '@/host/use-chat-sessions'
import { useHostQuery, usePoll } from '@/host/use-host'
import { cn } from '@/lib/utils'
import type { MachinesView } from '@shared/host-api'

interface ComputePageProps {
  /** Opens a project's page by its key, at one of its tabs (a Sandbox's project link). */
  onOpenProject?: (key: string, tab?: string) => void
  /** Opens a chat by its session id (a Workspace's Used by link). */
  onOpenChat?: (session: string) => void
  /** The machine whose page shows (`machine:<name>`; go.ts); the board without one. */
  focus?: string
  /** Opens a machine's page (null: the board), in this tab or a new one; go.machine without it. */
  onOpenMachine?: (name: string | null, newTab?: boolean) => void
  /** Back where this tab came from, when a machine's page was opened from another page. */
  back?: { label: string; onBack: () => void }
}

type Available = Extract<MachinesView, { available: true }>

/** This computer's OS, from the preload; the host's status is not read for it. */
const osOfWindow = (): Os => {
  const p = (window as unknown as { connect?: { platform?: string } }).connect?.platform
  return p === 'win32' || p === 'linux' ? p : 'darwin'
}

/** The Sandbox rows open at first on a machine's page: those with Workspaces, while they are few (each open row reads sandbox.get). */
const FIRST_OPEN = 12
const firstOpen = (v: Available | null, machine: string | null) => {
  const with_ = v && machine ? v.sandboxes.filter((b) => b.machine === machine && (b.workspaces ?? 0) > 0).map((b) => b.name) : []
  return new Set(with_.length <= FIRST_OPEN ? with_ : [])
}

/** The board's order: machines that need you, then those changing, running, stopped and unknown; native and docker first within each. */
const RANK: Record<MachineKey, number> = { needs: 0, busy: 1, running: 2, stopped: 3, unknown: 4 }

/** The Machines page; App still names it ComputePage. */
export function ComputePage({ onOpenProject, onOpenChat, focus, onOpenMachine, back }: ComputePageProps) {
  useI18n()
  const live = useHostQuery(() => host.machines(), [])
  const hostStatus = useHostQuery(() => host.status(), [])
  const bridge = useHostBridgeState()
  const view: MachinesView | null | undefined = live.data
  const os: Os = osOfWindow()
  const sessions = useChatSessions().sessions
  const chats = sessions

  const [adding, setAdding] = useState(false)
  const [openBoxes, setOpenBoxes] = useState<Set<string> | null>(null)
  const available = view?.available ? view : null
  const f = focusOf(focus)
  const detail = f?.kind === 'machine' ? f.name : null
  // another machine's page: its own open rows
  useEffect(() => setOpenBoxes(null), [detail])
  const open = openBoxes ?? firstOpen(available, detail)
  const toggle = (name: string) => {
    const next = new Set(open)
    if (next.has(name)) next.delete(name)
    else next.add(name)
    setOpenBoxes(next)
  }
  const showMachine = (name: string | null, newTab = false) => (onOpenMachine ? onOpenMachine(name, newTab) : name ? go.machine(name) : undefined)

  const act = async (action: MachineAction) => {
    try {
      if (action.kind === 'create') await host.createMachine(action.input)
      else if (action.kind === 'remove') await host.removeMachine(action.name)
      else if (action.kind === 'start') await host.startMachine(action.name)
      else if (action.kind === 'stop') await host.stopMachine(action.name)
      else if (action.kind === 'close') await host.closeSandbox(action.sandbox, action.force)
      else if (action.kind === 'unmount') await host.unmountWorkspace(action.ws, false)
      else await host.updateMachine(action.name, action.changes)
    } finally {
      // A refusal can follow a real side effect (for example a worker protocol mismatch).
      live.reload()
    }
  }
  const ops: SandboxOps = {
    read: async (name) => host.sandbox(name),
    close: async (name, force) => {
      const done = await host.closeSandbox(name, force)
      live.reload()
      return done.unknown ?? []
    },
    unmount: (ws) => act({ kind: 'unmount', ws }),
  }
  const refresh = () => { live.reload(); hostStatus.reload() }

  usePoll(live.reload)
  const facts = useMemo(() => (available ? factsOf(available) : null), [available])
  // failed, missing or unresolved: each gets a notice with what LayerFS says and the call that clears it
  const machines = available ? machineOrder(available.machines).sort((a, b) => RANK[machineState(a, available.status[a.name]).key] - RANK[machineState(b, available.status[b.name]).key]) : []
  const down = available ? machines.filter((m) => machineState(m, available.status[m.name]).key === 'needs') : []
  const recentOps = available
    ? machines.flatMap((m) => (m.op?.started != null ? [{ machine: m.name, op: m.op, started: m.op.started }] : [])).sort((a, b) => b.started - a.started)
    : []
  const latestOp = recentOps[0]
  const hs = hostStatus.data
  const bridgeBanners = (
    <>
      {bridge.state !== 'connected' && <AsyncBanner kind="reconnecting" detail={bridge.lastError ?? undefined} />}
      {view && live.error && (
        <AsyncBanner kind="stale" detail={live.error.message} action={<Button variant="outline" size="sm" onClick={live.reload}>{t('Retry')}</Button>} />
      )}
    </>
  )
  const runtimeCard = (
    <Card size="sm" className="rounded-xl bg-card shadow-none">
      <CardContent className="flex flex-col gap-2.5 font-sans text-xs">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-medium text-foreground">{t('LayerFS runtime')}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <HostStatusBadge />
            <Button variant="ghost" size="sm" className="rounded-lg" disabled={hostStatus.loading} onClick={hostStatus.reload}>
              <RotateCw data-icon="inline-start" className={hostStatus.loading ? 'animate-spin motion-reduce:animate-none' : ''} />
              {t('Refresh status')}
            </Button>
          </div>
        </div>
        {!hs && hostStatus.error ? (
          <Alert variant="default" className="rounded-xl font-sans">
            <ServerOff aria-hidden="true" />
            <AlertTitle className="font-sans text-xs font-medium">{t('Runtime status unavailable')}</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center gap-2 font-sans text-xs leading-relaxed">
              <span className="min-w-0 flex-1 break-words">{hostStatus.error.message}</span>
              <Button variant="outline" size="xs" onClick={hostStatus.reload}>{t('Retry')}</Button>
            </AlertDescription>
          </Alert>
        ) : !hs ? (
          <div role="status" className="flex items-center gap-2 text-muted-foreground"><Spinner className="size-3.5" />{t('Reading runtime status…')}</div>
        ) : (
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-x-6 gap-y-2.5">
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-[11px] text-muted-foreground">{t('LayerFS CLI')}</dt>
              <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
                {hs.settings.cli ? (
                  <>
                    <Badge variant="outline" className="border-success/30 font-normal text-success"><CheckCircle2 aria-hidden="true" />{t('Configured')}</Badge>
                    <code className="font-mono text-[11px] break-all text-foreground">{hs.settings.cli}</code>
                  </>
                ) : (
                  <>
                    <Badge variant="secondary" className="font-sans font-normal"><ServerOff aria-hidden="true" />{t('Unavailable')}</Badge>
                    <span className="text-muted-foreground">{t('LayerFS CLI binary was not found by the Host.')}</span>
                  </>
                )}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-[11px] text-muted-foreground">{t('Version and settings')}</dt>
              <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
                <Badge variant="outline" className="font-normal"><span className={hs.layerfs ? 'font-mono' : 'font-sans'}>{hs.layerfs ?? t('Unknown')}</span></Badge>
                <Badge variant="secondary" className="font-normal">{hs.settings.state}</Badge>
                <span className="text-muted-foreground">{t('{platform} · mode {mode}', { platform: hs.platform, mode: hs.mode })}</span>
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-[11px] text-muted-foreground">{t('LayerFS home')}</dt>
              <dd className="min-w-0"><code className="font-mono text-[11px] break-all text-foreground" title={hs.settings.home}>{hs.settings.home}</code></dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-[11px] text-muted-foreground">{t('Daemon record')}</dt>
              <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
                {hs.daemon === null ? (
                  <>
                    <Badge variant="secondary" className="font-sans font-normal">{t('Not reported')}</Badge>
                    <span className="text-muted-foreground">{t('Daemon record is not reported on {platform} (macOS-only field).', { platform: hs.platform })}</span>
                  </>
                ) : hs.daemon.recorded ? (
                  <>
                    <Badge variant="outline" className="border-success/30 font-normal text-success"><CheckCircle2 aria-hidden="true" />{t('Recorded')}</Badge>
                    {hs.daemon.why && <span className="font-sans text-muted-foreground">{hs.daemon.why}</span>}
                  </>
                ) : (
                  <>
                    <Badge variant="outline" className="border-warning/35 font-normal text-warning"><CircleAlert aria-hidden="true" />{t('Not recorded')}</Badge>
                    {hs.daemon.why && <span className="font-sans break-words text-muted-foreground">{hs.daemon.why}</span>}
                  </>
                )}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1 sm:col-span-2">
              <dt className="text-[11px] text-muted-foreground">{t('Recent machine operation')}</dt>
              <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
                {latestOp ? (
                  <>
                    <span className="font-medium text-foreground">{latestOp.machine}</span>
                    <span className="font-sans text-muted-foreground">{opWords(latestOp.op)}</span>
                    <span className="text-muted-foreground">· {ago(latestOp.started)}</span>
                    {latestOp.op.uncertain && <Badge variant="secondary" className="font-sans font-normal text-warning">{t('Outcome uncertain')}</Badge>}
                  </>
                ) : (
                  <span className="text-muted-foreground">{t('No operation start time is reported by the current machines.')}</span>
                )}
              </dd>
            </div>
          </dl>
        )}
      </CardContent>
    </Card>
  )

  if (detail && available)
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        <div className="mx-auto flex min-w-0 max-w-5xl flex-col gap-4 px-4 pt-1.5 pb-12 @min-[30rem]/workspace:px-6 @min-[56rem]/workspace:px-8">
          {bridgeBanners}
          {runtimeCard}
          <MachinePage key={`${detail}`} name={detail} view={available} os={os} act={act} ops={ops} chats={chats} open={open} onToggle={toggle} onBack={() => showMachine(null)} back={back} onOpenProject={onOpenProject} onOpenChat={onOpenChat} />
        </div>
      </div>
    )

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        sticky
        className="page-header-solid"
        width="max-w-5xl"
        title={t('Machines')}
        actions={
          <div className="flex items-center gap-2">

            {available && (
              <Button size="sm" className="rounded-full px-3.5" onClick={() => setAdding(true)}>
                <Plus data-icon="inline-start" />
                {t('New machine')}
              </Button>
            )}
            <Button variant="outline" size="sm" className="rounded-full px-3.5" onClick={refresh}>
              <RotateCw data-icon="inline-start" />
              {t('Refresh')}
            </Button>
          </div>
        }
      />
      <div className="mx-auto flex min-w-0 max-w-5xl flex-col gap-4 px-4 pt-2 pb-12 @min-[30rem]/workspace:px-6 @min-[56rem]/workspace:px-8">
        {bridgeBanners}
        {runtimeCard}
        {!view ? (
          live.error ? (
            <LoadError error={live.error} what={t('Machines')} onRetry={live.reload} />
          ) : (
            <Loading label={t('Reading the machines')} />
          )
        ) : !available ? (
          <Empty icon={Server} title={t('Machines come with LayerFS 2.0')} className="glass-liquid rounded-2xl border-solid">
            {t('This Connect links LayerFS {version}, which has no machines. Projects still run where this home keeps them; this page fills in once Connect links LayerFS 2.0.', { version: view.layerfs ?? '1.x' })}
          </Empty>
        ) : (
          <>
            <p className="reveal flex min-h-9 flex-wrap items-center gap-y-1 text-[13px] text-muted-foreground tabular-nums" style={{ '--i': 0 } as CSSProperties}>
              {[
                <span className={cn(facts!.running > 0 && 'text-foreground')}>{t('{n} running', { n: facts!.running })}</span>,
                <span>{t('{n} stopped', { n: facts!.stopped })}</span>,
                facts!.busy > 0 && <span>{t('{n} creating or removing', { n: facts!.busy })}</span>,
                facts!.unknown > 0 && <span>{t('{n} unknown', { n: facts!.unknown })}</span>,
                <span>{t(facts!.sandboxes === 1 ? '1 Sandbox' : '{n} Sandboxes', { n: facts!.sandboxes })}</span>,
                <span>{t(facts!.workspaces === 1 ? '1 Workspace' : '{n} Workspaces', { n: facts!.workspaces })}</span>,
                facts!.needs > 0 && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-destructive">
                    <TriangleAlert aria-hidden="true" className="size-3.5" />
                    {t(facts!.needs === 1 ? '1 needs you' : '{n} need you', { n: facts!.needs })}
                  </span>
                ),
                facts!.ops > 0 && <span className="text-foreground">{t(facts!.ops === 1 ? '1 operation in flight' : '{n} operations in flight', { n: facts!.ops })}</span>,
              ]
                .filter(Boolean)
                .map((part, i) => (
                  // each part carries its dot, so a wrapped line starts with one instead of ending on one
                  <span key={i} className="inline-flex items-center whitespace-nowrap">
                    {i > 0 && <Dot />}
                    {part}
                  </span>
                ))}
            </p>

            {down.map((m) => {
              const st = machineState(m, available.status[m.name])
              const calls = clearingCall('machine', m.name, st.op)
              return (
              <Notice
                key={m.name}
                tone="danger"
                icon={TriangleAlert}
                title={st.state === 'unresolved' ? t('{machine}: unresolved {op}', { machine: m.name, op: st.op?.name ?? t('operation') }) : t('{machine} is {state}', { machine: m.name, state: t(st.label).toLowerCase() })}
                actions={
                  <Button size="sm" variant="outline" className="rounded-xl" onClick={() => showMachine(m.name)}>
                    {t('Show')}
                  </Button>
                }
              >
                {downReason(m, available.status[m.name]) && <span className="block break-words">{downReason(m, available.status[m.name])}</span>}
                {st.state === 'unresolved' && (
                  <span className="block font-mono text-[11.5px] text-muted-foreground">
                    {t('see {status} · clear: {clear}', { status: calls.status, clear: calls.clear })}
                  </span>
                )}
                {m.stores.length > 0 && <span className="block text-muted-foreground">{t(m.stores.length === 1 ? 'Its Store can’t be used until it answers.' : 'Its {n} Stores can’t be used until it answers.', { n: m.stores.length })}</span>}
              </Notice>
              )
            })}

            <section className="grid grid-cols-[repeat(auto-fill,minmax(17.5rem,1fr))] gap-4" aria-label={t('Machines')}>
              {machines.map((m, i) => (
                <MachineTile key={`${m.name}`} m={m} view={available} os={os} index={Math.min(i + 2, 12)} act={act} chats={chats} onOpen={(newTab) => showMachine(m.name, newTab)} />
              ))}
              <NewMachineTile index={Math.min(machines.length + 2, 13)} kinds={addable(available.platforms).filter((p) => p.ready).map((p) => p.platform)} onClick={() => setAdding(true)} />
            </section>

            <p className="px-1 pt-2 text-xs text-faint">{t('Machine power is manual: a machine runs between Start and Stop, and nothing starts or stops one by itself. Reading this page starts nothing.')}</p>
            <AddMachineDialog open={adding} onOpenChange={setAdding} platforms={addable(available.platforms)} machines={available.machines} os={os} act={act} onMade={showMachine} layerfs={available.layerfs} />
          </>
        )}
      </div>
    </div>
  )
}

const Dot = () => (
  <span aria-hidden="true" className="px-2 text-faint">
    ·
  </span>
)
