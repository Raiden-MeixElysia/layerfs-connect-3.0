import { useCallback, useEffect, useState } from 'react'
import type { SessionRecordSummary } from '@shared/session-api'

import { host, onHostEvent } from '@/host/client'

export const sessionProject = (session: SessionRecordSummary): string | null =>
  session.project ?? session.scenario?.project ?? null

/** Recorded session summaries from the local journal store; never starts a session. */
export function useSessionRecords(tick?: unknown) {
  const [sessions, setSessions] = useState<SessionRecordSummary[] | undefined>()
  const [error, setError] = useState<Error | undefined>()
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((n) => n + 1), [])

  useEffect(() => {
    let cancelled = false
    host.sessions()
      .then((list) => { if (!cancelled) { setSessions(list); setError(undefined) } })
      .catch((reason: unknown) => { if (!cancelled) setError(reason instanceof Error ? reason : new Error(String(reason))) })
    return () => { cancelled = true }
  }, [tick, version])

  useEffect(() => onHostEvent((event) => {
    if (event.type === 'session-journal') reload()
  }), [reload])

  return { sessions, error, reload }
}
