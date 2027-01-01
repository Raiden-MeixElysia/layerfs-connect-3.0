import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'

import { eachOf, type Unfinished } from '@/data/paged'
import type { Resource } from '@/data/saved-reads'
import { savedReads } from '@/host/saved-files'

/**
 * What was read so far of some things saved versions hold, each in its place. They are read on by
 * themselves until `enough` says so, but not past a page that failed: that takes `readMore`.
 */
export function useSavedReads<List extends Unfinished<unknown>>(resources: readonly Resource<List>[], enough: (list: List) => boolean): readonly List[] {
  const keys = resources.map((resource) => resource.key).join('\n')
  const latest = useRef({ resources, enough })
  latest.current = { resources, enough }
  const shown = useRef<readonly List[]>([])

  const subscribe = useCallback((listener: () => void) => {
    const stops = latest.current.resources.map((resource) => savedReads.subscribe(resource, listener))
    return () => { for (const stop of stops) stop() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys])
  const lists = useSyncExternalStore(subscribe, () => {
    const now = resources.map((resource) => savedReads.get(resource))
    if (now.length !== shown.current.length || now.some((list, i) => list !== shown.current[i])) shown.current = now
    return shown.current
  })

  useEffect(() => {
    const { resources, enough } = latest.current
    void eachOf(resources.filter((resource) => !savedReads.get(resource).error), (resource) => savedReads.until(resource, enough))
  }, [keys])
  return lists
}

/** The same for one; null without it. */
export function useSavedRead<List extends Unfinished<unknown>>(resource: Resource<List> | null, enough: (list: List) => boolean): List | null {
  return useSavedReads(resource ? [resource] : [], enough)[0] ?? null
}
