// The lines of the Workspaces tab: one for each mount, and one for a Sandbox that does not say what
// is mounted in it. A line says more than its name only when something needs a look.
import type { WorkspaceInfo } from '@shared/host-api'

import { AlertTriangle, ArrowsRotate, HelpCircle, type IconType } from '@/components/icons'
import { errorCodeOf } from '@/components/projects/states'
import { refusalOf } from '@/components/refusal'
import { FactLink, Line, LineFacts, LineName } from '@/components/shared/lines'
import { type StatusTone, StatusWord } from '@/components/shared/status-word'
import { Button } from '@/components/ui/button'
import { shortId } from '@/data/format'
import { opWords, stateLook } from '@/data/states'
import { addressOf, handleOf, isUnsaved, isUnsettled, mountedAt, type Unsaved } from '@/data/workspaces'
import { isLayerId } from '@/host/saved-files'
import { Gone, type MountRow, type SandboxState } from '@/host/use-mounts'
import { localeTag, t, useI18n } from '@/i18n'

const COLUMNS = 'grid-cols-[minmax(0,1fr)_minmax(0,8rem)_12rem] @min-[52rem]/lines:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_12rem]'
/** The name and its words: a word that finds no room goes under the name, whole. */
const NAMED = 'flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 py-2'
/** A Sandbox in one of these has nothing to say of itself. */
const CALM = new Set(['running', 'ready'])

interface Word {
  tone: StatusTone
  icon: IconType
  text: string
  why?: string
  spin?: boolean
}
const Words = ({ of }: { of: readonly Word[] }) => of.map(({ text, why, ...word }) => <StatusWord key={text} title={why} {...word}>{text}</StatusWord>)

const reasonOf = (error: Error) => { const code = errorCodeOf(error); return code ? `${code}: ${error.message}` : error.message }
/** With the code LayerFS gave, when it gave one. */
const withCode = (words: string, error: Error) => { const code = errorCodeOf(error); return code ? `${words} · ${code}` : words }

export const nameOf = (ws: WorkspaceInfo) => ws.name || handleOf(ws)

/** Asks a Sandbox again. What was pressed says itself that it is being read, and stays where it is, with the focus. */
const Again = ({ reading, label, onClick }: { reading: boolean; label: string; onClick: () => void }) => (
  <Button type="button" variant="ghost" size="sm" aria-disabled={reading} className="aria-disabled:pointer-events-none aria-disabled:opacity-50" onClick={reading ? undefined : onClick}>{t(reading ? 'Reading…' : label)}</Button>
)

/** Every count in full, and which of them is not known; that one is zero goes without saying. */
function unsavedWords(unsaved: Unsaved | null): string {
  const state = isUnsaved(unsaved)
  if (!unsaved || state === null) return t('Unknown')
  if (!state) return t('None')
  const { inodes, entries, all } = unsaved
  const n = (count: bigint) => ({ n: count.toLocaleString(localeTag()) })
  if (all !== undefined) return t(all === 1n ? '1 change' : '{n} changes', n(all))
  return [
    inodes === null ? t('files written to: unknown') : inodes > 0n && t(inodes === 1n ? '1 file written to' : '{n} files written to', n(inodes)),
    entries === null ? t('names added, removed or moved: unknown') : entries > 0n && t(entries === 1n ? '1 name added, removed or moved' : '{n} names added, removed or moved', n(entries)),
  ].filter(Boolean).join(' · ')
}

interface MountLineProps {
  row: MountRow
  onEnd: (discard: boolean) => void
  onCheck: () => void
  /** The reader has seen why something was left behind of a mount that ended. */
  onDismiss: () => void
  onOpenCommit?: (branch: string | undefined, commitId: string) => void
}

