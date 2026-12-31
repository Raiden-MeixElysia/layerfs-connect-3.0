import { ArrowRightLeft, Database, Folder, FolderPlus, HardDrive, HardDriveDownload, HardDriveUpload, House, Power, Trash2, TriangleAlert, Unplug, type LucideIcon } from 'lucide-react'
import { type CSSProperties, type ReactNode, useState } from 'react'

import { runsOn } from '@/components/projects/where-chips'
import { UnresolvedCalls } from '@/components/shared/unresolved-calls'
import { StateChip } from '@/components/state-chip'
import { Chip } from '@/components/storage/chips'
import { StoreIcon } from '@/components/storage/identity/store-icon'
import { JobPanel, OpPanel } from '@/components/storage/job-progress'
import { Card, MoreButton } from '@/components/storage/overview/row-parts'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { bytes } from '@/data/format'
import { jobOutcome, jobUncertain } from '@/data/job-progress'
import { t, useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { MachineSandbox, StorageJob, StorageView, StoreRow } from '@shared/host-api'

export interface StoreActions {
  push: () => void
  pull: () => void
  move: () => void
  remove: () => void
  disconnect: () => void
  start: () => void
  addProject?: () => void
  retry?: (job: StorageJob) => void
}

type Machine = StorageView['machines'][number]

interface StoreCardProps {
  store: StoreRow
  index: number
  machine: Machine | undefined
  job: StorageJob | undefined
  sandboxes: Map<string, MachineSandbox[]> | null
  on: StoreActions
  onOpenProject?: (key: string) => void
  onOpen?: (newTab: boolean) => void
}

const SHOWN = 3

export function attentionOf(s: StoreRow, machine?: Machine): 'warning' | 'danger' | null {
  if (s.state === 'down' || s.state === 'unresolved' || s.postgresql?.reachable === false) return 'danger'
  if (machine?.state === 'stopped') return 'warning'
  return null
}

export const inHome = (s: StoreRow) => s.kind === 'sqlite' && s.machine === 'native'

export const canAddProject = (s: StoreRow, on: StoreActions) => !!on.addProject && (s.kind === 'postgresql' || (s.state !== 'down' && s.state !== 'busy'))

interface Move {
  key: string
  label: string
  icon: LucideIcon
  run?: () => void
  disabled?: boolean
  title?: string
}

export function movesOf(s: StoreRow, machine: Machine | undefined, on: StoreActions): Move[] {
  if (s.kind === 'postgresql') return [{ key: 'add', label: t('Add project'), icon: FolderPlus, run: on.addProject, disabled: !canAddProject(s, on) }]
  const busy = s.state === 'busy'
  const down = s.state === 'down'
  const out: Move[] = []
  if (machine?.state === 'stopped') out.push({ key: 'start', label: t('Start {machine}', { machine: s.machine ?? '' }), icon: Power, run: on.start, title: t('{machine} is stopped: nothing starts it for you.', { machine: s.machine ?? '' }) })
  else if (inHome(s)) out.push({ key: 'push', label: t('Push to…'), icon: HardDriveUpload, run: on.push, disabled: s.state !== 'idle', title: t('Send this Store to a machine; it leaves the home') })
  else if (!down) out.push({ key: 'pull', label: t('Pull to home'), icon: HardDriveDownload, run: on.pull, disabled: busy, title: t('Bring this Store back under the home; it leaves {machine}', { machine: s.machine ?? '' }) })
  return out
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="pt-px text-[11px] text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 flex-col gap-1 text-xs">{children}</dd>
    </>
  )
}

const LOW_SPACE_CODES = new Set(['NoSpace', 'InsufficientSpace', 'InsufficientStorage', 'DiskFull', 'StorageFull', 'QuotaExceeded', 'ENOSPC'])
function lowSpaceEvidence(s: StoreRow, job?: StorageJob): string | null {
  const candidates = [
    s.refusal ? { code: s.refusal.code, message: s.refusal.message } : null,
    job?.error ? { code: job.error.code, message: job.error.message } : null,
  ]
  for (const c of candidates) {
    if (!c) continue
    if (LOW_SPACE_CODES.has(c.code) || /ENOSPC|no space left|not enough (disk )?space|disk full|insufficient (disk )?space/i.test(c.message ?? '')) return `${c.code}: ${c.message}`
  }
  return null
}

export function StoreStateBadges({ store: s, machine, job }: { store: StoreRow; machine?: StorageView['machines'][number]; job?: StorageJob }) {
  useI18n()
  const disconnected = machine?.state === 'stopped' || s.postgresql?.reachable === false
  const lowSpace = lowSpaceEvidence(s, job)
  if (!disconnected && !lowSpace) return null
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1.5 font-sans">
      {disconnected && (
        <Chip tone="warning" icon={Unplug} title={machine?.state === 'stopped' ? t('{machine} is stopped, so this Store cannot be reached.', { machine: s.machine ?? '' }) : s.postgresql?.error ?? t('The PostgreSQL server did not answer store.status.')}>
          {t('Connection lost')}
        </Chip>
      )}
      {lowSpace && (
        <Chip tone="warning" icon={TriangleAlert} title={lowSpace}>
          {t('Low space reported')}
        </Chip>
      )}
    </span>
  )
}

