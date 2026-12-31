import { Download, GitCompareArrows, HelpCircle, Info, Link2, UserCheck } from 'lucide-react'
import { useId } from 'react'
import type { AttributionType, ConnectSource } from '@shared/connect-contracts'
import { legacyProvenanceLabel } from '@shared/connect-contracts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { useI18n } from '@/i18n'

export interface AttributionBadgeProps {
  type: AttributionType | string | undefined
  evidence?: readonly string[]
  source?: ConnectSource | string | null
  provenance?: 'import' | 'session' | 'record'
  compact?: boolean
  className?: string
}

const LOOK: Record<AttributionType, { label: string; icon: typeof Link2; cls: string; desc: string }> = {
  direct: {
    label: 'Direct',
    icon: Link2,
    cls: 'border-attribution-direct/35 bg-attribution-direct/[0.08] text-attribution-direct',
    desc: 'Session, tool call and Commit were all recorded on the same unreconciled invocation.',
  },
  reconciled: {
    label: 'Reconciled',
    icon: GitCompareArrows,
    cls: 'border-attribution-reconciled/35 bg-attribution-reconciled/[0.08] text-attribution-reconciled',
    desc: 'Linked by the LayerFS call log, reconciliation or an inherited link, not a single direct invocation.',
  },
  imported: {
    label: 'Imported',
    icon: Download,
    cls: 'border-attribution-imported/35 bg-attribution-imported/[0.08] text-attribution-imported',
    desc: 'Imported from a historical Session Receipt or legacy Harness record.',
  },
  manual: {
    label: 'Manual',
    icon: UserCheck,
    cls: 'border-attribution-manual/35 bg-attribution-manual/[0.08] text-attribution-manual',
    desc: 'Bound manually by the user.',
  },
  unknown: {
    label: 'Unknown',
    icon: HelpCircle,
    cls: 'border-border bg-muted/70 text-muted-foreground',
    desc: 'Attribution is unconfirmed and is never treated as Direct.',
  },
}

export function attributionLook(type: string | undefined) {
  return type && type in LOOK ? LOOK[type as AttributionType] : LOOK.unknown
}

export function AttributionBadge({ type, evidence, source, provenance, compact = false, className }: AttributionBadgeProps) {
  const { t } = useI18n()
  const normalized: AttributionType = type && type in LOOK ? (type as AttributionType) : 'unknown'
  const look = LOOK[normalized]
  const Icon = look.icon
  const isImported = normalized === 'imported' || source === 'legacy-harness' || source === 'imported-session'
  const originText = isImported
    ? t(legacyProvenanceLabel(provenance ?? (source === 'legacy-harness' ? 'record' : 'import')))
    : null
  const evidenceList = (evidence ?? []).filter(Boolean)
  const tip = [
    `${t(look.label)}: ${t(look.desc)}`,
    originText,
    evidenceList.length ? `${t('Evidence')}: ${evidenceList.join(', ')}` : null,
  ].filter(Boolean).join('\n')

  return (
    <span className={cn('inline-flex max-w-full flex-wrap items-center gap-1.5 font-sans', className)} title={tip}>
      <Badge variant="outline" className={cn('gap-1 border font-medium', look.cls)}>
        <Icon aria-hidden="true" />
        <span>{t(look.label)}</span>
      </Badge>
      {originText && !compact && (
        <span className="max-w-56 truncate text-sm font-normal text-muted-foreground" title={originText}>
          {originText}
        </span>
      )}
    </span>
  )
}

const LEGEND: { type: AttributionType; detail: string }[] = [
  { type: 'direct', detail: 'Session + tool call + Commit recorded together on one operation.' },
  { type: 'reconciled', detail: 'Completed from the LayerFS call log or an inherited/reconciled link; kept distinct from Direct.' },
  { type: 'imported', detail: 'Recovered from a legacy receipt or imported Session, with its historical source label.' },
  { type: 'manual', detail: 'Explicitly bound by the user (manual binding).' },
  { type: 'unknown', detail: 'No verifiable link. Always shown as Unknown, never Direct.' },
]

export function AttributionLegend({ className, titleId, descId }: { className?: string; titleId?: string; descId?: string }) {
  const { t } = useI18n()
  return (
    <div className={cn('flex flex-col gap-2 font-sans text-sm', className)}>
      <p id={titleId} className="font-medium text-foreground">{t('Attribution types and evidence')}</p>
      <p id={descId} className="text-sm leading-relaxed text-muted-foreground">{t('How a Commit is linked to a Session and its tool calls, and what each evidence type means.')}</p>
      <ul className="flex flex-col gap-2">
        {LEGEND.map((item) => (
          <li key={item.type} className="flex flex-col items-start gap-0.5">
            <AttributionBadge type={item.type} compact />
            <span className="text-sm leading-snug text-muted-foreground">{t(item.detail)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function AttributionLegendButton({ className }: { className?: string }) {
  const { t } = useI18n()
  const uid = useId()
  const titleId = `${uid}-title`
  const descId = `${uid}-desc`
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className={cn('rounded-lg', className)}>
          <Info data-icon="inline-start" />
          {t('Attribution types')}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={12}
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="max-h-(--radix-popover-content-available-height) w-80 overflow-y-auto rounded-xl p-3.5"
      >
        <AttributionLegend titleId={titleId} descId={descId} />
      </PopoverContent>
    </Popover>
  )
}
