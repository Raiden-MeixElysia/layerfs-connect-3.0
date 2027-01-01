// Reads what LayerFS was asked to do from the two places it is recorded: the Sessions' operation
// journals, and the Host's own record of the LayerFS CLI calls it made.
import { classifyAttribution, type ConnectSource } from '@shared/connect-contracts'
import type { JournalRow } from '@shared/connect-data'

import { journalAttribution, shortRef } from '@/components/shared/attribution-utils'
import type { ActivityEntry } from '@/data/activity'
import { host, type CliActivityAction, type CliActivityInvocation } from '@/host/client'
import { t } from '@/i18n'

export interface ActivityRead {
  entries: ActivityEntry[]
  /** Sources that could not be read, each in a few words. */
  errors: string[]
  warning: string | null
  /** CLI only: how many actions matched, and how many of the newest were read in full. */
  actions?: { matching: number; read: number }
}

const CLI_ACTIONS_READ = 40

export function journalEntry(row: JournalRow): ActivityEntry {
  return {
    key: `journal:${row.sessionId}:${row.id}`,
    at: row.timestamp ?? row.startedAt,
    sessionId: row.sessionId || null,
    sessionTitle: row.agentTitle ?? null,
    agent: row.agentId || null,
    turnId: row.turnId,
    toolCallId: row.toolCallId,
    operation: row.operation,
    project: row.projectKey || row.project || null,
    branch: row.branch,
    workspace: row.workspace,
    outcome: row.outcome || 'unknown',
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    commitId: row.commitId,
    attribution: journalAttribution(row),
    duration: row.duration,
    exitCode: null,
    paths: row.changedFiles,
  }
}

function errorWords(item: unknown): string | null {
  if (typeof item === 'string') return item.trim() || null
  if (!item || typeof item !== 'object') return item == null ? null : String(item)
  const { sessionId, code, message } = item as { sessionId?: unknown; code?: unknown; message?: unknown }
  const session = typeof sessionId === 'string' && sessionId ? shortRef(sessionId, 8) : null
  const what = typeof code === 'string' && code ? code : typeof message === 'string' && message ? message : null
  return [session, what].filter(Boolean).join(': ') || null
}

interface JournalQuery {
  project?: string
  limit: number
  outcome?: string
  caller?: string
  category?: string
}

export async function readJournal(query: JournalQuery): Promise<ActivityRead> {
  const page = await host.journal(query)
  return {
    entries: page.items.map(journalEntry),
    errors: (page.errors as unknown[]).map(errorWords).filter((s): s is string => !!s),
    warning: null,
  }
}

async function poolMap<T, R>(list: readonly T[], concurrency: number, run: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results = new Array<PromiseSettledResult<R>>(list.length)
  let cursor = 0
  await Promise.all(
    Array.from({ length: Math.min(concurrency, list.length) }, async () => {
      while (cursor < list.length) {
        const index = cursor++
        try {
          results[index] = { status: 'fulfilled', value: await run(list[index]) }
        } catch (reason) {
          results[index] = { status: 'rejected', reason }
        }
      }
    }),
  )
  return results
}

async function allInvocations(actionId: string): Promise<CliActivityInvocation[]> {
  const items: CliActivityInvocation[] = []
  let after: string | undefined
  for (let page = 0; page < 10; page++) {
    const result = await host.cliActivityInvocations(actionId, 100, after)
    items.push(...result.items)
    if (!result.next) break
    after = result.next
  }
  return items
}

function cliOutcome(status: string | undefined, fallback: string): string {
  if (!status) return fallback
  if (status === 'interrupted') return 'unknown'
  if (status === 'queued') return 'running'
  return status
}

