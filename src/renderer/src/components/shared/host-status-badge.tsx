import { useEffect, useState } from 'react'
import { onHostBridgeState } from '@/host/client'
import type { HostBridgeState } from '@shared/connect-bridge'

export function useHostBridgeState(): HostBridgeState {
  const [state, setState] = useState<HostBridgeState>(() => ({ state: 'starting', lastError: null }))
  useEffect(() => onHostBridgeState(setState), [])
  return state
}
