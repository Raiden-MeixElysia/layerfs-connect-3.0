import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  BrowserWindow,
  Menu,
  app,
  dialog,
  ipcMain,
  nativeTheme,
  shell,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
  type WebContents,
} from 'electron'
import { HostClient } from './host-client'
import { validateBridgeRequest, type BridgeRequest } from '../shared/connect-bridge'

const ICON = join(__dirname, '../../resources/icon.png')

function platformStateDir(): string {
  if (process.env.LFS_STATE || process.env.LAYERFS_CONNECT_STATE) return (process.env.LFS_STATE || process.env.LAYERFS_CONNECT_STATE)!
  if (process.platform === 'win32') return join(process.env.APPDATA || app.getPath('appData'), 'LayerFS Connect')
  if (process.platform === 'darwin') return join(app.getPath('home'), 'Library', 'Application Support', 'LayerFS Connect')
  return join(process.env.XDG_DATA_HOME || join(app.getPath('home'), '.local', 'share'), 'layerfs-connect')
}

function hostOptions() {
  const hostDir = app.isPackaged
    ? join(app.getAppPath().replace(/app\.asar$/, 'app.asar.unpacked'), 'host')
    : join(app.getAppPath(), 'host')
  const runtimeDir = app.isPackaged ? join(process.resourcesPath, 'runtime') : join(app.getAppPath(), 'resources', 'runtime')
  const bundledNode = join(runtimeDir, process.platform === 'win32' ? 'node.exe' : 'node')
  const command = process.env.LAYERFS_CONNECT_NODE || (existsSync(bundledNode) ? bundledNode : process.execPath)
  const bundledCli = join(runtimeDir, 'bin', process.platform === 'win32' ? 'layerfs.exe' : 'layerfs')
  const bundledDaemon = join(runtimeDir, 'bin', process.platform === 'win32' ? 'layerfs-daemon.exe' : 'layerfs-daemon')
  const env: NodeJS.ProcessEnv = { ...process.env }
  if (!env.LAYERFS_CONNECT_CLI && existsSync(bundledCli)) env.LAYERFS_CONNECT_CLI = bundledCli
  if (!env.LAYERFS_CONNECT_DAEMON && existsSync(bundledDaemon)) env.LAYERFS_CONNECT_DAEMON = bundledDaemon
  return { command, args: [join(hostDir, 'main.js'), '--state', platformStateDir()], cwd: app.getAppPath(), env }
}

let hostClient: HostClient | null = null
const eventSubscribers = new Set<WebContents>()
const stateSubscribers = new Set<WebContents>()
const watchedSenders = new WeakSet<WebContents>()
let unsubscribeEvents: (() => void) | null = null

function broadcast(targets: Set<WebContents>, channel: string, payload: unknown): void {
  for (const sender of [...targets]) {
    if (sender.isDestroyed()) { targets.delete(sender); continue }
    sender.send(channel, payload)
  }
}

function getHostClient(): HostClient {
  if (!hostClient) {
    hostClient = new HostClient(hostOptions())
    hostClient.onState((state) => broadcast(stateSubscribers, 'connect:state', state))
  }
  return hostClient
}

function watchSender(sender: WebContents): void {
  if (watchedSenders.has(sender)) return
  watchedSenders.add(sender)
  sender.once('destroyed', () => {
    eventSubscribers.delete(sender)
    stateSubscribers.delete(sender)
    if (eventSubscribers.size === 0 && unsubscribeEvents) {
      unsubscribeEvents()
      unsubscribeEvents = null
    }
  })
}

function assertSender(event: IpcMainInvokeEvent): WebContents {
  const owner = BrowserWindow.fromWebContents(event.sender)
  if (!owner || owner.isDestroyed() || event.sender !== owner.webContents || event.senderFrame !== event.sender.mainFrame) {
    throw new Error('Rejected IPC call from an unauthorized frame or window.')
  }
  watchSender(event.sender)
  return event.sender
}

