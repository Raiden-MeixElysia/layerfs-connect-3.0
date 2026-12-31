import './history.css'

import { t, useI18n } from '@/i18n'
import {
  FileMinus,
  FilePen,
  FilePlus,
  FileSymlink,
  GitBranch,
  GitCommitHorizontal,
  GitCommitVertical,
  GitMerge,
  Layers,
  Maximize2,
  Terminal,
  type LucideIcon,
} from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import type { SessionOperationDetail, VersionLink } from '@shared/connect-data'

import { AgentDot, laneColor } from '@/components/projects/history/branch-tree'
import type { HistoryItem } from '@/components/projects/history/lineage-graph'
import { HashChip } from '@/components/projects/history/parts'
import { LoadError } from '@/components/projects/states'
import { AttributionBadge } from '@/components/shared/attribution-badge'
import { linkAttribution, shortRef } from '@/components/shared/attribution-utils'
import { CommitDiffSection } from '@/components/shared/commit-diff-view'
import { OutcomeBadge } from '@/components/shared/outcome-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import type { FileChange, ForkTree } from '@/data/forks'
import { ago, shortId, when } from '@/data/format'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { cn } from '@/lib/utils'

const CHANGE: Record<string, { icon: LucideIcon; tone: string; label: string }> = {
  added: { icon: FilePlus, tone: 'border-success/30 text-success', label: 'Added' },
  deleted: { icon: FileMinus, tone: 'border-destructive/30 text-destructive', label: 'Deleted' },
  removed: { icon: FileMinus, tone: 'border-destructive/30 text-destructive', label: 'Removed' },
  modified: { icon: FilePen, tone: 'border-warning/35 text-warning', label: 'Modified' },
  changed: { icon: FilePen, tone: 'border-warning/35 text-warning', label: 'Modified' },
  renamed: { icon: FileSymlink, tone: 'border-primary/30 text-primary', label: 'Renamed' },
}
const changeOf = (kind: string) =>
  CHANGE[kind.toLowerCase()] ?? { icon: FilePen, tone: 'text-muted-foreground', label: kind }

const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null)

function PathName({ path }: { path: string }) {
  const at = path.lastIndexOf('/')
  return (
    <span className="min-w-0 flex-1 truncate font-mono text-xs" title={path}>
      {at >= 0 && <span className="text-muted-foreground">{path.slice(0, at + 1)}</span>}
      {path.slice(at + 1)}
    </span>
  )
}