export function StoreCard({ store: s, index, machine, job, sandboxes, on, onOpenProject, onOpen }: StoreCardProps) {
  useI18n()
  const [all, setAll] = useState(false)
  const pg = s.kind === 'postgresql'
  const canAdd = canAddProject(s, on)
  const baseAttention = attentionOf(s, machine)
  const attention = job && jobOutcome(job) === 'failed' ? 'danger' : job && jobUncertain(job) && baseAttention !== 'danger' ? 'warning' : baseAttention
  const shown = all ? s.projects : s.projects.slice(0, SHOWN)
  const more = s.projects.length - SHOWN
  const moves = movesOf(s, machine, on)
  return (
    <Card
      index={index}
      data-focus={`store:${s.name}`}
      aria-label={s.name}
      className={cn('group/card relative flex scroll-mt-24 flex-col gap-3 p-4', onOpen && 'transition-shadow hover:shadow-md', attention === 'warning' && 'ring-1 ring-warning/45', attention === 'danger' && 'ring-1 ring-destructive/45')}
      style={{ '--i': index, '--flash': 'var(--primary)' } as CSSProperties}
    >
      <header className="flex min-w-0 items-start gap-3">
        <StoreIcon family={s.kind} size="sm" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-sans text-sm font-medium tracking-tight" title={s.name}>
            {onOpen ? (
              <button type="button" onClick={(e) => onOpen(e.metaKey || e.ctrlKey)} onAuxClick={(e) => e.button === 1 && onOpen(true)} title={t('Open {name}', { name: s.name })} className="rounded-md text-left font-sans outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] group-hover/card:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                {s.name}
              </button>
            ) : s.name}
          </h3>
          <div className="relative z-10 mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <StateChip entity="store" state={s.state} op={s.op} className="shrink" />
            <StoreStateBadges store={s} machine={machine} job={job} />
          </div>
        </div>
        <span className="relative z-10">
          <StoreMenu store={s} on={on} className="-mt-1 -mr-1" />
        </span>
      </header>

      <dl className="relative z-10 grid grid-cols-[4.75rem_minmax(0,1fr)] items-start gap-x-2 gap-y-1.5">
        <Fact label={t('Location')}>
          <Location store={s} machine={machine} />
        </Fact>
        {pg ? (
          <Fact label={t('Server')}>
            <PgState store={s} />
          </Fact>
        ) : s.size ? (
          <Fact label={t('Size')}>
            <span className="font-medium tabular-nums">{bytes(s.size.bytes)}</span>
            <span className="text-[11px] text-muted-foreground tabular-nums">{t('{file} file · {wal} WAL', { file: bytes(s.size.file), wal: bytes(s.size.wal) })}</span>
          </Fact>
        ) : (
          <Fact label={t('Size')}><span className="text-muted-foreground">{t('size unknown')}</span></Fact>
        )}
      </dl>

      {s.projects.length === 0 ? (
        <div className="relative z-10 flex items-center justify-between gap-2 text-[13px] text-muted-foreground">
          <span>{t('No projects yet')}</span>
          {!pg && (
            <Button size="xs" variant="ghost" className="rounded-lg" onClick={on.addProject} disabled={!canAdd}>
              <FolderPlus data-icon="inline-start" /> {t('Add project')}
            </Button>
          )}
        </div>
      ) : (
        <ul aria-label={t('Projects in {store}', { store: s.name })} className="relative z-10 -mx-1.5 flex flex-col">
          {shown.map((p) => {
            const key = `${s.name}/${p}`
            const boxes = sandboxes?.get(key) ?? []
            return (
              <li key={p} className="group/project flex min-w-0 items-center rounded-lg hover:bg-foreground/[0.04]">
                <button type="button" onClick={() => onOpenProject?.(key)} disabled={!onOpenProject} title={t('Open project')} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1 text-left text-[13px] outline-none group-hover/project:text-primary focus-visible:ring-2 focus-visible:ring-ring">
                  <Folder aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{p}</span>
                </button>
                {boxes.length > 0 && (
                  <span title={sandboxWords(boxes)} className="mr-1.5 max-w-[45%] shrink-0 truncate text-[11px] text-muted-foreground">
                    {t('runs on {machines}', { machines: runsOn(boxes).map((r) => r.machine).join(', ') })}
                  </span>
                )}
              </li>
            )
          })}
          {more > 0 && (
            <li>
              <button type="button" onClick={() => setAll(!all)} className="rounded-lg px-1.5 py-1 text-xs text-muted-foreground outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">
                {all ? t('Show fewer') : t('{n} more', { n: more })}
              </button>
            </li>
          )}
        </ul>
      )}

      <footer className="relative z-10 mt-auto flex min-h-10 min-w-0 flex-col gap-2 border-t border-foreground/[0.06] pt-3">
        {job ? (
          <JobPanel job={job} onRetry={on.retry && (() => on.retry!(job))} onDetails={onOpen && (() => onOpen(false))} />
        ) : s.state === 'busy' && s.op ? (
          <OpPanel store={s} />
        ) : (
          <>
            {s.down ? (
              <p className="line-clamp-2 font-sans text-xs leading-relaxed break-words text-destructive" title={s.down}>{s.down}</p>
            ) : s.state === 'unresolved' ? (
              <UnresolvedCalls entity="store" name={s.name} op={s.op} />
            ) : null}
            {moves.length > 0 && (
              <div className="flex min-w-0 flex-wrap gap-2">
                {moves.map((m) => (
                  <Button key={m.key} size="xs" variant="outline" className="min-w-0 flex-1 rounded-lg" onClick={m.run} disabled={m.disabled || !m.run} title={m.title}>
                    <m.icon data-icon="inline-start" /> <span className="truncate">{m.label}</span>
                  </Button>
                ))}
              </div>
            )}
          </>
        )}
      </footer>
    </Card>
  )
}

