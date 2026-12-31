export type ConnectSource =
  | 'layerfs-connect'
  | 'local-agent'
  | 'imported-session'
  | 'reconciliation'
  | 'legacy-harness'

export type AttributionType = 'direct' | 'reconciled' | 'imported' | 'manual' | 'unknown'

export type InvocationOutcome = 'success' | 'failed' | 'refused' | 'running' | 'unknown'

export interface InvocationIdentity {
  sessionId: string
  turnId: string
  toolCallId: string
}

export interface CommitAttribution {
  sessionId: string | null
  turnId: string | null
  toolCallId: string | null
  agentId: string | null
  parentAgentId: string | null
  caller: string
  operation: string
  project: string
  branch: string
  workspace: string | null
  commitId: string | null
  outcome: InvocationOutcome
  errorCode: string | null
  startedAt: number | null
  finishedAt: number | null
  duration: number | null
  attributionType: AttributionType
  source: ConnectSource
  evidence: string[]
}

export interface InvocationEvent extends CommitAttribution {
  id: string
  occurredAt: number
  original: Record<string, unknown>
}

export interface SessionReceipt {
  sessionId: string
  projectId: string
  branch: string
  workspace: string | null
  startedAt: number
  endedAt: number | null
  turns: number
  toolCalls: number
  commits: string[]
  invocations: InvocationEvent[]
  redacted: boolean
  source: ConnectSource
}

export interface LayerfsConnectError {
  code: string
  message: string
  retryable: boolean
  objectKind?: 'session' | 'turn' | 'tool-call' | 'commit' | 'workspace' | 'project' | 'machine' | 'store'
  objectId?: string
  unknownResult?: boolean
}

export interface HarnessBrandMetadata {
  readonly source: 'deepseek-harness'
  readonly integration: 'dsh-layerfs'
  readonly brand: 'DeepSeek Harness'
  readonly productLabel: 'LayerFS powered by DeepSeek Harness'
}

/** Historical provenance fields only; never used as the running product identity. */
export const HARNESS_BRAND_METADATA: HarnessBrandMetadata = Object.freeze({
  source: 'deepseek-harness',
  integration: 'dsh-layerfs',
  brand: 'DeepSeek Harness',
  productLabel: 'LayerFS powered by DeepSeek Harness',
})

export function brandMetadataOf(value: unknown): HarnessBrandMetadata | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  return record.source === HARNESS_BRAND_METADATA.source
    && record.integration === HARNESS_BRAND_METADATA.integration
    && record.brand === HARNESS_BRAND_METADATA.brand
    && record.productLabel === HARNESS_BRAND_METADATA.productLabel
    ? HARNESS_BRAND_METADATA
    : null
}

export function normalizeLegacyBrand(value: Record<string, unknown>): ConnectSource {
  if (brandMetadataOf(value)) return 'legacy-harness'
  return value.source === 'imported-session' ? 'imported-session' : 'layerfs-connect'
}

/** Historical-source labels allowed by the spec; never shown as the product identity. */
export function legacyProvenanceLabel(kind: 'import' | 'session' | 'record' = 'import'): string {
  return kind === 'session'
    ? 'Legacy Harness session'
    : kind === 'record'
      ? 'Legacy dsh-layerfs record'
      : 'Imported from DeepSeek Harness'
}