function Changes({ changes }: { changes: FileChange[] }) {
  useI18n()
  if (changes.length === 0)
    return (
      <p className="rounded-lg border border-dashed px-3 py-2.5 font-sans text-xs text-muted-foreground">
        {t('The summary read listed no paths; the saved diff below reads changed files from LayerFS.')}
      </p>
    )
  return (
    <Section title={t(changes.length === 1 ? '{count} path in summary' : '{count} paths in summary', { count: changes.length })}>
      <ul className="overflow-hidden rounded-xl border bg-card">
        {changes.map((ch) => {
          const c = changeOf(ch.kind)
          return (
            <li key={`${ch.kind}:${ch.path}`} className="flex items-center gap-2 border-t px-2.5 py-1.5 first:border-t-0 hover:bg-muted/40">
              <Badge variant="outline" className={cn('shrink-0 font-normal', c.tone)}>
                <c.icon aria-hidden="true" />
                {t(c.label)}
              </Badge>
              <PathName path={ch.path} />
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  useI18n()
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h4 className="text-xs font-medium text-foreground">{title}</h4>
        {aside && <span className="ml-auto">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

function BranchLink({ name, depth, quiet, children, onFocus }: { name: string; depth: number; quiet?: boolean; children?: ReactNode; onFocus: (name: string) => void }) {
  useI18n()
  return (
    <button
      type="button"
      onClick={() => onFocus(name)}
      title={t('Open {value1}', { value1: name })}
      className={cn(
        'lane-chip inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 font-mono text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
        quiet && 'opacity-70',
      )}
      style={{ '--lane': laneColor(depth) } as CSSProperties}
    >
      <span className="truncate">{name}</span>
      {children}
    </button>
  )
}

function operationOutcome(detail: SessionOperationDetail | null, fallback?: string | null): string {
  const status = detail?.status ?? fallback ?? ''
  const code = detail?.error?.code ?? null
  if (status === 'succeeded') return 'success'
  if (status === 'unknown') return 'unknown'
  if (status === 'running') return 'running'
  if (status === 'failed' && code && ['Denied', 'Forbidden', 'PermissionDenied'].includes(code)) return 'refused'
  return status || 'unknown'
}

interface CommitDetailProps {
  tree: ForkTree
  project: string
  item?: HistoryItem
  onFocus: (name: string, item?: HistoryItem) => void
  onOpenSession?: (sessionId: string) => void
}

export function CommitDetail({ tree, project, item, onFocus, onOpenSession }: CommitDetailProps) {
  useI18n()
  const commit = item?.kind === 'commit' ? tree.commits.get(item.id) : undefined
  const layer = item?.kind === 'layer' ? tree.layers.find((l) => l.id === item.id) : undefined
  if (!commit && !layer)
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-12 text-center font-sans">
        <GitCommitHorizontal aria-hidden="true" className="size-6 text-muted-foreground" />
        <p className="text-xs text-muted-foreground">{t('Select a commit to view details')}</p>
      </div>
    )
  return <CommitFacts key={item!.id} tree={tree} project={project} commit={commit} layer={layer} onFocus={onFocus} onOpenSession={onOpenSession} />
}

function CommitFacts({ tree, project, commit, layer, onFocus, onOpenSession }: {
  tree: ForkTree
  project: string
  commit: ReturnType<ForkTree['commits']['get']>
  layer: ForkTree['layers'][number] | undefined
  onFocus: (name: string, item?: HistoryItem) => void
  onOpenSession?: (sessionId: string) => void
}) {
  useI18n()
  const [sheetOpen, setSheetOpen] = useState(false)
  const id = commit?.id ?? layer?.id ?? ''
  const at = commit?.at ?? layer?.at ?? 0
  const branchName = commit ? commit.branch : 'main'
  const branch = tree.branches.get(branchName) ?? tree.branches.get('main')
  const forks = [...tree.branches.values()].filter((b) => b.forkedFrom?.id === id)
  const isHead = commit ? branch?.commits[0]?.id === commit.id : layer?.id === tree.layers[0]?.id
  const isMerge = !!commit?.merged || commit?.kind === 'merge'
  const from = layer?.from ? tree.branches.get(layer.from) : undefined
  const fullHex = /^[0-9a-f]{40,66}$/i.test(id)
  const canLookup = fullHex && project.includes('/')

  const linksQ = useHostQuery(
    async () => {
      if (!canLookup) return null
      const result = await host.versionLinks(project, id)
      const producers: VersionLink[] = result.producers ?? []
      const first = producers[0] ?? null
      let detail: SessionOperationDetail | null = null
      let detailError: string | null = null
      if (first) {
        try {
          detail = await host.operationDetail(first.session_id, first.operation_id)
        } catch (err) {
          detailError = err instanceof Error ? err.message : String(err)
        }
      }
      return { producers, references: result.references ?? [], detail, detailError }
    },
    [project, id, canLookup],
    canLookup ? `version-links:${project}:${id}` : undefined,
  )

  const firstLink = linksQ.data?.producers[0] ?? null
  const detail = linksQ.data?.detail ?? null
  const sessionId = detail?.session_id ?? firstLink?.session_id ?? null
  const sessionTitle = firstLink?.title ?? null
  const toolCallId = detail?.tool_call_id ?? firstLink?.tool_call_id ?? null
  const attribution = firstLink
    ? linkAttribution(firstLink, id, toolCallId)
    : {
        ...linkAttribution({ session_id: '', tool_call_id: null, commit_id: id }, id),
        evidence: [
          ...linkAttribution({ session_id: '', tool_call_id: null, commit_id: id }, id).evidence,
          linksQ.error
            ? `Version link read failed: ${linksQ.error.message}`
            : canLookup
              ? 'No producing Session operation was found in the local journal catalog for this saved version'
              : 'Full saved-version id or <store>/<project> key is required to look up Session links',
        ],
      }

  const workspaceValue =
    str(detail?.mount_facts?.workspace) ?? str(detail?.mount_facts?.ws) ?? str(detail?.arguments?.ws)
  const author = commit?.by ?? detail?.agent_id ?? firstLink?.agent_id ?? null
  const parentId = commit?.parent ?? null
  const mergedParentId = commit?.merged ?? null
  const refTarget = (targetId: string) => {
    const targetCommit = tree.commits.get(targetId)
    const targetIsLayer = !targetCommit && tree.layers.some((l) => l.id === targetId)
    return { branch: targetCommit?.branch ?? 'main', item: { kind: targetIsLayer ? ('layer' as const) : ('commit' as const), id: targetId } }
  }
  const jumpTo = (targetId: string) => {
    const target = refTarget(targetId)
    onFocus(target.branch, target.item)
    setSheetOpen(false)
  }

  const diff = fullHex ? (
    <CommitDiffSection project={project} branch={branchName} commitId={id} compact />
  ) : (
    <Alert role="status" className="rounded-xl font-sans">
      <AlertTitle className="text-xs font-medium">{t('Diff unavailable for this id')}</AlertTitle>
      <AlertDescription className="font-sans text-xs text-muted-foreground">
        {t('LayerFS commit.diff requires a full saved-version hex id.')}
      </AlertDescription>
    </Alert>
  )

  const detailsBody = (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2 font-sans text-xs">
        <dt className="text-muted-foreground">{t('Commit id')}</dt>
        <dd className="font-mono text-[11px] break-all text-foreground">{id}</dd>
        <dt className="text-muted-foreground">{t('Branch')}</dt>
        <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
          {branch && <BranchLink name={branch.name} depth={branch.depth} onFocus={(name) => { onFocus(name); setSheetOpen(false) }} />}
          {layer?.from && from && <span className="text-[11px] text-muted-foreground">{t('from')} <span className="font-mono">{from.name}</span></span>}
          {!layer?.from && layer && tree.layers[tree.layers.length - 1]?.id === layer.id && <span className="text-muted-foreground">({t('Init')})</span>}
        </dd>
        <dt className="text-muted-foreground">{t('Author')}</dt>
        <dd className="flex min-w-0 flex-wrap items-center gap-1.5 text-foreground">
          {commit?.by && <AgentDot tree={tree} agent={commit.by} />}
          <span className="break-all">{author ?? t('Not recorded')}</span>
        </dd>
        <dt className="text-muted-foreground">{t('Time')}</dt>
        <dd className="text-foreground tabular-nums" title={at > 0 ? when(at) : undefined}>
          {at > 0 ? <>{when(at)} <span className="text-muted-foreground">({ago(at)})</span></> : t('Time not recorded')}
        </dd>
        <dt className="text-muted-foreground">{t('Parent Commit')}</dt>
        <dd className="min-w-0">
          {parentId ? (
            <button
              type="button"
              onClick={() => jumpTo(parentId)}
              title={parentId}
              className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded font-mono text-xs text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{shortId(parentId)}</span>
              {tree.commits.get(parentId)?.message && <span className="max-w-40 truncate font-sans text-muted-foreground">{tree.commits.get(parentId)!.message}</span>}
            </button>
          ) : (
            <span className="text-muted-foreground">{t('None (root)')}</span>
          )}
        </dd>
        {mergedParentId && (
          <>
            <dt className="text-muted-foreground">{t('Merged parent')}</dt>
            <dd>
              <button type="button" onClick={() => jumpTo(mergedParentId)} title={mergedParentId} className="rounded font-mono text-xs text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                {shortId(mergedParentId)}
              </button>
            </dd>
          </>
        )}
        <dt className="text-muted-foreground">{t('Created by')}</dt>
        <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
          <Terminal aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
          <code className="font-mono text-[11px] break-all text-foreground">{detail?.method ?? firstLink?.method ?? (layer ? 'branch.publish / layer' : commit?.kind ?? 'commit')}</code>
        </dd>
        <dt className="text-muted-foreground">{t('Agent Session')}</dt>
        <dd className="min-w-0">
          {sessionId ? (
            <div className="flex min-w-0 flex-col items-start gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!onOpenSession}
                onClick={() => { setSheetOpen(false); onOpenSession?.(sessionId) }}
                className="h-7 max-w-full justify-start px-1.5 text-xs text-primary"
                title={sessionId}
              >
                <span className="max-w-44 truncate">{sessionTitle || shortRef(sessionId, 12)}</span>
              </Button>
              <code className="font-mono text-[10.5px] break-all text-muted-foreground">{sessionId}</code>
            </div>
          ) : (
            <span className="text-muted-foreground">{t('No Session recorded for this version')}</span>
          )}
        </dd>
        <dt className="text-muted-foreground">{t('Turn')}</dt>
        <dd className="font-mono text-[11px] break-all text-foreground" title={detail?.entry_id ?? undefined}>
          {detail?.entry_id ? shortRef(detail.entry_id, 20) : '—'}
        </dd>
        <dt className="text-muted-foreground">{t('Tool call')}</dt>
        <dd className="font-mono text-[11px] break-all text-foreground" title={toolCallId ?? undefined}>
          {toolCallId ? shortRef(toolCallId, 20) : <span className="font-sans text-muted-foreground">{t('None (not a tool invocation)')}</span>}
        </dd>
        <dt className="text-muted-foreground">{t('Workspace')}</dt>
        <dd className="min-w-0 text-foreground">
          {workspaceValue ? <code className="font-mono text-[11px] break-all">{workspaceValue}</code> : <span className="text-muted-foreground">{t('Not recorded')}</span>}
        </dd>
        <dt className="text-muted-foreground">{t('Outcome')}</dt>
        <dd className="flex min-w-0 flex-wrap items-center gap-2">
          <OutcomeBadge outcome={operationOutcome(detail, firstLink?.status)} />
          {detail?.outcome && <span className="font-sans text-[11px] text-muted-foreground" title={detail.outcome}>{detail.outcome}</span>}
        </dd>
      </dl>

      {linksQ.error && (
        <LoadError error={linksQ.error} what={t('Session attribution')} onRetry={linksQ.reload} title={t('Could not read Session attribution')} hideRetry={false} className="px-3 py-2.5" />
      )}
      {linksQ.data?.detailError && (
        <Alert role="status" className="rounded-xl px-3 py-2 font-sans">
          <AlertTitle className="text-xs font-medium">{t('Operation detail could not be read')}</AlertTitle>
          <AlertDescription className="font-sans text-xs break-words text-muted-foreground">{linksQ.data.detailError}</AlertDescription>
        </Alert>
      )}
      {detail?.error?.message && (
        <Alert variant="destructive" className="rounded-xl px-3 py-2.5 font-sans">
          <AlertTitle className="text-xs font-medium">{detail.error.code ?? t('Operation error')}</AlertTitle>
          <AlertDescription className="font-sans text-xs break-words">{detail.error.message}</AlertDescription>
        </Alert>
      )}
      {detail?.unresolved && (
        <Alert role="status" className="rounded-xl border-warning/30 px-3 py-2.5 font-sans">
          <AlertTitle className="text-xs font-medium">{t('Unresolved operation detail')}</AlertTitle>
          <AlertDescription className="font-sans text-xs text-muted-foreground">{detail.unresolved}</AlertDescription>
        </Alert>
      )}

      <Section
        title={t('Attribution & trust')}
        aside={<AttributionBadge type={attribution.type} source={attribution.source} provenance={linksQ.data && linksQ.data.producers.length > 0 ? 'session' : 'record'} />}
      >
        <div className="flex flex-col gap-2 rounded-xl border bg-muted/20 p-2.5">
          <div className="flex flex-wrap items-center gap-2 font-sans text-[11px] text-muted-foreground">
            <span>{t('Source')}: <span className="text-foreground">{attribution.source}</span></span>
            {linksQ.data && linksQ.data.producers.length > 1 && <span>· {t('{n} producing operations', { n: linksQ.data.producers.length })}</span>}
          </div>
          <ul className="flex list-disc flex-col gap-1 pl-4 font-sans text-[11px] leading-relaxed text-muted-foreground">
            {attribution.evidence.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </div>
      </Section>

      <Changes changes={commit?.changes ?? layer?.changes ?? []} />

      {forks.length > 0 && (
        <Section title={t('Forked here')} aside={<span className="text-[11px] text-muted-foreground tabular-nums">{forks.length}</span>}>
          <div className="flex flex-wrap gap-1.5">
            {forks.map((b) => (
              <BranchLink key={b.name} name={b.name} depth={b.depth} quiet={b.state === 'merged'} onFocus={(name) => { onFocus(name); setSheetOpen(false) }}>
                <span className="font-sans font-normal text-muted-foreground">+{b.commits.length}</span>
              </BranchLink>
            ))}
          </div>
        </Section>
      )}

      {!sheetOpen && diff}
    </div>
  )

  const TypeIcon = layer ? Layers : isMerge ? GitMerge : GitCommitHorizontal
  const typeLabel = layer ? t('Layer on main') : isMerge ? t('Merge commit') : t('Commit')

  return (
    <div className="flex flex-col gap-4 p-4 font-sans">
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <HashChip id={id} on className="font-mono text-xs" />
          <Badge variant="outline" className="font-normal">
            {layer ? <GitCommitVertical aria-hidden="true" /> : <TypeIcon aria-hidden="true" />}
            {typeLabel}
          </Badge>
          {isHead && <Badge variant="outline" className="border-info/30 font-normal text-info"><GitBranch aria-hidden="true" />{t('Head')}</Badge>}
          {commit?.kind && !isMerge && <Badge variant="outline" className="font-normal text-muted-foreground">{commit.kind}</Badge>}
        </div>
        <h3 className="mt-2 text-sm leading-snug font-medium break-words text-foreground">{commit?.message || layer?.message || t('(no message)')}</h3>
        <Button type="button" variant="outline" size="sm" className="mt-2.5 rounded-lg" onClick={() => setSheetOpen(true)}>
          <Maximize2 data-icon="inline-start" />{t('Full details & diff')}
        </Button>
      </div>

      {detailsBody}

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="w-full max-w-none gap-0 overflow-y-auto sm:max-w-2xl" showCloseButton>
          <SheetHeader className="border-b pr-12">
            <SheetTitle className="line-clamp-2 font-sans text-base font-medium">{commit?.message || layer?.message || t('Commit details')}</SheetTitle>
            <SheetDescription className="font-mono text-xs break-all">{branchName} · {shortId(id)}</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-4 p-4 font-sans">
            <div className="flex flex-wrap gap-2 font-sans">
              <Badge variant="outline"><TypeIcon aria-hidden="true" />{typeLabel}</Badge>
              {isHead && <Badge variant="outline" className="text-info"><GitBranch aria-hidden="true" />{t('Head')}</Badge>}
              <OutcomeBadge outcome={operationOutcome(detail, firstLink?.status)} />
            </div>
            {detailsBody}
            <div className="mt-1 border-t pt-3">
              {fullHex ? <CommitDiffSection project={project} branch={branchName} commitId={id} /> : diff}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
