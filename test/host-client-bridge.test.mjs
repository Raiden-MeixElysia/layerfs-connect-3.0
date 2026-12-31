import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import test from 'node:test'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const root = mkdtempSync(join(tmpdir(), 'connect-bridge-test-'))
mkdirSync(join(root, 'shared'), { recursive: true })
mkdirSync(join(root, 'main'), { recursive: true })
writeFileSync(join(root, 'package.json'), JSON.stringify({ type: 'commonjs' }))
for (const [from, to] of [
  ['src/shared/connect-bridge.ts', 'shared/connect-bridge.js'],
  ['src/main/host-client.ts', 'main/host-client.js'],
]) {
  const source = readFileSync(resolve(from), 'utf8')
  writeFileSync(join(root, to), ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)
}
const { HostClient, redactHostText } = await import(pathToFileURL(join(root, 'main/host-client.js')).href)
const { validateBridgeRequest } = await import(pathToFileURL(join(root, 'shared/connect-bridge.js')).href)

test('bridge validation blocks non-API paths, traversal, arbitrary methods and event stream', () => {
  assert.equal(validateBridgeRequest({ method: 'GET', path: '/api/projects' }), true)
  assert.equal(validateBridgeRequest({ method: 'GET', path: '/api/sessions?limit=1' }), true)
  for (const bad of [
    { method: 'GET', path: '/api/agent/sessions?limit=1' },
    { method: 'GET', path: '/api/agent/sessions' },
    { method: 'GET', path: '/api/demos' },
    { method: 'POST', path: '/api/runs' },
    { method: 'GET', path: '/api/simulations' },
    { method: 'POST', path: '/api/buckets' },
    { method: 'GET', path: '/etc/passwd' },
    { method: 'GET', path: '/api/../host.json' },
    { method: 'GET', path: '/api/%2e%2e/host.json' },
    { method: 'GET', path: '/api/events' },
    { method: 'PUT', path: '/api/projects' },
    { method: 'GET', path: '/api/projects', body: {} },
    { method: 'GET', path: '/api/projects a b' },
    { method: 'GET', path: '/api/projects\\evil' },
  ]) assert.equal(validateBridgeRequest(bad), false, JSON.stringify(bad))
})

test('HostClient authenticates with Bearer header only, forwards validated action metadata and rotates tokens on restart', async (t) => {
  const script = join(root, 'fake-child.cjs')
  writeFileSync(script, [
    "const http = require('node:http');",
    "const token = 'tok-' + Math.random().toString(36).slice(2);",
    'const server = http.createServer((req, res) => {',
    "  const url = new URL(req.url, 'http://127.0.0.1');",
    "  if (url.searchParams.has('token') || req.headers.authorization !== 'Bearer ' + token) { res.writeHead(401); res.end('{\"code\":\"unauthorized\"}'); return; }",
    "  if (url.pathname === '/api/events') {",
    "    res.writeHead(200, { 'content-type': 'text/event-stream' });",
    "    res.write('data: {\"type\":\"hello\"}\\n\\n');",
    "    const timer = setInterval(() => res.write('data: {\"type\":\"tick\"}\\n\\n'), 40);",
    "    req.on('close', () => clearInterval(timer));",
    '    return;',
    '  }',
    "  res.writeHead(200, { 'content-type': 'application/json' });",
    "  res.end(JSON.stringify({ auth: req.headers.authorization === 'Bearer ' + token, action: req.headers['x-lfs-action'] || null, token }));",
    '});',
    "server.listen(0, '127.0.0.1', () => process.stdout.write(JSON.stringify({ ready: true, url: 'http://127.0.0.1:' + server.address().port, token, mode: 'real' }) + '\\n'));",
    "process.stdin.on('end', () => server.close(() => process.exit(0)));",
    'process.stdin.resume();',
  ].join('\n'))
  const client = new HostClient({ command: process.execPath, args: [script], readyTimeoutMs: 5000 })
  t.after(() => client.stop())
  const events = []
  const reply1 = await client.request({ method: 'POST', path: '/api/projects', body: { name: 'x' }, action: { id: 'a1', origin: 'user', label: 'Create project', sessionId: 's1' } })
  assert.equal(reply1.ok, true)
  assert.equal(reply1.data.auth, true)
  assert.equal(JSON.parse(decodeURIComponent(reply1.data.action)).sessionId, 's1')
  const firstToken = reply1.data.token

  const unsubscribe1 = client.onEvent((event) => events.push(event))
  const unsubscribe2 = client.onEvent(() => {})
  await new Promise((r) => setTimeout(r, 250))
  assert.ok(events.length >= 2)
  unsubscribe1()
  unsubscribe2()
  await new Promise((r) => setTimeout(r, 150))

  const rejected = await client.request({ method: 'GET', path: '/api/../../etc/passwd' })
  assert.equal(rejected.ok, false)
  assert.equal(rejected.error.code, 'invalid-request')

  await client.restart()
  const reply2 = await client.request({ method: 'GET', path: '/api/status' })
  assert.equal(reply2.ok, true)
  assert.notEqual(reply2.data.token, firstToken)
})

