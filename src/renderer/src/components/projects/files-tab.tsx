// A Branch's files: the tree on the left, the open ones on the right, each as its content or as
// what changed. The Branch, a search field and one menu sit over the tree.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, FileError, FileText, Folder4, FolderOpen, Link2, X } from '@/components/icons'
import type { BranchInfo, FsEntry } from '@shared/host-api'
import { useIndicator } from '@/components/motion/indicator'
import { Segmented } from '@/components/motion/tabs'
import { CodeView } from '@/components/projects/code-view'
import { SearchField } from '@/components/projects/history/parts'
import { Empty, LoadError, Loading } from '@/components/projects/states'
import { FileDiffSection } from '@/components/shared/commit-diff-view'
import { FactsButton } from '@/components/shared/facts-button'
import { FactLink } from '@/components/shared/lines'
import { ViewMenu } from '@/components/shared/view-menu'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { shortId, bytes } from '@/data/format'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { useI18n } from '@/i18n'
import { useKept } from '@/lib/use-kept'
import { cn } from '@/lib/utils'
import '@/components/projects/history/history.css'
type ChangeKind = 'added' | 'removed' | 'modified' | 'clean' | 'unknown'
type FileFilter = 'all' | 'changed' | 'folders'
const normalizePath = (value: string) => (value.startsWith('/') ? value : `/${value}`)
const parentOf = (path: string) => {
  const at = path.lastIndexOf('/')
  return at <= 0 ? '/' : path.slice(0, at)
}
const STATUS: Record<ChangeKind, string> = { added: 'Added', removed: 'Removed', modified: 'Modified', clean: 'Clean', unknown: 'Status unknown' }
const FILTERS = [
  { value: 'all', label: 'All files and folders' },
  { value: 'changed', label: 'Changed files only' },
  { value: 'folders', label: 'Folders only' },
]
const FileIcon = ({ kind }: { kind: string }) => kind === 'symlink'
  ? <Link2 aria-hidden="true" className="shrink-0 text-muted-foreground" />
  : <FileText aria-hidden="true" className="shrink-0 text-muted-foreground" />
/** What happened to a file on this Branch, as one letter; nothing when it did not change. */
function StatusMark({ status }: { status: ChangeKind | undefined }) {
  const { t } = useI18n()
  if (!status || status === 'clean' || status === 'unknown') return null
  return (
    <span title={t(STATUS[status])} aria-label={t(STATUS[status])} className={cn('shrink-0 font-mono text-sm', status === 'added' ? 'text-diff-add' : status === 'removed' ? 'text-diff-del' : 'text-warning')}>
      {status === 'added' ? 'A' : status === 'removed' ? 'D' : 'M'}
    </span>
  )
}
type Dir = FsEntry[] | 'loading' | Error
const byKind = (a: FsEntry, b: FsEntry) =>
  Number(b.kind === 'dir') - Number(a.kind === 'dir') || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