export function MountLine({ row: { id, ws, in: { sandbox, reading, error }, dirty, unsaved, pendingMerge, unread, kept, unsure, unclean, may }, onEnd, onCheck, onDismiss, onOpenCommit }: MountLineProps) {
  useI18n()
  const version = mountedAt(ws)
  const unnamed = addressOf(ws) === null && t('This Host gives no reference for this mount: only the LayerFS CLI can ask for its changes and unmount it.')
  const look = stateLook('sandbox', sandbox.state)
  // A Sandbox that did not answer, or is in the middle of something, has a line of its own.
  const words: Word[] = unclean ? [{ tone: 'warning', icon: AlertTriangle, text: t('Unmounted, cleanup failed'), why: reasonOf(unclean) }] : [
    ...(CALM.has(sandbox.state) || error || isUnsettled(sandbox) ? [] : [{ tone: 'quiet' as const, icon: HelpCircle, text: t(look.label), why: opWords(sandbox.op) ?? undefined }]),
    ...(dirty ? [{ tone: 'warning' as const, icon: AlertTriangle, text: t('Unsaved changes') }] : dirty === null && unread ? [{ tone: 'quiet' as const, icon: HelpCircle, text: t('Changes unknown'), why: unnamed || reasonOf(unread) }] : []),
    ...(pendingMerge ? [{ tone: 'warning' as const, icon: AlertTriangle, text: t('Pending Merge') }] : []),
    ...(kept ? [{ tone: 'warning' as const, icon: unsure ? HelpCircle : AlertTriangle, text: unsure ? t('Unmount not confirmed') : withCode(t('Not unmounted'), kept), why: reasonOf(kept) }] : []),
  ]
  return (
    <Line
      id={`mount:${id}`}
      columns={COLUMNS}
      inset="col-span-3"
      details={
        <LineFacts
          facts={[
            { label: t('Mounted version'), value: version ? (onOpenCommit ? <FactLink mono title={version} onClick={() => onOpenCommit(isLayerId(version) ? 'main' : ws.branch, version)}>{shortId(version)}</FactLink> : <code title={version}>{shortId(version)}</code>) : t('Unknown') },
            { label: t('Branch'), value: ws.headMovedSinceMount && t('Newer versions were saved since') },
            { label: t('Not saved'), value: !unclean && (ws.readOnly ? t('Mounted read only') : unsavedWords(unsaved)) },
            { label: t('Pending Merge'), value: pendingMerge === null && t('Unknown') },
            { label: t('Path'), value: ws.path && <code>{ws.path}</code> },
            { label: t('Sandbox'), value: sandbox.name },
            { label: t('Machine'), value: sandbox.machine },
            { label: t('Mounted through'), value: ws.route ?? sandbox.route },
            { label: t('Last operation'), value: ws.activity || sandbox.op?.name },
            { label: t('Unmount'), value: kept ? reasonOf(kept) : unnamed },
            { label: t('Cleanup'), value: unclean && reasonOf(unclean) },
          ]}
        />
      }
    >
      <span className={NAMED}>
        <LineName title={handleOf(ws)}>{nameOf(ws)}</LineName>
        <Words of={words} />
      </span>
      <span className="truncate text-sm text-muted-foreground" title={ws.branch}>{ws.branch}</span>
      <span className="relative z-10 flex justify-end gap-1">
        {may.check && <Again reading={reading} label="Check again" onClick={onCheck} />}
        {may.dismiss && <Button type="button" variant="ghost" size="sm" onClick={onDismiss}>{t('Got it')}</Button>}
        {may.unmount && <Button type="button" variant="ghost" size="sm" className="reveal-action" onClick={() => onEnd(false)}>{t('Unmount')}</Button>}
        {may.discard && <Button type="button" variant="ghost" size="sm" className="reveal-action text-destructive hover:text-destructive" onClick={() => onEnd(true)}>{t('Discard')}</Button>}
      </span>
    </Line>
  )
}

/** It was not read, it was refused, or something may be mounted in it that it does not list. */
export const needsLine = ({ sandbox, mounts, error }: SandboxState) => mounts === null || !!error || isUnsettled(sandbox)

export function SandboxLine({ state: { key, sandbox, mounts, reading, error }, onCheck }: { state: SandboxState; onCheck: () => void }) {
  useI18n()
  const gone = error instanceof Gone
  const first = reading && !error && mounts === null
  const unsettled = [opWords(sandbox.op), t('Outcome unknown')].filter(Boolean).join(' · ')
  const word: Word = first ? { tone: 'quiet', icon: ArrowsRotate, text: t('Reading…'), spin: true }
    : gone ? { tone: 'quiet', icon: HelpCircle, text: t('Not there any more') }
      : error ? { tone: 'warning', icon: HelpCircle, text: withCode(t(mounts ? 'Not up to date' : 'Mounts unknown'), error), why: reasonOf(error) }
        : { tone: 'warning', icon: HelpCircle, text: unsettled }
  const { code, message } = error ? refusalOf(error) : { code: '', message: '' }
  return (
    <Line
      id={`sandbox:${key}`}
      columns={COLUMNS}
      inset="col-span-3"
      details={
        <LineFacts
          facts={[
            { label: t('Sandbox'), value: sandbox.name },
            { label: t('Machine'), value: sandbox.machine },
            { label: t('State'), value: !gone && t(stateLook('sandbox', sandbox.state).label) },
            { label: t('Mounted through'), value: !gone && sandbox.route },
            { label: t('Reason'), value: !gone && error && (errorCodeOf(error) ? `${code}: ${message}` : message) },
          ]}
        />
      }
    >
      <span className={NAMED}>
        <LineName title={sandbox.name}>{sandbox.name}</LineName>
        <Words of={[word]} />
      </span>
      <span />
      <span className="relative z-10 flex justify-end gap-1">
        {!first && <Again reading={reading} label={gone ? 'Refresh' : 'Check again'} onClick={onCheck} />}
      </span>
    </Line>
  )
}
