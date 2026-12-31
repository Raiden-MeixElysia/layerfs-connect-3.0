import type { AgentState, RunState, RunSummary, SegmentKind } from '@shared/host-api'
import { Ban, CheckCircle2, CircleAlert, Info, LoaderCircle } from 'lucide-react'

import { AGENT_TONE, KIND, KIND_ORDER, RUN_LABEL, RUN_TONE, ago, isLive, runLabel } from '@/components/live/run-format'
import { Chip, type Tone } from '@/components/storage/chips'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useI18n } from '@/i18n'

/** A state icon with an accessible label; no colored light dots. */
function StateMark({ tone, label, className }: { tone: Tone; label: string; className?: string }) {
  const { t } = useI18n()
  const Icon = tone === 'info' ? LoaderCircle : tone === 'danger' || tone === 'warning' ? CircleAlert : tone === 'success' ? CheckCircle2 : Info
  return <Icon role="img" aria-label={t(label)} className={cn('size-3.5 shrink-0 text-muted-foreground', className)} />
}

export function RunDot({ state, className }: { state: RunState; className?: string }) {
  return (
    <StateMark
      tone={state === 'failed' ? 'danger' : RUN_TONE[state]}
      label={state === 'failed' ? 'Failed' : RUN_LABEL[state]}
      className={className}
    />
  )
}

export function AgentMark({ state }: { state: AgentState }) {
  return <StateMark tone={AGENT_TONE[state]} label={state} />
}

export function RunStateBadge({ state }: { state: RunState }) {
  const { t } = useI18n()
  const icon = state === 'stopped' ? Ban : undefined
  return (
    <Chip tone={RUN_TONE[state]} icon={icon}>
      {t(RUN_LABEL[state])}
    </Chip>
  )
}

/** A kind chip: "workspace.exec", "fs", … with a subtle kind dot on a calm monochrome pill. */
export function KindChip({ kind, children, className }: { kind: SegmentKind; children?: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full bg-foreground/[0.04] pr-2.5 pl-2 font-mono text-[11px] font-medium whitespace-nowrap text-muted-foreground ring-1 ring-foreground/[0.07] ring-inset',
        className,
      )}
    >
      {children ?? KIND[kind].label}
    </span>
  )
}

/** What each kind colour means. */
export function KindLegend({ kinds, counts, className }: { kinds?: SegmentKind[]; counts?: Partial<Record<SegmentKind, number>>; className?: string }) {
  const shown = KIND_ORDER.filter((k) => !kinds || kinds.includes(k))
  return (
    <ul aria-label="Kinds" className={cn('flex flex-wrap gap-x-3 gap-y-1.5', className)}>
      {shown.map((k) => (
        <li key={k} title={KIND[k].about} className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span aria-hidden="true" className={cn('size-2 rounded-[3px]', KIND[k].dot)} />
          <span className="text-foreground/85">{KIND[k].label}</span>
          {counts?.[k] !== undefined && <span className="text-faint tabular-nums">{counts[k]}</span>}
        </li>
      ))}
    </ul>
  )
}

export function Spinner({ className }: { className?: string }) {
  const { t } = useI18n()
  return <LoaderCircle aria-label={t('Running')} className={cn('size-3.5 shrink-0 animate-spin text-primary', className)} />
}

/**
 * Shows, on hover or focus, the session an agent belongs to: "Session 7 ·
 * playing" or "Session 7 · started 5 min ago". Pages name the project and the
 * agent; the session is a detail behind them.
 */
export function SessionHint({ run, now, children }: { run: Pick<RunSummary, 'id' | 'project' | 'replay' | 'state' | 'started'>; now?: number; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="bottom">
        {runLabel(run)} · {isLive(run.state) ? 'playing' : `started ${ago(run.started, now)}`}
      </TooltipContent>
    </Tooltip>
  )
}
