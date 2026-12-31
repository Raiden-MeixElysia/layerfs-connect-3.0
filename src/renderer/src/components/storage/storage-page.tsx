import { HardDrive, Plus, RotateCw, TriangleAlert, Unplug } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { PageHeader } from '@/components/motion/page-header'
import { AsyncBanner, Empty, LoadError, Loading } from '@/components/projects/states'
import { Refusal } from '@/components/refusal'
import { ConfirmByName } from '@/components/storage/dialogs/confirm-by-name'
import { DoctorBadge, DoctorFindings, useDoctor } from '@/components/storage/needs-attention'
import { NewDialog } from '@/components/storage/new-dialog'
import { Notice } from '@/components/storage/notice'
import { type StorageDialog, StorageDialogs } from '@/components/storage/storage-dialogs'
import { flashStore, JobsChip, useNow } from '@/components/storage/job-progress'
import { inHome, StoreCard } from '@/components/storage/store-card'
import { StorePage } from '@/components/storage/store-page'
import { useHostBridgeState } from '@/components/shared/host-status-badge'
import { focusOf } from '@/components/tabs/go'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { bytes } from '@/data/format'
import { cardJob, jobCounts, jobUncertain } from '@/data/job-progress'
import { host, onHostEvent, onProjectsChanged } from '@/host/client'
import { dismissJob, seedJobs, useStorageJobs } from '@/host/storage-jobs'
import { useHostQuery, usePoll } from '@/host/use-host'
import type { ProjectCatalog } from '@/host/use-projects'
import { t, useI18n } from '@/i18n'
import type { MachineSandbox, StorageJob, StoreRow } from '@shared/host-api'

import '@/components/storage/storage.css'

const byName = (a: StoreRow, b: StoreRow) => a.name.localeCompare(b.name)
const sizeOf = (list: StoreRow[]) => list.reduce((n, s) => n + (s.size?.bytes ?? 0), 0)

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(17.5rem,1fr))] gap-4'

interface StoragePageProps {
  catalog: ProjectCatalog
  onOpenProject?: (key: string, from?: string) => void
  focus?: string
  onAddProject?: (store: string) => void
  onOpenStore?: (name: string | null, newTab?: boolean) => void
  back?: { label: string; onBack: () => void }
}

