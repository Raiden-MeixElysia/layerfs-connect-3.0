// Which Session made a saved version: the journal's links for it, the first producing operation,
// and the attribution they support.
import type { SessionOperationDetail, VersionLink } from '@shared/connect-data'

import { linkAttribution } from '@/components/shared/attribution-utils'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'

export function useVersionLinks(project: string, id: string) {
  const fullHex = /^[0-9a-f]{40,66}$/i.test(id)
  const canLookup = fullHex && project.includes('/')

  const linksQ = useHostQuery(
    async () => {
      if (!canLookup) return null
      const result = await host.versionLinks(project, id)
      const producers: VersionLink[] = result.producers ?? []
      const first = producers[0] ?? null
      let detail: SessionOperationDetail | null = null
      let detailError: string | null = null
      if (first) {
        try {
          detail = await host.operationDetail(first.session_id, first.operation_id)
        } catch (err) {
          detailError = err instanceof Error ? err.message : String(err)
        }
      }
      return { producers, references: result.references ?? [], detail, detailError }
    },
    [project, id, canLookup],
    canLookup ? `version-links:${project}:${id}` : undefined,
  )

  const firstLink = linksQ.data?.producers[0] ?? null
  const detail = linksQ.data?.detail ?? null
  const sessionId = detail?.session_id ?? firstLink?.session_id ?? null
  const sessionTitle = firstLink?.title ?? null
  const toolCallId = detail?.tool_call_id ?? firstLink?.tool_call_id ?? null
  const attribution = firstLink
    ? linkAttribution(firstLink, id, toolCallId)
    : {
        ...linkAttribution({ session_id: '', tool_call_id: null, commit_id: id }, id),
        evidence: [
          ...linkAttribution({ session_id: '', tool_call_id: null, commit_id: id }, id).evidence,
          linksQ.error
            ? `Version link read failed: ${linksQ.error.message}`
            : canLookup
              ? 'No producing Session operation was found in the local journal catalog for this saved version'
              : 'Full saved-version id or <store>/<project> key is required to look up Session links',
        ],
      }

  return { fullHex, linksQ, firstLink, detail, sessionId, sessionTitle, toolCallId, attribution }
}