type AttributionInput = Partial<Omit<InvocationEvent, 'evidence'>> & {
  evidence?: readonly string[]
  manualBinding?: boolean
  reconciled?: boolean
  attributionType?: AttributionType
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0

const attributionEvidence = (value: AttributionInput): string[] => {
  const evidence = new Set<string>((value.evidence ?? []).filter((item): item is string => typeof item === 'string' && item.length > 0))
  if (nonEmpty(value.sessionId) && nonEmpty(value.toolCallId)) evidence.add('invocation-identity')
  if (nonEmpty(value.commitId)) evidence.add('commit-id')
  if (value.source === 'reconciliation' || value.reconciled === true || evidence.has('layerfs-call-log')) evidence.add('layerfs-call-log')
  if (value.source === 'imported-session' || value.source === 'legacy-harness' || evidence.has('legacy-receipt')) evidence.add('legacy-receipt')
  if (value.manualBinding === true || value.attributionType === 'manual' || evidence.has('manual-binding')) evidence.add('manual-binding')
  return [...evidence]
}

/**
 * Rules 1-6 and 12: manual binding, LayerFS call-log reconciliation and legacy
 * receipts keep their own kind even when reconciliation supplied sessionId and
 * commitId. Only an unreconciled session+toolCall+commit identity is direct.
 */
export function classifyAttribution(value: AttributionInput): AttributionType {
  const evidence = new Set(attributionEvidence(value))
  if (evidence.has('manual-binding')) return 'manual'
  if (evidence.has('layerfs-call-log')) return nonEmpty(value.sessionId) && nonEmpty(value.commitId) ? 'reconciled' : 'unknown'
  if (evidence.has('legacy-receipt')) return 'imported'
  if (nonEmpty(value.sessionId) && nonEmpty(value.toolCallId) && nonEmpty(value.commitId)) return 'direct'
  return 'unknown'
}

const cloneRecord = (value: Record<string, unknown>): Record<string, unknown> =>
  typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)) as Record<string, unknown>

export function createInvocationEvent(input: Omit<InvocationEvent, 'attributionType' | 'evidence' | 'duration' | 'original'> & {
  original?: Record<string, unknown>
  attributionType?: AttributionType
  evidence?: readonly string[]
  manualBinding?: boolean
  reconciled?: boolean
}): InvocationEvent {
  const { original, ...rest } = input
  const attributionType = classifyAttribution(input)
  const duration = input.startedAt !== null && input.finishedAt !== null ? Math.max(0, input.finishedAt - input.startedAt) : null
  const base = {
    ...rest,
    commitId: input.commitId ?? null,
    duration,
  }
  return {
    ...base,
    attributionType,
    original: cloneRecord(original ?? (input as unknown as Record<string, unknown>)),
    evidence: attributionEvidence({ ...base, evidence: input.evidence, manualBinding: input.manualBinding, reconciled: input.reconciled, attributionType }),
  }
}

/** Rule 8: reconciliation returns a new event and never rewrites `original`. */
export function reconcileInvocation(
  event: InvocationEvent,
  resolved: Partial<Pick<InvocationEvent, 'sessionId' | 'turnId' | 'toolCallId' | 'commitId' | 'branch' | 'workspace' | 'outcome' | 'errorCode'>>,
): InvocationEvent {
  return createInvocationEvent({
    ...event,
    ...resolved,
    source: 'reconciliation',
    attributionType: undefined,
    original: cloneRecord(event.original),
    evidence: [...event.evidence, 'layerfs-call-log'],
  })
}

/** Rule 9: one invocation cannot link the same Commit twice. Returns a new map and whether it was new. */
export function withInvocationCommitLink(
  links: Readonly<Record<string, readonly string[]>>,
  invocationId: string,
  commitId: string,
): { links: Record<string, string[]>; added: boolean } {
  const next = Object.fromEntries(Object.entries(links).map(([key, list]) => [key, [...list]]))
  const current = next[invocationId] ?? []
  if (current.includes(commitId)) return { links: next, added: false }
  next[invocationId] = [...current, commitId]
  return { links: next, added: true }
}

/** Rule 10: reporting the same event id again is idempotent and keeps the first original. */
export function upsertInvocation(events: readonly InvocationEvent[], incoming: InvocationEvent): InvocationEvent[] {
  const index = events.findIndex((item) => item.id === incoming.id)
  if (index < 0) return [...events, incoming]
  const previous = events[index]
  const merged: InvocationEvent = {
    ...previous,
    ...incoming,
    original: previous.original,
    evidence: [...new Set([...previous.evidence, ...incoming.evidence])],
  }
  const next = events.slice()
  next[index] = merged
  return next
}

export function isDirectAttribution(event: Pick<InvocationEvent, 'attributionType'>): boolean {
  return event.attributionType === 'direct'
}

export function isUnknownResult(outcome: InvocationOutcome, _errorCode: string | null = null): boolean {
  return outcome === 'unknown'
}

/** Convenience wrapper for list rows: attribution kind plus its non-empty evidence list. */
export function attributionOf(value: Parameters<typeof classifyAttribution>[0]): { attributionType: AttributionType; evidence: string[] } {
  return { attributionType: classifyAttribution(value), evidence: attributionEvidence(value) }
}
