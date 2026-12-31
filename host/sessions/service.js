// Read-only session journal service. Loads recorded session records and their
// LayerFS operation journals from disk (or rebuilds them from a project's
// LayerFS session store). Never starts a model, Pi session, bash tool, or
// subagent, and never continues or replays recorded work.
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, resolve, sep } from 'node:path'
import { ConversationSessions, toolOperations } from './index.js'
import { chatTrace } from './trace.js'
import { readBranchEntries } from './pi-branch.js'

const fail = (status, message) => Object.assign(new Error(message), { status })
const ID_RE = /^[\w.-]{1,160}$/
const workspaceSummary = (workspace) => workspace
  ? Object.fromEntries(['branch', 'state', 'sandbox', 'path', 'head', 'commitCount', 'lastSaved', 'error', 'execution'].map((key) => [key, workspace[key] ?? null]))
  : null

function normalizeExecution(record) {
  const source = record.execution && typeof record.execution === 'object' ? { ...record.execution } : {}
  const interrupted = record.state === 'running' || !!record.needsStop || source.phase === 'interrupted'
  source.phase = interrupted ? 'interrupted' : (source.phase === 'error' ? 'error' : 'idle')
  if (typeof source.turns !== 'number') delete source.turns
  if (typeof source.toolCalls !== 'number') delete source.toolCalls
  return source
}

export class SessionJournalService extends EventEmitter {
  constructor({ state, lfs = () => null }) {
    super()
    this.state = state
    this.dir = join(state, 'chats')
    mkdirSync(this.dir, { recursive: true })
    this.records = new Map()
    this.mtimes = new Map()
    this.sessions = new ConversationSessions({
      dir: this.dir,
      state,
      lfs,
      onStatus: (id) => { if (this.records.has(id)) this.emit('event', { type: 'session-journal', sessionId: id }) },
    })
    for (const entry of readdirSync(this.dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || !ID_RE.test(entry.name)) continue
      const file = join(this.dir, entry.name, 'chat.json')
      if (!existsSync(file)) continue
      try {
        const record = JSON.parse(readFileSync(file, 'utf8'))
        if (!record || typeof record.id !== 'string' || record.id !== entry.name) continue
        record.archived ??= false
        record.archivedAt ??= null
        record.error ??= null
        record.children = Array.isArray(record.children) ? record.children : []
        record.messages = Array.isArray(record.messages) ? record.messages : []
        record.state = record.state === 'running' ? 'idle' : (record.state ?? 'idle')
        record.execution = normalizeExecution(record)
        this.records.set(record.id, record)
        this.mtimes.set(record.id, statSync(file).mtimeMs)
        this.sessions.ensure(record)
        this.sessions.index(record)
      } catch {
        // A corrupt local record is skipped; never block Host startup or rewrite it.
      }
    }
  }

  record(id) {
    this.syncFromDisk()
    const record = this.records.get(id)
    if (!record) throw fail(404, `No recorded session ${id}`)
    return record
  }

