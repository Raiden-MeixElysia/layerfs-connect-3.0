// The Connect host's HTTP API (host/README.md), typed by @shared/host-api.
import type { BackupFile, CommitInfo, DemoDetail, DemoSummary, DoctorReport, FsEntry, HostEvent, HostStatus, MachinesView, NewMachine, NewProjectInput, ProjectInitJob, ProjectState, ProjectSummary, RefusalDetail, RunDetail, RunSummary, SandboxInfo, SandboxRecord, StorageJob, StorageView, TracePage } from '@shared/host-api'
import type { BridgeRequest, HostBridgeState } from '@shared/connect-bridge'
import type { CommitDiffPage, JournalPage, JournalRow, SessionOperationDetail, VersionLinksResult } from '@shared/connect-data'

/** A refused call: LayerFS's code, its text (naming any status or clearing call) and its detail (entity, phase, op, related). */
export class HostError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly detail: RefusalDetail | null = null,
    /** A layout 2 home's conversion refusal: the app shows the upgrade screen. */
    readonly conversion = false,
  ) {
    super(message)
  }
}

/** Fires with a layout 2 home's conversion refusal, from whichever call met it first. */
const conversionEvents = new EventTarget()
let lastConversion: HostError | null = null
export function onConversion(listener: (refusal: HostError | null) => void): () => void {
  const on = () => listener(lastConversion)
  conversionEvents.addEventListener('change', on)
  return () => conversionEvents.removeEventListener('change', on)
}
export const conversionNow = () => lastConversion
/** Marks the conversion done (a check answered) or still needed. */
export function setConversion(refusal: HostError | null) {
  if (refusal === lastConversion) return
  lastConversion = refusal
  conversionEvents.dispatchEvent(new Event('change'))
}

/**
 * A read of one address in flight, or queued behind the one in flight.
 * Reads of an address go one at a time: callers while one runs share the next
 * (it starts when that one ends, so it sees what changed meanwhile). A read the
 * host is slow to answer (a project's state under load can take 45 s) then
 * holds one of the browser's six connections to the host, not all of them,
 * and every other call is not left waiting behind them.
 */
interface Flight {
  promise: Promise<unknown>
  started: boolean
}
const flights = new Map<string, Flight>()

function oneAtATime<T>(path: string, run: () => Promise<T>): Promise<T> {
  const last = flights.get(path)
  if (last && !last.started) return last.promise as Promise<T>
  const flight: Flight = { promise: Promise.resolve(), started: false }
  const begin = () => {
    flight.started = true
    return run()
  }
  flight.promise = (last ? last.promise.catch(() => undefined).then(begin) : begin()).finally(() => {
    if (flights.get(path) === flight) flights.delete(path)
  })
  flights.set(path, flight)
  return flight.promise as Promise<T>
}

export function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  return method === 'GET' ? oneAtATime(path, () => send<T>(method, path)) : send<T>(method, path, body)
}

