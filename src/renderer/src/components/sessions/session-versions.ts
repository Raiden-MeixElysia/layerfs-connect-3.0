// The versions a Session is linked to, and how each link is known. They come from three places:
// the operations in its journal, the writes in its trace, and the head of its Workspace. The
// Store's version catalog then says which Session made each one; a link it does not confirm is
// never shown as Direct.
import { useMemo } from 'react'

import type { JournalPage, JournalRow, VersionLinksResult } from '@shared/connect-data'
import type { TracePage } from '@shared/host-api'
import type { SessionRecordDetail } from '@shared/session-api'

import { attributionLook } from '@/components/shared/attribution-badge'
import { journalAttribution, linkAttribution } from '@/components/shared/attribution-utils'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { t } from '@/i18n'

interface LinkedVersion {
  id: string
  branch: string | null
  project: string | null
  workspace: string | null
  at: number | null
  methods: string[]
  outcome: string | null
  errorCode: string | null
  paths: string[]
  headOnly: boolean
  journalRow?: JournalRow
}

type LinkLookup = Map<string, { ok: true; value: VersionLinksResult } | { ok: false; error: Error }>
type Relation = 'created' | 'referenced' | 'reported' | 'workspace-head'

export function outcomeOfTrace(status: string, outcome?: string | null): string {
  if (outcome) return outcome === 'ok' || outcome === 'succeeded' ? 'success' : outcome
  if (status === 'ok') return 'success'
  if (status === 'running' || status === 'starting') return 'running'
  if (status === 'failed') return 'failed'
  return 'unknown'
}

const isFullId = (id: string) => /^[0-9a-f]{40,66}$/i.test(id)
/** The version catalog is asked about this many at most. */
const LOOKED_UP = 40

function linkedVersions(session: SessionRecordDetail, project: string | null, trace: TracePage | undefined, journal: JournalPage | undefined): LinkedVersion[] {
  const branch = session.workspace?.branch ?? null
  const byId = new Map<string, LinkedVersion>()
  for (const row of journal?.items ?? []) {
    if (!row.commitId) continue
    const existing = byId.get(row.commitId)
    if (existing) {
      if (!existing.methods.includes(row.operation)) existing.methods.push(row.operation)
      existing.at = Math.max(existing.at ?? 0, row.timestamp ?? 0) || existing.at
      existing.branch ??= row.branch
      existing.project ??= row.projectKey || row.project || null
      existing.paths = [...new Set([...existing.paths, ...row.changedFiles])]
      continue
    }
    byId.set(row.commitId, {
      id: row.commitId,
      branch: row.branch,
      project: row.projectKey || row.project || null,
      workspace: row.workspace,
      at: row.timestamp ?? row.startedAt,
      methods: [row.operation],
      outcome: row.outcome,
      errorCode: row.errorCode,
      paths: [...row.changedFiles],
      headOnly: false,
      journalRow: row,
    })
  }
  for (const record of trace?.records ?? []) {
    for (const write of record.writes ?? []) {
      if (!write.commit) continue
      const existing = byId.get(write.commit)
      if (existing) {
        if (!existing.methods.includes(write.method)) existing.methods.push(write.method)
        if (!existing.branch && write.branch) existing.branch = write.branch
        continue
      }
      byId.set(write.commit, {
        id: write.commit,
        branch: write.branch ?? branch,
        project,
        workspace: write.workspace ?? session.workspace?.path ?? null,
        at: write.start ?? record.start,
        methods: [write.method],
        outcome: outcomeOfTrace(write.status, write.outcome),
        errorCode: null,
        paths: write.path ? [write.path] : [],
        headOnly: false,
      })
    }
  }
  const head = session.workspace?.head
  if (head && !byId.has(head)) {
    byId.set(head, {
      id: head,
      branch,
      project,
      workspace: session.workspace?.path ?? null,
      at: session.workspace?.lastSaved ?? null,
      methods: [],
      outcome: null,
      errorCode: null,
      paths: [],
      headOnly: true,
    })
  }
  return [...byId.values()].sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
}

/** The Session's versions, newest first, each with how it is linked; `failures` counts the ones the catalog could not be asked about. */
export function useSessionVersions(session: SessionRecordDetail, project: string | null, trace: TracePage | undefined, journal: JournalPage | undefined) {
  const linked = useMemo(() => linkedVersions(session, project, trace, journal), [session, project, trace, journal])
  const ids = useMemo(() => [...new Set(linked.map((row) => row.id).filter(isFullId))].sort().slice(0, LOOKED_UP), [linked])
  const sig = JSON.stringify([project, ids])
  const query = useHostQuery(async () => {
    const lookup: LinkLookup = new Map()
    if (!project?.includes('/')) return { sig, lookup }
    for (let offset = 0; offset < ids.length; offset += 4) {
      const chunk = ids.slice(offset, offset + 4)
      const settled = await Promise.allSettled(chunk.map((id) => host.versionLinks(project, id)))
      settled.forEach((result, index) => {
        lookup.set(chunk[index], result.status === 'fulfilled' ? { ok: true, value: result.value } : { ok: false, error: result.reason instanceof Error ? result.reason : new Error(String(result.reason)) })
      })
    }
    return { sig, lookup }
  }, [sig])
  const lookup = query.data?.sig === sig ? query.data.lookup : undefined
  const versions = useMemo(() => linked.map((row) => withLink(row, session.id, lookup)), [linked, session.id, lookup])
  return { versions, error: query.error, failures: lookup ? [...lookup.values()].filter((entry) => !entry.ok).length : 0 }
}

