// One Store: its plate opened into one plate per project, newest first. What the Store is and how
// big it is are behind the header's facts button; its moves are in the header's menu.
import { t, useI18n } from '@/i18n'
import { FolderOpen, HardDrive, Plus } from '@/components/icons'
import { type ReactNode, useMemo } from 'react'

import { PageHeader } from '@/components/motion/page-header'
import { Empty } from '@/components/projects/states'
import { runsOn } from '@/components/projects/where-chips'
import { type FactItem, FactsButton } from '@/components/shared/facts-button'
import { UnresolvedCalls } from '@/components/shared/unresolved-calls'
import { JobHistory, JobNow, OpNow } from '@/components/storage/job-progress'
import { canAddProject, sizeWords, type StoreActions, StoreMenu, StoreWord } from '@/components/storage/store-row'
import { StrataColumn, StrataName } from '@/components/strata/strata-column'
import { Button } from '@/components/ui/button'
import { ago, bytes, when } from '@/data/format'
import { sessionProject, useSessionRecords } from '@/host/use-session-records'
import type { ProjectCatalog } from '@/host/use-projects'
import type { MachineSandbox, StorageJob, StorageView, StoreRow } from '@shared/host-api'

interface Props {
  name: string
  view: StorageView
  job: StorageJob | undefined
  jobs: StorageJob[]
  sandboxes: Map<string, MachineSandbox[]> | null
  catalog: ProjectCatalog
  actions: (store: StoreRow) => StoreActions
  back: { label: string; onBack: () => void; carry?: string }
  onOpenProject: (key: string) => void
  /** Banners about the page as a whole. */
  notices: ReactNode
}

/** How thick a project's plate is drawn: LayerFS does not say how much of a Store each one takes. */
const PROJECT_DEPTH = 12

export function StorePage({ name, view, job, jobs, sandboxes, catalog, actions, back, onOpenProject, notices }: Props) {
  useI18n()
  const s = view.stores.find((x) => x.name === name)
  const { sessions } = useSessionRecords(name)
  const lastSession = useMemo(() => {
    const by = new Map<string, number>()
    for (const c of sessions ?? []) {
      const key = sessionProject(c)
      if (key && !c.archived) by.set(key, Math.max(by.get(key) ?? 0, c.updated ?? 0))
    }
    return by
  }, [sessions])
  if (!s)
    return (
      <Page header={<PageHeader sticky size="md" width="max-w-none" motion={false} back={back} title={name} />} notices={notices}>
        <Empty icon={HardDrive} title={t('No Store named {name}', { name })} />
      </Page>
    )

  const on = actions(s)
  const machine = view.machines.find((m) => m.name === s.machine)
  const projects = s.projects
    .map((project) => {
      const key = `${s.name}/${project}`
      return { key, name: project, at: lastSession.get(key) || catalog.data?.find((x) => x.key === key)?.created || null, machines: sandboxes ? runsOn(sandboxes.get(key)).map((r) => r.machine) : [] }
    })
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0) || a.name.localeCompare(b.name))

  return (
    <Page
      notices={notices}
      header={
        <PageHeader
          sticky
          size="md"
          width="max-w-none"
          motion={false}
          back={back}
          title={s.name}
          carry={`title:store/${s.name}`}
          badges={
            <>
              <span className="text-base text-muted-foreground tabular-nums">{sizeWords(s)}</span>
              {!job && <StoreWord store={s} machine={machine} job={undefined} />}
            </>
          }
          actions={
            <>
              <FactsButton label={t('Store facts')} facts={factsOf(s)} />
              <StoreMenu store={s} machine={machine} on={on} />
              <Button onClick={on.addProject} disabled={!canAddProject(s, on)}><Plus data-icon="inline-start" />{t('Add project')}</Button>
            </>
          }
        />
      }
    >
      {s.down && <p className="text-sm break-words text-destructive">{s.down}</p>}
      {s.state === 'unresolved' && <UnresolvedCalls entity="store" name={s.name} op={s.op} />}
      {job ? <JobNow job={job} onRetry={on.retry && (() => on.retry!(job))} /> : s.state === 'busy' && <OpNow store={s} />}
      {projects.length === 0 ? (
        <Empty icon={FolderOpen} title={t('No projects yet')} />
      ) : (
        <StrataColumn
          label={t('Projects in {store}', { store: s.name })}
          whole={`store:${s.name}`}
          plates={projects.map((p) => ({
            id: `project:${p.key}`,
            depth: PROJECT_DEPTH,
            onOpen: () => onOpenProject(p.key),
            row: (open) => (
              <div className="flex min-w-0 flex-1 items-center gap-6">
                <StrataName onOpen={open} title={p.key}><span data-carry={`title:${p.key}`}>{p.name}</span></StrataName>
                {p.machines.length > 0 && <span className="truncate text-sm text-muted-foreground">{t('runs on {machines}', { machines: p.machines.join(', ') })}</span>}
                <span className="ml-auto shrink-0 text-sm text-muted-foreground tabular-nums" title={p.at ? when(p.at) : undefined}>{p.at ? ago(p.at) : t('unknown time')}</span>
              </div>
            ),
          }))}
        />
      )}
      <JobHistory jobs={jobs.filter((j) => j.ended && j.id !== job?.id)} />
    </Page>
  )
}

function Page({ header, notices, children }: { header: ReactNode; notices: ReactNode; children: ReactNode }) {
  return (
    <>
      {header}
      <div className="mx-auto flex w-full min-w-0 max-w-none flex-col gap-8 px-8 pt-1 pb-12 @min-[56rem]/workspace:px-12">
        {notices}
        {children}
      </div>
    </>
  )
}

function factsOf(s: StoreRow): FactItem[] {
  const pg = s.kind === 'postgresql'
  const server = s.postgresql
  return [
    { label: t('Family'), value: pg ? ['PostgreSQL', server?.version].filter(Boolean).join(' ') : 'SQLite' },
    ...(pg
      ? [
          { label: t('Database'), value: server?.target ? <span className="font-mono">{server.target}</span> : t('Unknown') },
          { label: t('Server'), value: server?.reachable === true ? [t('Connected'), server.latencyMs != null && `${Math.round(server.latencyMs)} ms`].filter(Boolean).join(' · ') : server?.reachable === false ? t('Not reachable') : t('Unknown') },
        ]
      : [
          { label: t('File on'), value: s.machine === 'native' ? t('LayerFS Home') : (s.machine ?? t('Unknown')) },
          { label: t('File'), value: s.size ? bytes(s.size.file) : t('Unknown') },
          { label: t('WAL'), value: s.size ? bytes(s.size.wal) : t('Unknown') },
        ]),
    { label: t('Created'), value: s.created ? when(s.created) : t('Unknown') },
    { label: t('Open now'), value: s.holders > 0 ? t(s.holders === 1 ? '1 process has it open' : '{n} processes have it open', { n: s.holders }) : t('nothing') },
  ]
}
