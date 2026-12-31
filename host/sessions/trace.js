// Read-only Trace projection for a recorded session's saved branch entries
// and its LayerFS SDK trace lines. Adapted from the former chat trace module.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { traceCall } from './traces.js'
import { trajectory, writeNotes } from './trajectory.js'

const textOf = (content) => (typeof content === 'string' ? content : Array.isArray(content) ? content.filter((c) => c.type === 'text').map((c) => c.text).join('\n') : '')
const at = (entry) => Date.parse(entry?.timestamp) || entry?.message?.timestamp || null

/** One agent's LayerFS calls by tool call id: a call's end line replaces its start line. */
export function chatCalls(traceDir, agent = 'root') {
  const file = join(traceDir, `${agent}.jsonl`)
  const prefix = `${agent}:`
  const byStep = new Map()
  if (!existsSync(file)) return byStep
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    if (!raw.startsWith('{')) continue
    let line
    try { line = JSON.parse(raw) } catch { continue }
    if (line?.layerfs_trace !== 1 || typeof line.step !== 'string' || !line.step.startsWith(prefix)) continue
    const callId = line.step.slice(prefix.length)
    if (!byStep.has(callId)) byStep.set(callId, new Map())
    const calls = byStep.get(callId)
    if (line.phase === 'start' && calls.has(String(line.id))) continue
    calls.set(String(line.id), traceCall(line, agent))
  }
  return new Map([...byStep].map(([id, calls]) => [id, [...calls.values()]]))
}

function steps(entries, calls, running) {
  const out = []
  const results = new Map()
  for (const e of entries) if (e.type === 'message' && e.message?.role === 'toolResult') results.set(e.message.toolCallId, e)
  for (const e of entries) {
    if (e.type !== 'message' || e.message?.role !== 'assistant' || !Array.isArray(e.message.content)) continue
    for (const call of e.message.content.filter((b) => b.type === 'toolCall')) {
      const args = call.arguments ?? {}
      const result = results.get(call.id)
      const text = result ? textOf(result.message.content) : null
      const exit = text === null ? null : /Command exited with code (\d+)\s*$/.exec(text)
      const ended = result ? at(result) : null
      out.push({
        agent: 'root',
        index: out.length,
        callId: call.id,
        view: {
          tool: call.name,
          text: typeof args.command === 'string' ? args.command : typeof args.task === 'string' ? args.task : JSON.stringify(args, null, 2),
          description: typeof args.description === 'string' ? args.description : null,
          background: false,
        },
        started: ended !== null && Number.isFinite(result.message.durationMs) ? ended - result.message.durationMs : at(e),
        ended,
        stdout: text,
        stderr: null,
        output: text,
        exitCode: call.name !== 'bash' || text === null ? null : exit ? Number(exit[1]) : result.message.isError ? null : 0,
        checks: [],
        calls: calls.get(call.id) ?? [],
        state: result ? (result.message.isError ? (/Command aborted\s*$/.test(text) ? 'stopped' : 'failed') : 'ok') : running ? 'running' : 'stopped',
      })
    }
  }
  return out
}

export function chatTrace({ record, entries, dir, before = null, limit, traceAgent = 'root' }) {
  const running = record.state === 'running'
  const rootSteps = steps(entries, chatCalls(join(dir, 'traces'), traceAgent), running)
  const run = {
    kind: 'live',
    agents: [{ name: 'root', parent: null }],
    steps: rootSteps,
    messages: [],
    checks: [],
    started: record.created ?? null,
    ended: null,
    state: record.state,
    error: record.error ?? null,
    folder: null,
  }
  const page = trajectory({ run, agent: 'root', pi: entries, notes: writeNotes(dir), before, limit })
  for (const r of page.records) {
    if (r.kind !== 'tool' && r.kind !== 'subagent') continue
    const index = /^t:root:(\d+)$/.exec(r.id)
    const callId = index ? rootSteps[Number(index[1])]?.callId : /^t:root:pi:\d+:(.+)$/.exec(r.id)?.[1]
    if (callId) r.callId = callId
  }
  return page
}
