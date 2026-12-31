import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { HostClient } from './src/main/host-client'
import { validateBridgeRequest, type BridgeRequest } from './src/shared/connect-bridge'

const DEV_ORIGINS = new Set(['http://127.0.0.1:1025', 'http://localhost:1025'])

function sameOrigin(req: IncomingMessage): boolean {
  if (req.headers['sec-fetch-site'] === 'cross-site') return false
  const origin = req.headers.origin
  return !origin || DEV_ORIGINS.has(origin)
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buf.length
    if (size > 8 * 1024 * 1024) throw Object.assign(new Error('Request body too large.'), { status: 413 })
    chunks.push(buf)
  }
  if (!chunks.length) return {}
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch {
    throw Object.assign(new Error('Invalid JSON body.'), { status: 400 })
  }
}

function previewHost(): Plugin {
  let client: HostClient | null = null
  let disposed = false
  const getClient = () => {
    if (disposed) throw new Error('The preview host plugin is disposed.')
    if (!client) {
      const stateDir = process.env.LFS_STATE || mkdtempSync(join(tmpdir(), 'lfs-connect-preview-'))
      client = new HostClient({
        command: process.execPath,
        args: [resolve(import.meta.dirname, 'host/main.js'), '--state', stateDir],
        cwd: import.meta.dirname,
        env: { ...process.env },
      })
    }
    return client
  }

  const sseClients = new Set<ServerResponse>()
  let unsubscribeEvents: (() => void) | null = null
  let unsubscribeState: (() => void) | null = null
  let heartbeat: ReturnType<typeof setInterval> | null = null
  let cleaned = false

  const stopStreams = () => {
    unsubscribeEvents?.()
    unsubscribeEvents = null
    unsubscribeState?.()
    unsubscribeState = null
    if (heartbeat) { clearInterval(heartbeat); heartbeat = null }
  }
  const cleanupAll = () => {
    if (cleaned) return
    cleaned = true
    disposed = true
    stopStreams()
    for (const res of [...sseClients]) { try { res.end() } catch { /* closed */ } }
    sseClients.clear()
    void client?.stop()
  }
  const openStreamsIfNeeded = (owner: HostClient) => {
    if (unsubscribeEvents || cleaned) return
    unsubscribeEvents = owner.onEvent((event) => {
      const payload = `data: ${JSON.stringify(event)}\n\n`
      for (const res of [...sseClients]) {
        try { res.write(payload) } catch { sseClients.delete(res) }
      }
    })
    unsubscribeState = owner.onState((state) => {
      const payload = `event: state\ndata: ${JSON.stringify(state)}\n\n`
      for (const res of [...sseClients]) {
        try { res.write(payload) } catch { sseClients.delete(res) }
      }
    })
    heartbeat = setInterval(() => {
      for (const res of [...sseClients]) { try { res.write(': heartbeat\n\n') } catch { sseClients.delete(res) } }
    }, 15_000)
    heartbeat.unref?.()
  }

  return {
    name: 'lfs-root-preview-host',
    apply: 'serve',
    configureServer(server) {
      server.httpServer?.once('close', cleanupAll)
      server.middlewares.use('/__preview/', async (req, res) => {
        try {
          if (!sameOrigin(req)) { sendJson(res, 403, { error: 'cross-origin request refused' }); return }
          const url = new URL(req.url ?? '/', 'http://127.0.0.1')
          if (url.pathname === '/request' && req.method === 'POST') {
            const body = await readJson(req)
            if (!validateBridgeRequest(body)) { sendJson(res, 200, { ok: false, error: { code: 'invalid-request', message: 'Invalid bridge request.', status: 400 } }); return }
            const reply = await getClient().request(body as BridgeRequest)
            sendJson(res, 200, reply)
            return
          }
          if (url.pathname === '/status' && req.method === 'GET') {
            sendJson(res, 200, getClient().getState())
            return
          }
          if (url.pathname === '/restart' && req.method === 'POST') {
            const owner = getClient()
            void owner.restart()
            sendJson(res, 200, { ok: true, state: owner.getState() })
            return
          }
          if (url.pathname === '/choose-directory' && req.method === 'POST') {
            sendJson(res, 200, null)
            return
          }
          if (url.pathname === '/events' && req.method === 'GET') {
            const owner = getClient()
            res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', connection: 'keep-alive' })
            res.write(': connected\n\n')
            res.write(`event: state\ndata: ${JSON.stringify(owner.getState())}\n\n`)
            sseClients.add(res)
            openStreamsIfNeeded(owner)
            const done = () => {
              if (!sseClients.delete(res)) return
              try { res.end() } catch { /* closed */ }
              if (sseClients.size === 0) stopStreams()
            }
            req.on('close', done)
            res.on('close', done)
            res.on('error', done)
            return
          }
          sendJson(res, 404, { error: 'not found' })
        } catch (error) {
          const status = (error as { status?: number })?.status ?? 503
          sendJson(res, status, { error: status === 413 || status === 400 ? (error as Error).message : 'Preview host request failed.' })
        }
      })
    },
    async closeBundle() {
      cleanupAll()
    },
    transformIndexHtml(html) {
      const devCsp = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' ws://127.0.0.1:1025 ws://localhost:1025"
      const withCsp = html.replace(
        /(<meta\s+http-equiv="Content-Security-Policy"\s+content=")[^"]*(")/i,
        `$1${devCsp}$2`,
      )
      const bridgeTag = '<script type="module" src="/preview-bridge.ts"></script>'
      return withCsp.includes('</head>')
        ? withCsp.replace('</head>', `    ${bridgeTag}\n  </head>`)
        : `${bridgeTag}${withCsp}`
    },
  }
}

export default defineConfig({
  root: resolve(import.meta.dirname, 'src/renderer'),
  envDir: import.meta.dirname,
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src/renderer/src'),
      '@shared': resolve(import.meta.dirname, 'src/shared'),
    },
  },
  plugins: [react(), tailwindcss(), previewHost()],
  server: {
    host: '127.0.0.1',
    port: 1025,
    strictPort: true,
    fs: { allow: [import.meta.dirname] },
  },
})
