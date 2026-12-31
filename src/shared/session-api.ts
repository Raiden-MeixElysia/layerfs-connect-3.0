/** Recorded session summary/detail contracts served read-only by Host `/api/sessions`. */

export interface SessionWorkspaceSummary {
  branch: string | null
  state: string | null
  sandbox: string | null
  path: string | null
  head: string | null
  commitCount: number | null
  lastSaved: number | null
  error: string | null
}

export interface SessionExecutionSummary {
  phase: string
  turns?: number
  toolCalls?: number
}

export interface SessionUsageSummary {
  toolCalls?: number
  input?: number
  output?: number
  totalTokens?: number
}

export interface SessionRecordSummary {
  id: string
  title: string
  cwd: string
  created: number | null
  updated: number | null
  state: string
  error: string | null
  archived: boolean
  archivedAt: number | null
  project: string | null
  scenario?: { project?: string | null } | null
  provider: string | null
  modelId: string | null
  thinkingLevel: string | null
  permissionMode: string | null
  workspace: SessionWorkspaceSummary | null
  execution: SessionExecutionSummary
  usage?: SessionUsageSummary
  imported?: {
    from: string
    branch: string | null
    binding: unknown
    missingArtifacts: number
  }
}

export interface SessionRecordDetail extends SessionRecordSummary {
  messages: unknown[]
  children: Record<string, unknown>[]
  tools: string[]
  approvals: unknown[]
  queued: unknown[]
  contextUsage: null
  persistence: unknown
  recovery: { required: boolean; canContinue: false }
}
