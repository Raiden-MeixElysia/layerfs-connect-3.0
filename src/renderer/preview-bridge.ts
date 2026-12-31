import type { BridgeRequest, BridgeResponse, ConnectBridge, HostBridgeState } from '@shared/connect-bridge'

const eventListeners = new Set<(event: unknown) => void>()
const stateListeners = new Set<(state: HostBridgeState) => void>()
let source: EventSource | null = null
let currentState: HostBridgeState = { state: 'starting', lastError: null }

function openStream(): void {
  if (source || (eventListeners.size === 0 && stateListeners.size === 0)) return
  source = new EventSource('/__preview/events')
  source.onmessage = (message) => {
    try {
      const event = JSON.parse(message.data)
      for (const listener of [...eventListeners]) listener(event)
    } catch { /* malformed frame ignored */ }
  }
  source.addEventListener('state', (message) => {
    try {
      currentState = JSON.parse((message as MessageEvent).data) as HostBridgeState
      for (const listener of [...stateListeners]) listener({ ...currentState })
    } catch { /* ignore */ }
  })
  source.onerror = () => {
    if (currentState.state !== 'offline') {
      currentState = { state: 'reconnecting', lastError: null }
      for (const listener of [...stateListeners]) listener({ ...currentState })
    }
  }
}

function closeStreamIfIdle(): void {
  if (source && eventListeners.size === 0 && stateListeners.size === 0) {
    source.close()
    source = null
  }
}

const bridge: ConnectBridge = {
  platform: new URLSearchParams(window.location.search).has('mac') || navigator.userAgent.includes('Mac') ? 'darwin' : 'win32',
  arch: 'x64',
  mode: 'real',
  chooseDirectory: () => Promise.resolve(null),
  request: async (req: BridgeRequest): Promise<BridgeResponse> => {
    const res = await fetch('/__preview/request', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(req),
    }).catch(() => null)
    if (!res) return { ok: false, error: { code: 'host-offline', message: 'The preview bridge is not reachable.', status: 0 } }
    const reply = await res.json().catch(() => null) as BridgeResponse | null
    return reply ?? { ok: false, error: { code: 'host-offline', message: 'Invalid preview bridge response.', status: res.status } }
  },
  onEvent: (listener) => {
    eventListeners.add(listener)
    openStream()
    return () => { eventListeners.delete(listener); closeStreamIfIdle() }
  },
  onHostState: (listener) => {
    stateListeners.add(listener)
    listener({ ...currentState })
    openStream()
    void fetch('/__preview/status').then((res) => res.json()).then((state: HostBridgeState) => {
      if (stateListeners.size > 0 && currentState.state === 'starting') {
        currentState = state
        listener({ ...currentState })
      }
    }).catch(() => {})
    return () => { stateListeners.delete(listener); closeStreamIfIdle() }
  },
  getHostState: async () => {
    const res = await fetch('/__preview/status').catch(() => null)
    return res ? ((await res.json()) as HostBridgeState) : currentState
  },
  restartHost: async () => {
    await fetch('/__preview/restart', { method: 'POST' }).catch(() => undefined)
  },
}

window.connect = bridge