  /** Picks up chat.json records written by another window or an import without rewriting them. */
  syncFromDisk() {
    let entries
    try { entries = readdirSync(this.dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (!entry.isDirectory() || !ID_RE.test(entry.name)) continue
      const file = join(this.dir, entry.name, 'chat.json')
      if (!existsSync(file)) continue
      try {
        const mtime = statSync(file).mtimeMs
        if (this.mtimes.get(entry.name) === mtime) continue
        const record = JSON.parse(readFileSync(file, 'utf8'))
        if (!record || record.id !== entry.name) continue
        record.archived ??= false
        record.archivedAt ??= null
        record.error ??= null
        record.children = Array.isArray(record.children) ? record.children : []
        record.messages = Array.isArray(record.messages) ? record.messages : []
        record.state = record.state === 'running' ? 'idle' : (record.state ?? 'idle')
        record.execution = normalizeExecution(record)
        this.records.set(record.id, record)
        this.mtimes.set(record.id, mtime)
        this.sessions.index(record)
      } catch {
        // Mid-write or unreadable record: keep the last good snapshot.
      }
    }
  }

  summary(record) {
    return {
      id: record.id,
      title: record.title || 'Untitled session',
      cwd: typeof record.cwd === 'string' ? record.cwd : '',
      created: record.created ?? record.updated ?? null,
      updated: record.updated ?? record.created ?? null,
      state: record.state,
      error: record.error ?? null,
      archived: !!record.archived,
      archivedAt: record.archivedAt ?? null,
      project: record.project ?? null,
      scenario: record.scenario ?? null,
      provider: record.provider ?? null,
      modelId: record.modelId ?? null,
      thinkingLevel: record.thinkingLevel ?? null,
      permissionMode: record.permissionMode ?? null,
      workspace: workspaceSummary(record.workspace),
      execution: record.execution,
      ...(record.usage && typeof record.usage === 'object' ? { usage: record.usage } : {}),
      ...(record.imported ? { imported: record.imported } : {}),
    }
  }

  list() {
    this.syncFromDisk()
    return [...this.records.values()].sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0)).map((record) => this.summary(record))
  }

  detail(id) {
    this.syncFromDisk()
    const record = this.record(id)
    return {
      ...this.summary(record),
      messages: record.messages ?? [],
      children: (record.children ?? []).map(({ sessionFile: _s, ...child }) => child),
      tools: [],
      approvals: [],
      queued: [],
      contextUsage: null,
      persistence: this.sessions.status(record),
      recovery: { required: record.execution?.phase === 'interrupted', canContinue: false },
    }
  }

  withOperations(record, page, agent = 'root') {
    const byTool = this.sessions.byTool(record.id)
    for (const row of page.records) {
      if ((row.kind !== 'tool' && row.kind !== 'subagent') || !row.callId) continue
      const ops = byTool.get(`${agent}:${row.callId}`)
      if (ops) row.operations = toolOperations(ops)
    }
    const ledger = this.sessions.operations(record, { limit: 1 })
    return { ...page, operationAgent: agent, persistence: ledger.persistence, ledger: { counts: ledger.counts, coverage: ledger.coverage } }
  }

  trace(id, { before = null, limit } = {}) {
    const record = this.record(id)
    const sessionFile = this.sessionFileOf(record)
    const entries = sessionFile ? readBranchEntries(sessionFile) : []
    return this.withOperations(record, chatTrace({ record, entries, dir: join(this.dir, id), before, limit }))
  }

  sessionFileOf(record) {
    const chatDir = join(this.dir, record.id)
    const raw = typeof record.sessionFile === 'string' && record.sessionFile ? record.sessionFile : null
    if (raw) {
      const candidates = isAbsolute(raw) ? [raw] : [resolve(chatDir, raw), resolve(raw)]
      for (const file of candidates) if (existsSync(file)) return file
    }
    try {
      const files = readdirSync(chatDir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith('.jsonl'))
        .map((entry) => entry.name)
        .sort()
      return files.length ? join(chatDir, files[0]) : null
    } catch {
      return null
    }
  }

  operations(id, query = {}) {
    return this.sessions.operations(this.record(id), query)
  }

  operation(id, operationId) {
    return this.sessions.operation(this.record(id), operationId)
  }

  async persistence(id, action) {
    const record = this.record(id)
    if (record.simulation && action) throw fail(409, 'Simulation records are kept locally and not saved to a project.')
    if (action === 'save') return this.sessions.flush(record, { reason: 'explicit' })
    if (action === 'reconcile') return this.sessions.reconcile(record)
    if (action === 'adopt') return this.sessions.adopt(record)
    if (action) throw fail(400, 'Unknown persistence action.')
    return this.sessions.status(record)
  }

  versionLinks(project, commit) {
    this.syncFromDisk()
    if (!project || !/^[0-9a-f]{40,66}$/i.test(commit ?? '')) throw fail(400, 'Name a project and a full saved-version id.')
    return this.sessions.versionLinks([...this.records.values()], project, commit)
  }

  journal(query = {}) {
    this.syncFromDisk()
    const wantedProject = typeof query.project === 'string' && query.project ? query.project : null
    const wantedSession = typeof query.session === 'string' && query.session ? query.session : null
    const limit = Math.max(1, Math.min(1000, Number(query.limit) || 200))
    const items = []
    const errors = []
    for (const record of [...this.records.values()].sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0))) {
      const projectOfRecord = record.project || record.scenario?.project || null
      if (wantedSession && record.id !== wantedSession) continue
      if (wantedProject && projectOfRecord !== wantedProject) continue
      try {
        let binding = null
        try { binding = this.sessions.journal(record.id).state.binding ?? null } catch { /* older session without journal */ }
        const page = this.sessions.operations(record, { limit: 500 })
        for (const op of page.items) {
          const args = op.arguments ?? {}
          const mount = op.mount_facts ?? {}
          const checkpoints = Array.isArray(op.checkpoints) ? op.checkpoints : []
          const written = checkpoints.find((c) => ['created', 'published'].includes(c?.effect) && c?.ref?.commit_id) ?? checkpoints.find((c) => c?.ref?.commit_id)
          const refCommit = written?.ref?.commit_id ?? null
          const refBranch = written?.ref?.branch_id ?? null
          const project = args.project ?? mount.project ?? (written?.ref?.store_id && written?.ref?.project_id ? `${written.ref.store_id}/${written.ref.project_id}` : null) ?? projectOfRecord
          if (wantedProject && project !== wantedProject && projectOfRecord !== wantedProject) continue
          const code = op.error?.code ? String(op.error.code) : null
          const outcome = op.status === 'succeeded' ? 'success'
            : op.status === 'running' ? 'running'
              : op.status === 'unknown' ? 'unknown'
                : code && ['Denied', 'Forbidden', 'PermissionDenied'].includes(code) ? 'refused' : 'failed'
          const method = String(op.method ?? '')
          const family = method.split('.')[0]
          const category = ['file', 'branch', 'commit', 'workspace', 'sandbox', 'project'].includes(family) ? family : method.startsWith('fs.') ? 'file' : 'other'
          const paths = []
          for (const candidate of [args.path, args.file, ...(Array.isArray(args.paths) ? args.paths : [])]) {
            if (typeof candidate === 'string' && candidate.length <= 4096 && !paths.includes(candidate)) paths.push(candidate)
          }
          const agentId = op.agent_id ?? 'root'
          const caller = op.tool_call_id ? 'agent' : op.origin === 'host' ? 'host' : 'background'
          const source = (op.reconciliation?.length ?? 0) > 0 || op.inherited_from
            ? 'reconciliation'
            : binding?.from
              ? 'imported-session'
              : op.origin === 'sdk' || op.origin === 'cli'
                ? 'local-agent'
                : 'layerfs-connect'
          const startedAt = op.started_at ? Date.parse(op.started_at) : null
          const finishedAt = op.ended_at ? Date.parse(op.ended_at) : null
          const manualBinding = !!binding?.to || op.bound === true
          items.push({
            id: op.operation_id,
            operationId: op.operation_id,
            sessionId: op.session_id ?? record.id,
            turnId: op.entry_id ?? null,
            toolCallId: op.tool_call_id ?? null,
            agentId,
            parentAgentId: agentId !== 'root' ? 'root' : (record.parent?.id ?? null),
            caller,
            origin: op.origin ?? null,
            cause: op.cause ?? null,
            operation: method,
            category,
            project: project ?? record.cwd ?? '',
            projectKey: project,
            branch: op.arguments?.branch ?? mount.branch ?? refBranch ?? record.workspace?.branch ?? null,
            workspace: args.ws ?? mount.workspace ?? mount.ws ?? record.workspace?.path ?? null,
            outcome,
            status: op.status,
            commitId: refCommit,
            changedFiles: paths,
            duration: op.ms ?? (startedAt !== null && finishedAt !== null ? Math.max(0, finishedAt - startedAt) : null),
            startedAt: startedAt !== null && Number.isFinite(startedAt) ? startedAt : null,
            finishedAt: finishedAt !== null && Number.isFinite(finishedAt) ? finishedAt : null,
            timestamp: startedAt !== null && Number.isFinite(startedAt) ? startedAt : (record.updated ?? null),
            errorCode: code,
            errorMessage: op.error?.message ?? null,
            unresolved: op.unresolved ?? null,
            reconciled: (op.reconciliation?.length ?? 0) > 0 || !!op.inherited_from,
            manualBinding,
            source,
            agentTitle: record.title || 'Session',
            model: record.modelId ?? null,
            evidenceHint: [
              op.tool_call_id && refCommit ? 'Session, tool call and Commit recorded in the operation journal' : null,
              op.reconciliation?.length ? 'LayerFS call-log reconciliation record attached' : null,
              op.inherited_from ? `Inherited from earlier operation ${op.inherited_from}` : null,
              manualBinding ? 'Session project binding was set explicitly by the user' : null,
              !refCommit ? 'No saved Commit checkpoint on this operation' : null,
            ].filter(Boolean),
          })
        }
      } catch (error) {
        errors.push({ sessionId: record.id, code: typeof error?.code === 'string' ? error.code : 'JournalReadFailed' })
      }
    }
    items.sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))
    const filtered = items.filter((item) => {
      if (query.outcome && query.outcome !== 'all' && item.outcome !== query.outcome) return false
      if (query.category && query.category !== 'all' && item.category !== query.category) return false
      if (query.caller && query.caller !== 'all' && item.caller !== query.caller) return false
      return true
    })
    return { items: filtered.slice(0, limit), total: filtered.length, errors }
  }

  portableSessions(project) {
    if (!project) throw fail(400, 'Name a project.')
    return this.sessions.discover(project, new Set(this.records.keys()))
  }

  /** Rebuilds a recorded session journal from a project's LayerFS session store (no agent starts). */
  async importSession({ project, sessionId, binding = null } = {}) {
    if (!project || typeof project !== 'string') throw fail(400, 'Name a project.')
    if (typeof sessionId !== 'string' || !ID_RE.test(sessionId) || sessionId === '.' || sessionId === '..') throw fail(400, 'Name a valid saved session id.')
    if (this.records.has(sessionId)) throw fail(409, 'This session is already recorded on this host.')
    const result = await this.sessions.import(project, sessionId, { binding, exists: (id) => this.records.has(id) })
    const meta = result.meta ?? {}
    const chatRoot = resolve(result.chatDir)
    const candidate = meta.sessionFile && typeof meta.sessionFile === 'string' ? resolve(chatRoot, meta.sessionFile) : null
    const sessionFile = candidate && candidate.startsWith(`${chatRoot}${sep}`) && existsSync(candidate) ? candidate : null
    const record = {
      id: sessionId,
      title: meta.title || 'Imported session',
      cwd: typeof meta.cwd === 'string' ? meta.cwd : null,
      project,
      created: meta.created ?? Date.now(),
      updated: Date.now(),
      state: 'idle',
      error: null,
      archived: !!meta.archived,
      archivedAt: meta.archivedAt ?? null,
      provider: meta.provider ?? null,
      modelId: meta.modelId ?? null,
      thinkingLevel: meta.thinkingLevel ?? null,
      messages: [],
      children: Array.isArray(meta.children) ? meta.children.map((c) => ({ ...c })) : [],
      execution: { phase: 'idle' },
      sessionFile,
      workspace: meta.workspace ? { ...meta.workspace } : null,
      imported: { from: project, branch: result.branch, binding: result.binding, missingArtifacts: result.missing.length },
    }
    const file = join(result.chatDir, 'chat.json')
    writeFileSync(`${file}.tmp`, JSON.stringify(record), { mode: 0o600 })
    renameSync(`${file}.tmp`, file)
    this.records.set(record.id, record)
    this.mtimes.set(record.id, statSync(file).mtimeMs)
    this.sessions.index(record)
    this.emit('event', { type: 'session-journal', sessionId: record.id })
    return { session: this.detail(sessionId), missingArtifacts: result.missing, binding: result.binding }
  }

  async close() {
    if (this.closed) return
    this.closed = true
    await this.sessions.drain(this.records)
    this.sessions.catalog.close()
  }
}
