// Parse commands against discovery from the configured, pinned real CLI.
import { APP, requireRealBackend } from '../config.js'
import { discover } from './capabilities.js'
import { join } from 'node:path'
requireRealBackend()
export let table = []
export let tableError = null
try {
  table = (await discover({ cli: process.env.LAYERFS_CONNECT_CLI || join(APP, 'runtime/bin/layerfs') })).calls
} catch (error) {
  tableError = error
  process.stderr.write(`[host] LayerFS CLI discovery unavailable at startup (${error?.code === 'CliIncompatible' ? 'CliIncompatible' : 'CliUnavailable'}); starting Host in degraded mode.\n`)
}
