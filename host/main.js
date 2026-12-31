// LayerFS Connect Host entry:
//   node host/main.js [--state <dir>] [--port <n>]
// Serves LayerFS project, Store, Doctor and CLI activity routes plus read-only
// session journal routes on 127.0.0.1. It never starts an agent runtime.
// On stdout it prints one line once listening:
// {"ready":true,"url","token","mode"} or {"ready":false,"error"} and exits 1.
// Logs go to stderr. It exits when stdin closes or on SIGTERM/SIGINT.
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { resolveSpec } from './config.js'
import { closeStores, recordNativeDaemon } from './layerfs.js'
import { Projects } from './projects.js'
import { createHostServer, listen, newToken } from './server.js'
import { Machines } from './machines.js'
import { Storage } from './storage.js'
import { DoctorManager } from './doctor/manager.js'
import { configureActivity } from './activity/recorder.js'
import { SessionJournalService } from './sessions/service.js'

const CLOSE_MS = 30_000

const log = (line) => process.stderr.write(`${line}\n`)
for (const stream of [process.stdout, process.stderr]) stream.on('error', () => {})

/** `--state <dir>` and `--port <n>` (also `--name=value`). */
function parseArgs(argv) {
  const options = {}
  for (let i = 0; i < argv.length; i++) {
    const [flag, inline] = argv[i].split(/=(.*)/s, 2)
    if (flag !== '--state' && flag !== '--port') throw new Error(`unknown argument ${argv[i]}`)
    const value = inline ?? argv[++i]
    if (value === undefined) throw new Error(`${flag} needs a value`)
    options[flag.slice(2)] = value
  }
  if (options.port !== undefined && !/^\d+$/.test(options.port)) throw new Error('--port must be a whole number')
  return { state: options.state, port: options.port === undefined ? 0 : Number(options.port) }
}

/** True when host.json names another process that is still alive. */
function liveOwner(file) {
  try {
    const { pid } = JSON.parse(readFileSync(file, 'utf8'))
    if (pid === process.pid) return false
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const spec = args.state ? resolveSpec(args.state) : resolveSpec()
  const activity = configureActivity(spec.state)
  const daemon = await recordNativeDaemon(spec)
  if (!daemon.recorded && !daemon.kept && daemon.why !== 'not macOS') log(`[host] the native daemon is not recorded: ${daemon.why}`)
  if (daemon.replaced) log(`[host] the recorded native daemon ${daemon.replaced} is not there; recorded ${spec.daemon}`)
  const projects = new Projects({ spec, daemon, log })
  const storage = new Storage({ spec, projects, log })
  projects.storeJoin = () => storage.projectJoin()
  const sessionRecords = new SessionJournalService({ state: spec.state, lfs: () => projects.lfs ?? null })
  const doctor = new DoctorManager({ spec })
  const token = newToken()
  const machines = new Machines({ spec, place: (store, machine) => storage.place(store, machine) })
  const dependencies = { token, projects, storage, machines, doctor, activity, sessionRecords, log }
  const server = createHostServer(dependencies)

  const endpoint = join(spec.state, 'host.json')
  let owned = false
  let closing = null
  const shutdown = (why) => {
    closing ??= (async () => {
      log(`[host] closing (${why})`)
      setTimeout(() => {
        log('[host] shutdown took too long; exiting')
        process.exit(1)
      }, CLOSE_MS).unref()
      await new Promise((resolve) => server.close(() => resolve()))
      storage.close()
      await sessionRecords.close().catch((error) => log(`[host] closing session journals: ${error.message}`))
      await projects.close()
      try {
        closeStores()
      } catch (error) {
        log(`[host] closing the Stores: ${error?.message ?? error}`)
      }
      if (owned) rmSync(endpoint, { force: true })
      await activity.flush()
      process.exit(0)
    })()
    return closing
  }
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.stdin.on('end', () => void shutdown('stdin closed'))
  process.stdin.on('close', () => void shutdown('stdin closed'))
  process.stdin.resume()

  const url = await listen(server, args.port)
  if (!liveOwner(endpoint)) {
    writeFileSync(endpoint, JSON.stringify({ url, token, pid: process.pid }), { mode: 0o600 })
    owned = true
  }
  process.stdout.write(`${JSON.stringify({ ready: true, url, token, mode: 'real' })}\n`)
  log(`[host] listening on ${url} (state ${spec.state}, LayerFS home ${spec.home})`)
}

main().catch((error) => {
  log(`[host] did not start: ${error?.stack ?? error}`)
  process.stdout.write(`${JSON.stringify({ ready: false, error: error?.message ?? String(error) })}\n`)
  process.exit(1)
})