const ROUTE_LABELS: [RegExp, string][] = [
  [/^\/api\/projects\/[^/]+\/close-sandboxes/, 'Close sandboxes'],
  [/^\/api\/projects\/[^/]+\/sandboxes/, 'Create sandbox'],
  [/^\/api\/projects\/[^/]+$/, 'Project change'],
  [/^\/api\/workspaces\//, 'Workspace unmount'],
  [/^\/api\/sandboxes\//, 'Sandbox change'],
  [/^\/api\/machines/, 'Machine change'],
  [/^\/api\/stores/, 'Store change'],
  [/^\/api\/storage/, 'Storage operation'],
  [/^\/api\/buckets/, 'Bucket change'],
  [/^\/api\/agent\/sessions/, 'Session change'],
]

function actionFor(method: string, path: string): BridgeRequest['action'] | undefined {
  if (method === 'GET') return undefined
  const targetMatch = /^\/api\/(?:projects|sandboxes|stores|machines|workspaces)\/([^/?]+)/.exec(path)
  let target: string | undefined
  try { target = targetMatch ? decodeURIComponent(targetMatch[1]) : undefined } catch { target = undefined }
  const label = ROUTE_LABELS.find(([pattern]) => pattern.test(path))?.[1] ?? `${method} ${path.split('?')[0]}`
  const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `req-${Date.now()}-${Math.random().toString(36).slice(2)}`
  return { id, name: label.toLowerCase().replace(/\s+/g, '.'), label: `${label} (${method})`, target, page: typeof window !== 'undefined' ? window.location.hash.slice(1, 100) || undefined : undefined, origin: 'user', caller: 'layerfs-connect-ui' }
}

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const bridge = typeof window !== 'undefined' ? window.connect : undefined
  if (!bridge || typeof bridge.request !== 'function') throw new HostError('no-bridge', 'The Connect host bridge is unavailable.', 0)
  const reply = await bridge.request({ method: method as BridgeRequest['method'], path, ...(body === undefined ? {} : { body }), ...(actionFor(method, path) ? { action: actionFor(method, path) } : {}) })
  if (!reply.ok) {
    const error = new HostError(reply.error.code || 'failed', reply.error.message || `${method} ${path}: ${reply.error.status}`, reply.error.status, (reply.error.detail as RefusalDetail | null) ?? null, reply.error.conversion === true)
    if (error.conversion) setConversion(error)
    throw error
  }
  return reply.data as T
}

const q = (params: Record<string, string | number | undefined>) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][]).toString()
  return s ? `?${s}` : ''
}
const enc = encodeURIComponent
/** A project key's route: `<store>/<project>` as one encoded segment. */
const at = (project: string) => `/api/projects/${enc(project)}`

/** Fires when the LayerFS projects change from this app: an Init ended, a project or Store was removed, a sync job ended. */
const projectsEvents = new EventTarget()
export function onProjectsChanged(listener: () => void): () => void {
  projectsEvents.addEventListener('change', listener)
  return () => projectsEvents.removeEventListener('change', listener)
}
const projectsChanged = <T>(value: T): T => {
  projectsEvents.dispatchEvent(new Event('change'))
  return value
}

