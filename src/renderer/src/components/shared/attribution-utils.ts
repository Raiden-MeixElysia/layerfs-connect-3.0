import { classifyAttribution, type AttributionType, type ConnectSource } from '@shared/connect-contracts'
import type { JournalRow, VersionLink } from '@shared/connect-data'
import { t } from '@/i18n'

const SOURCES = new Set<ConnectSource>(['layerfs-connect', 'local-agent', 'imported-session', 'reconciliation', 'legacy-harness'])

export const sourceOf = (source: string | null | undefined): ConnectSource =>
  source && SOURCES.has(source as ConnectSource) ? (source as ConnectSource) : 'layerfs-connect'

export function journalAttribution(row: Pick<JournalRow, 'sessionId' | 'toolCallId' | 'commitId' | 'source' | 'reconciled' | 'manualBinding' | 'evidenceHint'>): {
  type: AttributionType
  source: ConnectSource
  evidence: string[]
} {
  const source = sourceOf(row.source)
  const reconciled = row.reconciled || source === 'reconciliation'
  const manualBinding = row.manualBinding === true
  const type = classifyAttribution({
    sessionId: row.sessionId || null,
    toolCallId: row.toolCallId || null,
    commitId: row.commitId || null,
    source,
    reconciled,
    manualBinding,
  })
  return { type, source, evidence: readableEvidence(type, source, { sessionId: row.sessionId, toolCallId: row.toolCallId, commitId: row.commitId, reconciled, manualBinding, extra: row.evidenceHint }) }
}

export function linkAttribution(link: Pick<VersionLink, 'session_id' | 'tool_call_id' | 'commit_id' | 'inherited_from' | 'bound_from'>, commitId: string, toolCallId?: string | null): {
  type: AttributionType
  source: ConnectSource
  evidence: string[]
} {
  const tc = toolCallId || link.tool_call_id || null
  const manualBinding = Boolean(link.bound_from)
  const reconciled = Boolean(link.inherited_from)
  const source: ConnectSource = manualBinding
    ? sourceOf('layerfs-connect')
    : reconciled
      ? 'reconciliation'
      : sourceOf('layerfs-connect')
  const type = classifyAttribution({
    sessionId: link.session_id || null,
    toolCallId: tc,
    commitId: link.commit_id || commitId || null,
    source,
    reconciled,
    manualBinding,
  })
  return { type, source, evidence: readableEvidence(type, source, { sessionId: link.session_id, toolCallId: tc, commitId: link.commit_id || commitId, reconciled, manualBinding, inherited: Boolean(link.inherited_from) }) }
}

function readableEvidence(
  type: AttributionType,
  source: ConnectSource,
  info: { sessionId?: string | null; toolCallId?: string | null; commitId?: string | null; reconciled?: boolean; manualBinding?: boolean; inherited?: boolean; extra?: string[] },
): string[] {
  const items: string[] = []
  const rule = type === 'direct'
    ? t('session + tool call + commit on one unreconciled operation')
    : type === 'reconciled'
      ? t('linked through reconciliation or inherited log records')
      : type === 'manual'
        ? t('explicit user binding')
        : type === 'imported'
          ? t('imported or legacy session record')
          : t('required session/tool/commit link is incomplete')
  items.push(t('Rule: {rule}', { rule }))
  if (info.sessionId) items.push(t('Session recorded: {id}', { id: info.sessionId }))
  else items.push(t('Session missing'))
  if (info.toolCallId) items.push(t('Tool call recorded: {id}', { id: info.toolCallId }))
  else items.push(t('Tool call missing (not a direct tool invocation)'))
  if (info.commitId) items.push(t('Commit recorded: {id}', { id: info.commitId }))
  if (info.manualBinding) items.push(t('Manual project/session binding recorded'))
  if (info.reconciled) items.push(t('LayerFS call-log reconciliation or inherited record'))
  if (info.inherited) items.push(t('Inherited from a forked session copy (inherited_from)'))
  if (source === 'imported-session' || source === 'legacy-harness') items.push(t('Source: {source}', { source }))
  for (const extra of info.extra ?? []) {
    if (extra) {
      const inheritedPrefix = 'Inherited from earlier operation '
      const localized = extra.startsWith(inheritedPrefix)
        ? t('Inherited from earlier operation {id}', { id: extra.slice(inheritedPrefix.length) })
        : t(extra)
      if (!items.includes(localized)) items.push(localized)
    }
  }
  return items
}

export const durationLabel = (ms: number | null | undefined): string => {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—'
  if (ms < 1000) return `${Math.round(ms)} ms`
  return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`
}

export const shortRef = (value: string | null | undefined, head = 12): string => {
  if (!value) return '—'
  return value.length > head ? value.slice(0, head) : value
}
