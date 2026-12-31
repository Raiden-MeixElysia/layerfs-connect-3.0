import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { SessionJournalService } from '../host/sessions/service.js'
import { createHostServer, listen, newToken } from '../host/server.js'

const PROJECT = 'store/proj'
const BRANCH = 'feat/x'
const C1 = `12${'1'.repeat(62)}`

function seedSession(state, id = 'sess-ext-1') {
  const dir = join(state, 'chats', id)
  mkdirSync(join(dir, 'traces'), { recursive: true })
  writeFileSync(join(dir, 'chat.json'), JSON.stringify({
    id,
    title: 'External agent session',
    project: PROJECT,
    cwd: '/work/project',
    created: Date.UTC(2026, 11, 30, 10, 0, 0),
    updated: Date.UTC(2026, 11, 30, 10, 5, 0),
    state: 'running',
    execution: { phase: 'running', turns: 1, toolCalls: 1 },
    workspace: { branch: BRANCH, path: '/work/project', head: C1 },
  }))
  const ts = (s) => new Date(Date.UTC(2026, 11, 30, 10, 0, s)).toISOString()
  const entries = [
    { type: 'session', id: 'header', timestamp: ts(0) },
    { type: 'message', id: 'u1', parentId: 'header', timestamp: ts(1), message: { role: 'user', content: [{ type: 'text', text: 'Write a file on feat/x' }] } },
    {
      type: 'message', id: 'a1', parentId: 'u1', timestamp: ts(2),
      message: { role: 'assistant', content: [{ type: 'toolCall', id: 'call-1', name: 'bash', arguments: { command: 'layerfs file write', description: 'Write /a.txt' } }] },
    },
    {
      type: 'message', id: 'r1', parentId: 'a1', timestamp: ts(4),
      message: { role: 'toolResult', toolCallId: 'call-1', toolName: 'bash', content: [{ type: 'text', text: 'Committed' }], isError: false },
    },
  ]
  const sessionFile = join(dir, 'session.jsonl')
  writeFileSync(sessionFile, entries.map((e) => JSON.stringify(e)).join('\n') + '\n')
  writeFileSync(join(dir, 'traces', 'root.jsonl'), [
    JSON.stringify({ layerfs_trace: 1, step: 'root:call-1', start: ts(3), id: 'lf-1', method: 'file.write', args: { project: PROJECT, branch: BRANCH, path: '/a.txt' }, phase: 'end', ok: true, kind: 'Committed', ms: 12 }),
  ].join('\n') + '\n')
  return { dir, sessionFile }
}

test('SessionJournalService serves recorded sessions and commit attribution over read-only HTTP routes', async (t) => {
  const state = mkdtempSync(join(tmpdir(), 'lfs-journal-svc-'))
  seedSession(state)
  const service = new SessionJournalService({ state, lfs: () => null })
  const token = newToken()
  const projects = {
    status: async () => ({ platform: 'win32', missing: ['layerfs'] }),
    list: async () => [],
  }
  const server = createHostServer({ token, projects, sessionRecords: service })
  const url = await listen(server, 0)
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    await service.close()
    rmSync(state, { recursive: true, force: true })
  })

  const auth = { authorization: `Bearer ${token}` }
  const get = async (path, method = 'GET', body) => {
    const res = await fetch(url + path, {
      method,
      headers: body === undefined ? auth : { ...auth, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null }
  }

  await t.test('recorded session state is settled and normalized, never resumable', async () => {
    const list = await get('/api/sessions')
    assert.equal(list.status, 200)
    assert.equal(list.body.length, 1)
    assert.equal(list.body[0].id, 'sess-ext-1')
    assert.equal(list.body[0].state, 'idle')
    assert.equal(list.body[0].project, PROJECT)

    const detail = await get('/api/sessions/sess-ext-1')
    assert.equal(detail.status, 200)
    assert.equal(detail.body.recovery.canContinue, false)
    assert.deepEqual(detail.body.tools, [])
    assert.deepEqual(detail.body.approvals, [])

    const trace = await get('/api/sessions/sess-ext-1/trace')
    assert.equal(trace.status, 200)
    assert.ok(trace.body.records.some((r) => r.kind === 'tool' && r.callId === 'call-1'))
  })

  await t.test('operation journal links Commit to session and tool call and powers versionLinks', async () => {
    const rec = service.sessions.recorder('sess-ext-1', { agent_id: 'root', tool_call_id: 'call-1', entry_id: 'a1' }, 'sdk')
    await rec.record('file.write', { project: PROJECT, branch: BRANCH, path: '/a.txt', content: 'hello' }, () => ({ kind: 'Committed', branch: BRANCH, head: C1, commit: { id: C1 } }))
    service.sessions.index(service.records.get('sess-ext-1'))

    const journal = await get(`/api/sessions/journal?project=${encodeURIComponent(PROJECT)}`)
    assert.equal(journal.status, 200)
    assert.equal(journal.body.total, 1)
    const row = journal.body.items[0]
    assert.equal(row.sessionId, 'sess-ext-1')
    assert.equal(row.toolCallId, 'call-1')
    assert.equal(row.commitId, C1)
    assert.equal(row.branch, BRANCH)
    assert.equal(row.outcome, 'success')
    assert.equal(row.operation, 'file.write')
    assert.equal(row.source, 'local-agent')

    const links = await get(`/api/sessions/versions?project=${encodeURIComponent(PROJECT)}&commit=${C1}`)
    assert.equal(links.status, 200)
    assert.equal(links.body.producers.some((p) => p.session_id === 'sess-ext-1'), true)
  })

  await t.test('removed harness routes and chat mutations return 404 and never mutate state', async () => {
    for (const path of ['/api/agent/sessions', '/api/agent/journal', '/api/demos', '/api/runs', '/api/simulations', '/api/stores/s/backup']) {
      const res = await get(path)
      assert.equal(res.status, 404, `${path} -> ${res.status}`)
      assert.equal(res.body.code, 'not-found')
    }
    for (const [method, path] of [
      ['POST', '/api/sessions/sess-ext-1/prompt'],
      ['POST', '/api/sessions/sess-ext-1/stop'],
      ['POST', '/api/sessions/sess-ext-1/continue'],
      ['DELETE', '/api/sessions/sess-ext-1'],
      ['POST', '/api/agent/sessions/sess-ext-1/prompt'],
    ]) {
      assert.equal((await get(path, method, {})).status, 404, `${method} ${path}`)
    }
    assert.equal((await get('/api/sessions')).body.length, 1)
    const badImport = await get('/api/sessions/import', 'POST', { project: PROJECT, sessionId: '../evil' })
    assert.equal(badImport.status, 400)
  })

  await t.test('syncFromDisk picks up an external session record written after startup', async () => {
    seedSession(state, 'sess-ext-2')
    const list = (await get('/api/sessions')).body
    assert.equal(list.length, 2)
    assert.equal(list.some((s) => s.id === 'sess-ext-2'), true)
  })
})