export const host = {
  status: () => call<HostStatus>('GET', '/api/status'),
  /** Compute's machines (layerfs#533); `available: false` on a LayerFS with none. */
  machines: () => call<MachinesView>('GET', '/api/machines'),
  /** A VM. */
  createMachine: (input: NewMachine) => call<unknown>('POST', '/api/machines', input),
  /** machine.start: a stopped machine and its worker (nothing else starts one, #535 D11). */
  startMachine: (name: string) => call<unknown>('POST', `/api/machines/${enc(name)}/start`),
  /** machine.stop: refused InUse while Sandboxes run on it (detail.related names them). */
  stopMachine: (name: string) => call<unknown>('POST', `/api/machines/${enc(name)}/stop`),
  /** Removes a VM; refused InUse while it holds Stores or running Sandboxes. */
  removeMachine: (name: string) => call<unknown>('DELETE', `/api/machines/${enc(name)}`),
  /** A built-in's { image, docker, wsl }, or a VM's { cpus, memory }. */
  updateMachine: (name: string, changes: { image?: string; docker?: string; wsl?: string; cpus?: number; memory?: number }) => call<unknown>('POST', `/api/machines/${enc(name)}/update`, changes),
  projects: () => call<ProjectSummary[]>('GET', '/api/projects'),
  /** A new project: Init from `input.source` (absolute) or empty; into the existing Store `input.store` when given, else a new Store (layerfs#506). */
  createProject: (input: NewProjectInput) => call<ProjectInitJob>('POST', '/api/projects', input),
  projectInit: (id: string) =>
    call<ProjectInitJob>('GET', `/api/project-inits/${enc(id)}`).then((job) => (job.ended ? projectsChanged(job) : job)),
  // `project` below is a project key (ProjectSummary.key, else its name): `store/name` sends ?store= (layerfs#506)
  project: (project: string) => call<ProjectState>('GET', `${at(project)}`),
  branches: (project: string, query: Record<string, string | number | undefined> = {}) =>
    call<{ items: { name: string; head: string | null; parent: string | null; forkedFrom: string | null; state: string; commits: number | null }[]; next: number | null }>('GET', `${at(project)}/branches${q(query)}`),
  history: (project: string, params: Record<string, string | number | undefined> = {}) =>
    call<{ items?: CommitInfo[]; item?: CommitInfo; changes?: { path: string; kind: string }[]; nextChanges?: string | null; head?: string | null; next?: string | null; branches?: { name: string; head: string | null; base: string | null; forkedFrom: string | null }[] }>('GET', `${at(project)}/history${q(params)}`),
  fileQuery: (project: string, params: Record<string, string | number | undefined>) =>
    call<Record<string, unknown>>('GET', `${at(project)}/file-query${q(params)}`),
  commitDiff: (project: string, branch: string, commit: string, cursor?: string, from?: string) =>
    call<CommitDiffPage>('GET', `${at(project)}/commit-diff${q({ branch, commit, cursor, from })}`),
  workspaceStatus: (ws: string) => call<Record<string, unknown>>('GET', `/api/workspaces/${enc(ws)}/status`),
  versionLinks: (project: string, commit: string) =>
    call<VersionLinksResult>('GET', `/api/agent/versions${q({ project, commit })}`),
  sessionOperations: (id: string, params: Record<string, string | number | undefined> = {}) =>
    call<{ items: Record<string, unknown>[]; total: number; from: number; counts?: { operations: number; links: number; unknown: number } }>('GET', `/api/agent/sessions/${enc(id)}/operations${q(params)}`),
  operationDetail: (id: string, opId: string) =>
    call<SessionOperationDetail>('GET', `/api/agent/sessions/${enc(id)}/operations/${enc(opId)}`),
  sessionPersistence: (id: string) =>
    call<SessionPersistence>('GET', `/api/agent/sessions/${enc(id)}/persistence`),
  sessionPersistenceAction: (id: string, action: 'save' | 'reconcile' | 'adopt') =>
    call<SessionPersistence>('POST', `/api/agent/sessions/${enc(id)}/persistence`, { action }),
  journal: (params: { project?: string; session?: string; limit?: number; outcome?: string; category?: string; caller?: string } = {}) =>
    call<JournalPage>('GET', `/api/agent/journal${q({ project: params.project, session: params.session, limit: params.limit, outcome: params.outcome, category: params.category, caller: params.caller })}`),
  cliActivity: (params: { origin?: string; status?: string; search?: string; limit?: number } = {}) =>
    call<{ items: CliActivityAction[]; next: string | null; warning: string | null; cleared?: boolean }>('GET', `/api/cli-activity?summary=1&${new URLSearchParams({ origin: params.origin ?? 'all', status: params.status ?? 'all', search: params.search ?? '', ...(params.limit ? { limit: String(params.limit) } : {}) }).toString()}`),
  cliActivityInvocations: (actionId: string, limit = 100, after?: string) =>
    call<{ items: CliActivityInvocation[]; total: number; next: string | null }>('GET', `/api/cli-activity/${enc(actionId)}/invocations${q({ limit, after })}`),
  /** The project's Sandboxes with their mounted Workspaces: the one project read that asks Sandbox daemons. */
  projectSandboxes: (project: string) => call<SandboxInfo[]>('GET', `${at(project)}/sandboxes`),
  /** A new Sandbox on `platform` (layerfs#529 sandbox.create({ platform })); left out, the home's default. */
  createSandbox: (project: string, input: { name: string; image?: string; machine?: string }) => call<SandboxRecord>('POST', `${at(project)}/sandboxes`, input),
  /** sandbox.close; `force` closes it with Workspaces whose state LayerFS cannot learn (listed in `unknown`). */
  closeSandbox: (name: string, force = false) => call<{ kind: string; closed: string; unknown: string[] }>('DELETE', `/api/sandboxes/${enc(name)}${q({ force: force ? '1' : undefined })}`),
  /** One Sandbox with its Workspaces (sandbox.get). */
  sandbox: (name: string) => call<SandboxInfo>('GET', `/api/sandboxes/${enc(name)}`),
  /** A Workspace in a Sandbox: a side Branch (D14), forked from main first when `fork`; `name` names it (<sandbox>:<name>). */
  mountWorkspace: (sandbox: string, input: { branch: string; fork?: boolean; name?: string }) => call<{ ws: string; name: string | null; path: string; branch: string }>('POST', `/api/sandboxes/${enc(sandbox)}/workspaces`, input),
  /** workspace.unmount; `discard` drops changes not committed. */
  unmountWorkspace: (ws: string, discard = false) => call<unknown>('DELETE', `/api/workspaces/${enc(ws)}${q({ discard: discard ? '1' : undefined })}`),
  /** Closes every Sandbox of the project (Delete's "Close N Sandboxes and delete"). */
  closeSandboxes: (project: string, force = false) => call<{ kind: string; closed: string; unknown: string[] }[]>('POST', `${at(project)}/close-sandboxes`, force ? { force: true } : {}),
  commits: (project: string, branch: string, limit = 200) =>
    call<CommitInfo[]>('GET', `${at(project)}/commits${q({ branch, limit })}`),
  /** Several Branches' Commits in one call (a Branch gone meanwhile is left out; main's are []). */
  branchCommits: (project: string, branches: string[]) =>
    call<Record<string, CommitInfo[]>>(
      'GET',
      `${at(project)}/branch-commits?${new URLSearchParams(branches.map((b) => ['branch', b])).toString()}`,
    ),
  list: (project: string, branch: string, path: string) =>
    call<{ items: FsEntry[] } | FsEntry[]>('GET', `${at(project)}/fs${q({ branch, path })}`).then((page) => (Array.isArray(page) ? page : page.items)),
  file: (project: string, branch: string, path: string) =>
    call<{ path: string; size: number; binary: boolean; text: string | null }>(
      'GET',
      `${at(project)}/file${q({ branch, path })}`,
    ),
  removeProject: (project: string) =>
    call<{ removed: true }>('DELETE', `${at(project)}`).then(projectsChanged),

  // ---------- scenarios and their runs (host/runs) ----------

  demos: () => call<DemoSummary[]>('GET', '/api/demos'),
  demo: (id: string) => call<DemoDetail>('GET', `/api/demos/${enc(id)}`),
  /** Plays scenario `id` on `project` (a project key: `store/name` in a shared Store), in a folder of its own. */
  startRun: (id: string, project: string) => call<RunSummary>('POST', `/api/demos/${enc(id)}/runs`, { project }),
  /** Plays every scenario on `project` at once, each in its own folder: the first run of each. */
  startAll: (project: string) => call<RunSummary[]>('POST', '/api/demos/all/runs', { project }),
  /** Runs, newest first; of scenario `demo` alone when given. */
  runs: (demo?: string) => call<RunSummary[]>('GET', `/api/runs${q({ demo })}`),
  run: (id: string) => call<RunDetail>('GET', `/api/runs/${enc(id)}`),
  /** One agent's Trace rows, the newest `limit` before `before` (default: the end). */
  trace: (id: string, o: { agent?: string; before?: number; limit?: number } = {}) =>
    call<TracePage>('GET', `/api/runs/${enc(id)}/trace${q(o)}`),
  stopRun: (id: string) => call<RunSummary>('POST', `/api/runs/${enc(id)}/stop`),
  /** Deletes a finished run's saved record and traces; its project stays. 409 while it plays. */
  removeRun: (id: string) => call<{ id: string }>('DELETE', `/api/runs/${enc(id)}`),

  // ---------- Storage (LayerFS 2.0) ----------

  /** Stores by machine, PostgreSQL Stores, buckets and this host's jobs. */
  storage: () => call<StorageView>('GET', '/api/storage'),
  /** `layerfs doctor` on the home: report-only (#537 §8.7). */
  doctor: () => call<DoctorReport>('GET', '/api/doctor'),
  /** A new, empty sqlite Store on native. */
  createStore: (name: string) => call<StorageView>('POST', '/api/stores', { name }).then(projectsChanged),
  /** Removes a Store and every project in it; `confirm` is the Store's name. */
  removeStore: (name: string, confirm: string) => call<StorageView>('DELETE', `/api/stores/${enc(name)}${q({ confirm })}`).then(projectsChanged),
  /** A PostgreSQL database as a Store: the URL holds no password; `password` is a reference (env:LAYERFS_… or file:/path). */
  connectPostgresql: (input: { name: string; url: string; password: string; synchronousCommit?: string }) => call<StorageView>('POST', '/api/stores/postgresql', input).then(projectsChanged),
  disconnectStore: (name: string) => call<StorageView>('POST', `/api/stores/${enc(name)}/disconnect`).then(projectsChanged),
  /** store.push: a sqlite Store on native to `machine`: a job. */
  pushStore: (store: string, machine: string) => call<StorageJob>('POST', `/api/stores/${enc(store)}/push`, { machine }),
  /** store.pull: a sqlite Store on a machine back to native: a job. */
  pullStore: (store: string) => call<StorageJob>('POST', `/api/stores/${enc(store)}/pull`),
  /** Between two machines: pull, then push, one job with two halves (#537 U5). */
  moveStore: (store: string, machine: string) => call<StorageJob>('POST', `/api/stores/${enc(store)}/move`, { machine }),
  /** Puts a sqlite Store on `machine`, whichever of push, pull or move that takes: a job. */
  placeStore: (store: string, machine: string) => call<StorageJob>('POST', `/api/machines/${enc(machine)}/stores`, { store }),
  /** Backs a sqlite Store up to `bucket` (as `file`, default its name): a job. */
  backupStore: (store: string, bucket: string, file?: string) => call<StorageJob>('POST', `/api/stores/${enc(store)}/backup`, { bucket, ...(file ? { file } : {}) }),
  /**
   * An r2 or MinIO bucket: its URL whole or by its parts, and either a key
   * reference (env:LAYERFS_… or file:/path) or the two keys, which the host
   * writes to an owner-only file and passes to LayerFS by reference.
   */
  connectBucket: (input: { name: string; url?: string; provider?: 'minio' | 'r2'; endpoint?: string; account?: string; jurisdiction?: string; bucket?: string; prefix?: string; key?: string; accessKey?: string; secretKey?: string; region?: string }) => call<StorageView>('POST', '/api/buckets', input),
  /** Drops the bucket and every Store's link to it: answers which Stores lost theirs. */
  disconnectBucket: (name: string) => call<{ unlinked: string[]; view: StorageView }>('DELETE', `/api/buckets/${enc(name)}`),
  /** backup.list(bucket): its files with their states, now. */
  listBucket: (name: string) => call<{ at: number; items: BackupFile[] | null; error: { code: string; message: string } | null }>('GET', `/api/buckets/${enc(name)}/files`),
  /** Every bucket listed again (one call each); `bucket` alone when given. */
  checkStorage: (bucket?: string) => call<StorageView>('POST', '/api/storage/check', bucket ? { bucket } : {}),
  /** Restores `file` (default `store`) of `bucket` as the new Store `store`, on native: a job. */
  restoreBackup: (bucket: string, store: string, file?: string) => call<StorageJob>('POST', `/api/buckets/${enc(bucket)}/restore`, { store, ...(file ? { file } : {}) }),
  storageJob: (id: string) => call<StorageJob>('GET', `/api/storage-jobs/${enc(id)}`).then((job) => (job.ended ? projectsChanged(job) : job)),
}