interface FlatNode { path: string; kind: string; parent: string }
function collectTreeNodes(dirs: Map<string, Dir>, open: Set<string>, onlyDirs: boolean, at = '/'): FlatNode[] {
  const dir = dirs.get(at)
  if (!(dir instanceof Array)) return []
  const out: FlatNode[] = []
  for (const n of [...dir].sort(byKind)) {
    if (onlyDirs && n.kind !== 'dir') continue
    out.push({ path: n.path, kind: n.kind, parent: at || '/' })
    if (n.kind === 'dir' && open.has(n.path)) out.push(...collectTreeNodes(dirs, open, onlyDirs, n.path))
  }
  return out
}
interface TreeProps {
  path: string
  depth: number
  dirs: Map<string, Dir>
  open: Set<string>
  selected?: string
  onlyDirs: boolean
  focusPath?: string
  statuses: Record<string, ChangeKind>
  buttonRefs: React.MutableRefObject<Map<string, HTMLButtonElement>>
  onFocusPath: (path: string) => void
  onToggle: (path: string) => void
  onOpenFile: (entry: FsEntry) => void
  onNodeKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>, path: string) => void
  onRetryDir: (path: string) => void
}
function Tree(props: TreeProps) {
  const { t } = useI18n()
  const { path, depth, dirs, open, selected, onlyDirs } = props
  const dir = dirs.get(path)
  const pad = { paddingLeft: `${0.5 + depth * 0.9}rem` }
  if (dir === undefined || dir === 'loading')
    return <p role="status" style={pad} className="flex items-center gap-2 py-2 pr-3 font-sans text-sm text-muted-foreground">{t('Reading…')}</p>
  if (dir instanceof Error)
    return <div style={pad} className="min-w-0 py-2 pr-3"><LoadError error={dir} what={t('this folder')} onRetry={() => props.onRetryDir(path)} className="px-3 py-3" /></div>
  const nodes = [...dir].sort(byKind).filter((n) => !onlyDirs || n.kind === 'dir')
  if (nodes.length === 0)
    return <p style={pad} className="py-1 pr-2 font-sans text-sm text-muted-foreground italic">{onlyDirs ? t('No subfolders') : t('Empty folder')}</p>
  return (
    <ul role={depth === 0 ? 'tree' : 'group'} aria-label={depth === 0 ? t('Files') : undefined}>
      {nodes.map((n) => {
        const expanded = open.has(n.path)
        const on = n.path === selected
        const focusable = props.focusPath === n.path
        return (
          <li key={n.path} role="treeitem" aria-expanded={n.kind === 'dir' ? expanded : undefined} aria-selected={on}>
            <button
              ref={(el) => {
                if (el) props.buttonRefs.current.set(n.path, el)
                else props.buttonRefs.current.delete(n.path)
              }}
              type="button"
              tabIndex={focusable ? 0 : -1}
              data-active={on}
              onFocus={() => props.onFocusPath(n.path)}
              onKeyDown={(e) => props.onNodeKeyDown(e, n.path)}
              onClick={() => (n.kind === 'dir' ? props.onToggle(n.path) : props.onOpenFile(n))}
              title={n.kind === 'dir' ? n.path : `${n.path} · ${bytes(n.size)}`}
              style={{ paddingLeft: `${0.5 + depth * 0.9}rem` }}
              className={cn(
                'flex h-8 w-full min-w-0 items-center gap-2 rounded-lg pr-3 text-left font-sans text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                on ? 'bg-accent font-medium text-accent-foreground' : 'hover:bg-surface-soft',
              )}
            >
              {n.kind === 'dir' ? (
                <>
                  <ChevronRight aria-hidden="true" className={cn('shrink-0 text-muted-foreground transition-transform duration-150', expanded && 'rotate-90')} />
                  {expanded ? <FolderOpen aria-hidden="true" className="shrink-0 text-muted-foreground" /> : <Folder4 aria-hidden="true" className="shrink-0 text-muted-foreground" />}
                </>
              ) : (
                <>
                  <span aria-hidden="true" className="w-6 shrink-0" />
                  <FileIcon kind={n.kind} />
                </>
              )}
              <span className="min-w-0 flex-1 truncate">{n.name}</span>
              <StatusMark status={props.statuses[n.path]} />
            </button>
            {n.kind === 'dir' && expanded && <Tree {...props} path={n.path} depth={depth + 1} />}
          </li>
        )
      })}
    </ul>
  )
}
/** One open file; `children` are the open files' tabs, at the start of its bar. */
function FileBody({ project, branch, head, baseCommit, baseBranchName, path, tick, status, statusLoading, onOpenCommit, children }: {
  project: string
  branch: string
  head: string | null | undefined
  baseCommit?: string | null
  baseBranchName: string
  path: string
  tick: number
  status: ChangeKind | null
  statusLoading: boolean
  onOpenCommit?: (branch: string, commitId: string) => void
  children: React.ReactNode
}) {
  const { t } = useI18n()
  const q = useHostQuery(() => host.file(project, branch, path), [project, branch, path, tick], `file:${project}:${branch}:${path}`)
  const data = q.data?.path === path ? q.data : undefined
  const [view, setView] = useState<'content' | 'diff'>('content')
  const nonText = data?.text === null
  const effView = nonText ? 'content' : view
  const [rev, setRev] = useState<{ commitId: string | null; comparedTo: string | null; comparedToBranch: string | null; failed: boolean }>({ commitId: null, comparedTo: null, comparedToBranch: null, failed: false })
  useEffect(() => {
    let cancelled = false
    setRev({ commitId: null, comparedTo: null, comparedToBranch: null, failed: false })
    host.fileQuery(project, { kind: 'revisions', branch, path, size: 1, ...(head ? { pin: head } : {}) }).then(
      (res) => {
        if (cancelled) return
        const list = Array.isArray(res) ? res : Array.isArray(res?.items) ? (res.items as Record<string, unknown>[]) : []
        const first = (list[0] ?? null) as Record<string, unknown> | null
        const id = (first?.id ?? first?.commit_id ?? (first?.commit as { id?: string } | undefined)?.id ?? (first?.ref as { id?: string } | undefined)?.id) as string | undefined
        const rawCt = first?.compared_to
        const ctObj = rawCt && typeof rawCt === 'object' ? (rawCt as { id?: unknown; branch?: unknown }) : null
        const comparedTo = typeof rawCt === 'string' && rawCt ? rawCt : ctObj && typeof ctObj.id === 'string' && ctObj.id ? ctObj.id : null
        const comparedToBranch = ctObj && typeof ctObj.branch === 'string' && ctObj.branch ? ctObj.branch : null
        setRev({ commitId: typeof id === 'string' && id ? id : null, comparedTo, comparedToBranch, failed: false })
      },
      () => { if (!cancelled) setRev({ commitId: null, comparedTo: null, comparedToBranch: null, failed: true }) },
    )
    return () => { cancelled = true }
  }, [project, branch, path, head, tick])
  const diffLeft = baseCommit ?? rev.comparedTo
  const version = (id: string) => (onOpenCommit ? <FactLink mono title={id} onClick={() => onOpenCommit(branch, id)}>{shortId(id)}</FactLink> : <code title={id}>{shortId(id)}</code>)
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
      <div className="flex min-w-0 items-center gap-4">
        {children}
        <FactsButton
          label={t('File facts')}
          facts={[
            { label: t('Path'), value: <code>{path}</code> },
            { label: t('Last change'), value: rev.commitId ? version(rev.commitId) : rev.failed ? t('Unknown') : '—' },
            ...(head ? [{ label: t('Head'), value: version(head) }] : []),
            ...(status ? [{ label: t('Status'), value: statusLoading ? t('Reading status…') : t(STATUS[status]) }] : []),
            ...(data ? [{ label: t('Size'), value: bytes(data.size) }] : []),
          ]}
        />
        <Segmented
          aria-label={t('File view')}
          value={effView}
          onChange={setView}
          options={[{ value: 'content', label: t('Content') }, { value: 'diff', label: t('Diff'), disabled: nonText }]}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        {effView === 'diff' ? (
          <div className="h-full overflow-y-auto">
            <FileDiffSection project={project} branch={branch} path={path} head={head} left={diffLeft} leftBranch={baseCommit ? baseBranchName : (rev.comparedToBranch ?? branch)} />
          </div>
        ) : !data ? (
          q.error ? <LoadError error={q.error} what={path} onRetry={q.reload} /> : <Loading label={t('Reading the file')} />
        ) : data.text !== null ? (
          <div key={path} className="h-full min-h-0"><CodeView path={path} text={data.text} /></div>
        ) : (
          <Empty icon={FileError} title={data.binary ? t('A binary file') : t('Too large to show')} />
        )}
      </div>
    </div>
  )
}
interface FilesTabProps {
  project: string
  branches: BranchInfo[]
  tick?: number
  initialBranch?: string
  branch?: string
  onBranchChange?: (branch: string) => void
  baseCommit?: string | null
  onOpenCommit?: (branch: string, commitId: string) => void
}
/** Mounted with its Branch as its key: each Branch keeps its own folders and open files. */
export function FilesTab({ project, branches, tick = 0, initialBranch, branch: controlledBranch, onBranchChange, baseCommit, onOpenCommit }: FilesTabProps) {
  const { t } = useI18n()
  const [ownRef, setOwnRef] = useState(() => (initialBranch ? initialBranch : 'main'))
  const ref = controlledBranch ?? ownRef
  const setBranch = (next: string) => { setOwnRef(next); onBranchChange?.(next) }
  const place = `files:${project}:${ref}`
  const [dirs, setDirs] = useKept<Map<string, Dir>>(`${place}:dirs`, () => new Map())
  const [open, setOpen] = useKept<Set<string>>(`${place}:folders`, () => new Set())
  const [tabs, setTabs] = useKept<string[]>(`${place}:open`, [])
  const [active, setActive] = useKept<string | undefined>(`${place}:shown`, undefined)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<FileFilter>('all')
  const [localTick, setLocalTick] = useState(0)
  const [focusPath, setFocusPath] = useState<string | undefined>()
  const [statuses, setStatuses] = useState<Record<string, ChangeKind>>({})
  const [changedFiles, setChangedFiles] = useState<{ path: string; kind: ChangeKind }[]>([])
  const [statusError, setStatusError] = useState<Error | null>(null)
  const [statusLoading, setStatusLoading] = useState(false)
  const openRef = useRef(open)
  openRef.current = open
  const buttonRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const load = useCallback((path: string, keep = false) => {
    if (!keep) setDirs((all) => new Map(all).set(path, 'loading'))
    host.list(project, ref, path).then(
      (entries) => setDirs((all) => new Map(all).set(path, entries)),
      (e: unknown) => setDirs((all) => new Map(all).set(path, e instanceof Error ? e : new Error(String(e)))),
    )
  }, [project, ref])
  useEffect(() => {
    for (const path of ['/', ...openRef.current]) load(path, dirs.get(path) instanceof Array)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load])
  const firstTick = useRef(tick)
  useEffect(() => {
    if (tick === firstTick.current) return
    firstTick.current = tick
    for (const path of ['/', ...openRef.current]) load(path, true)
  }, [tick, load])
  const branch = branches.find((b) => b.name === ref)
  const baseBranchName = ref === 'main' ? 'main' : branch?.parent && branches.some((b) => b.name === branch.parent) ? branch.parent : 'main'
  const leftPin = baseCommit ?? (ref !== 'main' ? branches.find((b) => b.name === baseBranchName)?.head ?? undefined : undefined)
  const headPin = branch?.head ?? undefined
  const compared = !!(leftPin && headPin)
  useEffect(() => {
    let cancelled = false
    setStatusLoading(true)
    setStatusError(null)
    if (!leftPin || !headPin) {
      setStatuses({})
      setChangedFiles([])
      setStatusError(null)
      setStatusLoading(false)
      return () => { cancelled = true }
    }
    host.fileQuery(project, { kind: 'branch-diff', branch: ref, rightBranch: baseBranchName, path: '/', left: leftPin, pin: headPin, size: 1000 }).then(
      (res) => {
        if (cancelled) return
        const rawList = Array.isArray(res) ? res : Array.isArray(res?.items) ? (res.items as Record<string, unknown>[]) : []
        const nextStatus: Record<string, ChangeKind> = {}
        const changed: { path: string; kind: ChangeKind }[] = []
        for (const item of rawList) {
          const rawPath = item.path ?? item.file ?? item.name
          if (typeof rawPath !== 'string' || !rawPath) continue
          const p = normalizePath(rawPath)
          const rawKind = String(item.kind ?? item.status ?? item.type ?? 'modified').toLowerCase()
          const kind: ChangeKind = ['a', 'add', 'added'].includes(rawKind) ? 'added' : ['d', 'delete', 'deleted', 'remove', 'removed'].includes(rawKind) ? 'removed' : 'modified'
          nextStatus[p] = kind
          changed.push({ path: p, kind })
        }
        setStatuses(nextStatus)
        setChangedFiles(changed)
        setStatusLoading(false)
      },
      (err: unknown) => {
        if (cancelled) return
        setStatuses({})
        setChangedFiles([])
        setStatusError(err instanceof Error ? err : new Error(String(err)))
        setStatusLoading(false)
      },
    )
    return () => { cancelled = true }
  }, [project, ref, baseBranchName, leftPin, headPin, tick, localTick])
  const root = dirs.get('/')
  const greeted = useRef(false)
  useEffect(() => {
    if (greeted.current || !(root instanceof Array)) return
    greeted.current = true
    const readme = root.find((e) => e.kind === 'file' && /^readme(\.md|\.txt)?$/i.test(e.name))
    if (readme && tabs.length === 0) openFile(readme)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root])
  const toggleDir = (path: string) => {
    const next = new Set(open)
    if (next.has(path)) next.delete(path)
    else {
      next.add(path)
      if (!(dirs.get(path) instanceof Array)) load(path)
    }
    setOpen(next)
  }
  const openFile = (entry: FsEntry) => {
    setTabs((all) => (all.includes(entry.path) ? all : [...all, entry.path]))
    setActive(entry.path)
  }
  const closeFile = (path: string) => {
    const next = tabs.filter((p) => p !== path)
    setTabs(next)
    if (active === path) setActive(next[next.length - 1])
  }
  const q = query.trim().toLowerCase()
  const loaded = [...dirs.values()].flatMap((d) => (d instanceof Array ? d : []))
  const onlyDirs = filter === 'folders' && !q
  const matches = q ? loaded.filter((n) => n.kind !== 'dir' && n.path.toLowerCase().includes(q)).slice(0, 200) : []
  const changedEntries: FsEntry[] = changedFiles.filter((c) => !q || c.path.toLowerCase().includes(q)).map((c) => ({ name: c.path.split('/').pop() ?? c.path, path: c.path, kind: 'file', size: null }))
  const activeNodes: FlatNode[] = q || filter === 'changed'
    ? (q ? matches : changedEntries).map((n) => ({ path: n.path, kind: n.kind, parent: parentOf(n.path) }))
    : collectTreeNodes(dirs, open, onlyDirs)
  const effectiveFocus = focusPath && activeNodes.some((n) => n.path === focusPath) ? focusPath : activeNodes[0]?.path
  const focusAt = (path: string) => {
    if (!path) return
    setFocusPath(path)
    requestAnimationFrame(() => buttonRefs.current.get(path)?.focus())
  }
  const onNodeKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, path: string) => {
    const index = activeNodes.findIndex((n) => n.path === path)
    if (index < 0) return
    const node = activeNodes[index]
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      const next = activeNodes[Math.min(activeNodes.length - 1, index + 1)]
      if (next) focusAt(next.path)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      const prev = activeNodes[Math.max(0, index - 1)]
      if (prev) focusAt(prev.path)
    } else if (event.key === 'Home') {
      event.preventDefault()
      if (activeNodes[0]) focusAt(activeNodes[0].path)
    } else if (event.key === 'End') {
      event.preventDefault()
      const last = activeNodes[activeNodes.length - 1]
      if (last) focusAt(last.path)
    } else if (event.key === 'ArrowRight' && node.kind === 'dir') {
      event.preventDefault()
      if (!open.has(node.path)) toggleDir(node.path)
      else {
        const child = activeNodes[index + 1]
        if (child && child.parent === node.path) focusAt(child.path)
      }
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      if (node.kind === 'dir' && open.has(node.path)) toggleDir(node.path)
      else {
        const parentNode = activeNodes.find((n) => n.path === node.parent)
        if (parentNode && node.parent !== '/') focusAt(parentNode.path)
      }
    }
  }
  const statusOfPath = (path: string): ChangeKind | null => {
    if (!compared) return null
    const hit = changedFiles.find((c) => c.path === path)
    if (hit) return hit.kind
    return statusError ? null : 'clean'
  }
  const renderFlatList = (list: FsEntry[], label: string, statusFor?: (p: string) => ChangeKind | null) => (
    <ul role="tree" aria-label={label} className="flex flex-col gap-1 py-1">
      {list.map((n) => {
        const on = n.path === active
        return (
          <li key={n.path} role="treeitem" aria-selected={on}>
            <button
              ref={(el) => {
                if (el) buttonRefs.current.set(n.path, el)
                else buttonRefs.current.delete(n.path)
              }}
              type="button"
              tabIndex={effectiveFocus === n.path ? 0 : -1}
              onFocus={() => setFocusPath(n.path)}
              onKeyDown={(e) => onNodeKeyDown(e, n.path)}
              onClick={() => openFile(n)}
              title={n.path}
              className={cn('flex h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left font-sans text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', on ? 'bg-accent text-accent-foreground' : 'hover:bg-surface-soft')}
            >
              <FileIcon kind={n.kind} />
              <span className="min-w-0 flex-1 truncate">{n.path.replace(/^\//, '')}</span>
              <StatusMark status={statusFor?.(n.path) ?? undefined} />
            </button>
          </li>
        )
      })}
    </ul>
  )
  const names = [...branches.map((b) => b.name), ...(branches.some((b) => b.name === ref) ? [] : [ref])]
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="grid h-0 min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-8 overflow-hidden sm:grid-cols-[14rem_minmax(0,1fr)] sm:grid-rows-[minmax(0,1fr)] lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-12">
        <aside aria-label={t('Files')} className="flex min-h-0 flex-col gap-4 p-1 -m-1">
          <Select value={ref} onValueChange={setBranch}>
            <SelectTrigger aria-label={t('Branch')} className="max-w-full rounded-full border-0 bg-muted pl-4 font-medium"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectGroup>{names.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectGroup>
            </SelectContent>
          </Select>
          <div className="flex items-center gap-1">
            <SearchField label={t('Find in opened folders')} value={query} onChange={setQuery} className="min-w-0 flex-1" />
            <ViewMenu
              label={t('Filter files')}
              narrowed={filter !== 'all'}
              parts={[{ label: t('Show'), value: filter, options: FILTERS, onChange: (value) => setFilter(value as FileFilter) }]}
              loading={statusLoading}
              onRefresh={() => { for (const path of ['/', ...openRef.current]) load(path, true); setLocalTick((n) => n + 1) }}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {q ? (
              matches.length === 0 ? <p className="px-3 py-3 font-sans text-sm text-muted-foreground">{t('No file in the opened folders matches.')}</p> : renderFlatList(matches, t('Matching files'))
            ) : filter === 'changed' ? (
              statusError ? (
                <p className="px-3 py-3 text-sm text-muted-foreground">{t('File change status is unknown: {reason}', { reason: statusError.message })}</p>
              ) : changedEntries.length === 0 ? (
                <p className="px-3 py-3 font-sans text-sm text-muted-foreground">{t('No changed files against the base Commit.')}</p>
              ) : renderFlatList(changedEntries, t('Changed files'), (p) => changedFiles.find((c) => c.path === p)?.kind ?? null)
            ) : (
              <Tree path="/" depth={0} dirs={dirs} open={open} selected={active} onlyDirs={onlyDirs} focusPath={effectiveFocus} statuses={statuses} buttonRefs={buttonRefs} onFocusPath={setFocusPath} onToggle={toggleDir} onOpenFile={openFile} onNodeKeyDown={onNodeKeyDown} onRetryDir={(path) => load(path)} />
            )}
          </div>
        </aside>
        <section className="flex min-h-0 min-w-0 flex-col">
          {active ? (
            <FileBody project={project} branch={ref} head={headPin} baseCommit={baseCommit} baseBranchName={baseBranchName} path={active} tick={tick + localTick} status={statusOfPath(active)} statusLoading={statusLoading} onOpenCommit={onOpenCommit}>
              <OpenFiles paths={tabs} active={active} onChoose={setActive} onClose={closeFile} />
            </FileBody>
          ) : (
            <Empty icon={FileText} title={t('Open a file from the tree')} />
          )}
        </section>
      </div>
    </div>
  )
}

interface OpenFilesProps {
  paths: readonly string[]
  active: string
  onChoose: (path: string) => void
  onClose: (path: string) => void
}

/** The open files as tabs, the chosen one in the capsule that moves between them. */
function OpenFiles({ paths, active, onChoose, onClose }: OpenFilesProps) {
  const { t } = useI18n()
  const { container, indicator } = useIndicator<HTMLDivElement>()
  const onKeyDown = (event: React.KeyboardEvent) => {
    const at = paths.indexOf(active)
    const to = event.key === 'ArrowRight' ? (at + 1) % paths.length : event.key === 'ArrowLeft' ? (at - 1 + paths.length) % paths.length : event.key === 'Home' ? 0 : event.key === 'End' ? paths.length - 1 : null
    if (to === null) return
    event.preventDefault()
    onChoose(paths[to])
    container.current?.querySelector<HTMLButtonElement>(`[data-path="${CSS.escape(paths[to])}"]`)?.focus()
  }
  return (
    <div ref={container} role="tablist" aria-label={t('Open files')} onKeyDown={onKeyDown} className="no-scrollbar relative isolate flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
      <span ref={indicator} aria-hidden="true" className="indicator -z-10 rounded-full bg-muted" />
      {paths.map((path) => {
        const name = path.slice(path.lastIndexOf('/') + 1)
        const on = path === active
        return (
          <div key={path} role="presentation" data-active={on} className="reveal-host flex h-9 shrink-0 items-center rounded-full pl-4">
            <button
              type="button"
              role="tab"
              data-path={path}
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              title={path}
              onClick={() => onChoose(path)}
              className={cn('rounded-md text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring', on ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}
            >
              {name}
            </button>
            <Button type="button" variant="ghost" size="icon-xs" aria-label={t('Close {path}', { path })} onClick={() => onClose(path)} className="reveal-action mx-1 rounded-full text-muted-foreground"><X aria-hidden="true" /></Button>
          </div>
        )
      })}
    </div>
  )
}
