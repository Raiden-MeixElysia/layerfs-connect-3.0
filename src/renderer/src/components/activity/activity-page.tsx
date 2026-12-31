import { ChevronRight, RefreshCw, Terminal } from 'lucide-react'
import { useState } from 'react'

import { PageHeader } from '@/components/motion/page-header'
import { Empty, LoadError, Loading } from '@/components/projects/states'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { call } from '@/host/client'
import { useHostQuery, usePoll } from '@/host/use-host'
import { t } from '@/i18n'

interface ActivityInvocation {
  id: string
  at: number
  status: string
  durationMs?: number
  sessionId?: string | null
  turnId?: string | null
  toolCallId?: string | null
  commitId?: string | null
  attributionType?: 'direct' | 'reconciled' | 'imported' | 'manual' | 'unknown'
}

interface ActivityAction {
  id: string
  name: string
  label: string
  target?: string
  origin: 'user' | 'background'
  at: number
  status: 'running' | 'failed' | 'success' | 'no-cli'
  invocationCount?: number
  invocations: ActivityInvocation[]
}

interface ActivityPageData {
  items: ActivityAction[]
  next: string | null
  warning: string | null
}

const statusLabel = (status: ActivityAction['status']) =>
  status === 'success' ? t('Completed') : status === 'failed' ? t('Failed') : status === 'running' ? t('Running') : t('No CLI launched')

export function ActivityPage({ project }: { project?: string }) {
  const [origin, setOrigin] = useState('user')
  const [status, setStatus] = useState('all')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const page = useHostQuery<ActivityPageData>(
    () => call<ActivityPageData>('GET', `/api/cli-activity?summary=1&${new URLSearchParams({ origin, status, search: query }).toString()}`),
    [origin, status, query],
  )
  usePoll(page.reload, 5000, !page.error)
  const actions = (page.data?.items ?? []).filter((action) => !project || action.target === project || action.name.includes(project) || action.invocations.some((invocation) => invocation.sessionId === project))

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        size="lg"
        width="max-w-7xl"
        title={t('Activity')}
        description={t('Agent operations, LayerFS calls, outcomes, and Commit attribution evidence.')}
        actions={
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t('Refresh')} disabled={page.loading} onClick={page.reload}>
                <RefreshCw className={page.loading ? 'size-4 animate-spin motion-reduce:animate-none' : 'size-4'} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t('Refresh')}</TooltipContent>
          </Tooltip>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-6 pb-8 pt-4 @min-[56rem]/workspace:px-8">
          <div className="flex flex-wrap gap-2">
            <label className="sr-only" htmlFor="activity-search">{t('Search activity')}</label>
            <input
              id="activity-search"
              className="h-9 min-w-56 grow rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder={t('Search activity…')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onBlur={() => setQuery(search)}
            />
            <label className="sr-only" htmlFor="activity-status">{t('Outcome')}</label>
            <select id="activity-status" className="h-9 rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="all">{t('All outcomes')}</option>
              <option value="running">{t('Running')}</option>
              <option value="failed">{t('Failed')}</option>
              <option value="success">{t('Completed')}</option>
            </select>
            <label className="sr-only" htmlFor="activity-origin">{t('Source')}</label>
            <select id="activity-origin" className="h-9 rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" value={origin} onChange={(event) => setOrigin(event.target.value)}>
              <option value="user">{t('Desktop actions')}</option>
              <option value="all">{t('All activity')}</option>
              <option value="background">{t('Background calls')}</option>
            </select>
          </div>
          {page.data?.warning && <p role="alert" className="text-sm text-destructive">{page.data.warning}</p>}
          {page.error && <LoadError error={page.error} what={t('Activity')} onRetry={page.reload} />}
          {!page.data && page.loading && <Loading label={t('Loading Activity…')} />}
          {page.data && !actions.length && (
            <Empty icon={Terminal} title={t('No Activity yet')}>
              {t('Actions appear here when an Agent, workspace, file, branch, or commit operation runs.')}
            </Empty>
          )}
          {!!actions.length && (
            <Table aria-label={t('Activity')}>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('Time')}</TableHead>
                  <TableHead>{t('Action')}</TableHead>
                  <TableHead>{t('Session')}</TableHead>
                  <TableHead>{t('Turn')}</TableHead>
                  <TableHead>{t('Tool call')}</TableHead>
                  <TableHead>{t('Commit')}</TableHead>
                  <TableHead>{t('Attribution')}</TableHead>
                  <TableHead>{t('Outcome')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {actions.map((action) => {
                  const invocation = action.invocations[0]
                  const attribution = invocation?.attributionType ?? 'unknown'
                  return (
                    <TableRow key={action.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{new Date(action.at).toLocaleString()}</TableCell>
                      <TableCell>
                        <span className="block max-w-72 truncate font-medium">{action.label}</span>
                        <span className="block max-w-72 truncate text-xs text-muted-foreground">{action.target ?? action.name}</span>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{invocation?.sessionId ?? '—'}</TableCell>
                      <TableCell className="font-mono text-xs">{invocation?.turnId ?? '—'}</TableCell>
                      <TableCell className="font-mono text-xs">{invocation?.toolCallId ?? '—'}</TableCell>
                      <TableCell className="font-mono text-xs">{invocation?.commitId ?? '—'}</TableCell>
                      <TableCell>
                        <span className={`rounded-full px-2 py-0.5 text-xs ${attribution === 'direct' ? 'bg-primary/10 text-primary' : attribution === 'unknown' ? 'bg-muted text-muted-foreground' : 'bg-secondary text-secondary-foreground'}`}>
                          {attribution}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        <span className={action.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'}>{statusLabel(action.status)}</span>
                        <ChevronRight className="ml-1 inline size-3 text-muted-foreground" aria-hidden="true" />
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </div>
      </div>
    </div>
  )
}
