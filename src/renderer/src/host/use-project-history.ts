// A project's history as far as it was read: for each Branch one unbroken line of its versions,
// from the newest down. It is kept while the window is open. Reading it again puts what was saved
// since on top; older versions come a page at a time, when the reader gets there.
import { useSyncExternalStore } from 'react'
import type { BranchInfo, CommitInfo, ProjectState } from '@shared/host-api'

import { buildForkTree, type ForkTree } from '@/data/forks'
import { toMs } from '@/data/format'
import { joinLines, type Line, olderThan, unreadLine, type Version, withOlder } from '@/data/history-lines'
import { asError, eachOf } from '@/data/paged'
import { type HistoryPage, host, HostError } from '@/host/client'
import { isLayerId, passes, versionById } from '@/host/saved-files'

export interface ProjectHistory {
  state: ProjectState
  lines: Readonly<Record<string, Line>>
  /** Each Branch's newest version, by the project's account, when its line was read. */
  heads: Readonly<Record<string, string | null>>
  /** Versions read by their id, which no line has come down to yet. */
  found: readonly Version[]
  /** Branches whose newest versions could not be read the last time, and why. What was read of them before is still here. */
  refused: Readonly<Record<string, Error>>
  /** Only main's newest versions are known yet. */
  opening: boolean
}

/** Pages read to meet what was read before, so the reader keeps their place; past these a line starts over. */
const CATCH_UP = 5
/** Pages read at once to reach a version that is wanted. */
const REACH = 10

const histories = new Map<string, ProjectHistory>()
const listeners = new Set<() => void>()
/** Readings of a project's newest versions: how many were started, and the last of them that came back. */
const turns = new Map<string, { started: number; shown: number }>()

function update(project: string, change: (now: ProjectHistory | undefined) => ProjectHistory | undefined) {
  const now = histories.get(project)
  const next = change(now)
  if (!next || next === now) return
  histories.set(project, next)
  for (const listener of [...listeners]) listener()
}

