import { useCallback, useEffect, useRef, useState } from 'react'
import { FileMinus, FilePen, FilePlus, RotateCw } from 'lucide-react'

import type { CommitDiffFile, CommitDiffPage } from '@shared/connect-data'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Empty, LoadError, Loading } from '@/components/projects/states'
import { host } from '@/host/client'
import { shortId } from '@/data/format'
import { useI18n } from '@/i18n'

const kindLook = (kind: string) => {
  const k = kind.toLowerCase()
  if (k === 'added' || k === 'a') return { icon: FilePlus, label: 'Added', cls: 'border-success/30 bg-success/[0.06] text-success', sign: '+' }
  if (k === 'removed' || k === 'deleted' || k === 'd') return { icon: FileMinus, label: 'Removed', cls: 'border-destructive/30 bg-destructive/[0.06] text-destructive', sign: '−' }
  return { icon: FilePen, label: 'Modified', cls: 'border-warning/35 bg-warning/[0.07] text-warning', sign: '~' }
}

function DiffFileCard({ file }: { file: CommitDiffFile }) {
  const { t } = useI18n()
  const look = kindLook(file.kind)
  const Icon = look.icon
  let oldLine = 1
  let newLine = 1
  let added = 0
  let removed = 0
  for (const line of file.lines) {
    if (line.op === '+') added++
    else if (line.op === '-') removed++
  }
  return (
    <Card size="sm" className="gap-0 overflow-hidden rounded-xl py-0">
      <div className="flex flex-wrap items-center gap-2 border-b bg-muted/30 px-3 py-2">
        <Badge variant="outline" className={look.cls}>
          <Icon aria-hidden="true" />
          {t(look.label)}
        </Badge>
        <code className="min-w-0 flex-1 truncate font-mono text-xs text-foreground" title={file.path}>{file.path}</code>
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
          {added > 0 && <span className="text-success">+{added} </span>}
          {removed > 0 && <span className="text-destructive">−{removed}</span>}
        </span>
      </div>
      {file.hunksOmitted ? (
        <Alert role="status" className="m-3 rounded-lg font-sans">
          <AlertTitle className="text-xs font-medium">{t('Diff text omitted by LayerFS')}</AlertTitle>
          <AlertDescription className="text-xs text-muted-foreground">
            {t('The file changed, but its diff text exceeded the LayerFS read budget. This is not shown as an empty diff.')}
          </AlertDescription>
        </Alert>
      ) : file.lines.length === 0 ? (
        <p className="px-3 py-2.5 font-sans text-xs text-muted-foreground">{t('No textual line changes reported.')}</p>
      ) : (
        <div className="max-h-[24rem] overflow-auto bg-code-background">
          <table className="w-max min-w-full border-collapse font-mono text-xs leading-5">
            <caption className="sr-only">{t('Diff for {path}', { path: file.path })}</caption>
            <thead className="sr-only">
              <tr><th scope="col">{t('Old line')}</th><th scope="col">{t('New line')}</th><th scope="col">{t('Change')}</th></tr>
            </thead>
            <tbody>
              {file.lines.map((line, index) => {
                const l = oldLine
                const r = newLine
                if (line.op !== '+') oldLine++
                if (line.op !== '-') newLine++
                return (
                  <tr
                    key={index}
                    className={line.op === '+' ? 'bg-diff-add/[0.13]' : line.op === '-' ? 'bg-diff-del/[0.11]' : undefined}
                  >
                    <td aria-hidden="true" className="w-11 select-none border-r border-border/40 px-2 text-right align-top tabular-nums text-code-line-number">{line.op === '+' ? '' : l}</td>
                    <td aria-hidden="true" className="w-11 select-none border-r border-border/40 px-2 text-right align-top tabular-nums text-code-line-number">{line.op === '-' ? '' : r}</td>
                    <td className="whitespace-pre px-2.5 text-foreground">
                      <span aria-hidden="true" className="mr-2 inline-block w-2 select-none font-semibold">{line.op}</span>
                      <span className="sr-only">{line.op === '+' ? t('Added line: ') : line.op === '-' ? t('Removed line: ') : ''}</span>
                      <code className="font-mono">{line.text || ' '}</code>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

export function CommitDiffSection({ project, branch, commitId, compact = false, pathFilter, from }: { project: string; branch: string; commitId: string | null | undefined; compact?: boolean; pathFilter?: string; from?: string | null }) {
  const { t } = useI18n()
  const [page, setPage] = useState<CommitDiffPage | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const gen = useRef(0)

  const load = useCallback((nextCursor?: string | null) => {
    if (!commitId) return
    const myGen = nextCursor ? gen.current : ++gen.current
    setLoading(true)
    setError(null)
    host.commitDiff(project, branch, commitId, nextCursor ?? undefined, from ?? undefined).then(
      (result) => {
        if (myGen !== gen.current) return
        setPage((prev) => nextCursor && prev
          ? { ...result, items: [...prev.items, ...result.items.filter((f) => !prev.items.some((p) => p.path === f.path))] }
          : result)
        setCursor(result.nextCursor)
      },
      (err: unknown) => {
        if (myGen !== gen.current) return
        setError(err instanceof Error ? err : new Error(String(err)))
      },
    ).finally(() => { if (myGen === gen.current) setLoading(false) })
  }, [project, branch, commitId, from])

  useEffect(() => {
    setPage(null)
    setCursor(null)
    setError(null)
    if (commitId) load(null)
    else gen.current++
  }, [commitId, load])

  if (!commitId) return null
  const visible = page ? (pathFilter ? page.items.filter((file) => file.path === pathFilter) : page.items) : []
  return (
    <section aria-label={t('Commit diff')} className="flex flex-col gap-2 font-sans">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-medium text-foreground">{t('Commit diff')}</h4>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          {page?.from && <span className="font-mono" title={page.from}>{t('vs')} {shortId(page.from)}</span>}
          <Button variant="ghost" size="sm" className="h-6 px-1.5 text-xs" disabled={loading} onClick={() => load(null)}>
            <RotateCw data-icon="inline-start" className={loading ? 'animate-spin motion-reduce:animate-none' : ''} />
            {t('Refresh')}
          </Button>
        </div>
      </div>
      {error && <LoadError error={error} what={t('the Commit diff')} onRetry={() => load(null)} />}
      {!page && loading && <Loading label={t('Reading Commit diff…')} />}
      {page && visible.length === 0 && !error && !loading && (
        <Empty icon={FilePen} title={t('No changed files')}>{t('LayerFS reported no file differences between this Commit and its parent.')}</Empty>
      )}
      {page && visible.length > 0 && (
        <div className={compact ? 'flex flex-col gap-2.5' : 'flex flex-col gap-3'}>
          {visible.map((file) => <DiffFileCard key={file.path} file={file} />)}
        </div>
      )}
      {cursor && (
        <Button variant="outline" size="sm" className="self-start rounded-lg" disabled={loading} onClick={() => load(cursor)}>
          {loading ? t('Loading…') : t('Load more diff')}
        </Button>
      )}
    </section>
  )
}
