import { useCallback, useEffect, useRef, useState } from 'react'
import { Edit, FileMinus, FilePlus } from '@/components/icons'

import type { CommitDiffFile, CommitDiffPage } from '@shared/connect-data'
import { Button } from '@/components/ui/button'
import { Empty, LoadError, Loading } from '@/components/projects/states'
import { host } from '@/host/client'
import { shortId } from '@/data/format'
import { useI18n } from '@/i18n'

const kindLook = (kind: string) => {
  const k = kind.toLowerCase()
  if (k === 'added' || k === 'a') return { icon: FilePlus, label: 'Added' }
  if (k === 'removed' || k === 'deleted' || k === 'd') return { icon: FileMinus, label: 'Removed' }
  return { icon: Edit, label: 'Modified' }
}

/** How many lines a file gained and lost. */
function Counts({ file }: { file: CommitDiffFile }) {
  const added = file.lines.filter((line) => line.op === '+').length
  const removed = file.lines.filter((line) => line.op === '-').length
  return (
    <span className="flex shrink-0 gap-2 font-mono text-sm tabular-nums">
      {added > 0 && <span className="text-diff-add">+{added}</span>}
      {removed > 0 && <span className="text-diff-del">−{removed}</span>}
    </span>
  )
}

function DiffFile({ file, named }: { file: CommitDiffFile; named: boolean }) {
  const { t } = useI18n()
  const look = kindLook(file.kind)
  let oldLine = 1
  let newLine = 1
  return (
    <article aria-label={file.path} className="flex min-w-0 flex-col gap-2">
      {named && (
        <h4 className="flex min-w-0 items-center gap-3 text-sm font-normal">
          <look.icon role="img" aria-label={t(look.label)} />
          <span className="min-w-0 truncate" title={file.path}>{file.path.replace(/^\//, '')}</span>
          <Counts file={file} />
        </h4>
      )}
      {file.hunksOmitted ? (
        <p role="status" className="text-sm text-muted-foreground">{t('The file changed, but its diff text exceeded the LayerFS read budget. This is not shown as an empty diff.')}</p>
      ) : file.lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('No textual line changes reported.')}</p>
      ) : (
        <div className="max-h-[24rem] overflow-auto">
          <table className="w-max min-w-full border-collapse font-mono text-sm leading-6">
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
                  <tr key={index} className={line.op === '+' ? 'bg-diff-add/[0.09]' : line.op === '-' ? 'bg-diff-del/[0.08]' : undefined}>
                    <td aria-hidden="true" className="w-10 px-2 text-right align-top tabular-nums select-none text-code-line-number">{line.op === '+' ? '' : l}</td>
                    <td aria-hidden="true" className="w-10 px-2 text-right align-top tabular-nums select-none text-code-line-number">{line.op === '-' ? '' : r}</td>
                    <td className="px-3 whitespace-pre text-foreground">
                      <span aria-hidden="true" className="mr-2 inline-block w-2 select-none">{line.op}</span>
                      <span className="sr-only">{line.op === '+' ? t('Added line: ') : line.op === '-' ? t('Removed line: ') : ''}</span>
                      <code>{line.text || ' '}</code>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </article>
  )
}

/** The files a Commit changed, against the Commit before it. */
export function CommitDiffSection({ project, branch, commitId, pathFilter, from }: { project: string; branch: string; commitId: string; pathFilter?: string; from?: string | null }) {
  const { t } = useI18n()
  const layerEndpoint = commitId.startsWith('32') || !!from?.startsWith('32')
  const [page, setPage] = useState<CommitDiffPage | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const gen = useRef(0)

  const load = useCallback((nextCursor?: string | null) => {
    if (layerEndpoint) return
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
  }, [project, branch, commitId, from, layerEndpoint])

  useEffect(() => {
    setPage(null)
    setCursor(null)
    setError(null)
    if (!layerEndpoint) load(null)
    else gen.current++
  }, [commitId, load, layerEndpoint])

  if (layerEndpoint || error?.message.includes('takes two saved Commits'))
    return <p role="status" className="text-sm text-muted-foreground">{t('LayerFS commit.diff compares two saved Commits and cannot use a Layer as either endpoint. Compare files from the Files tab instead.')}</p>
  const visible = page ? (pathFilter ? page.items.filter((file) => file.path === pathFilter) : page.items) : []
  return (
    <section aria-label={t('Commit diff')} className="flex min-w-0 flex-col gap-6">
      {error && <LoadError error={error} what={t('the Commit diff')} onRetry={() => load(null)} />}
      {!page && loading && <Loading label={t('Reading Commit diff…')} />}
      {page && visible.length === 0 && !error && !loading && <Empty icon={Edit} title={t('No changed files')} />}
      {visible.map((file) => <DiffFile key={file.path} file={file} named />)}
      {cursor && <Button variant="outline" size="sm" className="self-start" disabled={loading} onClick={() => load(cursor)}>{loading ? t('Loading…') : t('Load more diff')}</Button>}
    </section>
  )
}

/** One file against an earlier saved version of it. */
export function FileDiffSection({ project, branch, path, head, left, leftBranch }: {
  project: string
  branch: string
  path: string
  head?: string | null
  left?: string | null
  leftBranch: string
}) {
  const { t } = useI18n()
  const [files, setFiles] = useState<CommitDiffFile[]>([])
  const [pageNum, setPageNum] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const gen = useRef(0)

  const load = useCallback((nextPage: number, append: boolean) => {
    if (!left) return
    const myGen = append ? gen.current : ++gen.current
    setLoading(true)
    setError(null)
    host.fileQuery(project, { kind: 'compare', branch, path, pin: head || undefined, left: left || undefined, rightBranch: leftBranch, size: 200, page: nextPage }).then(
      (res) => {
        if (myGen !== gen.current) return
        const rawRows = Array.isArray(res?.rows) ? (res.rows as Record<string, unknown>[]) : []
        const lines = rawRows.map((r) => ({
          op: (r.op === '+' || r.op === '-' ? r.op : ' ') as '+' | '-' | ' ',
          text: String(r.text ?? ''),
        }))
        const resFile: CommitDiffFile = {
          path,
          kind: String(res?.change_kind || 'Modified'),
          hunksOmitted: !!res?.omission_reason,
          lines,
        }
        setFiles((prev) => {
          if (!append || prev.length === 0) return [resFile]
          return [{ ...resFile, hunksOmitted: prev[0].hunksOmitted || resFile.hunksOmitted, lines: [...prev[0].lines, ...resFile.lines] }]
        })
        setPageNum(nextPage)
        setHasMore(!!res?.has_more)
      },
      (err: unknown) => {
        if (myGen !== gen.current) return
        setError(err instanceof Error ? err : new Error(String(err)))
      },
    ).finally(() => { if (myGen === gen.current) setLoading(false) })
  }, [project, branch, path, head, left, leftBranch])

  useEffect(() => {
    setFiles([])
    setPageNum(1)
    setHasMore(false)
    setError(null)
    if (left) load(1, false)
    else gen.current++
  }, [load, left])

  if (!left) return <p role="status" className="text-sm text-muted-foreground">{t('No earlier saved version of this file to compare against.')}</p>
  return (
    <section aria-label={t('File diff')} className="flex min-w-0 flex-col gap-3">
      <p className="flex items-center gap-3 text-sm text-muted-foreground">
        {t('vs')} <code title={left}>{shortId(left)}</code>
        {files.map((file) => <Counts key={file.path} file={file} />)}
      </p>
      {error && <LoadError error={error} what={t('File diff')} onRetry={() => load(1, false)} />}
      {!error && loading && files.length === 0 && <Loading label={t('Reading…')} />}
      {!error && files.map((file) => <DiffFile key={file.path} file={file} named={false} />)}
      {hasMore && !error && <Button variant="outline" size="sm" className="self-start" disabled={loading} onClick={() => load(pageNum + 1, true)}>{loading ? t('Loading…') : t('Load more diff')}</Button>}
    </section>
  )
}
