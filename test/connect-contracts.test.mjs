import assert from 'node:assert/strict'
import test from 'node:test'

import {
  classifyAttribution,
  createInvocationEvent,
  isDirectAttribution,
  isUnknownResult,
  normalizeLegacyBrand,
} from '../src/shared/connect-contracts.ts'

const base = {
  id: 'invocation-1',
  occurredAt: 1000,
  sessionId: 'session-1',
  turnId: 'turn-1',
  toolCallId: 'tool-1',
  agentId: 'agent-1',
  parentAgentId: null,
  caller: 'agent',
  operation: 'workspace.commit',
  project: 'store/project',
  branch: 'session-1',
  workspace: 'workspace-1',
  commitId: 'commit-1',
  outcome: 'success',
  errorCode: null,
  startedAt: 1000,
  finishedAt: 1250,
  source: 'layerfs-connect',
}

test('direct attribution requires complete invocation and commit identity', () => {
  const event = createInvocationEvent(base)
  assert.equal(event.attributionType, 'direct')
  assert.equal(event.duration, 250)
  assert.equal(isDirectAttribution(event), true)
  assert.deepEqual(event.evidence, ['invocation-identity', 'commit-id'])
})

test('reconciliation and legacy imports are never direct', () => {
  assert.equal(classifyAttribution({ ...base, source: 'reconciliation' }), 'reconciled')
  assert.equal(classifyAttribution({ ...base, source: 'legacy-harness' }), 'imported')
  assert.equal(classifyAttribution({ ...base, turnId: null }), 'unknown')
  assert.equal(isDirectAttribution({ attributionType: 'unknown' }), false)
})

test('unknown outcomes remain explicit and legacy brands normalize safely', () => {
  assert.equal(isUnknownResult('unknown', null), true)
  assert.equal(isUnknownResult('failed', null), true)
  assert.equal(isUnknownResult('failed', 'Denied'), false)
  assert.equal(normalizeLegacyBrand({ source: 'deepseek-harness', integration: 'dsh-layerfs' }), 'legacy-harness')
  assert.equal(normalizeLegacyBrand({ source: 'layerfs-connect' }), 'layerfs-connect')
})