function cliAttribution(sessionId: string | null, toolCallId: string | null, commitId: string | null, source: ConnectSource, extra: string[]) {
  const type = classifyAttribution({ sessionId, toolCallId, commitId, source })
  const evidence = [
    type === 'direct'
      ? t('Session, tool call and Commit id were recorded together on this CLI invocation.')
      : type === 'reconciled'
        ? t('Linked through LayerFS call-log reconciliation.')
        : type === 'manual'
          ? t('Explicit user binding.')
          : type === 'imported'
            ? t('Recorded on an imported or legacy session.')
            : t('CLI activity does not carry a complete session + tool call + Commit link; not Direct.'),
    sessionId ? t('Session recorded: {id}', { id: sessionId }) : t('Session missing on CLI invocation'),
    toolCallId ? t('Tool call recorded: {id}', { id: toolCallId }) : t('Tool call missing on CLI invocation'),
    commitId ? t('Commit recorded: {id}', { id: commitId }) : t('Commit id not recorded on CLI invocation (see Commit output / History)'),
    ...extra,
  ]
  return { type, source, evidence }
}

function cliEntry(action: CliActivityAction, inv: CliActivityInvocation | null, index: number, note?: string): ActivityEntry {
  const sessionId = inv?.sessionId ?? action.sessionId ?? null
  const toolCallId = inv?.toolCallId ?? action.toolCallId ?? null
  const commitId = inv?.commitId ?? action.commitId ?? null
  const source: ConnectSource = action.caller === 'agent' || action.origin === 'agent' ? 'local-agent' : 'layerfs-connect'
  const fallback = action.outcome ?? action.status ?? 'unknown'
  const argv = inv?.argv
  return {
    key: `cli:${action.id}:${inv?.id ?? `action-${index}`}`,
    at: inv?.at ?? action.at ?? null,
    sessionId,
    sessionTitle: null,
    agent: inv?.agentId ?? action.agentId ?? null,
    turnId: inv?.turnId ?? action.turnId ?? null,
    toolCallId,
    operation: argv?.length ? argv.slice(0, 3).join(' ') : action.name || action.label,
    project: inv?.project ?? (action.projects?.length ? action.projects.join(', ') : action.target && action.target.includes('/') ? action.target : null),
    branch: inv?.branch ?? action.branch ?? null,
    workspace: inv?.workspace ?? action.workspace ?? null,
    outcome: inv ? cliOutcome(inv.status, fallback) : fallback,
    errorCode: inv?.code ?? action.errorCode ?? null,
    errorMessage: inv?.message ?? null,
    commitId,
    attribution: cliAttribution(sessionId, toolCallId, commitId, source, [t('CLI action: {name}', { name: action.name }), ...(note ? [note] : [])]),
    duration: inv?.durationMs ?? (inv?.started && inv?.ended ? Math.max(0, inv.ended - inv.started) : null),
    paths: [],
    argv,
    exitCode: typeof inv?.exit_code === 'number' ? inv.exit_code : null,
    note,
  }
}

export async function readCli(project: string | undefined, origin: string): Promise<ActivityRead> {
  const summary = await host.cliActivity({ origin, status: 'all', search: '', limit: 100 })
  const matching = project
    ? summary.items.filter((action) => action.target === project || action.projects?.includes(project))
    : summary.items
  const newest = matching.slice(0, CLI_ACTIONS_READ)
  const settled = await poolMap(newest, 4, async (action) => ({ action, invocations: await allInvocations(action.id) }))
  const entries: ActivityEntry[] = []
  const errors: string[] = []
  settled.forEach((result, index) => {
    const action = newest[index]
    if (result.status === 'rejected') {
      errors.push(`${action.label}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`)
      entries.push(cliEntry(action, null, index, t('Invocation list could not be read; showing action-level facts only (outcome kept unconfirmed when invocations are missing).')))
      return
    }
    const { invocations } = result.value
    if (invocations.length > 0) {
      invocations.forEach((inv, i) => entries.push(cliEntry(action, inv, i)))
      return
    }
    if (action.invocationCount && action.invocationCount > 0 && action.status !== 'running') {
      const note = t('{count} invocation(s) counted, but none were returned; outcome is Unknown.', { count: action.invocationCount })
      entries.push({ ...cliEntry(action, null, index, note), outcome: 'unknown' })
      return
    }
    entries.push(cliEntry(action, null, index))
  })
  entries.sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
  return { entries, errors, warning: summary.warning, actions: { matching: matching.length, read: newest.length } }
}
