import assert from 'node:assert/strict'
import test from 'node:test'

import {
  HARNESS_BRAND_METADATA,
  brandMetadataOf,
  classifyAttribution,
  createInvocationEvent,
  isDirectAttribution,
  isUnknownResult,
  legacyProvenanceLabel,
  normalizeLegacyBrand,
  reconcileInvocation,
  upsertInvocation,
  withInvocationCommitLink,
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

test('direct attribution requires sessionId, toolCallId and commitId (turnId optional)', () => {
  const event = createInvocationEvent(base)
  assert.equal(event.attributionType, 'direct')
  assert.equal(event.duration, 250)
  assert.equal(isDirectAttribution(event), true)
  assert.ok(event.evidence.includes('invocation-identity'))
  assert.ok(event.evidence.includes('commit-id'))

  const withoutTurn = createInvocationEvent({ ...base, turnId: null })
  assert.equal(withoutTurn.attributionType, 'direct')
  assert.equal(classifyAttribution({ ...base, toolCallId: null }), 'unknown')
  assert.equal(classifyAttribution({ ...base, commitId: null }), 'unknown')
})

test('reconciled, imported, manual and unknown keep their identity and never become direct', () => {
  assert.equal(classifyAttribution({ ...base, source: 'reconciliation' }), 'reconciled')
  assert.equal(classifyAttribution({ ...base, source: 'legacy-harness' }), 'imported')
  assert.equal(classifyAttribution({ ...base, source: 'imported-session' }), 'imported')
  assert.equal(classifyAttribution({ ...base, manualBinding: true }), 'manual')
  assert.equal(classifyAttribution({ ...base, commitId: null }), 'unknown')
  assert.equal(classifyAttribution({ sessionId: 's', commitId: 'c', attributionType: 'direct' }), 'unknown')
  const reconciled = createInvocationEvent({ ...base, source: 'reconciliation' })
  assert.equal(reconciled.attributionType, 'reconciled')
  assert.equal(isDirectAttribution(reconciled), false)
})

test('original event is preserved, reconciliation never overwrites original, links dedupe and re-report is idempotent', () => {
  const originalPayload = { argv: ['workspace', 'commit'], nested: { token: 'redacted' } }
  const event = createInvocationEvent({ ...base, commitId: null, outcome: 'unknown', original: originalPayload })
  originalPayload.nested.token = 'mutated'
  assert.equal(event.original.nested.token, 'redacted')
  const resolved = reconcileInvocation(event, { commitId: 'commit-9', outcome: 'success' })
  assert.equal(resolved.attributionType, 'reconciled')
  assert.equal(resolved.commitId, 'commit-9')
  assert.deepEqual(resolved.original, event.original)
  assert.notEqual(resolved, event)
  assert.equal(event.commitId, null)

  const first = withInvocationCommitLink({}, 'invocation-1', 'commit-1')
  const second = withInvocationCommitLink(first.links, 'invocation-1', 'commit-1')
  assert.equal(first.added, true)
  assert.equal(second.added, false)
  assert.deepEqual(second.links['invocation-1'], ['commit-1'])

  const once = upsertInvocation([], event)
  const twice = upsertInvocation(once, { ...event, commitId: 'commit-2' })
  assert.equal(twice.length, 1)
  assert.deepEqual(twice[0].original, event.original)
})

test('unknown outcomes stay unknown while failed stays failed; brand metadata requires all four exact fields', () => {
  assert.equal(isUnknownResult('unknown', null), true)
  assert.equal(isUnknownResult('failed', null), false)
  assert.equal(isUnknownResult('refused', 'Denied'), false)
  assert.equal(isUnknownResult('failed', 'Denied'), false)

  assert.equal(brandMetadataOf(HARNESS_BRAND_METADATA), HARNESS_BRAND_METADATA)
  assert.equal(brandMetadataOf({ ...HARNESS_BRAND_METADATA }), HARNESS_BRAND_METADATA)
  assert.equal(brandMetadataOf({ ...HARNESS_BRAND_METADATA, productLabel: 'Other' }), null)
  assert.equal(brandMetadataOf({ source: 'deepseek-harness', integration: 'dsh-layerfs' }), null)
  assert.equal(normalizeLegacyBrand({ ...HARNESS_BRAND_METADATA }), 'legacy-harness')
  assert.equal(normalizeLegacyBrand({ source: 'deepseek-harness' }), 'layerfs-connect')
  assert.equal(normalizeLegacyBrand({ source: 'layerfs-connect' }), 'layerfs-connect')
  assert.equal(legacyProvenanceLabel('import'), 'Imported from DeepSeek Harness')
  assert.equal(legacyProvenanceLabel('session'), 'Legacy Harness session')
  assert.equal(legacyProvenanceLabel('record'), 'Legacy dsh-layerfs record')
})
