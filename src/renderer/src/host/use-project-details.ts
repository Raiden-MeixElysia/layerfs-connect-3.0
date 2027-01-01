// What Projects shows of each project beyond the catalog: the newest versions on its main Branch.
// Read a few projects at a time. Each answer is kept for the project's own page, which opens on
// it while it reads afresh, so a stack that was pressed never leaves the screen.
import { useEffect, useState } from 'react'
import { type CommitInfo, projectKey, type ProjectSummary } from '@shared/host-api'

import { host } from '@/host/client'
import { keepAnswer, lastAnswer } from '@/host/use-host'

export interface ProjectVersion {
  id: string
  message: string
  at: number | null
}

export interface ProjectDetail {
  state: 'loading' | 'loaded' | 'error'
  branch: string | null
  /** Newest first: the first page LayerFS returns. */
  versions: ProjectVersion[]
  /** LayerFS has older versions than these. */
  moreVersions: boolean
  error?: Error
}

export const UNREAD: ProjectDetail = { state: 'loading', branch: null, versions: [], moreVersions: false }

const AT_ONCE = 4

/** As last read, so coming back to Projects finds every stack where it was. */
let seen: Readonly<Record<string, ProjectDetail>> = {}

const asError = (reason: unknown) => (reason instanceof Error ? reason : new Error(String(reason)))

const mainKey = (project: string) => `main:${project}`
/** The newest versions on a project's main Branch, as far as this window has read them. */
export const knownMain = (project: string) => lastAnswer<CommitInfo[]>(mainKey(project)) ?? []

async function readDetail(key: string): Promise<ProjectDetail> {
  const state = await host.project(key)
  keepAnswer(`project:${key}`, state)
  const branch = state.branches.find((b) => b.name === 'main') ?? state.branches[0]
  const refused = state.project.refusal && state.project.refusal.code !== 'Busy'
  if (!branch || state.project.refusal) return { state: refused ? 'error' : 'loaded', branch: branch?.name ?? null, versions: [], moreVersions: false }
  try {
    const page = await host.history(key, { branch: branch.name })
    const items = page.items ?? []
    if (branch.name === 'main') keepAnswer(mainKey(key), items)
    return { state: 'loaded', branch: branch.name, versions: items.map((item) => ({ id: item.id, message: item.message ?? '', at: item.at })), moreVersions: !!page.next }
  } catch (reason) {
    return { state: branch.head ? 'loaded' : 'error', branch: branch.name, versions: [], moreVersions: false, error: asError(reason) }
  }
}

export function useProjectDetails(projects: readonly ProjectSummary[] | undefined): Readonly<Record<string, ProjectDetail>> {
  const [details, setDetails] = useState(seen)
  useEffect(() => {
    if (!projects) return
    let dropped = false
    let next = 0
    const worker = async () => {
      while (next < projects.length && !dropped) {
        const key = projectKey(projects[next++])
        const detail = await readDetail(key).catch((reason: unknown): ProjectDetail => ({ ...UNREAD, state: 'error', error: asError(reason) }))
        if (dropped) return
        seen = { ...seen, [key]: detail }
        setDetails(seen)
      }
    }
    void Promise.all(Array.from({ length: AT_ONCE }, worker))
    return () => { dropped = true }
  }, [projects])
  return details
}
