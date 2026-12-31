import { CheckCircle2, HelpCircle, MinusCircle, ServerOff, ShieldAlert, XCircle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'
import { useI18n } from '@/i18n'

export type OutcomeKind = 'success' | 'failed' | 'refused' | 'running' | 'unknown' | 'no-cli' | 'unavailable'

export function normalizeOutcome(value: string | null | undefined, errorCode?: string | null): OutcomeKind {
  if (value === 'success' || value === 'succeeded' || value === 'ok') return 'success'
  if (value === 'refused' || (value === 'failed' && errorCode && ['Denied', 'Forbidden', 'PermissionDenied'].includes(errorCode))) return 'refused'
  if (value === 'failed' || value === 'launch-failed' || value === 'error') return 'failed'
  if (value === 'running' || value === 'queued' || value === 'pending' || value === 'in-progress') return 'running'
  if (value === 'no-cli' || value === 'none') return 'no-cli'
  if (value === 'unavailable' || value === 'unreachable') return 'unavailable'
  return 'unknown'
}

const MAP = {
  success: { label: 'Success', cls: 'border-success/30 bg-success/[0.06] text-success' },
  failed: { label: 'Failed', cls: 'border-destructive/30 bg-destructive/[0.06] text-destructive' },
  refused: { label: 'Refused', cls: 'border-warning/35 bg-warning/[0.08] text-warning' },
  running: { label: 'Running', cls: 'border-info/30 bg-info/[0.06] text-info' },
  unknown: { label: 'Unknown result', cls: 'border-border bg-muted/70 text-muted-foreground' },
  'no-cli': { label: 'No CLI launched', cls: 'border-border bg-muted/40 text-muted-foreground' },
  unavailable: { label: 'Unavailable', cls: 'border-border bg-muted/70 text-muted-foreground' },
} as const

export function OutcomeBadge({ outcome, errorCode, className }: { outcome: string | null | undefined; errorCode?: string | null; className?: string }) {
  const { t } = useI18n()
  const kind = normalizeOutcome(outcome, errorCode)
  const look = MAP[kind]
  const icon = kind === 'success' ? <CheckCircle2 aria-hidden="true" />
    : kind === 'failed' ? <XCircle aria-hidden="true" />
      : kind === 'refused' ? <ShieldAlert aria-hidden="true" />
        : kind === 'running' ? <Spinner aria-hidden="true" className="motion-reduce:animate-none" />
          : kind === 'no-cli' ? <MinusCircle aria-hidden="true" />
            : kind === 'unavailable' ? <ServerOff aria-hidden="true" />
              : <HelpCircle aria-hidden="true" />
  const hint = kind === 'unknown'
    ? t('Outcome is unknown and is not counted as success.')
    : kind === 'refused'
      ? t('Refused by LayerFS or permissions; not merged into generic failures.')
      : undefined
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-1.5 font-sans', className)} title={hint}>
      <Badge variant="outline" className={cn('font-medium', look.cls)}>
        {icon}
        <span>{t(look.label)}</span>
      </Badge>
      {errorCode && kind !== 'success' && <span className="font-sans text-[11px] font-normal break-all text-muted-foreground" title={errorCode}>{errorCode}</span>}
    </span>
  )
}
