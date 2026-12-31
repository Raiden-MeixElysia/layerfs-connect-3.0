import { t, useI18n } from '@/i18n'
import { ChevronRight, CircleAlert, Database, FolderPlus, HardDrive, HardDriveDownload, HardDriveUpload, Power, Trash2, Unplug } from 'lucide-react'
import { type CSSProperties, useMemo } from 'react'

import { revealStyle } from '@/components/motion/reveal'
import { Empty } from '@/components/projects/states'
import { runsOn, RunsOnChips } from '@/components/projects/where-chips'
import { UnresolvedCalls } from '@/components/shared/unresolved-calls'
import { StateChip } from '@/components/state-chip'
import { StoreIcon } from '@/components/storage/identity/store-icon'
import { JobActivity, JobSteps, OpPanel } from '@/components/storage/job-progress'
import { Notice } from '@/components/storage/notice'
import { canAddProject, type StoreActions, StoreMenu, StoreStateBadges } from '@/components/storage/store-card'
import { Crumbs } from '@/components/tabs/crumbs'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ago, bytes, when } from '@/data/format'
import { sessionProject, useSessionRecords } from '@/host/use-session-records'
import type { ProjectCatalog } from '@/host/use-projects'
import { cn } from '@/lib/utils'
import type { MachineSandbox, StorageJob, StorageView } from '@shared/host-api'

interface Props {
  name: string
  view: StorageView
  job: StorageJob | undefined
  jobs: StorageJob[]
  sandboxes: Map<string, MachineSandbox[]> | null
  catalog: ProjectCatalog
  actions: (store: StorageView['stores'][number]) => StoreActions
  onBack: () => void
  back?: { label: string; onBack: () => void }
  onOpenProject?: (key: string) => void
}

const COLS = '@min-[36rem]/store:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.8fr)_1rem]'

