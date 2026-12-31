// server.js over stand-in projects, storage, machines and sessionRecords:
// auth, CORS, kept LayerFS and read-only session routes, removed harness and
// backup routes answering 404, errors and the event stream. No LayerFS.
//   node --test host/test/server.test.js
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { after, before, test } from 'node:test'
import { createHostServer, errorAnswer, listen, newToken, runtimeBusy } from '../server.js'

const calls = []
const record =
  (name, answer) =>
  (...args) => {
    calls.push([name, ...args])
    return typeof answer === 'function' ? answer(...args) : answer
  }
const refusal = (code, message) => Object.assign(new Error(message), { code })

const projects = {
  status: record('status', { platform: 'win32', missing: ['layerfs'] }),
  list: record('list', [{ name: 'shop', key: 'store/shop' }]),
  state: record('state', (name) => {
    if (name === 'gone') throw refusal('NoSuchProject', 'no LayerFS project named gone')
    return { project: { name } }
  }),
  file: record('file', () => {
    throw refusal('Binary', 'Binary: not text')
  }),
  remove: record('remove', (name) => ({ removed: true, name })),
  create: record('create', (body) => ({ id: 'init-1', source: body?.source ?? null })),
}

class FakeSessionRecords extends EventEmitter {
  list = record('sessions.list', () => [{ id: 's1', title: 'Recorded session', state: 'idle' }])
  journal = record('sessions.journal', (query) => ({ items: [], total: 0, errors: [], query }))
  versionLinks = record('sessions.versionLinks', (project, commit) => ({ project, commit, producers: [] }))
  portableSessions = record('sessions.portable', (project) => [{ session_id: 'saved-1', branch: 'connect.session.saved-1', head: null, valid: true, problem: null, local: false, project }])
  importSession = record('sessions.import', async (body) => ({ session: { id: body.sessionId, title: 'Imported' }, missingArtifacts: [], binding: null }))
  detail = record('sessions.detail', (id) => {
    if (id !== 's1') throw Object.assign(new Error(`No recorded session ${id}`), { status: 404 })
    return { id, title: 'Recorded session', recovery: { required: false, canContinue: false } }
  })
  trace = record('sessions.trace', (id, opts) => ({ id, opts, records: [], next: null }))
  operations = record('sessions.operations', (id, query) => ({ id, query, items: [], total: 0 }))
  operation = record('sessions.operation', (id, opId) => ({ id, operation_id: opId }))
  persistence = record('sessions.persistence', (id, action) => ({ id, action: action ?? null }))
}

const token = newToken()
const sessionRecords = new FakeSessionRecords()
const storage = {
  view: record('storage.view', () => ({ stores: [], jobs: [], buckets: [] })),
  push: record('storage.push', (id, machine) => ({ id: 'job-1', kind: 'push', store: id, target: machine })),
  backup: () => { throw new Error('storage.backup must never be routed') },
}
const machines = {
  view: record('machines.view', () => ({ available: true, machines: [] })),
  start: record('machines.start', (id) => ({ started: id })),
  create: () => { throw new Error('machines.create must never be routed') },
}
const logs = []
const server = createHostServer({ token, projects, storage, machines, sessionRecords, heartbeatMs: 50, log: (l) => logs.push(l) })
let url

before(async () => {
  url = await listen(server, 0)
})
after(() => new Promise((resolve) => server.close(resolve)))

