// Connect's state folder and the one LayerFS 2.0 home in it
// (docs/layerfs-2.0-integration.md §6).
//   <state>            --state <dir>, LAYERFS_CONNECT_STATE, or ~/.layerfs-connect
//   <state>/home-2     the LayerFS 2.0 home (private: 0700). A non-empty folder
//                      without a 2.0 layerfs.json is refused rather than handed
//                      to LayerFS, whose first call would convert it in place.
//   <state>/host.json  the running host's url and token (main.js)
// Two dev settings name LayerFS builds Connect does not make, from the
// environment only:
//   LAYERFS_CONNECT_CLI     the native `layerfs` binary;
//                           default: runtime/bin/layerfs under the app root
//   LAYERFS_CONNECT_DAEMON  the macOS native daemon, recorded once on the
//                           home's `native` machine; default: beside the CLI
import { chmodSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** apps/connect */
export const APP = fileURLToPath(new URL('..', import.meta.url))

/** The 2.0 home's folder in Connect's state (the 1.1.0 home was `home`). */
export const HOME_DIR = 'home-2'

/** Reject retired mode settings before opening any real resources. */
export function requireRealBackend(value = process.env.LAYERFS_CONNECT_MODE) {
  if (value && value !== 'real') throw new Error('LAYERFS_CONNECT_MODE is retired; Connect only supports real LayerFS. Remove this setting before starting.')
}
export const defaultState = () => join(homedir(), '.layerfs-connect')

/**
 * @typedef {object} Spec
 * @property {string} state Connect's state folder
 * @property {string} home the LayerFS home
 * @property {string | null} cli the native `layerfs` binary, when found
 * @property {string | null} daemon the macOS native daemon to record, when found
 */

const file = (path) => (path && existsSync(path) ? path : null)

/** Resolves Connect's settings once; makes the state folder and a private home. */
export function resolveSpec(state = process.env.LAYERFS_CONNECT_STATE || defaultState()) {
  requireRealBackend()
  mkdirSync(state, { recursive: true, mode: 0o700 })
  const home = join(state, HOME_DIR)
  if (existsSync(home) && readdirSync(home).length && !existsSync(join(home, 'layerfs.json'))) {
    throw new Error(`${home} holds files but no LayerFS 2.0 layerfs.json: Connect does not hand an older home to LayerFS 2.0, whose first call would convert it`)
  }
  // LayerFS refuses a home other users can read
  mkdirSync(home, { recursive: true, mode: 0o700 })
  chmodSync(home, 0o700)
  const cli = process.env.LAYERFS_CONNECT_CLI || file(join(APP, 'runtime', 'bin', 'layerfs'))
  const daemon = process.env.LAYERFS_CONNECT_DAEMON || file(cli && join(dirname(cli), 'layerfs-daemon'))
  return { state, home, cli: cli || null, daemon: daemon || null }
}

/** A project key `<store>/<project>` as its parts; a bare name is refused, as 2.0 refuses it. LayerFS checks the names themselves. */
export function projectRef(key) {
  const text = String(key ?? '')
  const at = text.indexOf('/')
  const store = text.slice(0, at)
  const name = text.slice(at + 1)
  if (at <= 0 || !name || name.includes('/') || text.includes('\0')) {
    throw Object.assign(new Error(`${JSON.stringify(text)} is not a project key: write it as <store>/<project>`), { status: 400, code: 'InvalidInput' })
  }
  return { store, name, key: `${store}/${name}` }
}

/** The key of a project record (project.list/get: `project`, else `store/name`). */
export const keyOf = (p) => p.project ?? `${p.store}/${p.name}`