export interface CliActivityInvocation {
  id: string
  at: number
  status: string
  durationMs?: number
  started?: number
  ended?: number
  exit_code?: number
  code?: string | null
  message?: string
  argv?: string[]
  binary?: string
  project?: string
  sandbox?: string
  shared?: boolean
  branch?: string
  workspace?: string
  sessionId?: string
  turnId?: string
  toolCallId?: string
  agentId?: string
  commitId?: string
  caller?: string
}

export interface CliActivityAction {
  id: string
  name: string
  label: string
  target?: string
  origin: 'user' | 'background' | string
  at: number
  status: 'running' | 'failed' | 'success' | 'no-cli' | string
  outcome?: string
  errorCode?: string | null
  invocationCount?: number
  sessionId?: string
  turnId?: string
  toolCallId?: string
  agentId?: string
  branch?: string
  workspace?: string
  commitId?: string
  caller?: string
  projects?: string[]
}

export interface SessionPersistence {
  state: 'conflict' | 'save-unknown' | 'saving' | 'failed' | 'local' | 'saved' | string
  last_seq: number
  saved_through: number
  pending: number
  portable: boolean
  local_only: string | null
  branch: string | null
  store?: { branch?: string; head?: string | null } | null
  flush?: { status?: string; error?: unknown } | null
  error?: string | { code?: string; message?: string } | null
  conflict?: unknown
}