export interface SessionVersion extends LinkedVersion {
  relation: Relation
  attribution: { type: 'direct' | 'reconciled' | 'imported' | 'manual' | 'unknown'; source: 'layerfs-connect' | 'local-agent' | 'imported-session' | 'reconciliation' | 'legacy-harness'; evidence: string[] }
  producerSessionId: string | null
  toolCallId: string | null
}

function withLink(row: LinkedVersion, sessionId: string, lookup?: LinkLookup): SessionVersion {
  const linksEntry = lookup?.get(row.id)
  const links = linksEntry?.ok ? linksEntry.value : undefined
  const ownProducer = links?.producers.find((link) => link.session_id === sessionId)
  const ownReference = links?.references.find((link) => link.session_id === sessionId)
  const otherProducer = links?.producers.find((link) => link.session_id !== sessionId)

  if (row.headOnly && !ownProducer && !ownReference && !row.journalRow) {
    return {
      ...row,
      relation: 'workspace-head',
      producerSessionId: otherProducer?.session_id ?? null,
      toolCallId: otherProducer?.tool_call_id ?? null,
      attribution: {
        type: 'unknown',
        source: 'layerfs-connect',
        evidence: [
          t('Commit is the current Workspace head reported by the Session.'),
          otherProducer
            ? t('Producer link recorded for Session {session}; Workspace head alone does not prove this Session created it.', { session: otherProducer.session_id })
            : t('Workspace head has no producer link in the Session version catalog; not Direct.'),
          ...(linksEntry && !linksEntry.ok ? [t('Version-link lookup failed: {error}', { error: linksEntry.error.message })] : []),
        ],
      },
    }
  }

  if (ownProducer) {
    const linked = linkAttribution(ownProducer, row.id)
    return {
      ...row,
      relation: 'created',
      producerSessionId: ownProducer.session_id,
      toolCallId: ownProducer.tool_call_id ?? row.journalRow?.toolCallId ?? null,
      attribution: { ...linked, evidence: [...linked.evidence, t('Version catalog records this Session as a producer of this Commit.')] },
    }
  }

  if (row.journalRow) {
    const fromJournal = journalAttribution(row.journalRow)
    const isRef = Boolean(ownReference && !ownProducer)
    const evidence = [
      ...fromJournal.evidence,
      ...(isRef ? [otherProducer
        ? t('This Commit is linked to this Session as a reference; producer is Session {session}, not confirmed as its producer.', { session: otherProducer.session_id })
        : t('This Commit is linked to this Session as a reference, not confirmed as its producer.')] : []),
      ...(linksEntry && !linksEntry.ok ? [t('Version-link lookup failed: {error}', { error: linksEntry.error.message })] : []),
    ]
    return {
      ...row,
      relation: isRef ? 'referenced' : 'reported',
      producerSessionId: otherProducer?.session_id ?? null,
      toolCallId: row.journalRow.toolCallId,
      attribution: { ...fromJournal, evidence },
    }
  }

  if (ownReference) {
    const linked = linkAttribution(ownReference, row.id)
    return {
      ...row,
      relation: 'referenced',
      producerSessionId: otherProducer?.session_id ?? null,
      toolCallId: ownReference.tool_call_id ?? null,
      attribution: { ...linked, evidence: [...linked.evidence, otherProducer ? t('Reference link to this Session; produced by Session {session}.', { session: otherProducer.session_id }) : t('Reference link to this Session.')] },
    }
  }

  if (otherProducer) {
    const linked = linkAttribution(otherProducer, row.id)
    return {
      ...row,
      relation: 'referenced',
      producerSessionId: otherProducer.session_id,
      toolCallId: otherProducer.tool_call_id ?? null,
      attribution: {
        type: 'unknown',
        source: linked.source,
        evidence: [
          t('Version catalog producer of this Commit is another Session ({session}); attribution to this Session is Unknown, not Direct.', { session: otherProducer.session_id }),
          t('Producer link attribution (other Session): {type}.', { type: t(attributionLook(linked.type).label) }),
        ],
      },
    }
  }

  return {
    ...row,
    relation: 'reported',
    producerSessionId: null,
    toolCallId: null,
    attribution: {
      type: 'unknown',
      source: 'layerfs-connect',
      evidence: [
        t('Commit id appears in trace/journal, but no Session + tool call + Commit producer link was verified.'),
        ...(linksEntry && !linksEntry.ok ? [t('Version-link lookup failed: {error}', { error: linksEntry.error.message })] : [t('No matching version-catalog link for this Session.')]),
      ],
    },
  }
}
