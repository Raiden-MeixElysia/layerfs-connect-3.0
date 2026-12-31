import { spawn, type ChildProcess } from 'node:child_process'
import { createInterface } from 'node:readline'
import { encodeBridgeAction, type BridgeRequest, type BridgeResponse, type HostBridgeConnection, type HostBridgeState } from '../shared/connect-bridge'
import { validateBridgeRequest } from '../shared/connect-bridge'

interface Endpoint {
  url: string
  token: string
}

export interface HostClientOptions {
  command?: string
  args: string[]
  cwd?: string
  env?: NodeJS.ProcessEnv
  readyTimeoutMs?: number
  requestTimeoutMs?: number
}

const REDACT_PATTERNS: RegExp[] = [
  /((?:credential|token|password|secret|api[_-]?key)\s*[=:]\s*)[^\s,;"']+/gi,
  /(Bearer\s+)[A-Za-z0-9._-]+/g,
  /\b[a-f0-9]{64}\b/gi,
]

/** Redacts credentials and long tokens from any line before it reaches logs or state. */
export function redactHostText(text: string): string {
  let out = text
  for (const pattern of REDACT_PATTERNS) out = out.replace(pattern, (_m, prefix) => (prefix ? `${prefix}<redacted>` : '<redacted>'))
  return out
}

const safeMessage = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string' || !value.trim()) return fallback
  return redactHostText(value.replace(/[\r\n]+/g, ' ')).slice(0, 300)
}

export class HostClient {
  private readonly options: Required<Pick<HostClientOptions, 'readyTimeoutMs' | 'requestTimeoutMs'>> & HostClientOptions
  private child: ChildProcess | null = null
  private endpoint: Endpoint | null = null
  private starting: Promise<Endpoint> | null = null
  private generation = 0
  private stopping = false
  private closed = false
  private state: HostBridgeState = { state: 'starting', lastError: null }

  private readonly eventListeners = new Set<(event: unknown) => void>()
  private readonly stateListeners = new Set<(state: HostBridgeState) => void>()
  private sseController: AbortController | null = null
  private sseTimer: ReturnType<typeof setTimeout> | null = null
  private sseActive = false
  private sseAttempts = 0
  private lastEventId: string | null = null
  private stopTimer: ReturnType<typeof setTimeout> | null = null

  constructor(options: HostClientOptions) {
    this.options = { readyTimeoutMs: 25_000, requestTimeoutMs: 90_000, ...options }
  }

  getState(): HostBridgeState {
    return { ...this.state }
  }

  private setState(state: HostBridgeConnection, lastError: string | null = null): void {
    if (this.closed && state !== 'stopped') return
    if (this.state.state === state && this.state.lastError === lastError) return
    this.state = { state, lastError }
    const snapshot = { ...this.state }
    for (const listener of [...this.stateListeners]) {
      try { listener(snapshot) } catch { /* isolate listeners */ }
    }
  }

  onState(listener: (state: HostBridgeState) => void): () => void {
    this.stateListeners.add(listener)
    return () => { this.stateListeners.delete(listener) }
  }

  onEvent(listener: (event: unknown) => void): () => void {
    this.eventListeners.add(listener)
    if (this.eventListeners.size === 1) this.openEvents()
    return () => {
      this.eventListeners.delete(listener)
      if (this.eventListeners.size === 0) this.closeEvents()
    }
  }

  private clearSseTimer(): void {
    if (this.sseTimer) { clearTimeout(this.sseTimer); this.sseTimer = null }
  }

  private closeEvents(): void {
    this.clearSseTimer()
    this.sseController?.abort()
    this.sseController = null
    this.sseActive = false
  }

  private scheduleEvents(delay: number): void {
    if (this.closed || this.stopping || this.eventListeners.size === 0 || this.sseTimer) return
    this.sseTimer = setTimeout(() => {
      this.sseTimer = null
      this.openEvents()
    }, delay)
    this.sseTimer.unref?.()
  }