const listeners = new Set<(event: HostEvent) => void>()
const connections = new Map<(event: HostEvent) => void, () => void>()
export type HostConnection = 'connecting' | 'connected' | 'reconnecting'
let connection: HostConnection = 'connecting'
const connectionListeners = new Set<(state: HostConnection) => void>()
const bridgeStateListeners = new Set<(state: HostBridgeState) => void>()
let bridgeState: HostBridgeState = { state: 'starting', lastError: null }
let bridgeStateSeen = false
let unsubscribeEvents: (() => void) | null = null
let unsubscribeState: (() => void) | null = null

function setConnection(next: HostConnection) {
  if (connection !== next) {
    connection = next
    for (const listener of [...connectionListeners]) listener(next)
  }
}

function notifyConnected() {
  for (const connected of connections.values()) connected()
}

function applyBridgeState(next: HostBridgeState) {
  const previous = bridgeState.state
  bridgeState = next
  bridgeStateSeen = true
  for (const listener of [...bridgeStateListeners]) listener(next)
  if (next.state === 'connected') {
    setConnection('connected')
    if (previous !== 'connected') notifyConnected()
  } else {
    setConnection(next.state === 'starting' && previous !== 'connected' ? 'connecting' : 'reconnecting')
  }
}

function syncBridgeSubscriptions() {
  const needed = listeners.size > 0 || connectionListeners.size > 0 || bridgeStateListeners.size > 0
  if (needed && !unsubscribeEvents && typeof window !== 'undefined' && window.connect) {
    unsubscribeEvents = window.connect.onEvent((value) => {
      if (!value || typeof value !== 'object') return
      for (const listener of [...listeners]) listener(value as HostEvent)
    })
    unsubscribeState = window.connect.onHostState(applyBridgeState)
    void window.connect.getHostState().then((state) => { if (unsubscribeState) applyBridgeState(state) }).catch(() => {})
  } else if (!needed && unsubscribeEvents) {
    unsubscribeEvents()
    unsubscribeState?.()
    unsubscribeEvents = null
    unsubscribeState = null
    bridgeStateSeen = false
    bridgeState = { state: 'starting', lastError: null }
    setConnection('connecting')
  }
}