const auth = { authorization: `Bearer ${token}` }
async function call(method, path, headers = auth, body) {
  const res = await fetch(url + path, {
    method,
    headers: body === undefined ? headers : { ...headers, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null }
}

test('the token is 32 random bytes as hex', () => {
  assert.match(token, /^[0-9a-f]{64}$/)
  assert.notEqual(newToken(), token)
})

test('every route needs the bearer token', async () => {
  for (const headers of [{}, { authorization: 'Bearer nope' }, { authorization: token }, { authorization: `Bearer ${token}x` }]) {
    const res = await call('GET', '/api/status', headers)
    assert.equal(res.status, 401)
    assert.equal(res.body.code, 'unauthorized')
  }
  assert.equal((await call('GET', `/api/status?token=${token}`, {})).status, 401)
  assert.equal((await call('GET', `/api/sessions?token=${token}`, {})).status, 401)
})

test('CORS: Authorization and Content-Type allowed, OPTIONS answered without a token', async () => {
  const res = await fetch(url + '/api/projects', { method: 'OPTIONS', headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'GET' } })
  assert.equal(res.status, 204)
  assert.equal(res.headers.get('access-control-allow-origin'), '*')
  assert.match(res.headers.get('access-control-allow-headers'), /Authorization/)
  assert.match(res.headers.get('access-control-allow-headers'), /Content-Type/)
  assert.equal((await call('GET', '/api/status')).headers.get('access-control-allow-origin'), '*')
  assert.equal((await call('GET', '/api/status', {})).headers.get('access-control-allow-origin'), '*')
})

test('project routes work and refusals answer { code, message } with their status', async () => {
  assert.deepEqual((await call('GET', '/api/projects')).body, [{ name: 'shop', key: 'store/shop' }])
  const gone = await call('GET', '/api/projects/gone')
  assert.equal(gone.status, 404)
  assert.deepEqual(gone.body, { code: 'NoSuchProject', message: 'no LayerFS project named gone' })
  const binary = await call('GET', '/api/projects/shop/file?path=/x')
  assert.equal(binary.status, 400)
  assert.equal(binary.body.code, 'Binary')
  assert.deepEqual((await call('DELETE', '/api/projects/store%2Fshop')).body, { removed: true, name: 'store/shop' })
  assert.deepEqual((await call('POST', '/api/projects', auth, { source: '/tmp/src' })).body, { id: 'init-1', source: '/tmp/src' })
  assert.equal((await call('PUT', '/api/projects')).status, 404)
})

test('read-only session journal routes go to sessionRecords, including deep operation ids', async () => {
  assert.deepEqual((await call('GET', '/api/sessions')).body, [{ id: 's1', title: 'Recorded session', state: 'idle' }])
  assert.deepEqual((await call('GET', '/api/sessions/journal?project=store%2Fapp')).body.query, { project: 'store/app' })
  const commit = 'a'.repeat(64)
  assert.deepEqual((await call('GET', `/api/sessions/versions?project=store%2Fapp&commit=${commit}`)).body, { project: 'store/app', commit, producers: [] })
  assert.equal((await call('GET', '/api/sessions/portable?project=store%2Fapp')).body[0].session_id, 'saved-1')
  const imported = await call('POST', '/api/sessions/import', auth, { project: 'store/app', sessionId: 'saved-1' })
  assert.equal(imported.status, 200)
  assert.equal(imported.body.session.id, 'saved-1')
  assert.deepEqual((await call('GET', '/api/sessions/s1')).body.recovery, { required: false, canContinue: false })
  assert.equal((await call('GET', '/api/sessions/nope')).status, 404)
  assert.equal((await call('GET', '/api/sessions/s1/trace?limit=10')).body.id, 's1')
  assert.deepEqual((await call('GET', '/api/sessions/s1/operations/op-42')).body, { id: 's1', operation_id: 'op-42' })
  assert.deepEqual((await call('GET', '/api/sessions/s1/persistence')).body, { id: 's1', action: null })
  assert.deepEqual((await call('POST', '/api/sessions/s1/persistence', auth, { action: 'reconcile' })).body, { id: 's1', action: 'reconcile' })
})

test('coding agent harness, chat mutation, demo, simulation, backup and bucket routes all answer 404', async () => {
  const removed = [
    ['GET', '/api/agent/sessions'],
    ['POST', '/api/agent/sessions'],
    ['GET', '/api/agent/journal'],
    ['POST', '/api/agent/sessions/s1/prompt'],
    ['POST', '/api/agent/sessions/s1/stop'],
    ['POST', '/api/agent/sessions/s1/continue'],
    ['GET', '/api/agent/models'],
    ['GET', '/api/agent/capabilities'],
    ['POST', '/api/agent/login'],
    ['GET', '/api/demos'],
    ['POST', '/api/demos/tour/runs'],
    ['GET', '/api/runs'],
    ['GET', '/api/runs/r1'],
    ['POST', '/api/runs/r1/stop'],
    ['DELETE', '/api/runs/r1'],
    ['GET', '/api/simulations'],
    ['POST', '/api/simulations'],
    ['GET', '/api/demo-presets'],
    ['GET', '/api/demo-runtime'],
    ['POST', '/api/sessions'],
    ['DELETE', '/api/sessions/s1'],
    ['POST', '/api/sessions/s1/prompt'],
    ['POST', '/api/sessions/s1/stop'],
    ['POST', '/api/sessions/s1/messages'],
    ['POST', '/api/stores/s1/backup'],
    ['POST', '/api/buckets'],
    ['GET', '/api/buckets/b1/files'],
    ['POST', '/api/buckets/b1/restore'],
    ['POST', '/api/storage/check'],
    ['POST', '/api/machines'],
    ['DELETE', '/api/machines/native'],
    ['POST', '/api/machines/native/stop'],
    ['POST', '/api/machines/native/update'],
    ['GET', '/api/platforms'],
    ['GET', '/api/nothing'],
  ]
  for (const [method, path] of removed) {
    const res = await call(method, path, auth, method === 'POST' ? {} : undefined)
    assert.equal(res.status, 404, `${method} ${path} should be 404, got ${res.status}`)
    assert.equal(res.body.code, 'not-found', `${method} ${path} code`)
  }
})

test('Storage and Store-target machine helpers stay available without Machine management', async () => {
  assert.deepEqual((await call('GET', '/api/storage')).body, { stores: [], jobs: [], buckets: [] })
  assert.deepEqual((await call('GET', '/api/machines')).body.machines, [])
  assert.deepEqual((await call('POST', '/api/machines/lima1/start')).body, { started: 'lima1' })
  assert.deepEqual((await call('POST', '/api/stores/s1/push', auth, { machine: 'lima1' })).body, { id: 'job-1', kind: 'push', store: 's1', target: 'lima1' })
})

test('without sessionRecords, session routes answer 503 rather than falling through', async (t) => {
  const bare = createHostServer({ token, projects })
  t.after(() => new Promise((resolve) => bare.close(resolve)))
  const bareUrl = await listen(bare, 0)
  const res = await fetch(`${bareUrl}/api/sessions`, { headers: auth })
  assert.equal(res.status, 503)
  assert.equal((await res.json()).code, 'session-journal-unavailable')
})

/** Reads an event stream until `enough(text)`; answers the text. */
async function readStream(path, enough, emit) {
  const controller = new AbortController()
  const res = await fetch(url + path, { headers: auth, signal: controller.signal })
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type'), /^text\/event-stream/)
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  const deadline = setTimeout(() => controller.abort(), 5000)
  try {
    while (!enough(text)) {
      const { value, done } = await reader.read()
      if (done) break
      text += decoder.decode(value, { stream: true })
      if (text.includes(': connected')) emit?.()
    }
  } finally {
    clearTimeout(deadline)
    controller.abort()
  }
  return text
}

test('the event stream forwards sessionRecords events and heartbeats, then cleans up', async () => {
  assert.equal((await call('GET', '/api/events', {})).status, 401)
  assert.equal((await call('GET', '/api/events?token=wrong', {})).status, 401)
  const before = sessionRecords.listenerCount('event')
  const payload = { type: 'session-journal', sessionId: 's1' }
  const text = await readStream(`/api/events?token=${token}`, (t) => t.includes('data: ') && t.includes(': heartbeat'), () => sessionRecords.emit('event', payload))
  assert.match(text, /^: connected\n\n/)
  assert.ok(text.includes(`data: ${JSON.stringify(payload)}\n\n`))
  assert.ok(text.includes(': heartbeat\n\n'))
  for (let i = 0; i < 50 && sessionRecords.listenerCount('event') > before; i++) await new Promise((r) => setTimeout(r, 20))
  assert.equal(sessionRecords.listenerCount('event'), before)
})

test('runtimeBusy reports project inits, storage jobs and doctor jobs only', () => {
  assert.deepEqual(runtimeBusy({}), [])
  const busy = runtimeBusy({
    projects: { inits: new Map([['i1', { ended: 123 }], ['i2', { ended: null }]]) },
    storage: { jobs: new Map([['j1', { ended: null }]]) },
    doctor: { jobs: new Map([['d1', { state: 'queued' }], ['d2', { state: 'done' }]]) },
  })
  assert.deepEqual(busy, ['project creation', 'storage job', 'Doctor job'])
})

test('errorAnswer preserves refusal codes, detail, conversion and statuses', () => {
  const busy = Object.assign(new Error('store s1 is busy: store.push holds it'), { code: 'Busy', detail: { entity: { kind: 'store', name: 's1' }, phase: 'send', op: 'o1' } })
  assert.deepEqual(errorAnswer(busy), { status: 409, body: { code: 'Busy', message: 'store s1 is busy: store.push holds it', detail: { entity: { kind: 'store', name: 's1' }, phase: 'send', op: 'o1' } } })
  const unresolved = Object.assign(new Error('see `layerfs store status s1`; clear it with a new push'), { code: 'Unresolved', detail: null })
  assert.deepEqual(errorAnswer(unresolved), { status: 409, body: { code: 'Unresolved', message: 'see `layerfs store status s1`; clear it with a new push' } })
  const conversion = Object.assign(new Error('/h has layout 2'), { code: 'InUse', detail: { related: [{ kind: 'sandbox', name: 'a1', why: 'runs on machine native' }] } })
  assert.equal(errorAnswer(conversion).body.conversion, true)
  assert.equal(errorAnswer(Object.assign(new Error('cli missing'), { code: 'CliUnavailable' })).status, 503)
})
