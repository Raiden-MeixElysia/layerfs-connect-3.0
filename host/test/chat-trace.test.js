// A recorded session's Trace (sessions/trace.js): saved branch entries and its
// LayerFS trace lines read as Trace rows (sessions/trajectory.js).
//   node --test host/test/chat-trace.test.js
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chatTrace } from '../sessions/trace.js'

const ts = (n) => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString()
const msg = (id, n, message) => ({ type: 'message', id, timestamp: ts(n), message })

test('each tool call is a step with its LayerFS calls, exit and auto-checkpoints', () => {
  const dir = mkdtempSync(join(tmpdir(), 'chat-trace-'))
  try {
    mkdirSync(join(dir, 'traces'))
    const line = (o) => JSON.stringify({ layerfs_trace: 1, step: 'root:call-1', start: ts(3), ...o })
    writeFileSync(join(dir, 'traces', 'root.jsonl'), [
      line({ id: 'a', method: 'branch.fork', args: { branch: 'feature' }, phase: 'start' }),
      line({ id: 'a', method: 'branch.fork', args: { branch: 'feature' }, phase: 'end', ok: true, kind: 'Forked', ms: 2.4 }),
      line({ id: 'b', method: 'fs.apply', args: { branch: 'feature', path: '/a' }, phase: 'end', ok: false, code: 'CONFLICT', ms: 5 }),
      JSON.stringify({ layerfs_trace: 1, step: 'helper:call-9', id: 'c', method: 'x.y', phase: 'end', ok: true }),
      '{"layerfs_trace":1,"step":"root:call-1","id":"d"', // a line being written
    ].join('\n'))
    const entries = [
      { type: 'model_change', id: 'm0', timestamp: ts(0), provider: 'p', modelId: 'one' },
      msg('s', 0, { role: 'system', content: 'You are…' }),
      msg('u', 1, { role: 'user', content: [{ type: 'text', text: 'Fork a branch' }] }),
      msg('a1', 2, { role: 'assistant', content: [{ type: 'toolCall', id: 'call-1', name: 'bash', arguments: { command: 'layerfs fork', description: 'Fork feature' } }], provider: 'p', model: 'one', usage: { input: 1200, output: 30 }, stopReason: 'toolUse', durationMs: 400 }),
      msg('r1', 4, { role: 'toolResult', toolCallId: 'call-1', toolName: 'bash', content: [{ type: 'text', text: 'out\n\nCommand exited with code 2' }], isError: true, durationMs: 1500 }),
      msg('a2', 6, { role: 'assistant', content: [{ type: 'text', text: 'Done.' }], stopReason: 'stop' }),
    ]
    const record = { state: 'idle', created: Date.parse(ts(0)), updated: Date.parse(ts(7)), error: null }
    const page = chatTrace({ record, entries, dir })
    assert.deepEqual(page.records.map((r) => r.kind), ['system', 'user', 'assistant', 'tool', 'layerfs', 'layerfs', 'assistant'])
    const tool = page.records.find((r) => r.kind === 'tool')
    assert.deepEqual([tool.title, tool.exitCode, tool.status, tool.calls], ['Fork feature', 2, 'failed', 2])
    assert.equal(tool.output, 'out\n\nCommand exited with code 2')
    assert.deepEqual(tool.checkpoints, [1])
    assert.deepEqual(tool.writes.map((w) => [w.kind, w.status, w.checkpoint]), [['fork', 'ok', 1], ['file', 'failed', null]])
    const [fork, apply] = page.records.filter((r) => r.kind === 'layerfs')
    assert.deepEqual([fork.title, fork.outcome, fork.parent], ['branch.fork', 'Forked', tool.id])
    assert.deepEqual([apply.status, apply.outcome], ['failed', 'CONFLICT'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
