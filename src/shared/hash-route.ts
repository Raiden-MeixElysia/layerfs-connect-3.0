export type RouteNavId = 'chat' | 'projects' | 'machines' | 'storage' | 'settings' | 'activity'

export type RouteSelection =
  | { kind: 'nav'; id: RouteNavId; session?: string; view?: string }
  | { kind: 'project'; id: string }
  | { kind: 'session'; id: string }

export interface RouteLocation {
  tab?: string
  branch?: string
  commit?: string
  focus?: string
}

export interface RouteTarget {
  selected: RouteSelection
  location?: RouteLocation
  chat?: { id?: number; project?: string; session?: string; fresh?: boolean }
}

const NAV_IDS: readonly RouteNavId[] = ['chat', 'projects', 'machines', 'storage', 'settings', 'activity']

const decodePart = (value: string): string => {
  try { return decodeURIComponent(value) } catch { return value }
}

const compactLocation = (location: RouteLocation): RouteLocation | undefined => {
  const entries = Object.entries(location).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].length > 0)
  return entries.length ? Object.fromEntries(entries) as RouteLocation : undefined
}

/** Accepts both `#/projects/...` and legacy `#projects/...`, plus `#/sessions/<id>`. */
export function parseHash(hash: string): RouteTarget | null {
  const raw = hash.replace(/^#/, '').replace(/^\//, '')
  if (!raw) return null
  const queryIndex = raw.indexOf('?')
  const pathPart = (queryIndex === -1 ? raw : raw.slice(0, queryIndex)).replace(/\/+$/, '')
  const params = new URLSearchParams(queryIndex === -1 ? '' : raw.slice(queryIndex + 1))
  const parts = pathPart.split('/').filter(Boolean)
  if (parts.length === 0) return null
  const head = parts[0]

  if (head === 'sessions' && parts[1]) {
    const id = decodePart(parts.slice(1).join('/'))
    return id ? { selected: { kind: 'session', id } } : null
  }
  if (head === 'projects' && parts[1]) {
    const id = decodePart(parts[1])
    if (!id) return null
    const tab = parts[2] ? decodePart(parts[2]) : params.get('tab') ?? undefined
    const branch = parts.length > 3
      ? parts.slice(3).map(decodePart).join('/')
      : params.get('branch') ?? undefined
    const commit = params.get('commit') ?? undefined
    const focus = params.get('focus') ?? undefined
    const location = compactLocation({ tab, branch, commit, focus })
    return { selected: { kind: 'project', id }, ...(location ? { location } : {}) }
  }

  const navId = (head === 'compute' ? 'machines' : head) as RouteNavId
  if (!NAV_IDS.includes(navId)) return null
  if (navId === 'chat') {
    const session = params.get('session') || undefined
    return {
      selected: { kind: 'nav', id: 'chat', ...(session ? { session } : {}) },
      ...(session ? { chat: { session } } : {}),
    }
  }
  const focus = params.get('focus') ?? undefined
  const location = compactLocation({ focus })
  return { selected: { kind: 'nav', id: navId }, ...(location ? { location } : {}) }
}

export function serializeHash(target: RouteTarget): string {
  const { selected, location } = target
  if (selected.kind === 'session') return `#/sessions/${encodeURIComponent(selected.id)}`
  if (selected.kind === 'project') {
    const segments = ['projects', encodeURIComponent(selected.id)]
    const tab = location?.tab
    const branch = location?.branch
    if (tab || branch) segments.push(encodeURIComponent(tab || 'files'))
    if (branch) segments.push(...branch.split('/').map(encodeURIComponent))
    const params = new URLSearchParams()
    if (location?.commit) params.set('commit', location.commit)
    if (location?.focus) params.set('focus', location.focus)
    const query = params.toString()
    return `#/${segments.join('/')}${query ? `?${query}` : ''}`
  }
  const params = new URLSearchParams()
  const session = selected.id === 'chat' ? selected.session || target.chat?.session : undefined
  if (session) params.set('session', session)
  if (location?.focus) params.set('focus', location.focus)
  const query = params.toString()
  return `#/${selected.id}${query ? `?${query}` : ''}`
}
