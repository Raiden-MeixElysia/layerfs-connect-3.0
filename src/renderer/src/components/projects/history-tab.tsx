import { t, useI18n } from '@/i18n'
import { AlertCircle, Crosshairs, X } from '@/components/icons'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { type CommitInfo, type LayerInfo, type ProjectState } from '@shared/host-api'

import { Glide } from '@/components/motion/glide'
import { Segmented } from '@/components/motion/tabs'
import { barBranches, BranchBar } from '@/components/projects/history/branch-bar'
import { type BranchFilter, BranchTree } from '@/components/projects/history/branch-tree'
import { CommitDetail } from '@/components/projects/history/commit-detail'
import { HashChip, SearchField } from '@/components/projects/history/parts'
import { StrataView } from '@/components/projects/history/strata-view'
import { Timeline } from '@/components/projects/history/timeline'
import { VersionSummary } from '@/components/projects/history/version-summary'
import { AsyncBanner, Empty, LoadError, Loading } from '@/components/projects/states'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { knownMain } from '@/host/use-project-details'
import { type ForkTree, ancestry, buildForkTree } from '@/data/forks'
import { ago, shortId, when } from '@/data/format'
import { carryIndex, type HistoryItem, strataOf, timelineOf } from '@/data/strata'
import { sortByLabelLength } from '@/lib/utils'

const FILTERS: { id: BranchFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open branches' },
  { id: 'done', label: 'Finished branches' },
]

const isLayerItem = (c: CommitInfo) => c.savedKind === 'layer' || c.ref?.kind === 'Layer' || c.id.startsWith('32')

interface HistoryTabProps {
  project: string
  tick?: number
  state?: ProjectState
  initialBranch?: string
  branch?: string
  onBranchChange?: (name: string) => void
  initialItem?: HistoryItem
  onOpenSession?: (sessionId: string, title?: string) => void
  onItemChange?: (item?: HistoryItem) => void
}

interface HistoryRead {
  state: ProjectState
  commits: Record<string, CommitInfo[]>
  partialErrors: string[]
}

const lastRead = new Map<string, HistoryRead>()

