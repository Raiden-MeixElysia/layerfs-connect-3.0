import { join } from 'node:path'

export interface HostLaunchInput {
  appDir: string
  hostDir: string
  runtimeDir: string
  platform: NodeJS.Platform
  execPath: string
  stateDir: string
  env: NodeJS.ProcessEnv
  exists: (path: string) => boolean
}

export function resolveHostLaunch(input: HostLaunchInput): {
  command: string
  args: string[]
  cwd: string
  env: NodeJS.ProcessEnv
} {
  const isWindows = input.platform === 'win32'
  const bundledNode = join(input.runtimeDir, isWindows ? 'node.exe' : 'node')
  const bundledCli = join(input.runtimeDir, 'bin', isWindows ? 'layerfs.exe' : 'layerfs')
  const bundledDaemon = join(input.runtimeDir, 'bin', isWindows ? 'layerfs-daemon.exe' : 'layerfs-daemon')
  const nodeBinary = input.env.LAYERFS_CONNECT_NODE || (input.exists(bundledNode) ? bundledNode : null)
  const env: NodeJS.ProcessEnv = { ...input.env }
  if (nodeBinary) delete env.ELECTRON_RUN_AS_NODE
  else env.ELECTRON_RUN_AS_NODE = '1'
  if (!env.LAYERFS_CONNECT_CLI && input.exists(bundledCli)) env.LAYERFS_CONNECT_CLI = bundledCli
  if (!env.LAYERFS_CONNECT_DAEMON && input.exists(bundledDaemon)) env.LAYERFS_CONNECT_DAEMON = bundledDaemon
  return {
    command: nodeBinary ?? input.execPath,
    args: [join(input.hostDir, 'main.js'), '--state', input.stateDir],
    cwd: input.appDir,
    env,
  }
}
