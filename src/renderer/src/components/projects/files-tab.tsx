import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, CheckCircle2, ChevronRight, FileCode, FileMinus, FilePen, FilePlus, FileQuestion, FileText, Folder, FolderOpen, GitCompareArrows, HelpCircle, Link2, RotateCw, X } from 'lucide-react'
import type { BranchInfo, FsEntry } from '@shared/host-api'
import { CodeView } from '@/components/projects/code-view'
import { FileDiffSection } from '@/components/shared/commit-diff-view'
import { Empty, LoadError, Loading } from '@/components/projects/states'
import { SearchField } from '@/components/projects/history/parts'
import { Badge } from '@/components/ui/badge'
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { shortId, bytes } from '@/data/format'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import '@/components/projects/history/history.css'
type ChangeKind = 'added' | 'removed' | 'modified' | 'clean' | 'unknown'
type FileFilter = 'all' | 'changed' | 'folders'
const normalizePath = (value: string) => (value.startsWith('/') ? value : `/${value}`)
const parentOf = (path: string) => {
  const at = path.lastIndexOf('/')
  return at <= 0 ? '/' : path.slice(0, at)
}
const STATUS_LOOK: Record<ChangeKind, { icon: typeof FilePen; label: string; cls: string }> = {
  added: { icon: FilePlus, label: 'Added', cls: 'border-success/30 text-success' },
  removed: { icon: FileMinus, label: 'Removed', cls: 'border-destructive/30 text-destructive' },
  modified: { icon: FilePen, label: 'Modified', cls: 'border-warning/35 text-warning' },
  clean: { icon: CheckCircle2, label: 'Clean', cls: 'text-muted-foreground' },
  unknown: { icon: HelpCircle, label: 'Status unknown', cls: 'text-muted-foreground' },
}
function StatusBadge({ status, loading }: { status: ChangeKind | null; loading?: boolean }) {
  const { t } = useI18n()
  if (!status) return null
  const look = STATUS_LOOK[status] ?? STATUS_LOOK.unknown
  const Icon = look.icon
  return (
    <Badge variant="outline" className={cn('font-normal', look.cls)}>
      <Icon aria-hidden="true" />
      {loading ? t('Reading status…') : t(look.label)}
    </Badge>
  )
}
function FileBadge({ entry }: { entry: Pick<FsEntry, 'name' | 'kind'> }) {
  const { name } = entry
  if (entry.kind === 'symlink') return <Link2 aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
  const [text, tone] =
    name === 'package.json' ? ['npm', 'text-(--file-npm) bg-(--file-npm)/10']
      : name.endsWith('-lock.json') || name.endsWith('.lock') ? ['lock', 'text-faint bg-muted']
      : name === '.gitignore' ? ['git', 'text-(--file-git) bg-(--file-git)/10']
      : name.endsWith('.sh') ? ['$', 'text-success bg-success/10']
      : name.endsWith('.md') ? ['i', 'text-(--icon-accent) bg-primary/10']
      : /\.[cm]?[tj]sx?$/.test(name) ? [/\.[cm]?tsx?$/.test(name) ? 'TS' : 'JS', 'text-(--file-script) bg-(--file-script)/10']
      : name.endsWith('.json') ? ['{}', 'text-warning bg-warning/10']
      : name.endsWith('.py') ? ['py', 'text-(--file-python) bg-(--file-python)/10']
      : ['', '']
  if (!text) return <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
  return (
    <span aria-hidden="true" className={cn('flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md px-1 font-mono text-sm leading-none font-semibold', tone)}>
      {text}
    </span>
  )
}
function statusMark(status: ChangeKind | undefined) {
  if (!status || status === 'clean' || status === 'unknown') return null
  return status === 'added' ? 'A' : status === 'removed' ? 'D' : 'M'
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
    return <p role="status" style={pad} className="flex items-center gap-2 py-1.5 pr-3 font-sans text-sm text-muted-foreground">{t('Reading…')}</p>
  if (dir instanceof Error)
    return <div style={pad} className="min-w-0 py-1.5 pr-2.5"><LoadError error={dir} what={t('this folder')} onRetry={() => props.onRetryDir(path)} className="px-3 py-2.5" /></div>
  const nodes = [...dir].sort(byKind).filter((n) => !onlyDirs || n.kind === 'dir')
  if (nodes.length === 0)
    return <p style={pad} className="py-1 pr-2 font-sans text-sm text-muted-foreground italic">{onlyDirs ? t('No subfolders') : t('Empty folder')}</p>
  return (
    <ul role={depth === 0 ? 'tree' : 'group'} aria-label={depth === 0 ? t('Files') : undefined}>
      {nodes.map((n) => {
        const expanded = open.has(n.path)
        const on = n.path === selected
        const change = props.statuses[n.path]
        const mark = statusMark(change)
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
                'flex h-8 w-full min-w-0 items-center gap-1.5 rounded-lg pr-2.5 text-left font-sans text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                on ? 'bg-accent font-medium text-accent-foreground' : 'hover:bg-muted/70',
              )}
            >
              {n.kind === 'dir' ? (
                <>
                  <ChevronRight aria-hidden="true" className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform duration-150', expanded && 'rotate-90')} />
                  {expanded ? <FolderOpen aria-hidden="true" className="size-4 shrink-0 text-primary/80" /> : <Folder aria-hidden="true" className="size-4 shrink-0 text-primary/80" />}
                </>
              ) : (
                <>
                  <span aria-hidden="true" className="w-3.5 shrink-0" />
                  <FileBadge entry={n} />
                </>
              )}
              <span className="min-w-0 flex-1 truncate">{n.name}</span>
              {mark && (
                <span
                  className={cn('shrink-0 font-mono text-sm font-semibold', mark === 'A' ? 'text-success' : mark === 'D' ? 'text-destructive' : 'text-warning')}
                  title={t(STATUS_LOOK[change!].label)}
                  aria-label={t(STATUS_LOOK[change!].label)}
                >
                  {mark}
                </span>
              )}
              {on && <Check aria-hidden="true" className="size-3.5 shrink-0 text-primary" />}
            </button>
            {n.kind === 'dir' && expanded && <Tree {...props} path={n.path} depth={depth + 1} />}
          </li>
        )
      })}
    </ul>
  )
}
function FileBody({ project, branch, head, baseCommit, baseBranchName, path, tick, status, statusLoading, onOpenCommit }: {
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
}) {
  const { t } = useI18n()
  const q = useHostQuery(() => host.file(project, branch, path), [project, branch, path, tick])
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
  const segments = path.split('/').filter(Boolean)
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-3.5 py-2.5 font-sans text-sm">
        <Breadcrumb className="min-w-0 max-w-full">
          <BreadcrumbList className="min-w-0 flex-wrap gap-1 text-sm">
            <BreadcrumbItem>
              <BreadcrumbPage className="font-mono text-sm text-muted-foreground">/</BreadcrumbPage>
            </BreadcrumbItem>
            {segments.map((part, i) => {
              const full = '/' + segments.slice(0, i + 1).join('/')
              const last = i === segments.length - 1
              return (
                <Fragment key={full}>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem className="min-w-0">
                    {last ? <BreadcrumbPage className="max-w-48 truncate font-mono text-sm font-medium text-foreground">{part}</BreadcrumbPage> : <span className="font-mono text-sm text-muted-foreground">{part}</span>}
                  </BreadcrumbItem>
                </Fragment>
              )
            })}
          </BreadcrumbList>
        </Breadcrumb>
        <StatusBadge status={status} loading={statusLoading} />
        <div className="ml-auto flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
          {head && (
            <span className="inline-flex items-center gap-1">
              {t('Head')}
              <button type="button" disabled={!onOpenCommit} onClick={() => onOpenCommit?.(branch, head)} className="rounded font-mono text-sm text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:text-muted-foreground disabled:no-underline" title={head}>
                {shortId(head)}
              </button>
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            {t('Last change')}
            {rev.commitId ? (
              <button type="button" disabled={!onOpenCommit} onClick={() => onOpenCommit?.(branch, rev.commitId!)} className="rounded font-mono text-sm text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:text-muted-foreground disabled:no-underline" title={rev.commitId}>
                {shortId(rev.commitId)}
              </button>
            ) : <span className="font-sans text-muted-foreground">{rev.failed ? t('Unknown') : '—'}</span>}
          </span>
          {data && <span className="tabular-nums">{data.text !== null ? `${data.text.split('\n').length - (data.text.endsWith('\n') ? 1 : 0)} lines · ` : ''}{bytes(data.size)}</span>}
          <div role="group" aria-label={t('File view')} className="inline-flex items-center gap-1 rounded-full bg-muted p-1">
            <Button type="button" size="sm" variant="ghost" aria-pressed={effView === 'content'} onClick={() => setView('content')} className={cn('px-2.5', effView === 'content' ? 'bg-card text-foreground shadow-xs hover:bg-card' : 'text-muted-foreground hover:text-foreground')}>
              <FileCode data-icon="inline-start" />{t('Content')}
            </Button>
            <Button type="button" size="sm" variant="ghost" aria-pressed={effView === 'diff'} disabled={nonText} onClick={() => setView('diff')} className={cn('px-2.5', effView === 'diff' ? 'bg-card text-foreground shadow-xs hover:bg-card' : 'text-muted-foreground hover:text-foreground')}>
              <GitCompareArrows data-icon="inline-start" />{t('Diff')}
            </Button>
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        {effView === 'diff' ? (
          <div className="h-full overflow-y-auto p-3">
            <FileDiffSection project={project} branch={branch} path={path} head={head} left={diffLeft} leftBranch={baseCommit ? baseBranchName : (rev.comparedToBranch ?? branch)} compact />
          </div>
        ) : !data ? (
          q.error ? <LoadError error={q.error} what={path} onRetry={q.reload} className="m-4" /> : <Loading label={t('Reading the file')} />
        ) : data.text !== null ? (
          <div key={path} className="h-full min-h-0"><CodeView path={path} text={data.text} /></div>
        ) : (
          <Empty icon={FileQuestion} title={data.binary ? t('A binary file') : t('Too large to show')} className="m-0 flex-1 justify-center rounded-none bg-transparent ring-0">
            {data.binary ? t('{size}; only text files open here.', { size: bytes(data.size) }) : t('{size}; files over 1 MiB open only their size.', { size: bytes(data.size) })}
          </Empty>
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
export function FilesTab({ project, branches, tick = 0, initialBranch, branch: controlledBranch, onBranchChange, baseCommit, onOpenCommit }: FilesTabProps) {
  const { t } = useI18n()
  const [ownRef, setOwnRef] = useState(() => (initialBranch ? initialBranch : 'main'))
  const ref = controlledBranch ?? ownRef
  const setBranch = (next: string) => { setOwnRef(next); onBranchChange?.(next) }
  const [dirs, setDirs] = useState<Map<string, Dir>>(new Map())
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [tabs, setTabs] = useState<string[]>([])
  const [active, setActive] = useState<string | undefined>()
  const [backStack, setBackStack] = useState<string[]>([])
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
  const openTabRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const load = useCallback((path: string, keep = false) => {
    if (!keep) setDirs((all) => new Map(all).set(path, 'loading'))
    host.list(project, ref, path).then(
      (entries) => setDirs((all) => new Map(all).set(path, entries)),
      (e: unknown) => setDirs((all) => new Map(all).set(path, e instanceof Error ? e : new Error(String(e)))),
    )
  }, [project, ref])
  useEffect(() => {
    setDirs(new Map())
    setActive(undefined)
    setTabs([])
    setBackStack([])
    for (const path of ['/', ...openRef.current]) load(path)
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
    if (active && active !== entry.path) setBackStack((stack) => [...stack, active].slice(-50))
    setTabs((all) => (all.includes(entry.path) ? all : [...all, entry.path]))
    setActive(entry.path)
  }
  const closeFile = (path: string) => {
    const next = tabs.filter((p) => p !== path)
    setTabs(next)
    if (active === path) setActive(next[next.length - 1])
  }
  const goBack = () => {
    const prev = backStack[backStack.length - 1]
    if (prev) {
      setBackStack((stack) => stack.slice(0, -1))
      setTabs((all) => (all.includes(prev) ? all : [...all, prev]))
      setActive(prev)
    } else if (active) closeFile(active)
  }
  const openFolderFromBreadcrumb = (folderPath: string) => {
    const parts = folderPath.split('/').filter(Boolean)
    let acc = ''
    const nextOpen = new Set(open)
    for (const part of parts) {
      acc += `/${part}`
      nextOpen.add(acc)
      if (!(dirs.get(acc) instanceof Array)) load(acc)
    }
    setOpen(nextOpen)
    setFilter('all')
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
    <ul role="tree" aria-label={label} className="flex flex-col gap-0.5 py-1">
      {list.map((n) => {
        const on = n.path === active
        const st = statusFor?.(n.path)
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
              className={cn('flex h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left font-sans text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', on ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/70')}
            >
              <FileBadge entry={n} />
              <span className="min-w-0 flex-1 truncate font-mono text-sm">{n.path}</span>
              {st && st !== 'clean' && st !== 'unknown' && <span className="shrink-0 font-sans text-sm text-muted-foreground">{t(STATUS_LOOK[st].label)}</span>}
              {on && <Check aria-hidden="true" className="size-3.5 shrink-0 text-primary" />}
            </button>
          </li>
        )
      })}
    </ul>
  )
  const others = branches.filter((b) => b.name !== 'main')
  const branchMissing = !branches.some((b) => b.name === ref)
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      <Card size="sm" className="shrink-0 py-0">
        <CardContent className="flex min-w-0 flex-wrap items-center gap-2.5 p-2.5 font-sans text-sm">
        <Button type="button" variant="outline" size="sm" disabled={!active && backStack.length === 0} onClick={goBack} aria-label={t('Back to previous file')}>
          <ArrowLeft data-icon="inline-start" />{t('Back')}
        </Button>
        <Breadcrumb className="min-w-0 flex-1">
          <BreadcrumbList className="min-w-0 flex-wrap gap-1 text-sm">
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <button type="button" onClick={() => { setFilter('all'); setQuery(''); focusAt(activeNodes[0]?.path ?? '') }} className="rounded px-1 font-mono text-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                  {t('Root')}
                </button>
              </BreadcrumbLink>
            </BreadcrumbItem>
            {active && active.split('/').filter(Boolean).map((part, i, all) => {
              const folderPath = '/' + active.split('/').filter(Boolean).slice(0, i + 1).join('/')
              const isLast = i === all.length - 1
              return (
                <Fragment key={folderPath}>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem className="min-w-0">
                    {isLast ? (
                      <BreadcrumbPage className="max-w-40 truncate font-mono text-sm">{part}</BreadcrumbPage>
                    ) : (
                      <BreadcrumbLink asChild>
                        <button type="button" onClick={() => openFolderFromBreadcrumb(folderPath)} className="max-w-32 truncate rounded font-mono text-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          {part}
                        </button>
                      </BreadcrumbLink>
                    )}
                  </BreadcrumbItem>
                </Fragment>
              )
            })}
          </BreadcrumbList>
        </Breadcrumb>
        <span className="text-muted-foreground">
          {t('Branch status')}: {!compared ? '—' : statusLoading ? t('reading…') : statusError ? <span title={statusError.message}>{t('Unknown')}</span> : t('{n} changed', { n: changedFiles.length })}
        </span>
        <Button type="button" variant="ghost" size="sm" aria-label={t('Refresh files and status')} onClick={() => { for (const path of ['/', ...openRef.current]) load(path, true); setLocalTick((n) => n + 1) }}>
          <RotateCw data-icon="inline-start" />{t('Refresh')}
        </Button>
        </CardContent>
      </Card>
      <div className="hist-frame grid h-0 min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] overflow-hidden rounded-2xl sm:grid-cols-[13rem_minmax(0,1fr)] sm:grid-rows-[minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside aria-label={t('Files')} className="hist-side flex min-h-0 flex-col border-b sm:border-r sm:border-b-0">
          <div className="flex flex-col gap-2 border-b p-2.5">
            <div className="flex min-w-0 items-center justify-between gap-2 text-sm text-foreground">
              <span className="font-medium">{t('Branch')}</span>
              {branch?.head && <code className="font-mono text-sm text-muted-foreground" title={branch.head}>{shortId(branch.head)}</code>}
            </div>
            <Select value={ref} onValueChange={setBranch}>
              <SelectTrigger aria-label={t('Branch')} title={branch?.head ?? undefined} className="w-full font-mono text-sm">
                <SelectValue>{ref}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>{t('Published')}</SelectLabel>
                  <SelectItem value="main">
                    <span className="font-medium">{t('main')}</span>
                    <span className="font-mono text-sm text-muted-foreground">{shortId(branches.find((b) => b.name === 'main')?.head)}</span>
                  </SelectItem>
                  {branchMissing && <SelectItem value={ref}>{ref}</SelectItem>}
                </SelectGroup>
                {others.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>{t('Branches')}</SelectLabel>
                    {others.map((b) => (
                      <SelectItem key={b.name} value={b.name}>
                        <span className={cn('font-medium', b.state === 'merged' && 'text-muted-foreground')}>{b.name}</span>
                        <span className="font-mono text-sm text-muted-foreground">
                          {shortId(b.head)} · {b.state === 'open' ? (b.commits == null ? '—' : `+${b.commits}`) : t(b.state)}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
              </SelectContent>
            </Select>
            <SearchField label={t('Find in opened folders')} value={query} onChange={setQuery} size="sm" />
            <Select value={filter} onValueChange={(value) => setFilter(value as FileFilter)}>
              <SelectTrigger size="sm" aria-label={t('Filter files')} className="w-full text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">{t('All files and folders')}</SelectItem>
                  <SelectItem value="changed">{t('Changed files only')}</SelectItem>
                  <SelectItem value="folders">{t('Folders only')}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
            {q ? (
              matches.length === 0 ? <p className="px-3 py-3 font-sans text-sm text-muted-foreground">{t('No file in the opened folders matches.')}</p> : renderFlatList(matches, t('Matching files'))
            ) : filter === 'changed' ? (
              statusError ? (
                <div className="p-2 font-sans text-sm text-muted-foreground">
                  <p className="mb-2">{t('File change status is unknown: {reason}', { reason: statusError.message })}</p>
                  <StatusBadge status="unknown" />
                </div>
              ) : changedEntries.length === 0 ? (
                <p className="px-3 py-3 font-sans text-sm text-muted-foreground">{t('No changed files against the base Commit.')}</p>
              ) : renderFlatList(changedEntries, t('Changed files'), (p) => changedFiles.find((c) => c.path === p)?.kind ?? null)
            ) : (
              <Tree path="/" depth={0} dirs={dirs} open={open} selected={active} onlyDirs={onlyDirs} focusPath={effectiveFocus} statuses={statuses} buttonRefs={buttonRefs} onFocusPath={setFocusPath} onToggle={toggleDir} onOpenFile={openFile} onNodeKeyDown={onNodeKeyDown} onRetryDir={(path) => load(path)} />
            )}
          </div>
        </aside>
        <section className="flex min-h-0 min-w-0 flex-col">
          {tabs.length > 0 && (
            <div role="tablist" aria-label={t('Open files')} className="relative flex h-10 shrink-0 items-center gap-1 overflow-x-auto border-b bg-muted/25 px-2">
              {tabs.map((p) => {
                const name = p.split('/').pop() ?? p
                const on = p === active
                return (
                  <div
                    key={p}
                    role="presentation"
                    className={cn('group flex h-8 shrink-0 items-center gap-1 rounded-lg pr-1.5 pl-2.5 text-sm transition-colors duration-150', on ? 'bg-card text-foreground ring-1 ring-foreground/10' : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground')}
                  >
                    <button
                      ref={(el) => { if (el) openTabRefs.current.set(p, el); else openTabRefs.current.delete(p) }}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      tabIndex={on ? 0 : -1}
                      title={p}
                      onClick={() => setActive(p)}
                      onKeyDown={(e) => {
                        const idx = tabs.indexOf(p)
                        const move = (next: string | undefined) => {
                          if (!next) return
                          e.preventDefault()
                          setActive(next)
                          requestAnimationFrame(() => openTabRefs.current.get(next)?.focus())
                        }
                        if (e.key === 'ArrowRight') move(tabs[(idx + 1) % tabs.length])
                        else if (e.key === 'ArrowLeft') move(tabs[(idx - 1 + tabs.length) % tabs.length])
                        else if (e.key === 'Home') move(tabs[0])
                        else if (e.key === 'End') move(tabs[tabs.length - 1])
                      }}
                      className="flex items-center gap-1.5 rounded font-mono text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <FileBadge entry={{ name, kind: 'file' }} />
                      {name}
                    </button>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={t('Close {path}', { path: p })} onClick={() => closeFile(p)} className={cn('size-6 text-muted-foreground hover:text-foreground', !on && 'opacity-60 group-hover:opacity-100')}>
                      <X className="size-3" />
                    </Button>
                  </div>
                )
              })}
            </div>
          )}
          {active ? (
            <FileBody project={project} branch={ref} head={headPin} baseCommit={baseCommit} baseBranchName={baseBranchName} path={active} tick={tick + localTick} status={statusOfPath(active)} statusLoading={statusLoading} onOpenCommit={onOpenCommit} />
          ) : (
            <Empty icon={FileText} title={t('Open a file from the tree')} className="m-0 flex-1 justify-center rounded-none bg-transparent ring-0">
              {t('Select a file to read its content, modification state, Commit link, or Diff.')}
            </Empty>
          )}
        </section>
      </div>
    </div>
  )
}