/** One history out of the project's state, main's versions and the other Branches' Commits; `before` fills in what this read did not say. */
function mergeRead(state: ProjectState, main: readonly CommitInfo[], side: Record<string, CommitInfo[]>, before?: HistoryRead): HistoryRead {
  const layers = new Map<string, LayerInfo>()
  for (const l of before?.state.layers ?? []) layers.set(l.id, l)
  for (const l of state.layers) layers.set(l.id, { ...layers.get(l.id), ...l, at: l.at ?? layers.get(l.id)?.at ?? null })
  for (const item of main) {
    if (!isLayerItem(item)) continue
    const sourceBranch = (item as CommitInfo & { sourceBranch?: string | null }).sourceBranch
    const known = layers.get(item.id)
    layers.set(item.id, {
      id: item.id,
      message: item.message || known?.message || '',
      at: item.at ?? known?.at ?? null,
      from: sourceBranch && state.branches.some((b) => b.name === sourceBranch) ? sourceBranch : (known?.from ?? null),
    })
  }
  const commits: Record<string, CommitInfo[]> = Object.fromEntries(
    state.branches.filter((b) => b.name !== 'main').map((b) => [b.name, side[b.name] ?? before?.commits[b.name] ?? []]),
  )
  commits.main = main.filter((item) => !isLayerItem(item))
  return { state: { ...state, layers: [...layers.values()].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)) }, commits, partialErrors: [] }
}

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

    const read: HistoryRead = { ...mergeRead(state, mainItems, fresh, before), partialErrors }
    lastRead.set(project, read)
    return read
  }, [project, given, tick], `history-v2:${project}`)

  // Until it is read, what the page before knew of it: main's stack, which the reader just pressed.
  const known = useMemo(() => {
    const main = knownMain(project)
    return given && main.length > 0 ? mergeRead(given, main, {}) : undefined
  }, [given, project])
  const read = q.data ?? (q.error ? undefined : known)
  const opening = !q.data

  const tree = useMemo(() => {
    if (!read) return undefined
    if (!extra.length) return buildForkTree(read.state, read.commits)
    const merged: Record<string, CommitInfo[]> = { ...read.commits }
    for (const item of extra) {
      if (isLayerItem(item)) continue
      const target = item.branch && read.state.branches.some((b) => b.name === item.branch) ? item.branch : 'main'
      const list = merged[target] ?? []
      if (!list.some((c) => c.id === item.id)) merged[target] = [item, ...list]
    }
    const extraLayers: LayerInfo[] = extra
      .filter(isLayerItem)
      .map((c) => ({ id: c.id, message: c.message, at: c.at, from: (c as CommitInfo & { sourceBranch?: string | null }).sourceBranch ?? (c.branch !== 'main' ? c.branch : null) }))
    const state: ProjectState = {
      ...read.state,
      layers: [...extraLayers, ...read.state.layers.filter((l) => !extraLayers.some((e) => e.id === l.id))],
    }
    return buildForkTree(state, merged)
  }, [read, extra, locale])

  const readMissing = async (branchName: string, commitId: string) => {
    const res = await host.history(project, { branch: branchName, commit: commitId })
    if (res.item) setExtra((all) => [...all.filter((c) => c.id !== res.item!.id), { ...res.item!, changes: res.changes ?? res.item!.changes ?? [], branch: res.item!.branch || branchName }])
    else throw new Error(t('LayerFS returned no Commit for this id on Branch {branch}.', { branch: branchName }))
  }

  if (!tree || !read) {
    if (q.error) return <LoadError error={q.error} what={t("this project's history")} onRetry={q.reload} />
    return <Loading label={t('Reading Branches and Commits')} />
  }
  const partial = read.partialErrors.length > 0 ? read.partialErrors.join(' · ') : q.error?.message
  if (read.state.branches.length === 0 && tree.layers.length === 0 && tree.commits.size === 0) {
    return (
      <div className="flex flex-col gap-3">
        {partial && <AsyncBanner kind="partial" detail={partial} />}
        <Empty icon={Crosshairs} title={t('No history yet')} />
      </div>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {partial && <AsyncBanner kind="partial" detail={partial} />}
      <HistoryBody
        key={`${project}:${rest.initialItem?.id ?? ''}`}
        project={project}
        tree={tree}
        opening={opening}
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
  /** Only main is known yet: the other Branches and the timeline wait. */
  opening: boolean
  branch?: string
  onBranchChange?: (name: string) => void
  onItemChange?: (item?: HistoryItem) => void
  initialBranch?: string
  initialItem?: HistoryItem
  onOpenSession?: (sessionId: string, title?: string) => void
  onLoadMissing: (branch: string, commitId: string) => Promise<void>
}

function HistoryBody({ project, tree, opening, branch, onBranchChange, onItemChange, initialBranch, initialItem, onOpenSession, onLoadMissing }: HistoryBodyProps) {
  const { t } = useI18n()
  const firstFocus = () => {
    const at = branchOf(tree, initialItem)
    if (at) return at
    const wanted = branch ?? initialBranch
    return wanted && tree.branches.has(wanted) ? wanted : 'main'
  }
  const [focusState, setFocusState] = useState(firstFocus)
  const focus = tree.branches.has(focusState) ? focusState : 'main'
  const [picked, setPicked] = useState<HistoryItem | undefined>(() => (branchOf(tree, initialItem) && initialItem ? normItem(tree, initialItem) : undefined))
  const [missing, setMissing] = useState<HistoryItem | undefined>(() => (initialItem && !branchOf(tree, initialItem) ? initialItem : undefined))
  const [missingBusy, setMissingBusy] = useState(false)
  const [missingError, setMissingError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<BranchFilter>('all')
  const [detailOpen, setDetailOpen] = useState(false)
  const detailsButton = useRef<HTMLButtonElement>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    const keep = new Set(ancestry(tree, focus).map((b) => b.name))
    return new Set(tree.order.filter((n) => tree.branches.get(n)?.state === 'merged' && !keep.has(n)))
  })
  const expanded = useMemo(() => new Set(tree.order.filter((n) => !collapsed.has(n))), [tree, collapsed])

  const strata = useMemo(() => strataOf(tree, focus), [tree, focus])
  const items = strata.items
  const events = useMemo(() => timelineOf(tree), [tree])
  const order = useMemo(() => new Map(events.map((e, i) => [e.id, i])), [events])

  // One place in the stack that the plates, the playhead and the summary all follow.
  const [position] = useState(() => new Glide(Math.max(0, items.findIndex((s) => s.id === picked?.id)), 20))
  const [index, setIndex] = useState(() => Math.round(position.value))
  const chosen = items[Math.min(index, items.length - 1)]
  const latest = useRef({ items, picked })
  latest.current = { items, picked }
  useEffect(() => position.onMove((value) => setIndex(Math.min(latest.current.items.length - 1, Math.max(0, Math.round(value))))), [position])

  // Another Branch, or versions saved meanwhile: what both stacks hold stays where it is on
  // screen, and the stack then travels to the version to show.
  const before = useRef(items)
  useLayoutEffect(() => {
    const was = before.current
    before.current = items
    if (was === items || items.length === 0) return
    const moving = position.target - position.value
    const same = carryIndex(was, items, position.value)
    position.hold(same ?? 0)
    const wanted = items.findIndex((s) => s.id === picked?.id)
    if (was.length === items.length && was.every((s, i) => s.id === items[i].id)) position.to(position.value + moving)
    else position.to(Math.max(0, wanted))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items])

  const choose = (item?: HistoryItem) => {
    setPicked(item)
    setMissing(undefined)
    setMissingError(null)
    onItemChange?.(item)
  }
  const settle = useRef(choose)
  settle.current = choose
  useEffect(() => position.onRest((value) => {
    const { items, picked } = latest.current
    const at = items[Math.round(value)]
    // At the newest version nothing is pinned, so versions saved later show by themselves.
    if (at && at.id !== (picked?.id ?? items[0]?.id)) settle.current({ kind: at.kind, id: at.id })
  }), [position])
  const showBranch = (name: string) => {
    setFocusState(name)
    setCollapsed((all) => {
      const next = new Set(all)
      for (const b of ancestry(tree, name)) next.delete(b.name)
      return next
    })
  }
  const setFocus = (name: string, item?: HistoryItem) => {
    showBranch(name)
    onBranchChange?.(name)
    choose(item)
  }

  // The page moved to another Branch: follow it, and leave the address to whoever moved it.
  const prevBranchProp = useRef(branch)
  useEffect(() => {
    if (!branch || branch === prevBranchProp.current) return
    prevBranchProp.current = branch
    if (!tree.branches.has(branch) || branch === focus) return
    showBranch(branch)
    setPicked(undefined)
    setMissing(undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branch, tree])

  const found = branchOf(tree, missing)
  useEffect(() => {
    if (found && missing) setFocus(found, normItem(tree, missing))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found])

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
  return (
    <div className="@container/history flex min-h-0 flex-1 flex-col gap-4">
      <BranchBar tree={tree} names={opening ? [focus] : barBranches(tree, focus)} focus={focus} onFocus={(name) => setFocus(name)}>
        {(close) => (
          <>
            <SearchField label={t('Search branches or commits')} value={query} onChange={setQuery} />
            <Segmented aria-label={t('Show Branches')} value={filter} onChange={setFilter} options={filters} className="w-full" />
            <BranchTree
              tree={tree}
              focus={focus}
              onFocus={(name) => { setFocus(name); close() }}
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
          </>
        )}
      </BranchBar>
      {missing && !opening && (
        <MissingNote
          item={missing}
          busy={missingBusy}
          error={missingError}
          readLabel={missingBusy ? t('Reading…') : t('Read Commit by id on {branch}', { branch: focus })}
          onRead={() => void readMissingById()}
          onDismiss={() => choose(undefined)}
        />
      )}
      {!chosen ? (
        <Empty icon={Crosshairs} title={t('No versions on this Branch')} />
      ) : (
        <>
          <div className="grid min-h-56 flex-1 grid-cols-[minmax(0,1fr)_15rem] gap-8 @min-[56rem]/history:grid-cols-[minmax(0,1fr)_20rem] @min-[56rem]/history:gap-12">
            <StrataView whole={`project:${project}`} items={items} position={position} index={index} />
            <section aria-label={t('{value1} detail', { value1: t(chosen.kind === 'layer' ? 'Layer' : 'Commit') })} className="no-scrollbar -mx-1 min-h-0 overflow-y-auto px-1 py-4">
              {(!missing || opening) && (
                <VersionSummary
                  project={project}
                  tree={tree}
                  items={items}
                  position={position}
                  index={index}
                  detailsRef={detailsButton}
                  onDetails={() => setDetailOpen(true)}
                  onOpenSession={onOpenSession}
                />
              )}
            </section>
          </div>
          <Timeline
            waiting={opening}
            tree={tree}
            events={events}
            order={order}
            focus={focus}
            items={items}
            position={position}
            chosen={chosen}
            onPick={(event) => setFocus(event.branch, { kind: event.kind, id: event.id })}
            onFocusBranch={(name) => setFocus(name)}
          />
        </>
      )}

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent side="right" className="w-full max-w-none gap-0 overflow-hidden sm:max-w-2xl" onCloseAutoFocus={(e) => { e.preventDefault(); detailsButton.current?.focus() }}>
          <SheetHeader className="shrink-0 px-8 pt-8 pr-12">
            <SheetTitle>{chosen?.message ?? t('Commit details')}</SheetTitle>
            <SheetDescription className="flex gap-4 text-sm tabular-nums"><code title={chosen?.id}>{shortId(chosen?.id)}</code>{chosen && chosen.at > 0 && <span title={when(chosen.at)}>{ago(chosen.at)}</span>}</SheetDescription>
          </SheetHeader>
          {detailOpen && (
            <div className="@container/cdetail min-h-0 flex-1 overflow-y-auto">
              <CommitDetail tree={tree} project={project} item={chosen} onFocus={(name, item) => { setDetailOpen(false); setFocus(name, item) }} onOpenSession={onOpenSession} />
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}

interface MissingNoteProps {
  item: HistoryItem
  busy: boolean
  error: string | null
  readLabel: string
  onRead: () => void
  onDismiss: () => void
}

/** A linked version outside the loaded history: said plainly, never swapped for another one. */
function MissingNote({ item, busy, error, readLabel, onRead, onDismiss }: MissingNoteProps) {
  useI18n()
  return (
    <Alert role="status" className="flex flex-row flex-wrap items-center gap-3 border-0 bg-transparent p-0 text-sm">
      <AlertCircle aria-hidden="true" className="shrink-0 text-warning" />
      <AlertDescription className="min-w-0 text-sm text-foreground">
        {t(item.kind === 'layer' ? 'Layer' : 'Commit')} <HashChip id={item.id} className="mx-1" />{t('is not available in this history.')}
        {error && <span className="ml-2 break-words text-destructive">{error}</span>}
      </AlertDescription>
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onRead}>{readLabel}</Button>
      <Button type="button" variant="ghost" size="icon-sm" onClick={onDismiss} aria-label={t('Dismiss')}>
        <X aria-hidden="true" />
      </Button>
    </Alert>
  )
}
