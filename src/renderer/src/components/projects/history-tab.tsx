import { t, useI18n } from '@/i18n'
import { CircleAlert, GitCommitVertical, Network, PanelRightOpen, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { projectLabel, type CommitInfo, type LayerInfo, type ProjectState } from '@shared/host-api'

import { Segmented, type SegmentedOption } from '@/components/motion'
import { type BranchFilter, BranchTree, visibleBranches } from '@/components/projects/history/branch-tree'
import { CommitDetail } from '@/components/projects/history/commit-detail'
import { ForkMap } from '@/components/projects/history/fork-map'
import { type HistoryItem, LineageGraph } from '@/components/projects/history/lineage-graph'
import { HashChip, PaneHead, SearchField } from '@/components/projects/history/parts'
import { AsyncBanner, Empty, LoadError, Loading } from '@/components/projects/states'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { type ForkTree, ancestry, buildForkTree } from '@/data/forks'
import { shortId } from '@/data/format'
import { cn, sortByLabelLength } from '@/lib/utils'

export type HistoryView = 'lineage' | 'map'

const VIEWS = [
  { value: 'lineage', label: 'Lineage', icon: GitCommitVertical },
  { value: 'map', label: 'Map', icon: Network },
] satisfies SegmentedOption<HistoryView>[]

const FILTERS: { id: BranchFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open branches' },
  { id: 'done', label: 'Finished branches' },
]

const isLayerItem = (c: CommitInfo) => c.savedKind === 'layer' || c.ref?.kind === 'Layer' || c.id.startsWith('32')

function headOf(tree: ForkTree, name: string): HistoryItem | undefined {
  const b = tree.branches.get(name)
  if (b?.commits[0] && (name !== 'main' || !tree.layers[0] || b.commits[0].at > tree.layers[0].at))
    return { kind: 'commit', id: b.commits[0].id }
  if (name === 'main') return tree.layers[0] && { kind: 'layer', id: tree.layers[0].id }
  return b?.forkedFrom && { kind: b.forkedFrom.kind, id: b.forkedFrom.id }
}

interface HistoryTabProps {
  project: string
  tick?: number
  state?: ProjectState
  initialBranch?: string
  branch?: string
  onBranchChange?: (name: string) => void
  initialView?: HistoryView
  initialItem?: HistoryItem
  onOpenSession?: (sessionId: string) => void
  onItemChange?: (item?: HistoryItem) => void
}

interface CachedRead {
  state: ProjectState
  commits: Record<string, CommitInfo[]>
  layers: LayerInfo[]
  partialErrors: string[]
}

const lastRead = new Map<string, CachedRead>()

export function HistoryTab({ project, tick = 0, state: given, onOpenSession, ...rest }: HistoryTabProps) {
  const { locale } = useI18n()
  const [extra, setExtra] = useState<CommitInfo[]>([])
  const q = useHostQuery(async () => {
    const before = lastRead.get(project)
    const state = given ?? (await host.project(project))
    const heads = new Map(before?.state.branches.map((b) => [b.name, b.head]))
    const movedSide = state.branches
      .filter((b) => b.name !== 'main' && (!before?.commits[b.name] || heads.get(b.name) !== b.head))
      .map((b) => b.name)
    const sidePromise = movedSide.length > 0 ? host.branchCommits(project, movedSide) : Promise.resolve<Record<string, CommitInfo[]>>({})
    const mainPromise = host.history(project, { branch: 'main' })
    const [sideResult, mainResult] = await Promise.allSettled([sidePromise, mainPromise])
    const partialErrors: string[] = []
    const fresh = sideResult.status === 'fulfilled' ? sideResult.value : {}
    if (sideResult.status === 'rejected') partialErrors.push(String(sideResult.reason?.message ?? sideResult.reason))
    const mainItems = mainResult.status === 'fulfilled' ? (mainResult.value.items ?? []) : []
    if (mainResult.status === 'rejected') partialErrors.push(String(mainResult.reason?.message ?? mainResult.reason))
    if (state.project.refusal) partialErrors.push(`${state.project.refusal.code}: ${state.project.refusal.message}`)

    const layerMap = new Map<string, LayerInfo>()
    for (const l of before?.layers ?? state.layers) layerMap.set(l.id, { ...l })
    for (const l of state.layers) layerMap.set(l.id, { ...layerMap.get(l.id), ...l, at: l.at ?? layerMap.get(l.id)?.at ?? null })
    const commits: Record<string, CommitInfo[]> = Object.fromEntries(
      state.branches
        .filter((b) => b.name !== 'main')
        .map((b) => [b.name, fresh[b.name] ?? before?.commits[b.name] ?? []]),
    )
    commits.main = mainItems.filter((c) => !isLayerItem(c))
    for (const item of mainItems) {
      if (!isLayerItem(item)) continue
      const sourceBranch = (item as CommitInfo & { sourceBranch?: string | null }).sourceBranch
      const prev = layerMap.get(item.id)
      layerMap.set(item.id, {
        id: item.id,
        message: item.message || prev?.message || '',
        at: item.at ?? prev?.at ?? null,
        from: sourceBranch && state.branches.some((b) => b.name === sourceBranch) ? sourceBranch : (prev?.from ?? null),
      })
    }
    const layers = [...layerMap.values()].sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
    const mergedState: ProjectState = { ...state, layers }
    lastRead.set(project, { state: mergedState, commits, layers, partialErrors })
    return { state: mergedState, commits, partialErrors }
  }, [project, given, tick], `history-v2:${project}`)

  const tree = useMemo(() => {
    if (!q.data) return undefined
    if (!extra.length) return buildForkTree(q.data.state, q.data.commits)
    const merged: Record<string, CommitInfo[]> = { ...q.data.commits }
    for (const item of extra) {
      if (isLayerItem(item)) continue
      const target = item.branch && q.data.state.branches.some((b) => b.name === item.branch) ? item.branch : 'main'
      const list = merged[target] ?? []
      if (!list.some((c) => c.id === item.id)) merged[target] = [item, ...list]
    }
    const extraLayers: LayerInfo[] = extra
      .filter(isLayerItem)
      .map((c) => ({ id: c.id, message: c.message, at: c.at, from: (c as CommitInfo & { sourceBranch?: string | null }).sourceBranch ?? (c.branch !== 'main' ? c.branch : null) }))
    const state: ProjectState = {
      ...q.data.state,
      layers: [...extraLayers, ...q.data.state.layers.filter((l) => !extraLayers.some((e) => e.id === l.id))],
    }
    return buildForkTree(state, merged)
  }, [q.data, extra, locale])

  const readMissing = async (branchName: string, commitId: string) => {
    const res = await host.history(project, { branch: branchName, commit: commitId })
    if (res.item) setExtra((all) => [...all.filter((c) => c.id !== res.item!.id), { ...res.item!, changes: res.changes ?? res.item!.changes ?? [], branch: res.item!.branch || branchName }])
    else throw new Error(t('LayerFS returned no Commit for this id on Branch {branch}.', { branch: branchName }))
  }

  if (!tree) {
    if (q.error) return <LoadError error={q.error} what={t("this project's history")} onRetry={q.reload} />
    return <Loading label={t('Reading Branches and Commits')} />
  }
  if (q.data!.state.branches.length === 0 && tree.layers.length === 0 && tree.commits.size === 0) {
    return (
      <div className="flex flex-col gap-3">
        {q.data!.partialErrors.length > 0 && <AsyncBanner kind="partial" detail={q.data!.partialErrors.join(' · ')} />}
        <Empty icon={GitCommitVertical} title={t('No history yet')}>{t('No Commits or Layers yet.')}</Empty>
      </div>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {(q.data!.partialErrors.length > 0 || q.error) && (
        <AsyncBanner kind="partial" detail={q.data!.partialErrors.length ? q.data!.partialErrors.join(' · ') : q.error?.message} />
      )}
      <HistoryBody
        key={`${project}:${rest.initialItem?.id ?? ''}`}
        project={project}
        tree={tree}
        {...rest}
        onOpenSession={onOpenSession}
        onLoadMissing={readMissing}
      />
    </div>
  )
}

const normItem = (tree: ForkTree, item: HistoryItem): HistoryItem =>
  item.kind === 'layer' || tree.layers.some((l) => l.id === item.id) ? { kind: 'layer', id: item.id } : { kind: 'commit', id: item.id }

function branchOf(tree: ForkTree, item?: HistoryItem): string | null {
  if (!item) return null
  const norm = normItem(tree, item)
  if (norm.kind === 'layer') return tree.layers.some((l) => l.id === norm.id) ? 'main' : null
  return tree.commits.get(norm.id)?.branch ?? null
}

interface HistoryBodyProps {
  project: string
  tree: ForkTree
  branch?: string
  onBranchChange?: (name: string) => void
  onItemChange?: (item?: HistoryItem) => void
  initialBranch?: string
  initialView?: HistoryView
  initialItem?: HistoryItem
  onOpenSession?: (sessionId: string) => void
  onLoadMissing: (branch: string, commitId: string) => Promise<void>
}

function HistoryBody({ project, tree, branch, onBranchChange, onItemChange, initialBranch, initialView = 'lineage', initialItem, onOpenSession, onLoadMissing }: HistoryBodyProps) {
  const { t } = useI18n()
  const firstFocus = () => {
    const at = branchOf(tree, initialItem)
    if (at) return at
    const wanted = branch ?? initialBranch
    if (wanted && tree.branches.has(wanted)) return wanted
    const busy = tree.order.find((n) => {
      const agent = tree.branches.get(n)?.agent
      return n !== 'main' && agent !== undefined && tree.busy.has(agent)
    })
    const newest = [...tree.commits.values()].sort((a, b) => b.at - a.at)[0]
    return busy ?? newest?.branch ?? 'main'
  }
  const [focusState, setFocusState] = useState(firstFocus)
  const focus = tree.branches.has(focusState) ? focusState : 'main'
  const [picked, setSelected] = useState<HistoryItem | undefined>(() => (branchOf(tree, initialItem) ? normItem(tree, initialItem!) : undefined))
  const [missing, setMissing] = useState<HistoryItem | undefined>(() => (initialItem && !branchOf(tree, initialItem) ? normItem(tree, initialItem) : undefined))
  const [missingError, setMissingError] = useState<string | null>(null)
  const [missingBusy, setMissingBusy] = useState(false)
  const [view, setView] = useState<HistoryView>(initialItem ? 'lineage' : initialView)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<BranchFilter>('all')
  const [detailOpen, setDetailOpen] = useState(false)
  const fullDetailsTriggerRef = useRef<HTMLButtonElement>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    const keep = new Set(ancestry(tree, focus).map((b) => b.name))
    return new Set(tree.order.filter((n) => tree.branches.get(n)?.state === 'merged' && !keep.has(n)))
  })
  const expanded = useMemo(() => new Set(tree.order.filter((n) => !collapsed.has(n))), [tree, collapsed])
  const shown = useMemo(() => visibleBranches(tree, query, filter), [tree, query, filter])

  const setFocus = (name: string, item?: HistoryItem) => {
    setFocusState(name)
    setSelected(item)
    setMissing(undefined)
    setMissingError(null)
    onBranchChange?.(name)
    onItemChange?.(item)
    setCollapsed((all) => {
      const next = new Set(all)
      for (const b of ancestry(tree, name)) next.delete(b.name)
      return next
    })
  }

  const prevBranchProp = useRef(branch)
  useEffect(() => {
    if (!branch || branch === prevBranchProp.current) return
    prevBranchProp.current = branch
    if (tree.branches.has(branch) && branch !== focus) setFocus(branch)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branch, tree])

  const found = branchOf(tree, missing)
  useEffect(() => {
    if (found && missing) setFocus(found, normItem(tree, missing))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found])

  const selected = missing ? undefined : (picked ?? headOf(tree, focus))
  const kind = selected?.kind === 'layer' ? 'Layer' : 'Commit'
  const openBranch = (name: string) => {
    setFocus(name)
    setView('lineage')
  }
  const selectNode = (item: HistoryItem) => {
    const next = normItem(tree, item)
    setSelected(next)
    setMissing(undefined)
    setMissingError(null)
    onItemChange?.(next)
  }
  const readMissingById = async () => {
    if (!missing || missingBusy) return
    setMissingBusy(true)
    setMissingError(null)
    try {
      await onLoadMissing(branchOf(tree, missing) ?? focus, missing.id)
    } catch (err) {
      setMissingError(err instanceof Error ? err.message : String(err))
    } finally {
      setMissingBusy(false)
    }
  }

  const filters = sortByLabelLength(FILTERS.map((f) => ({ value: f.id, label: t(f.label) })))
  const views = VIEWS.map((option) => ({ ...option, label: t(option.label) }))
  const detailPanel = (inSheet: boolean) => (
    <div className="flex min-h-0 flex-1 flex-col">
      {!inSheet && (
        <PaneHead label={missing ? t('Commit not loaded') : selected ? t(kind) : t('Detail')}>
          {!missing && (
            <Button ref={fullDetailsTriggerRef} type="button" variant="ghost" size="icon-sm" aria-label={t('Open full details and diff')} title={t('Full details & diff')} onClick={() => setDetailOpen(true)}>
              <PanelRightOpen aria-hidden="true" />
            </Button>
          )}
        </PaneHead>
      )}
      <div className="@container/cdetail min-h-0 flex-1 overflow-y-auto">
        {missing ? (
          <div className="flex min-w-0 flex-col gap-3 p-4 font-sans text-sm">
            <Alert role="status" className="min-w-0 rounded-xl border-warning/30 bg-warning/[0.06]">
              <CircleAlert aria-hidden="true" className="size-4 text-warning" />
              <AlertDescription className="min-w-0 font-sans text-sm text-foreground">
                {missing.kind === 'layer' ? t('Layer') : t('Commit')} <code className="font-mono text-sm break-all">{missing.id}</code> {t('is not in the loaded Branch history. It is not swapped for another Branch’s head.')}
              </AlertDescription>
            </Alert>
            <Button type="button" variant="outline" size="sm" disabled={missingBusy} onClick={() => void readMissingById()} className="self-start rounded-lg">
              {missingBusy ? t('Reading…') : t('Read Commit by id on {branch}', { branch: focus })}
            </Button>
            {missingError && <p className="font-sans text-sm break-words text-destructive">{missingError}</p>}
          </div>
        ) : (
          <CommitDetail tree={tree} project={project} item={selected} onFocus={setFocus} onOpenSession={onOpenSession} inSheet={inSheet} />
        )}
      </div>
    </div>
  )

  return (
    <div className="hist-frame hist-history @container/history flex h-0 min-h-0 flex-1 flex-col overflow-hidden rounded-2xl">
      <div className="hist-toolbar shrink-0 flex-wrap">
        <SearchField label={t('Search branches or commits')} value={query} onChange={setQuery} className="min-w-40 flex-1 basis-52" />
        <Segmented aria-label={t('Show Branches')} value={filter} onChange={setFilter} options={filters} />
        <Segmented aria-label={t('View')} value={view} onChange={setView} options={views} />
      </div>
      {missing && <MissingNote item={missing} onDismiss={() => setMissing(undefined)} />}

      {view === 'lineage' ? (
        <div key="lineage" className="hist-swap grid min-h-0 flex-1 grid-cols-[13.5rem_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_minmax(0,1fr)] @min-[50rem]/history:grid-cols-[13.5rem_minmax(0,1fr)_16rem] @min-[50rem]/history:grid-rows-[minmax(0,1fr)]">
          <aside aria-label={t('Branches')} className="hist-side flex min-h-0 flex-col border-r">
            <PaneHead label={t('Branches')} count={shown.size} />
            <BranchTree
              tree={tree}
              focus={focus}
              onFocus={(name) => setFocus(name)}
              expanded={expanded}
              onToggle={(name, to) =>
                setCollapsed((all) => {
                  const next = new Set(all)
                  if (to ?? next.has(name)) next.delete(name)
                  else next.add(name)
                  return next
                })
              }
              query={query}
              filter={filter}
              onClear={() => {
                setQuery('')
                setFilter('all')
              }}
            />
          </aside>
          <LineageGraph tree={tree} focus={focus} onFocus={(name) => setFocus(name)} selected={selected} onSelect={selectNode} />
          <section aria-label={t('{value1} detail', { value1: t(kind) })} className="hist-side col-span-2 flex min-h-0 flex-col overflow-hidden border-t @min-[50rem]/history:col-span-1 @min-[50rem]/history:border-t-0">
            <div key={selected ? `${selected.kind}:${selected.id}` : missing ? `missing:${missing.id}` : 'none'} className="hist-swap flex min-h-0 flex-1 flex-col">
              {detailPanel(false)}
            </div>
          </section>
        </div>
      ) : (
        <div key="map" className="hist-swap flex min-h-0 flex-1 flex-col">
          <ForkMap title={t('Fork timeline of {value1}', { value1: projectLabel(project) })} tree={tree} focus={focus} shown={shown} filterKey={JSON.stringify([query, filter])} onOpen={openBranch} />
        </div>
      )}

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent side="right" className="w-full max-w-none gap-0 overflow-hidden sm:max-w-2xl" onCloseAutoFocus={(e) => { e.preventDefault(); fullDetailsTriggerRef.current?.focus() }}>
          <SheetHeader className="shrink-0 border-b pr-12">
            <SheetTitle className="font-sans text-base font-medium">{selected ? t('{value1} details', { value1: t(kind) }) : t('Commit details')}</SheetTitle>
            <SheetDescription className="font-mono text-sm break-all">{selected ? `${project} · ${shortId(selected.id)}` : project}</SheetDescription>
          </SheetHeader>
          {detailOpen && detailPanel(true)}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function MissingNote({ item, onDismiss }: { item: HistoryItem; onDismiss: () => void }) {
  useI18n()
  const kind = item.kind === 'layer' ? 'Layer' : 'Commit'
  return (
    <Alert role="status" className={cn('flex flex-row items-center gap-2 rounded-none border-0 border-b border-warning/25 bg-warning/[0.06] px-3 py-2 font-sans text-sm text-foreground')}>
      <CircleAlert aria-hidden="true" className="size-3.5 shrink-0 text-warning" />
      <AlertDescription className="min-w-0 flex-1 font-sans text-sm text-foreground">
        {kind} <HashChip id={item.id} className="mx-0.5" />{t('is not available in this history.')}
      </AlertDescription>
      <Button type="button" variant="ghost" size="icon-sm" onClick={onDismiss} aria-label={t('Dismiss')} className="shrink-0">
        <X aria-hidden="true" />
      </Button>
    </Alert>
  )
}
