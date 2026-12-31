import { CloudOff, PlugZap, Wifi, WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { onHostBridgeState, restartHostBridge } from '@/host/client'
import type { HostBridgeState } from '@shared/connect-bridge'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'

export function useHostBridgeState(): HostBridgeState {
  const [state, setState] = useState<HostBridgeState>(() => ({ state: 'starting', lastError: null }))
  useEffect(() => onHostBridgeState(setState), [])
  return state
}

export function HostStatusBadge({ className }: { className?: string }) {
  const { t } = useI18n()
  const bridge = useHostBridgeState()
  const [restarting, setRestarting] = useState(false)
  const info = bridge.state === 'connected'
    ? { label: 'Connected', Icon: Wifi, cls: 'border-success/30 bg-success/[0.06] text-success' }
    : bridge.state === 'starting'
      ? { label: 'Starting host', Icon: PlugZap, cls: 'border-info/30 bg-info/[0.06] text-info' }
      : bridge.state === 'reconnecting'
        ? { label: 'Reconnecting', Icon: CloudOff, cls: 'border-warning/35 bg-warning/[0.08] text-warning' }
        : bridge.state === 'offline'
          ? { label: 'Offline', Icon: WifiOff, cls: 'border-destructive/30 bg-destructive/[0.06] text-destructive' }
          : { label: 'Stopped', Icon: WifiOff, cls: 'border-border bg-muted text-muted-foreground' }
  const { Icon } = info
  if (bridge.state === 'connected') {
    return (
      <Badge variant="outline" className={cn('font-medium', info.cls, className)} title={t('Connected to the local Connect host')}>
        <Icon aria-hidden="true" />
        {t(info.label)}
      </Badge>
    )
  }
  return (
    <div className={cn('flex min-w-0 flex-wrap items-center gap-1.5', className)}>
      <Button
        variant="ghost"
        size="sm"
        disabled={restarting || bridge.state === 'starting'}
        onClick={() => {
          setRestarting(true)
          void restartHostBridge().finally(() => setTimeout(() => setRestarting(false), 1500))
        }}
        className={cn('h-auto min-h-5 gap-1 rounded-full border px-2 py-0.5 text-xs font-medium', info.cls)}
        title={bridge.lastError ? bridge.lastError : t('Restart the Connect host')}
      >
        {restarting || bridge.state === 'reconnecting' || bridge.state === 'starting'
          ? <Spinner aria-hidden="true" className="motion-reduce:animate-none" />
          : <Icon aria-hidden="true" />}
        <span>{t(info.label)}</span>
        {(bridge.state === 'offline' || bridge.state === 'stopped') && <span className="font-normal text-muted-foreground">· {t('Restart')}</span>}
      </Button>
    </div>
  )
}
