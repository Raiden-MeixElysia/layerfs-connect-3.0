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
  commitId: string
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

const attributionEvidence = (value: Partial<InvocationEvent>): string[] => {
  const evidence: string[] = []
  if (value.sessionId && value.turnId && value.toolCallId) evidence.push('invocation-identity')
  if (value.commitId) evidence.push('commit-id')
  if (value.source === 'reconciliation') evidence.push('layerfs-call-log')
  if (value.source === 'imported-session' || value.source === 'legacy-harness') evidence.push('legacy-receipt')
  if (value.attributionType === 'manual') evidence.push('manual-binding')
  return [...new Set(evidence)]
}

export function classifyAttribution(value: Partial<InvocationEvent>): AttributionType {
  if (value.attributionType === 'manual') return 'manual'
  if (value.source === 'imported-session' || value.source === 'legacy-harness') return 'imported'
  if (value.source === 'reconciliation') return 'reconciled'
  if (value.sessionId && value.turnId && value.toolCallId && value.commitId) return 'direct'
  if (value.commitId || value.sessionId) return 'unknown'
  return 'unknown'
}

export function createInvocationEvent(input: Omit<InvocationEvent, 'attributionType' | 'evidence' | 'duration' | 'original'> & {
  original?: Record<string, unknown>
  attributionType?: AttributionType
}): InvocationEvent {
  const attributionType = input.attributionType ?? classifyAttribution(input)
  const duration = input.startedAt !== null && input.finishedAt !== null ? Math.max(0, input.finishedAt - input.startedAt) : null
  const event: InvocationEvent = {
    ...input,
    attributionType,
    duration,
    original: input.original ?? {},
    evidence: [],
  }
  event.evidence = attributionEvidence(event)
  return event
}

export function isDirectAttribution(event: Pick<InvocationEvent, 'attributionType'>): boolean {
  return event.attributionType === 'direct'
}

export function isUnknownResult(outcome: InvocationOutcome, errorCode: string | null): boolean {
  return outcome === 'unknown' || (outcome === 'failed' && !errorCode)
}

export function normalizeLegacyBrand(value: Record<string, unknown>): ConnectSource {
  const source = typeof value.source === 'string' ? value.source : ''
  const integration = typeof value.integration === 'string' ? value.integration : ''
  return source === 'deepseek-harness' || integration === 'dsh-layerfs' ? 'legacy-harness' : 'layerfs-connect'
}
