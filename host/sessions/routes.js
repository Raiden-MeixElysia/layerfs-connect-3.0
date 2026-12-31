/** Read-only session journal routes under /api/sessions. */
export function sessionRoute(service, method, parts, query = new URLSearchParams(), body = {}) {
  const [id, sub, requestId] = parts
  if (!id && method === 'GET') return service.list()
  if (id === 'journal' && !sub && method === 'GET') return service.journal(Object.fromEntries(query))
  if (id === 'versions' && !sub && method === 'GET') return service.versionLinks(query.get('project'), query.get('commit'))
  if (id === 'portable' && !sub && method === 'GET') return service.portableSessions(query.get('project'))
  if (id === 'import' && !sub && method === 'POST') return service.importSession(body ?? {})
  if (!id || id === 'journal' || id === 'versions' || id === 'portable' || id === 'import') return undefined
  if (!sub && method === 'GET') return service.detail(id)
  if (sub === 'trace' && !requestId && method === 'GET') return service.trace(id, { before: query.get('before'), limit: query.get('limit') ?? undefined })
  if (sub === 'operations' && !requestId && method === 'GET') return service.operations(id, Object.fromEntries(query))
  if (sub === 'operations' && requestId && method === 'GET') return service.operation(id, requestId)
  if (sub === 'persistence' && !requestId) {
    if (method === 'GET') return service.persistence(id)
    if (method === 'POST') return service.persistence(id, body?.action)
  }
  return undefined
}