  private openEvents(): void {
    if (this.closed || this.stopping || this.sseActive || this.sseController || this.eventListeners.size === 0) return
    const controller = new AbortController()
    this.sseController = controller
    void (async () => {
      let reachedStream = false
      try {
        const endpoint = await this.ensureStarted()
        if (controller.signal.aborted || this.closed) return
        const headers: Record<string, string> = { authorization: `Bearer ${endpoint.token}`, accept: 'text/event-stream' }
        if (this.lastEventId) headers['last-event-id'] = this.lastEventId
        const res = await fetch(`${endpoint.url}/api/events`, { headers, signal: controller.signal })
        if (!res.ok || !res.body) throw new Error(`event-stream-${res.status}`)
        reachedStream = true
        this.sseAttempts = 0
        this.setState('connected', null)
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let eventId: string | null = null
        let dataLines: string[] = []
        const flush = () => {
          if (dataLines.length > 0) {
            const raw = dataLines.join('\n')
            try {
              const value = JSON.parse(raw)
              for (const listener of [...this.eventListeners]) {
                try { listener(value) } catch { /* isolate listeners */ }
              }
            } catch { /* non-JSON frame ignored */ }
          }
          if (eventId) this.lastEventId = eventId
          eventId = null
          dataLines = []
        }
        try {
          while (!controller.signal.aborted) {
            const { value, done } = await reader.read()
            if (done) break
            buffer += decoder.decode(value, { stream: true })
            let nl: number
            while ((nl = buffer.indexOf('\n')) >= 0) {
              const line = buffer.slice(0, nl).replace(/\r$/, '')
              buffer = buffer.slice(nl + 1)
              if (line === '') { flush(); continue }
              if (line.startsWith(':')) continue
              const colon = line.indexOf(':')
              const field = colon < 0 ? line : line.slice(0, colon)
              const val = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '')
              if (field === 'data') dataLines.push(val)
              else if (field === 'id' && !val.includes('\0')) eventId = val
            }
          }
        } finally {
          reader.cancel().catch(() => {})
        }
      } catch {
        if (controller.signal.aborted || this.closed || this.stopping) return
      } finally {
        if (this.sseController === controller) this.sseController = null
      }
      if (this.closed || this.stopping || controller.signal.aborted || this.eventListeners.size === 0) return
      this.sseAttempts = Math.min(this.sseAttempts + 1, 20)
      if (this.sseAttempts > 8) {
        this.setState('offline', this.state.lastError ?? 'The Connect host is not reachable. Restart the host to reconnect.')
        return
      }
      this.setState('reconnecting', null)
      if (!reachedStream && !this.child) this.setState('reconnecting', 'Reconnecting to the Connect host.')
      const delay = Math.min(15_000, 500 * 2 ** (this.sseAttempts - 1))
      this.scheduleEvents(delay)
    })()
  }

  private ensureStarted(): Promise<Endpoint> {
    if (this.closed || this.stopping) return Promise.reject(new Error('The Connect host is stopped.'))
    if (this.endpoint && this.child && this.child.exitCode === null) return Promise.resolve(this.endpoint)
    if (this.starting) return this.starting
    this.setState('starting', null)
    const gen = ++this.generation
    const promise = new Promise<Endpoint>((resolve, reject) => {
      const command = this.options.command ?? process.env.LAYERFS_CONNECT_NODE ?? 'node'
      const child = spawn(command, this.options.args, {
        cwd: this.options.cwd,
        env: { UV_THREADPOOL_SIZE: process.env.UV_THREADPOOL_SIZE || '16', ...process.env, ...this.options.env },
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      this.child = child
      this.stopping = false
      let settled = false
      let cliCode: 'CliUnavailable' | 'CliIncompatible' | null = null
      let readyRefusal: string | null = null
      let rlOut: ReturnType<typeof createInterface> | null = null
      let rlErr: ReturnType<typeof createInterface> | null = null
      const cleanupReaders = () => { rlOut?.close(); rlErr?.close() }
      const timer = setTimeout(() => {
        fail(new Error(`The Connect host did not start within ${Math.round(this.options.readyTimeoutMs / 1000)} s.`))
        try { child.stdin?.end() } catch { /* ignore */ }
        child.kill('SIGKILL')
      }, this.options.readyTimeoutMs)
      timer.unref?.()

      const fail = (error: Error) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        cleanupReaders()
        const message = cliCode === 'CliUnavailable'
          ? 'LayerFS CLI unavailable. Set LAYERFS_CONNECT_CLI to an absolute pinned LayerFS binary path, then restart Connect.'
          : cliCode === 'CliIncompatible'
            ? 'LayerFS CLI incompatible. Configure a supported pinned LAYERFS_CONNECT_DAEMON and restart Connect.'
            : safeMessage(error.message, 'The Connect host did not start.')
        if (this.generation === gen) {
          this.endpoint = null
          this.starting = null
          this.setState('offline', message)
        }
        reject(new Error(message))
      }

      rlErr = createInterface({ input: child.stderr! })
      rlErr.on('line', (line) => {
        if (/\bcode:\s*['"]CliUnavailable['"]/.test(line)) cliCode = 'CliUnavailable'
        else if (/\bcode:\s*['"]CliIncompatible['"]/.test(line)) cliCode = 'CliIncompatible'
        if (line.trim() && !/\[host\] listening/.test(line)) process.stderr.write(`${redactHostText(line).slice(0, 500)}\n`)
      })
      rlOut = createInterface({ input: child.stdout! })
      rlOut.on('line', (line) => {
        if (!settled) {
          try {
            const ready = JSON.parse(line) as { ready?: boolean; url?: string; token?: string; error?: string }
            if (ready.ready && typeof ready.url === 'string' && typeof ready.token === 'string' && ready.url.startsWith('http://127.0.0.1:')) {
              settled = true
              clearTimeout(timer)
              // only the first line was parsed above; keep reading later log lines without resolving again
              this.endpoint = { url: ready.url, token: ready.token }
              if (this.generation === gen) {
                this.starting = null
                this.sseAttempts = 0
                this.setState('connected', null)
                // Event stream may have been waiting on startup; (re)open now.
                if (this.eventListeners.size > 0 && !this.sseController && !this.sseActive) {
                  this.clearSseTimer()
                  this.sseTimer = setTimeout(() => { this.sseTimer = null; this.openEvents() }, 0)
                  this.sseTimer.unref?.()
                }
              }
              resolve(this.endpoint)
            } else {
              readyRefusal = safeMessage(ready.error, 'The Connect host refused to start.')
              child.kill('SIGKILL')
            }
          } catch {
            // Non-JSON stdout line: ignore its contents; only count it as malformed after startup settles.
            readyRefusal = 'The Connect host printed an unexpected startup line.'
          }
          return
        }
        // Subsequent stdout lines are logs; never print tokens.
        process.stdout.write(`${redactHostText(line).slice(0, 500)}\n`)
      })
      child.on('error', (error) => {
        fail(new Error(`The Connect host could not start: ${safeMessage(error.message, 'process spawn failed')}`))
      })
      child.on('close', (code, signal) => {
        clearTimeout(timer)
        cleanupReaders()
        const wasCurrent = this.child === child
        if (wasCurrent) this.child = null
        if (this.endpoint && !this.stopping) this.endpoint = null
        const wasReady = settled && readyRefusal === null && code !== null && this.state.state === 'connected'
        if (!settled) {
          fail(new Error(readyRefusal ?? (signal ? `The Connect host exited (${signal}).` : `The Connect host exited (${code ?? 'unknown'}).`)))
          return
        }
        if (this.closed || this.stopping || !wasCurrent || this.generation !== gen) return
        if (wasReady || this.endpoint === null) {
          this.endpoint = null
          this.setState('offline', 'The Connect host process exited. Restart the host to continue.')
        }
      })
    })
    this.starting = promise
    promise.catch(() => {})
    return promise
  }

  async start(): Promise<HostBridgeState> {
    try { await this.ensureStarted() } catch { /* state carries the safe reason */ }
    return this.getState()
  }

  async request(req: BridgeRequest): Promise<BridgeResponse> {
    if (!validateBridgeRequest(req)) {
      return { ok: false, error: { code: 'invalid-request', message: 'The request was rejected by bridge validation.', status: 400 } }
    }
    let endpoint: Endpoint
    try {
      endpoint = await this.ensureStarted()
    } catch (error) {
      return { ok: false, error: { code: 'host-offline', message: safeMessage(error instanceof Error ? error.message : '', 'The Connect host is offline.'), status: 0 } }
    }
    const actionHeader = encodeBridgeAction(req.action)
    try {
      const res = await fetch(`${endpoint.url}${req.path}`, {
        method: req.method,
        headers: {
          authorization: `Bearer ${endpoint.token}`,
          accept: 'application/json',
          ...(req.body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(actionHeader ? { 'x-lfs-action': actionHeader } : {}),
        },
        body: req.body === undefined ? undefined : JSON.stringify(req.body),
        signal: AbortSignal.timeout(this.options.requestTimeoutMs),
      })
      const value = await res.json().catch(() => null) as Record<string, unknown> | null
      if (!res.ok) {
        if (res.status === 401 && this.endpoint === endpoint) {
          // Token mismatch means this process is no longer the one we think it is.
          this.setState('reconnecting', 'The host session changed; reconnecting.')
        }
        const body = value ?? {}
        return {
          ok: false,
          error: {
            code: typeof body.code === 'string' ? body.code : 'host-error',
            message: safeMessage(body.message, `The host refused the request (${res.status}).`),
            status: res.status,
            ...(body.detail !== undefined ? { detail: body.detail } : {}),
            ...(body.conversion === true ? { conversion: true } : {}),
          },
        }
      }
      if (this.state.state !== 'connected' && this.child) this.setState('connected', null)
      return { ok: true, status: res.status, data: value }
    } catch {
      if (!this.closed && !this.stopping) this.setState('reconnecting', 'The Connect host did not respond to a request.')
      return { ok: false, error: { code: 'host-offline', message: 'The Connect host did not respond.', status: 0 } }
    }
  }

  private stopChild(child: ChildProcess | null): Promise<void> {
    if (!child || (child.exitCode !== null || child.signalCode !== null)) return Promise.resolve()
    return new Promise((resolve) => {
      let done = false
      const finish = () => {
        if (done) return
        done = true
        clearTimeout(timer)
        clearTimeout(killTimer)
        if (this.stopTimer === timer) this.stopTimer = null
        resolve()
      }
      const timer = setTimeout(finish, 8000)
      const killTimer = setTimeout(() => {
        try { child.kill('SIGKILL') } catch { /* ignore */ }
      }, 4000)
      timer.unref?.()
      killTimer.unref?.()
      if (this.stopTimer !== timer) this.stopTimer = timer
      child.once('close', finish)
      try { child.stdin?.end() } catch { /* ignore */ }
      try { child.kill('SIGTERM') } catch { finish() }
    })
  }

  async restart(): Promise<void> {
    if (this.closed) return
    this.stopping = true
    this.generation++
    this.clearSseTimer()
    this.sseController?.abort()
    this.sseController = null
    this.sseAttempts = 0
    this.lastEventId = null
    this.setState('starting', null)
    const old = this.child
    this.child = null
    this.endpoint = null
    this.starting = null
    await this.stopChild(old)
    this.stopping = false
    await this.start()
    if (this.eventListeners.size > 0 && this.state.state === 'connected') this.openEvents()
  }

  async stop(): Promise<void> {
    if (this.closed) return
    this.closed = true
    this.stopping = true
    this.closeEvents()
    for (const listener of [...this.stateListeners]) {
      try { listener({ state: 'stopped', lastError: null }) } catch { /* ignore */ }
    }
    this.stateListeners.clear()
    this.eventListeners.clear()
    const old = this.child
    this.child = null
    this.endpoint = null
    await this.stopChild(old)
  }
}
