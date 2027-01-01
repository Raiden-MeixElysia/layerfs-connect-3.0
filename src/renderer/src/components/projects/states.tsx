import { t, useI18n } from '@/i18n'
import { AlertCircle, AlertTriangle, ArrowsRotate, CloudCross, Key, LinkOff } from '@/components/icons'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Empty as ShadcnEmpty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Spinner } from '@/components/ui/spinner'
import { HostError } from '@/host/client'
import { cn } from '@/lib/utils'

/** True when the host itself could not be reached, not when it refused. */
export const unreachable = (error: Error) =>
  (error instanceof HostError && (error.code === 'no-host' || error.code === 'host-offline' || error.status === 0)) || error instanceof TypeError

/** True when a failed mutation may have applied on LayerFS anyway (network cut or Unknown result). */
export function uncertainError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  if ('status' in error && (error as { status?: number }).status === 0) return true
  if ('code' in error && ['Unknown', 'Unresolved', 'no-host', 'host-offline'].includes(String((error as { code?: unknown }).code))) return true
  return false
}

/** What went wrong, in one line the reader can act on. */
export function explain(error: Error, what = 'it'): { title: string; detail: string } {
  if (unreachable(error))
    return {
      title: t('The Connect host is not reachable'),
      detail:
        error instanceof HostError
          ? error.message
          : t('Connect could not talk to its host process. Restart Connect; if it keeps happening, check its log.'),
    }
  return { title: t('Could not read {what}', { what }), detail: error.message }
}

export type ErrorKind = 'offline' | 'permission-denied' | 'unavailable' | 'error'

export function errorKind(error: Error): ErrorKind {
  if (unreachable(error)) return 'offline'
  const code = error instanceof HostError ? error.code : ''
  const status = error instanceof HostError ? error.status : 0
  if (status === 401 || status === 403 || code === 'Denied' || code === 'Forbidden' || code === 'PermissionDenied') return 'permission-denied'
  if (
    status === 501 ||
    status === 503 ||
    ['CliUnavailable', 'CliIncompatible', 'Unavailable', 'Unsupported', 'engine-unavailable', 'simulation-unavailable', 'agent-unavailable'].includes(code)
  ) return 'unavailable'
  return 'error'
}

export function errorCodeOf(error: Error): string | null {
  if (error instanceof HostError) return error.code
  if (error && 'code' in error && typeof (error as { code?: unknown }).code === 'string') return (error as { code: string }).code
  return error.name && error.name !== 'Error' ? error.name : null
}

/** A compact loading indicator, shown only while a read is pending. */
export function Loading({ label, className }: { label: string; className?: string }) {
  useI18n()
  return (
    <div role="status" aria-live="polite" className={cn('flex items-center justify-center gap-2 py-8 font-sans text-sm text-muted-foreground', className)}>
      <Spinner aria-hidden="true" className="motion-reduce:animate-none" />
      <span>{label}</span>
    </div>
  )
}

interface LoadErrorProps {
  error: Error
  /** "this project's history", "the Sandboxes" … */
  what: string
  onRetry?: () => void
  className?: string
  /** True when this error came from a mutation whose effect may or may not have been applied. */
  uncertain?: boolean
  /** Overrides the default read-failure title (for failed mutations). */
  title?: string
  /** A failed change: when the host is offline, says the change could not be confirmed. */
  mutation?: boolean
  /** Hides the built-in retry button when the surrounding dialog owns retry. */
  hideRetry?: boolean
}

