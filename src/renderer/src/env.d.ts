import type { ConnectBridge } from '@shared/connect-bridge'

declare global {
  interface Window {
    connect: ConnectBridge
  }
}

export {}