export function StorePage({ name, view, job, jobs, sandboxes, catalog, actions, onBack, back: backTo, onOpenProject }: Props) {
  useI18n()
  const s = view.stores.find((x) => x.name === name)
  const { sessions } = useSessionRecords(name)
  const chats = useMemo(() => {
    const by = new Map<string, { count: number; updated: number }>()
    for (const c of sessions ?? []) {
      const key = sessionProject(c)
      if (!key || c.archived) continue
      const n = by.get(key) ?? { count: 0, updated: 0 }
      by.set(key, { count: n.count + 1, updated: Math.max(n.updated, c.updated ?? 0) })
    }
    return by
  }, [sessions])
  const back = <Crumbs back={backTo} items={[{ label: t('Storage'), onClick: onBack, title: t('All Stores') }, { label: name }]} />
  if (!s)
    return (
      <div className="flex flex-col gap-4">
        <Card className="gap-0 py-0">
          <CardContent className="flex flex-col gap-3 p-5">
            {back}
            <h1 className="font-sans text-xl font-medium tracking-tight">{name}</h1>
          </CardContent>
        </Card>
        <Empty icon={HardDrive} title={t('No Store named {name}', { name })}>
          {t('It was removed or disconnected, or this home never had it.')}
        </Empty>
      </div>
    )

  const on = actions(s)
  const pg = s.kind === 'postgresql'
  const native = s.machine === 'native'
  const machine = view.machines.find((m) => m.name === s.machine)
  const canAdd = canAddProject(s, on)
  const stopped = machine?.state === 'stopped'
  const now = Date.now()

  return (
    <div className="flex flex-col gap-4">
      <Card className="gap-0 py-0">
        <CardContent className="flex flex-col gap-4 p-5">
          {back}
          <header className="reveal flex min-w-0 flex-wrap items-start gap-x-4 gap-y-3" style={{ '--i': 0 } as CSSProperties}>
          <StoreIcon family={s.kind} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="min-w-0 truncate font-sans text-xl font-medium tracking-tight">{s.name}</h1>
              <span className="text-sm text-muted-foreground">{t('{family} Store', { family: pg ? 'PostgreSQL' : 'SQLite' })}</span>
              <StateChip entity="store" state={s.state} op={s.op} />
              <StoreStateBadges store={s} machine={machine} job={job} />
            </div>
            <p className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-muted-foreground tabular-nums">
              {pg ? (
                <span className="inline-flex items-center gap-1">
                  <Database aria-hidden="true" className="size-3.5" /> {s.postgresql?.target ? <span className="font-mono">{s.postgresql.target}</span> : t('PostgreSQL · its database')}
                </span>
              ) : (
                <>
                  {s.machine && (
                    <>
                      <span className="inline-flex min-w-0 items-center gap-1">
                        {t('file on')}
                        <span className="inline-flex min-w-0 items-center gap-1">
                          <HardDrive aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                          {s.machine}
                        </span>
                      </span>
                      {s.size && <span aria-hidden="true" className="text-muted-foreground/60">·</span>}
                    </>
                  )}
                  {s.size ? (
                    <>
                      <span className="inline-flex flex-wrap items-center gap-1.5">{bytes(s.size.bytes)}</span>
                      <span aria-hidden="true" className="text-muted-foreground/60">·</span>
                      <span>{t('{file} file · {wal} WAL', { file: bytes(s.size.file), wal: bytes(s.size.wal) })}</span>
                    </>
                  ) : t('size unknown')}
                </>
              )}
              {s.created && (
                <>
                  <span aria-hidden="true" className="text-muted-foreground/60">·</span>
                  <span title={when(s.created)}>{t('created {ago}', { ago: ago(s.created, now) })}</span>
                </>
              )}
            </p>
          </div>
          <span className="flex shrink-0 items-center gap-1.5">
            {!pg &&
              (native ? (
                <Button size="sm" variant="outline" className="h-8 rounded-lg px-3" onClick={on.push} disabled={s.state !== 'idle'}>
                  <HardDriveUpload /> {t('Push to…')}
                </Button>
              ) : (
                <Button size="sm" variant="outline" className="h-8 rounded-lg px-3" onClick={on.pull} disabled={s.state === 'busy'}>
                  <HardDriveDownload /> {t('Pull to home')}
                </Button>
              ))}
            <StoreMenu store={s} on={on} />
          </span>
        </header>
        </CardContent>
      </Card>
      {(s.down || s.state === 'unresolved' || stopped || job || s.state === 'busy') && (
        <div className="flex flex-col gap-3">
        {(s.down || s.state === 'unresolved' || stopped) && (
          <Notice
            tone={s.down || s.state === 'unresolved' ? 'danger' : 'warning'}
            icon={s.down || s.state === 'unresolved' ? CircleAlert : Unplug}
            title={s.state === 'unresolved' ? t('Unresolved operation') : s.down ? t('Store down') : t('Machine stopped')}
            actions={stopped ? (
              <Button size="xs" variant="outline" onClick={on.start}>
                <Power /> {t('Start {machine}', { machine: s.machine ?? '' })}
              </Button>
            ) : undefined}
          >
            <div className="flex min-w-0 flex-col gap-2 font-sans">
              {s.down && <p className="break-words">{s.down}</p>}
              {s.state === 'unresolved' && <UnresolvedCalls entity="store" name={s.name} op={s.op} />}
              {stopped && !s.down && <p>{t('{machine} is stopped: nothing starts it for you.', { machine: s.machine ?? '' })}</p>}
            </div>
          </Notice>
        )}
        {job ? (
          <JobSteps job={job} onRetry={on.retry && (() => on.retry!(job))} />
        ) : (
          s.state === 'busy' &&
          s.op && (
            <div className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
              <OpPanel store={s} />
            </div>
          )
        )}
        </div>
      )}

      <section aria-labelledby="store-projects">
        <Card className="gap-0 py-0">
          <CardHeader className="border-b px-4 py-3">
            <CardTitle id="store-projects" className="flex items-center gap-2">
              {t('Projects')}
              <Badge variant="secondary" className="font-normal tabular-nums">{s.projects.length}</Badge>
            </CardTitle>
            <CardAction>
              <Button size="sm" variant="outline" onClick={on.addProject} disabled={!canAdd}>
                <FolderPlus /> {t('Add project')}
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="@container/store p-0">
        {s.projects.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">
            {t('No projects yet')}
          </div>
        ) : (
          <div role="table" aria-label={t('Projects in {store}', { store: s.name })} className="w-full">
            <div role="row" className={cn('hidden gap-x-3 border-b bg-muted/30 px-4 py-2.5 text-sm font-medium text-muted-foreground @min-[36rem]/store:grid', COLS)}>
              <span role="columnheader">{t('Project')}</span>
              <span role="columnheader">{t('Runs on')}</span>
              <span role="columnheader">{t('Sessions')}</span>
              <span role="columnheader">{t('Last activity')}</span>
              <span />
            </div>
            {s.projects.map((p, i) => {
              const key = `${s.name}/${p}`
              const boxes = sandboxes?.get(key) ?? []
              const c = chats.get(key)
              const activity = c?.updated || catalog.data?.find((x) => x.key === key)?.created || null
              const open = () => onOpenProject?.(key)
              return (
                <div
                  key={p}
                  role="row"
                  tabIndex={onOpenProject ? 0 : -1}
                  aria-label={t('Open {name}', { name: key })}
                  onClick={open}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault()
                      open()
                    }
                  }}
                  style={revealStyle(i)}
                  className={cn(
                    'reveal group/row grid grid-cols-[minmax(0,1fr)_1rem] items-center gap-x-3 gap-y-1.5 px-4 py-2.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                    onOpenProject && 'cursor-pointer hover:bg-foreground/[0.03]',
                    i > 0 && 'border-t',
                    COLS,
                  )}
                >
                  <span role="cell" className="min-w-0 truncate text-sm font-medium" title={key}>{p}</span>
                  <span className="col-span-2 row-start-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 @min-[36rem]/store:contents">
                    <span role="cell" className="min-w-0 max-w-full">
                      <RunsOnChips runs={sandboxes ? runsOn(boxes) : null} />
                    </span>
                    <span role="cell" className="min-w-0 truncate text-sm tabular-nums text-muted-foreground">
                      {!c?.count ? '—' : <span className="text-foreground/85">{c.count}</span>}
                    </span>
                    <span role="cell" className="min-w-0 truncate text-sm tabular-nums text-muted-foreground" title={activity ? when(activity) : undefined}>
                      {activity ? ago(activity, now) : '—'}
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className={cn('col-start-2 row-start-1 size-4 text-faint transition-transform @min-[36rem]/store:col-start-auto @min-[36rem]/store:row-start-auto', onOpenProject ? 'group-hover/row:translate-x-0.5 group-hover/row:text-foreground' : 'invisible')} />
                </div>
              )
            })}
          </div>
        )}
          </CardContent>
        </Card>
      </section>

      <JobActivity jobs={jobs} />

      <section aria-labelledby="store-details">
        <Card className="gap-0 py-0">
          <CardHeader className="border-b px-4 py-3">
            <CardTitle id="store-details">{t('Details')}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 p-4">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Fact label={t('Family')}>{pg ? 'PostgreSQL' : 'SQLite'}</Fact>
            <Fact label={t('File on')}>{pg ? t('its database') : (s.machine ?? '—')}</Fact>
            {!pg && <Fact label={t('File')}>{s.size ? bytes(s.size.file) : '—'}</Fact>}
            {!pg && <Fact label={t('WAL')}>{s.size ? bytes(s.size.wal) : '—'}</Fact>}
            <Fact label={t('Created')}>{s.created ? when(s.created) : '—'}</Fact>
            <Fact label={t('Open now')}>{s.holders > 0 ? t(s.holders === 1 ? '1 process has it open' : '{n} processes have it open', { n: s.holders }) : t('nothing')}</Fact>
          </dl>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
            <span className="font-medium text-destructive">{t('Danger zone')}</span>
            <Button size="sm" variant="outline" className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={pg ? on.disconnect : on.remove}>
              {pg ? <Unplug className="size-3.5" /> : <Trash2 className="size-3.5" />}
              {t(pg ? 'Disconnect {name}…' : 'Remove {name}…', { name: s.name })}
            </Button>
          </div>
          </CardContent>
        </Card>
      </section>
    </div>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 truncate text-sm tabular-nums">{children}</dd>
    </div>
  )
}