export function LoadError({ error, what, onRetry, className, uncertain = false, title, mutation = false, hideRetry = false }: LoadErrorProps) {
  useI18n()
  const kind = errorKind(error)
  const code = errorCodeOf(error)
  const statusText = error instanceof HostError && error.status > 0 ? String(error.status) : null
  const unknownOutcome = uncertain || (error instanceof HostError && ['Unknown', 'Unresolved'].includes(error.code))
  const Icon = kind === 'offline' ? CloudCross : kind === 'permission-denied' ? Key : kind === 'unavailable' ? LinkOff : AlertCircle
  const heading = title ?? (
    kind === 'offline' ? t('The Connect host is offline')
      : kind === 'permission-denied' ? t('Permission denied for {what}', { what })
        : kind === 'unavailable' ? t('{what} unavailable', { what })
          : t('Could not read {what}', { what })
  )
  const detail =
    kind === 'offline'
      ? mutation
        ? t('Connect cannot reach its host process, so this change could not be confirmed. Reconnect or restart the host before trying again.')
        : t('Connect cannot reach its host process, so {what} cannot be read right now. Reconnect or restart the host; your saved state stays on disk.', { what })
      : kind === 'permission-denied'
        ? t('LayerFS or the host refused access to {what}. Check your permissions or credentials before trying again.', { what })
        : kind === 'unavailable'
          ? error.message || t('LayerFS could not serve {what} in the current environment (for example, the LayerFS CLI or daemon is not configured or reachable).', { what })
          : explain(error, what).detail
  return (
    <Alert
      variant={kind === 'offline' || kind === 'unavailable' ? 'default' : 'destructive'}
      className={cn('flex flex-col items-start gap-2 border-0 bg-transparent p-0 font-sans', className)}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Icon aria-hidden="true" className={cn('shrink-0', kind === 'error' || kind === 'permission-denied' ? 'text-destructive' : 'text-warning')} />
        <AlertTitle className="min-w-0 break-words text-sm font-medium text-foreground">{heading}</AlertTitle>
        {code && (
          <Badge variant="outline" className="font-sans font-normal" title={t('Original error code')}>
            {code}{statusText ? ` · ${statusText}` : ''}
          </Badge>
        )}
      </div>
      <AlertDescription className="flex w-full flex-col gap-2 font-sans text-sm leading-relaxed text-muted-foreground">
        <span className="break-words">{detail}</span>
        {error.message && error.message !== detail && <span className="break-words text-foreground/90">{error.message}</span>}
        {unknownOutcome && (
          <span className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-warning">
            <AlertTriangle aria-hidden="true" className="mt-1 shrink-0" />
            <span>{t('This operation may already have completed, but its result is unknown. Inspect the current state before retrying.')}</span>
          </span>
        )}
        {onRetry && !hideRetry && (
          <div className="pt-4">
            <Button variant="outline" size="sm" className="text-foreground" onClick={onRetry}>
              <ArrowsRotate data-icon="inline-start" />{t('Try again')}</Button>
          </div>
        )}
      </AlertDescription>
    </Alert>
  )
}

interface EmptyProps {
  icon: React.ComponentType<{ className?: string }>
  title: string
  children?: React.ReactNode
  action?: React.ReactNode
  className?: string
}

/** A short empty state with an optional next action, built on shadcn Empty. */
export function Empty({ icon, title, children, action, className }: EmptyProps) {
  useI18n()
  const Icon = icon
  return (
    <ShadcnEmpty className={cn('px-6 py-16 font-sans', className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle className="text-sm font-medium text-foreground">{title}</EmptyTitle>
        {children && <EmptyDescription className="max-w-md text-sm leading-relaxed text-muted-foreground">{children}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </ShadcnEmpty>
  )
}

export type AsyncBannerKind = 'stale' | 'partial' | 'reconnecting' | 'unknown'

/** Non-blocking state banner for Stale, Reconnecting, Partial data and Unknown result states. */
export function AsyncBanner({ kind, detail, action, className }: { kind: AsyncBannerKind; detail?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  useI18n()
  const label =
    kind === 'stale' ? t('Showing stale data — the last successful read is displayed while refreshing fails.')
      : kind === 'partial' ? t('Partial data — some sources did not answer, so these lists may be incomplete.')
        : kind === 'reconnecting' ? t('Reconnecting to the Connect host — live updates resume automatically.')
          : t('Unknown result — the outcome of an operation could not be confirmed. Inspect current state before acting again.')
  return (
    <Alert role="status" className={cn('flex flex-wrap items-center gap-3 border-0 bg-transparent p-0 text-sm', className)}>
      <AlertTitle className="sr-only">{t('Connection and data status')}</AlertTitle>
      <AlertDescription className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-foreground">
        <span className="flex items-center gap-2">
          {kind === 'reconnecting' ? <Spinner aria-hidden="true" /> : <AlertTriangle aria-hidden="true" className="text-warning" />}
          <span>{kind === 'partial' && detail ? detail : label}</span>
        </span>
        {detail && kind !== 'partial' && <span className="min-w-0 truncate text-muted-foreground" title={typeof detail === 'string' ? detail : undefined}>{detail}</span>}
      </AlertDescription>
      {action && <div className="ml-auto flex items-center gap-2">{action}</div>}
    </Alert>
  )
}