function registerIpc(): void {
  ipcMain.handle('connect:choose-directory', async (event, defaultPath?: unknown, locale?: unknown) => {
    assertSender(event)
    const owner = BrowserWindow.fromWebContents(event.sender)!
    owner.focus()
    const result = await dialog.showOpenDialog(owner, {
      title: locale === 'zh-CN' ? '选择工作目录' : 'Choose working directory',
      buttonLabel: locale === 'zh-CN' ? '使用此文件夹' : 'Use folder',
      ...(typeof defaultPath === 'string' && defaultPath.length <= 1024 ? { defaultPath } : {}),
      properties: ['openDirectory', 'createDirectory'],
    })
    return result.canceled ? null : result.filePaths[0] ?? null
  })
  ipcMain.handle('connect:request', async (event, payload: unknown) => {
    assertSender(event)
    if (!validateBridgeRequest(payload)) {
      return { ok: false, error: { code: 'invalid-request', message: 'Invalid bridge request.', status: 400 } }
    }
    return getHostClient().request(payload as BridgeRequest)
  })
  ipcMain.handle('connect:events-subscribe', (event) => {
    const sender = assertSender(event)
    eventSubscribers.add(sender)
    if (!unsubscribeEvents) {
      unsubscribeEvents = getHostClient().onEvent((value) => broadcast(eventSubscribers, 'connect:event', value))
    }
    return true
  })
  ipcMain.handle('connect:events-unsubscribe', (event) => {
    const sender = assertSender(event)
    eventSubscribers.delete(sender)
    if (eventSubscribers.size === 0 && unsubscribeEvents) {
      unsubscribeEvents()
      unsubscribeEvents = null
    }
    return true
  })
  ipcMain.handle('connect:state-subscribe', (event) => {
    const sender = assertSender(event)
    stateSubscribers.add(sender)
    return getHostClient().getState()
  })
  ipcMain.handle('connect:state-unsubscribe', (event) => {
    const sender = assertSender(event)
    stateSubscribers.delete(sender)
    return true
  })
  ipcMain.handle('connect:get-state', (event) => {
    assertSender(event)
    return getHostClient().getState()
  })
  ipcMain.handle('connect:restart-host', async (event) => {
    assertSender(event)
    await getHostClient().restart()
  })
}

function buildMenu() {
  const isMac = process.platform === 'darwin'
  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    { role: 'fileMenu' },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

const WINDOW_STATE_FILE = 'window-bounds.json'
function readWindowBounds(): Electron.Rectangle | undefined {
  try {
    const raw = JSON.parse(readFileSync(join(app.getPath('userData'), WINDOW_STATE_FILE), 'utf8')) as Partial<Electron.Rectangle>
    if ([raw.x, raw.y, raw.width, raw.height].every((n) => typeof n === 'number' && Number.isFinite(n)) && raw.width! >= 900 && raw.height! >= 600) {
      return raw as Electron.Rectangle
    }
  } catch { /* defaults */ }
  return undefined
}
function saveWindowBounds(win: BrowserWindow): void {
  if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return
  try { writeFileSync(join(app.getPath('userData'), WINDOW_STATE_FILE), JSON.stringify(win.getBounds()), 'utf8') } catch { /* non-fatal */ }
}

let mainWindow: BrowserWindow | null = null

function createWindow(): BrowserWindow {
  const isMac = process.platform === 'darwin'
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    ...readWindowBounds(),
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: isMac ? '' : 'LayerFS Connect',
    icon: ICON,
    backgroundColor: isMac ? '#00000000' : '#F4F4F2',
    vibrancy: isMac ? 'sidebar' : undefined,
    visualEffectState: isMac ? 'active' : undefined,
    titleBarStyle: 'hidden',
    trafficLightPosition: isMac ? { x: 16, y: 16 } : undefined,
    titleBarOverlay: isMac ? false : { color: '#F4F4F2', symbolColor: '#18181b', height: 38 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  mainWindow = win
  win.on('close', () => saveWindowBounds(win))
  win.on('closed', () => { if (mainWindow === win) mainWindow = null })

  if (!isMac && win.setTitleBarOverlay) {
    nativeTheme.on('updated', () => {
      if (!win.isDestroyed()) win.setTitleBarOverlay({ color: '#F4F4F2', symbolColor: '#18181b', height: 38 })
    })
  }

  win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    const devServer = process.env.ELECTRON_RENDERER_URL
    const allowed = devServer ? url.startsWith(devServer) : url.startsWith('file://')
    if (!allowed) event.preventDefault()
  })

  const shot = process.env.CONNECT_SHOT
  if (shot && !app.isPackaged) {
    win.once('ready-to-show', () => {
      setTimeout(async () => {
        const image = await win.webContents.capturePage()
        await writeFile(shot, image.toPNG())
        app.quit()
      }, Number(process.env.CONNECT_SHOT_DELAY ?? 1000))
    })
  }

  const view = app.isPackaged ? undefined : process.env.CONNECT_VIEW
  const devServer = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devServer) {
    void win.loadURL(view ? `${devServer}#${view}` : devServer)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), view ? { hash: view } : undefined)
  }
  return win
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  let quitting = false
  app.on('before-quit', (event) => {
    if (quitting) return
    event.preventDefault()
    quitting = true
    void (hostClient ? hostClient.stop() : Promise.resolve()).finally(() => app.quit())
  })

  void app.whenReady().then(() => {
    registerIpc()
    if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(ICON)
    nativeTheme.themeSource = 'light'
    buildMenu()
    const client = getHostClient()
    void client.start()
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