test('HostClient never leaks stderr secrets into startup errors or state, and classifies CLI startup failures safely', async (t) => {
  for (const [code, expected] of [
    ['CliUnavailable', /CLI unavailable.*LAYERFS_CONNECT_CLI.*restart/],
    ['CliIncompatible', /CLI incompatible.*LAYERFS_CONNECT_DAEMON.*restart/],
    [null, /The Connect host exited/],
  ]) {
    const fixture = mkdtempSync(join(root, 'fail-'))
    const script = join(fixture, 'fail.cjs')
    writeFileSync(script, `console.error('credential=TEST_CANARY token=abcdef0123456789');console.error(${JSON.stringify(code ? `  code: '${code}',` : 'unrelated failure')});process.exit(1)\n`)
    const client = new HostClient({ command: process.execPath, args: [script], readyTimeoutMs: 4000 })
    t.after(() => client.stop())
    const reply = await client.request({ method: 'GET', path: '/api/status' })
    assert.equal(reply.ok, false)
    assert.match(reply.error.message, expected)
    assert.doesNotMatch(reply.error.message, /TEST_CANARY|credential=|abcdef0123/)
    assert.doesNotMatch(JSON.stringify(client.getState()), /TEST_CANARY|credential=/)
  }
  assert.doesNotMatch(redactHostText('Authorization Bearer abcdef123 credential=secret token=tok123 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'), /secret|tok123|0123456789abcdef/)
})

test('real Connect host starts without LayerFS CLI, serves read-only session routes and answers structured CliUnavailable for LayerFS routes', async (t) => {
  const state = mkdtempSync(join(tmpdir(), 'lfs-real-bridge-'))
  const client = new HostClient({
    command: process.execPath,
    args: [resolve('host/main.js'), '--state', state],
    cwd: process.cwd(),
    env: { ...process.env, LAYERFS_CONNECT_CLI: join(state, 'missing-layerfs'), LAYERFS_CONNECT_DAEMON: '' },
    readyTimeoutMs: 25_000,
  })
  t.after(async () => { await client.stop(); rmSync(state, { recursive: true, force: true }) })
  const stateAfter = await client.start()
  assert.equal(stateAfter.state, 'connected')
  const sessions = await client.request({ method: 'GET', path: '/api/sessions' })
  assert.equal(sessions.ok, true)
  assert.deepEqual(sessions.data, [])
  const journal = await client.request({ method: 'GET', path: '/api/sessions/journal' })
  assert.equal(journal.ok, true)
  assert.deepEqual(journal.data, { items: [], total: 0, errors: [] })
  for (const path of ['/api/agent/sessions', '/api/demos', '/api/runs']) {
    const removed = await client.request({ method: 'GET', path })
    assert.equal(removed.ok, false)
    assert.equal(removed.error.code, 'invalid-request')
  }
  const projects = await client.request({ method: 'GET', path: '/api/projects' })
  assert.equal(projects.ok, false)
  assert.equal(projects.error.code, 'CliUnavailable')
  assert.equal(projects.error.status, 503)
  assert.doesNotMatch(JSON.stringify(client.getState()), /token/i)
})

test.after(() => rmSync(root, { recursive: true, force: true }))
