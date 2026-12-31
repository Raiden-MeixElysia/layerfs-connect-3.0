// Pure JSONL reader for a saved Pi session log's active branch. Read-only:
// never rewrites the file and never loads the Pi coding-agent package.
import { existsSync, readFileSync } from 'node:fs'

export function readBranchEntries(filePath) {
  if (!filePath || !existsSync(filePath)) return []
  const byId = new Map()
  let leafId = null
  for (const raw of readFileSync(filePath, 'utf8').split('\n')) {
    const line = raw.trim()
    if (!line || line[0] !== '{') continue
    let entry
    try { entry = JSON.parse(line) } catch { continue }
    if (!entry || typeof entry !== 'object' || entry.type === 'session') continue
    if (typeof entry.id !== 'string' || !entry.id) continue
    byId.set(entry.id, entry)
    leafId = entry.id
  }
  const path = []
  const seen = new Set()
  let current = leafId ? byId.get(leafId) : undefined
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    path.push(current)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return path.reverse()
}
