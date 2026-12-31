export type HostBridgeConnection = 'starting' | 'connected' | 'reconnecting' | 'offline' | 'stopped'

export interface HostBridgeState {
  state: HostBridgeConnection
  lastError: string | null
}

export type BridgeMethod = 'GET' | 'POST' | 'DELETE'

export interface BridgeAction {
  id: string
  name?: string
  label?: string
  target?: string
  page?: string
  origin?: 'user' | 'background'
  sessionId?: string
  turnId?: string
  toolCallId?: string
  agentId?: string
  branch?: string
  workspace?: string
  commitId?: string
  caller?: string
}

export interface BridgeRequest {
  method: BridgeMethod
  path: string
  body?: unknown
  action?: BridgeAction
}

export type BridgeResponse =
  | { ok: true; status: number; data: unknown }
  | { ok: false; error: { code: string; message: string; status: number; detail?: unknown; conversion?: boolean } }

export interface ConnectBridge {
  platform: string
  arch: string
  mode?: 'real'
  chooseDirectory(defaultPath?: string, locale?: 'zh-CN' | 'en'): Promise<string | null>
  request(req: BridgeRequest): Promise<BridgeResponse>
  onEvent(listener: (event: unknown) => void): () => void
  onHostState(listener: (state: HostBridgeState) => void): () => void
  getHostState(): Promise<HostBridgeState>
  restartHost(): Promise<void>
}

const cleanText = (value: unknown, max = 200): string | undefined =>
  typeof value === 'string' && value.length > 0
    ? value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max)
    : undefined

/** Validates correlation metadata only; never forwards arbitrary headers or bodies as metadata. */
export function sanitizeBridgeAction(value: unknown): BridgeAction | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const input = value as Record<string, unknown>
  if (typeof input.id !== 'string' || !/^[\w-]{1,80}$/.test(input.id)) return undefined
  const out: BridgeAction = { id: input.id }
  for (const key of ['name', 'label', 'target', 'page', 'sessionId', 'turnId', 'toolCallId', 'agentId', 'branch', 'workspace', 'commitId', 'caller'] as const) {
    const field = cleanText(input[key])
    if (field !== undefined) out[key] = field
  }
  out.origin = input.origin === 'user' ? 'user' : 'background'
  return out
}

/**
 * Allow-listed local API requests only: loopback Host paths under /api/, no
 * event-stream path (events use subscriptions), no traversal or smuggling.
 */
export function validateBridgeRequest(req: unknown): req is BridgeRequest {
  if (!req || typeof req !== 'object' || Array.isArray(req)) return false
  const { method, path, body } = req as Record<string, unknown>
  if (method !== 'GET' && method !== 'POST' && method !== 'DELETE') return false
  if (typeof path !== 'string' || path.length < 6 || path.length > 4096) return false
  if (!path.startsWith('/api/') || path.startsWith('//')) return false
  if (/[\u0000-\u0020\u007f\\]/.test(path)) return false
  let decoded: string
  try { decoded = decodeURIComponent(path) } catch { return false }
  if (/[\u0000-\u001f\u007f\\]/.test(decoded)) return false
  if (decoded.split('/').some((segment) => segment === '..')) return false
  let url: URL
  try { url = new URL(path, 'http://127.0.0.1') } catch { return false }
  if (url.origin !== 'http://127.0.0.1' || !url.pathname.startsWith('/api/') || url.pathname === '/api/events') return false
  const removed = ['/api/agent', '/api/demos', '/api/runs', '/api/simulations', '/api/demo-presets', '/api/demo-runtime', '/api/buckets', '/api/platforms']
  if (removed.some((base) => url.pathname === base || url.pathname.startsWith(`${base}/`))) return false
  if (method === 'GET' && body !== undefined) return false
  if (req && 'action' in (req as Record<string, unknown>) && (req as BridgeRequest).action !== undefined && !sanitizeBridgeAction((req as BridgeRequest).action)) return false
  return true
}

export function encodeBridgeAction(action: BridgeAction | undefined): string | undefined {
  const clean = sanitizeBridgeAction(action)
  if (!clean) return undefined
  const encoded = encodeURIComponent(JSON.stringify(clean))
  return encoded.length <= 2048 ? encoded : undefined
}
