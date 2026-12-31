import assert from 'node:assert/strict'
import { join } from 'node:path'
import test from 'node:test'
import { resolveHostLaunch } from '../src/main/host-launch.ts'

const base = {
  appDir: '/app',
  hostDir: '/app/host',
  runtimeDir: '/app/resources/runtime',
  execPath: '/electron/electron',
  stateDir: '/data/state',
}

test('without bundled or configured Node, Host uses Electron execPath with ELECTRON_RUN_AS_NODE=1', () => {
  const inputEnv = { PATH: '/usr/bin' }
  const result = resolveHostLaunch({ ...base, platform: 'linux', env: inputEnv, exists: () => false })
  assert.equal(result.command, '/electron/electron')
  assert.deepEqual(result.args, [join('/app/host', 'main.js'), '--state', '/data/state'])
  assert.equal(result.cwd, '/app')
  assert.equal(result.env.ELECTRON_RUN_AS_NODE, '1')
  assert.equal(inputEnv.ELECTRON_RUN_AS_NODE, undefined)
})

test('configured Node binary takes precedence and removes ELECTRON_RUN_AS_NODE', () => {
  const present = new Set(['/app/resources/runtime/node.exe', '/custom/node.exe'])
  const result = resolveHostLaunch({
    ...base,
    platform: 'win32',
    env: { LAYERFS_CONNECT_NODE: '/custom/node.exe', ELECTRON_RUN_AS_NODE: '1' },
    exists: (path) => present.has(path),
  })
  assert.equal(result.command, '/custom/node.exe')
  assert.equal(result.env.ELECTRON_RUN_AS_NODE, undefined)
})

test('bundled Node and pinned CLI/daemon paths are used when present', () => {
  const present = new Set([
    join('/app/resources/runtime', 'node.exe'),
    join('/app/resources/runtime/bin', 'layerfs.exe'),
    join('/app/resources/runtime/bin', 'layerfs-daemon.exe'),
  ])
  const result = resolveHostLaunch({ ...base, platform: 'win32', env: {}, exists: (path) => present.has(path) })
  assert.equal(result.command, join('/app/resources/runtime', 'node.exe'))
  assert.equal(result.env.ELECTRON_RUN_AS_NODE, undefined)
  assert.equal(result.env.LAYERFS_CONNECT_CLI, join('/app/resources/runtime/bin', 'layerfs.exe'))
  assert.equal(result.env.LAYERFS_CONNECT_DAEMON, join('/app/resources/runtime/bin', 'layerfs-daemon.exe'))
})