function Location({ store: s, machine }: { store: StoreRow; machine: Machine | undefined }) {
  useI18n()
  if (s.kind === 'postgresql')
    return s.postgresql?.target ? (
      <span className="inline-flex min-w-0 items-center gap-1.5" title={t('Its database: {target}', { target: s.postgresql.target })}>
        <Database aria-hidden="true" className="size-3 shrink-0 text-(--icon-accent)" />
        <span className="truncate font-mono text-[11.5px]">{s.postgresql.target}</span>
      </span>
    ) : (
      <span className="text-muted-foreground">{t('PostgreSQL · its database')}</span>
    )
  if (inHome(s))
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5" title={t('Saved under the LayerFS home (store/{name}/store.sqlite); push it to run its projects on a machine', { name: s.name })}>
        <House aria-hidden="true" className="size-3 shrink-0 text-(--icon-accent)" />
        <span className="shrink-0">{t('LayerFS Home')}</span>
      </span>
    )
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
      <span className="inline-flex min-w-0 items-center gap-1 font-mono text-xs">
        <HardDrive aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />
        <span className="truncate">{s.machine ?? '?'}</span>
      </span>
      {machine?.platform && <span className="text-[11px] text-muted-foreground">{machine.platform}</span>}
      <StateChip entity="machine" state={machine?.state ?? 'missing'} />
    </span>
  )
}

function PgState({ store: s }: { store: StoreRow }) {
  useI18n()
  const server = s.postgresql
  if (server?.reachable === true)
    return (
      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
        <Chip tone="success">{t('Connected')}</Chip>
        <span className="truncate text-[11px] tabular-nums text-muted-foreground">{[server.version && `PostgreSQL ${server.version}`, server.latencyMs != null && `${Math.round(server.latencyMs)} ms`].filter(Boolean).join(' · ')}</span>
      </span>
    )
  if (server?.reachable === false || server?.error)
    return (
      <span className="flex min-w-0 flex-col gap-1">
        <Chip tone="danger" className="self-start">{t('Not reachable')}</Chip>
        {server.error && <span className="line-clamp-2 font-sans text-[11px] leading-relaxed break-words text-destructive" title={server.error}>{server.error}</span>}
      </span>
    )
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Chip tone="neutral" dashed>{t('Unknown')}</Chip>
      <span className="truncate text-[11px] text-muted-foreground">{t('usable from every machine')}</span>
    </span>
  )
}

export function StoreMenu({ store: s, on, className }: { store: StoreRow; on: StoreActions; className?: string }) {
  useI18n()
  const pg = s.kind === 'postgresql'
  const native = s.machine === 'native'
  const canAdd = canAddProject(s, on)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <MoreButton label={t('{store}’s actions', { store: s.name })} className={className} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {pg ? (
          <>
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={on.addProject} disabled={!canAdd}>
                <FolderPlus /> {t('Add project')}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem variant="destructive" onSelect={on.disconnect}>
                <Unplug /> {t('Disconnect…')}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        ) : (
          <>
            <DropdownMenuGroup>
              {native ? (
                <DropdownMenuItem onSelect={on.push} disabled={s.state !== 'idle'}>
                  <HardDriveUpload /> {t('Push to…')}
                </DropdownMenuItem>
              ) : (
                <>
                  <DropdownMenuItem onSelect={on.pull} disabled={s.state === 'busy'}>
                    <HardDriveDownload /> {t('Pull to home')}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={on.move} disabled={s.state === 'busy'}>
                    <ArrowRightLeft /> {t('Move to another machine…')}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={on.addProject} disabled={!canAdd}>
                <FolderPlus /> {t('Add project')}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem variant="destructive" onSelect={on.remove}>
                <Trash2 /> {t('Remove…')}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function sandboxWords(list: MachineSandbox[]): string {
  const by = new Map<string, number>()
  for (const b of list) by.set(b.machine ?? '?', (by.get(b.machine ?? '?') ?? 0) + 1)
  return [...by].map(([m, n]) => t(n === 1 ? '1 Sandbox on {machine}' : '{n} Sandboxes on {machine}', { n, machine: m })).join(', ')
}