export function StoragePage({ catalog, onOpenProject, onAddProject, onOpenStore, focus, back }: StoragePageProps) {
  useI18n()
  const [tick, setTick] = useState(0)
  const reload = () => setTick((n) => n + 1)
  const [look, setLook] = useState(0)
  const [checks, setChecks] = useState(0)
  const storage = useHostQuery(() => host.storage(), [tick], 'storage')
  const machinesRead = useHostQuery(() => host.machines(), [look])
  const doctor = useDoctor(checks)
  const known = useStorageJobs()
  const bridge = useHostBridgeState()
  const now = useNow(10_000)
  const [doctorOpen, setDoctorOpen] = useState(false)
  const [dialog, setDialog] = useState<StorageDialog | null>(null)
  const [removing, setRemoving] = useState<StoreRow | null>(null)
  const [disconnecting, setDisconnecting] = useState<string | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [failed, setFailed] = useState<unknown>(null)
  const act = (work: () => Promise<unknown>) => {
    setFailed(null)
    work().then(reload, (e: unknown) => setFailed(e))
  }
  const changed = () => {
    reload()
    setLook((n) => n + 1)
  }
  const refresh = () => {
    changed()
    setChecks((n) => n + 1)
  }
  useEffect(() => onProjectsChanged(changed), [])
  useEffect(
    () =>
      onHostEvent((e) => {
        if (e.type === 'storage') changed()
      }),
    [],
  )
  const view = storage.data
  const f = focusOf(focus)
  const detail = f?.kind === 'store' ? f.name : null
  usePoll(reload)
  const done = () => {
    changed()
    catalog.reload()
  }
  useEffect(() => {
    if (storage.data) seedJobs(storage.data.jobs.filter((j) => j.kind !== 'backup' && j.kind !== 'restore'))
  }, [storage.data])
  const allJobs = useMemo(() => known.jobs.filter((j) => j.kind !== 'backup' && j.kind !== 'restore'), [known.jobs])
  const jobOf = (store: string) => cardJob(allJobs, store, known.dismissed, now)
  const counts = jobCounts(allJobs, known.dismissed)
  const jobStore = (counts.running ? allJobs.find((j) => !j.ended) : allJobs.find((j) => j.ended && (j.error || jobUncertain(j)) && !known.dismissed.has(j.id)))?.store
  const bridgeBanners = (
    <>
      {bridge.state === 'reconnecting' && <AsyncBanner kind="reconnecting" detail={bridge.lastError ?? undefined} />}
      {view && storage.error && (
        <AsyncBanner
          kind="stale"
          detail={storage.error.message}
          action={<Button variant="outline" size="sm" className="rounded-lg" onClick={storage.reload}>{t('Retry')}</Button>}
        />
      )}
    </>
  )
  const retry = (j: StorageJob) => {
    if (j.kind === 'push' || (j.kind === 'move' && j.error?.note === 'pulled')) return host.pushStore(j.store, j.target)
    if (j.kind === 'pull') return host.pullStore(j.store)
    return host.moveStore(j.store, j.target)
  }
  const stores = useMemo(() => [...(view?.stores ?? [])].sort(byName), [view])
  const sqlite = stores.filter((s) => s.kind === 'sqlite')
  const total = sizeOf(sqlite)
  const ordered = [...sqlite.filter(inHome), ...sqlite.filter((s) => !inHome(s)).sort((a, b) => (a.machine ?? '').localeCompare(b.machine ?? '') || byName(a, b)), ...stores.filter((s) => s.kind === 'postgresql')]
  const sandboxes = useMemo(() => {
    const read = machinesRead.data
    const m = read?.available ? read : null
    if (!m) return null
    const by = new Map<string, MachineSandbox[]>()
    for (const b of m.sandboxes) if (b.project) by.set(b.project, [...(by.get(b.project) ?? []), b])
    return by
  }, [machinesRead.data])
  const actionsFor = (s: StoreRow) => ({
    push: (() => setDialog({ kind: 'push', store: s })),
    pull: (() => act(() => host.pullStore(s.name))),
    move: (() => setDialog({ kind: 'move', store: s })),
    remove: (() => setRemoving(s)),
    disconnect: (() => setDisconnecting(s.name)),
    start: (() => act(() => host.startMachine(s.machine!))),
    addProject: onAddProject && (() => onAddProject(s.name)),
    retry: ((j: StorageJob) => {
      dismissJob(j.id)
      act(() => retry(j))
    }),
  })

  const cards = (list: StoreRow[]) => (
    <div className={GRID}>
      {list.map((s, i) => (
        <StoreCard
          key={s.name}
          index={Math.min(i, 12)}
          store={s}
          machine={view?.machines.find((m) => m.name === s.machine)}
          job={jobOf(s.name)}
          sandboxes={sandboxes}
          onOpenProject={onOpenProject && ((key: string) => onOpenProject(key))}
          onOpen={onOpenStore && ((newTab) => onOpenStore(s.name, newTab))}
          on={actionsFor(s)}
        />
      ))}
    </div>
  )

  const dialogs = (
    <>
      <NewDialog open={newOpen} onOpenChange={setNewOpen} onChanged={done} />
      <StorageDialogs dialog={dialog} onClose={() => setDialog(null)} done={done} />
      <ConfirmByName
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={t('Remove {store}?', { store: removing?.name ?? '' })}
        body={t('Deletes this Store and its projects')}
        name={removing?.name}
        action={t('Remove')}
        onConfirm={async (typed) => {
          await host.removeStore(removing!.name, typed)
          done()
        }}
      />
      <ConfirmByName
        open={!!disconnecting}
        onOpenChange={(o) => !o && setDisconnecting(null)}
        icon={Unplug}
        title={t('Disconnect the PostgreSQL Store {name}?', { name: disconnecting ?? '' })}
        body={t('This home forgets the Store and its projects. The database and its data stay; connect it again to use them.')}
        action={t('Disconnect')}
        onConfirm={async () => {
          if (disconnecting) await host.disconnectStore(disconnecting)
          done()
        }}
      />
    </>
  )

  if (detail && view)
    return (
      <div className="@container/storage flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        <div className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-4 px-6 pt-6 pb-12 @min-[56rem]/workspace:px-8">
          {bridgeBanners}
          {failed !== null && (
            <Notice tone="danger" icon={TriangleAlert} title={t('Refused')} actions={<Button size="sm" variant="ghost" className="rounded-lg px-2.5" onClick={() => setFailed(null)}>{t('Dismiss')}</Button>}>
              <Refusal error={failed} />
            </Notice>
          )}
          <StorePage
            key={detail}
            name={detail}
            view={view}
            job={jobOf(detail)}
            jobs={allJobs.filter((j) => j.store === detail)}
            sandboxes={sandboxes}
            catalog={catalog}
            actions={actionsFor}
            onBack={() => onOpenStore?.(null)}
            back={back}
            onOpenProject={onOpenProject && ((key: string) => onOpenProject(key, detail))}
          />
        </div>
        {dialogs}
      </div>
    )

  return (
    <div className="@container/storage flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        sticky
        className="page-header-solid"
        width="max-w-5xl"
        title={t('Storage')}
        badges={
          view && (counts.running > 0 || counts.failed > 0 || counts.unknown > 0) ? (
            <JobsChip
              running={counts.running}
              failed={counts.failed}
              unknown={counts.unknown}
              onShow={jobStore ? () => requestAnimationFrame(() => flashStore(jobStore)) : undefined}
            />
          ) : undefined
        }
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" className="rounded-lg" onClick={() => setNewOpen(true)}>
              <Plus data-icon="inline-start" />
              {t('New Store')}
            </Button>
            <Button variant="outline" size="icon-sm" className="rounded-lg" aria-label={t('Refresh')} title={t('Refresh')} onClick={refresh}>
              <RotateCw />
            </Button>
          </div>
        }
      />
      <div className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-4 px-6 pt-2 pb-12 @min-[56rem]/workspace:px-8">
        {bridgeBanners}
        {!view ? (
          storage.error ? <LoadError error={storage.error} what={t('Storage')} onRetry={storage.reload} /> : <Loading label={t('Reading the Stores')} />
        ) : (
          <>
            {failed && (
              <Notice tone="danger" icon={TriangleAlert} title={t('Refused')} actions={<Button size="sm" variant="ghost" className="rounded-lg px-2.5" onClick={() => setFailed(null)}>{t('Dismiss')}</Button>}>
                <Refusal error={failed} />
              </Notice>
            )}

            {(sqlite.length > 0 || doctorOpen || doctor.error || (doctor.data?.findings.length ?? 0) > 0) && (
              <Card size="sm" className="py-0">
                <CardContent className="flex min-h-12 flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                  <span className="text-sm tabular-nums text-muted-foreground">
                    {sqlite.length > 0 && t(sqlite.length === 1 ? '{size} in 1 sqlite Store' : '{size} in {n} sqlite Stores', { size: bytes(total), n: sqlite.length })}
                  </span>
                  <DoctorBadge read={doctor} open={doctorOpen} onToggle={() => setDoctorOpen(!doctorOpen)} />
                </CardContent>
              </Card>
            )}
            {doctorOpen && <DoctorFindings read={doctor} />}

            {stores.length === 0 ? (
              <Empty
                icon={HardDrive}
                title={t('No Stores yet')}
                className="rounded-2xl"
                action={
                  <Button size="sm" className="rounded-lg" onClick={() => setNewOpen(true)}>
                    <Plus data-icon="inline-start" /> {t('New Store')}
                  </Button>
                }
              />
            ) : (
              <section aria-label={t('Stores')}>{cards(ordered)}</section>
            )}
          </>
        )}
      </div>

      {dialogs}
    </div>
  )
}