export function onHostBridgeState(listener: (state: HostBridgeState) => void): () => void {
  bridgeStateListeners.add(listener)
  listener(bridgeState)
  if (!bridgeStateSeen && typeof window !== 'undefined' && window.connect?.getHostState) {
    void window.connect.getHostState().then((state) => { if (bridgeStateListeners.has(listener)) listener(state) }).catch(() => {})
  }
  syncBridgeSubscriptions()
  return () => { bridgeStateListeners.delete(listener); syncBridgeSubscriptions() }
}
export const hostBridgeStateNow = (): HostBridgeState => ({ ...bridgeState })
export function restartHostBridge(): Promise<void> {
  return window.connect?.restartHost ? window.connect.restartHost() : Promise.resolve()
}

export function onHostConnection(listener: (state: HostConnection) => void): () => void {
  connectionListeners.add(listener)
  listener(connection)
  syncBridgeSubscriptions()
  return () => { connectionListeners.delete(listener); syncBridgeSubscriptions() }
}

/** Subscribes to the host's events (runs' RunEvents, chat, and Storage's `sync` and `storage`); answers the unsubscribe. */
export function onHostEvent(listener: (event: HostEvent) => void, onConnect?: () => void): () => void {
  listeners.add(listener)
  if (onConnect) connections.set(listener, onConnect)
  syncBridgeSubscriptions()
  if (onConnect && bridgeState.state === 'connected') onConnect()
  return () => {
    listeners.delete(listener)
    connections.delete(listener)
    syncBridgeSubscriptions()
  }
}

/** The event stream is open now; while it is not, callers fall back to polling (storage-redesign §8.4). */
export function hostEventsOpen(): boolean {
  return bridgeState.state === 'connected' && (unsubscribeEvents !== null)
}

export type { JournalRow }