/** Nothing in it is new: what was drawn from it can stay. */
function same(a: ProjectHistory, b: ProjectHistory): boolean {
  const names = Object.keys(b.lines)
  const reasons = ({ refused }: ProjectHistory) => JSON.stringify(Object.entries(refused).map(([name, error]) => [name, error.message]))
  return a.opening === b.opening && a.found.length === b.found.length && names.length === Object.keys(a.lines).length && names.every((name) => a.lines[name] === b.lines[name])
    && reasons(a) === reasons(b) && JSON.stringify(a.state) === JSON.stringify(b.state)
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const historyNow = (project: string): ProjectHistory | undefined => histories.get(project)
export const useProjectHistory = (project: string): ProjectHistory | undefined => useSyncExternalStore(subscribe, () => historyNow(project))

const pageOf = ({ items = [], head = null, next = null }: HistoryPage) => ({ items, head, next })

/** A Branch's newest versions, down to what `before` holds of it. */
async function newestLine(project: string, branch: string, before?: Line): Promise<Line> {
  let line = withOlder(unreadLine(), pageOf(await host.history(project, branch)))
  for (let page = 0; before && page < CATCH_UP; page++) {
    const joined = joinLines(line, before)
    if (joined) return joined
    line = withOlder(line, pageOf(await host.history(project, branch, line.next!)))
  }
  return line
}

/** The whole Store or its Host does not answer: asking for one Branch at a time would meet the same. */
const forAll = (error: Error) => passes(error) || (error instanceof HostError && ['Unresolved', 'CliIncompatible', 'Unsupported'].includes(error.code))

/** What the other Branches hold, each with its versions or the reason there are none. */
async function readSides(project: string, branches: readonly BranchInfo[], before?: ProjectHistory): Promise<Map<string, Line | Error>> {
  const out = new Map<string, Line | Error>()
  if (branches.length === 0) return out
  try {
    const all = await host.branchCommits(project, branches.map((b) => b.name))
    const owner = new Map(Object.entries(all).flatMap(([name, commits]) => commits.map((c) => [c.id, name] as const)))
    for (const { name, head, forkedFrom } of branches) {
      const items = all[name]
      if (!items) continue
      const at = olderThan(items, forkedFrom, (id) => isLayerId(id) || (owner.get(id) ?? name) !== name)
      out.set(name, { ...unreadLine(), items, next: at === null ? null : { head, at } })
    }
  } catch (reason) {
    const error = asError(reason)
    // One Branch that cannot be read fails them all, so each is asked for by itself.
    if (forAll(error)) for (const { name } of branches) out.set(name, error)
    else await eachOf(branches, async ({ name }) => { out.set(name, await newestLine(project, name, before?.lines[name]).catch(asError)) })
  }
  return out
}

/** Reads what was saved since. A Branch that cannot be read keeps what was read of it before. */
export async function refreshHistory(project: string, given?: ProjectState): Promise<void> {
  const turn = turns.get(project) ?? { started: 0, shown: 0 }
  turns.set(project, turn)
  const mine = ++turn.started
  const state = given ?? (await host.project(project))
  const before = histories.get(project)
  if (state.project.refusal && state.branches.length === 0) {
    // Its Branches were refused, not gone.
    update(project, (now) => ({ lines: {}, heads: {}, found: [], refused: {}, opening: false, ...now, state: { ...state, branches: now?.state.branches ?? [], layers: now?.state.layers ?? [] } }))
    return
  }
  const moved = state.branches.filter((b) => b.name !== 'main' && (!before?.lines[b.name] || before.opening || before.refused[b.name] || before.heads[b.name] !== b.head))
  const [main, read] = await Promise.all([newestLine(project, 'main', before?.lines.main).catch(asError), readSides(project, moved, before)])
  read.set('main', main)
  // One that was started later and is already shown knows better.
  if (turn.shown > mine) return
  turn.shown = mine
  update(project, (now) => {
    const lines: Record<string, Line> = {}
    const refused: Record<string, Error> = {}
    for (const name of new Set(['main', ...state.branches.map((b) => b.name)])) {
      const fresh = read.get(name)
      const old = now?.lines[name]
      if (fresh instanceof Error) {
        refused[name] = fresh
        // Of main the project itself names the newest version.
        lines[name] = old ?? { ...unreadLine(), items: name === 'main' ? state.layers.map((l): CommitInfo => ({ ...l, branch: 'main', savedKind: 'layer', parent: null })) : [], error: fresh }
      } else lines[name] = fresh ? (old && joinLines(fresh, old)) ?? fresh : old ?? unreadLine()
    }
    const reached = new Set(Object.values(lines).flatMap((line) => line.items.map((c) => c.id)))
    const heads = Object.fromEntries(state.branches.map((b) => [b.name, b.head]))
    const next: ProjectHistory = { state, lines, heads, refused, found: (now?.found ?? []).filter((v) => !reached.has(v.id)), opening: false }
    return now && same(now, next) ? now : next
  })
}

/** What another page read of a project opens its history at once. */
export function beginHistory(project: string, state: ProjectState, main: HistoryPage) {
  const line = withOlder(unreadLine(), pageOf(main))
  update(project, (now) => (now ? { ...now, lines: { ...now.lines, main: joinLines(line, now.lines.main ?? line) ?? line } } : { state, lines: { main: line }, heads: {}, found: [], refused: {}, opening: true }))
}

/** Reads the versions under those a Branch's line holds: a page, or as many as it takes to reach `wanted`. */
export async function readOlder(project: string, branch: string, wanted?: string): Promise<void> {
  const lineNow = () => histories.get(project)?.lines[branch]
  const change = (line: Line) => update(project, (now) => now && { ...now, lines: { ...now.lines, [branch]: line } })
  for (let page = 0; page < (wanted ? REACH : 1); page++) {
    const line = lineNow()
    if (!line?.next || line.reading) return
    const place = line.next
    change({ ...line, reading: true, error: null })
    const answer = await host.history(project, branch, place).then(pageOf, asError)
    const now = lineNow()
    // Newer versions may have come on top meanwhile; if the line was started over, this page is not its next.
    if (!now || now.next?.at !== place.at) return
    if (answer instanceof Error) return change({ ...now, reading: false, error: answer })
    if (answer.next !== null && answer.next === place.at) return change({ ...now, reading: false, error: new Error('The next page starts where this one did.') })
    const longer = { ...withOlder(now, answer), reading: false }
    change(longer)
    if (!wanted || longer.items.some((c) => c.id === wanted)) return
  }
}

/** Reads one version by its id, wherever it lies under those that were read. */
export async function findVersion(project: string, branch: string, id: string): Promise<boolean> {
  const page = await versionById(project, { branch, id })
  const { item } = page
  if (!item) return false
  const version: Version = { ...item, branch: item.branch || branch, changes: page.changes ?? [], moreChanges: !!page.nextChanges }
  update(project, (now) => now && { ...now, found: [...now.found.filter((v) => v.id !== id), version] })
  return true
}

const isLayer = (v: Version) => v.savedKind === 'layer' || v.ref?.kind === 'Layer' || isLayerId(v.id)

/** The lines as one tree, with what was found by id under the line it belongs to. */
export function treeOf({ state, lines, found }: ProjectHistory): ForkTree {
  const commits: Record<string, readonly Version[]> = {}
  const unread = new Map<string, string | null>()
  let layers: Version[] = []
  for (const [name, line] of Object.entries(lines)) {
    const below = found.filter((v) => (isLayer(v) || !lines[v.branch] ? 'main' : v.branch) === name && !line.items.some((c) => c.id === v.id))
    const versions = [...line.items, ...below.sort((a, b) => (toMs(b.at) ?? 0) - (toMs(a.at) ?? 0))]
    if (line.next !== null) unread.set(name, line.items.at(-1)?.id ?? null)
    commits[name] = versions.filter((v) => !isLayer(v))
    if (name === 'main') layers = versions.filter(isLayer)
  }
  return buildForkTree({ ...state, layers: layers.map(({ id, message, at, parent, sourceBranch }) => ({ id, message, at, parent, from: sourceBranch ?? null })) }, commits, unread)
}
