import { Download, HelpCircle, Link2, TransferH, UserCheck } from '@/components/icons'
import type { AttributionType, ConnectSource } from '@shared/connect-contracts'
import { legacyProvenanceLabel } from '@shared/connect-contracts'
import { Badge } from '@/components/ui/badge'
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
    cls: 'text-attribution-direct',
    desc: 'Session, tool call and Commit were all recorded on the same unreconciled invocation.',
  },
  reconciled: {
    label: 'Reconciled',
    icon: TransferH,
    cls: 'text-attribution-reconciled',
    desc: 'Linked by the LayerFS call log, reconciliation or an inherited link, not a single direct invocation.',
  },
  imported: {
    label: 'Imported',
    icon: Download,
    cls: 'text-attribution-imported',
    desc: 'Imported from a historical Session Receipt or legacy Harness record.',
  },
  manual: {
    label: 'Manual',
    icon: UserCheck,
    cls: 'text-attribution-manual',
    desc: 'Bound manually by the user.',
  },
  unknown: {
    label: 'Unknown',
    icon: HelpCircle,
    cls: 'text-muted-foreground',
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
    <span className={cn('inline-flex max-w-full flex-wrap items-center gap-2 font-sans', className)} title={tip}>
      <Badge variant="outline" className={cn('font-medium', look.cls)}>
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

interface AttributionProps {
  attribution: { type: AttributionType; source: ConnectSource; evidence: readonly string[] }
  /** The version it is about, whose id needs no repeating. */
  versionId: string
}

/** How a version is linked to a Session, and what that rests on. The first line of evidence only spells out the type. */
export function Attribution({ attribution: { type, source, evidence }, versionId }: AttributionProps) {
  return (
    <>
      <AttributionBadge type={type} source={source} evidence={evidence} />
      <ul className="text-muted-foreground">{evidence.slice(1).filter((line) => !line.includes(versionId)).map((line) => <li key={line}>{line}</li>)}</ul>
    </>
  )
}
