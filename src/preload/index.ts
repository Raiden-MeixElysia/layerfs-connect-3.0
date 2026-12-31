import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { validateBridgeRequest, type BridgeRequest, type BridgeResponse, type ConnectBridge, type HostBridgeState } from '../shared/connect-bridge'

const bridge: ConnectBridge = {
  platform: process.platform,
  arch: process.arch,
  mode: 'real',
  chooseDirectory: (defaultPath?: string, locale?: 'zh-CN' | 'en') =>
    ipcRenderer.invoke('connect:choose-directory', defaultPath, locale),
  request: (req: BridgeRequest): Promise<BridgeResponse> => {
    if (!validateBridgeRequest(req)) {
      return Promise.resolve({ ok: false, error: { code: 'invalid-request', message: 'Invalid bridge request.', status: 400 } })
    }
    return ipcRenderer.invoke('connect:request', req)
  },
  getHostState: (): Promise<HostBridgeState> => ipcRenderer.invoke('connect:get-state'),
  restartHost: (): Promise<void> => ipcRenderer.invoke('connect:restart-host'),
  onEvent: (listener: (event: unknown) => void): (() => void) => {
    const handler = (_event: IpcRendererEvent, value: unknown) => listener(value)
    ipcRenderer.on('connect:event', handler)
    void ipcRenderer.invoke('connect:events-subscribe')
    let active = true
    return () => {
      if (!active) return
      active = false
      ipcRenderer.removeListener('connect:event', handler)
      void ipcRenderer.invoke('connect:events-unsubscribe')
    }
  },
  onHostState: (listener: (state: HostBridgeState) => void): (() => void) => {
    let active = true
    const handler = (_event: IpcRendererEvent, value: HostBridgeState) => {
      if (active) listener(value)
    }
    ipcRenderer.on('connect:state', handler)
    void ipcRenderer.invoke('connect:state-subscribe')
      .then((state) => { if (active && state) listener(state as HostBridgeState) })
      .catch(() => {})
    return () => {
      if (!active) return
      active = false
      ipcRenderer.removeListener('connect:state', handler)
      void ipcRenderer.invoke('connect:state-unsubscribe')
    }
  },
}

contextBridge.exposeInMainWorld('connect', bridge)
