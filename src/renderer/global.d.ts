import type { IpcResponse, IpcEvent } from '../shared/ipc-protocol.js'
import type { UninstallScope } from '../daemon/lifecycle/types.js'

type EventCallback = (event: IpcEvent) => void

interface EasyClawAPI {
  version: string
  gateway: {
    start(): Promise<IpcResponse>
    stop(): Promise<IpcResponse>
    restart(): Promise<IpcResponse>
    status(): Promise<IpcResponse>
    repair(): Promise<IpcResponse>
  }
  config: {
    get(path?: string): Promise<IpcResponse>
    set(path: string, value: unknown, expectedVersion: number): Promise<IpcResponse>
    reload(): Promise<IpcResponse>
    validate(config: object): Promise<IpcResponse>
  }
  lifecycle: {
    status(): Promise<IpcResponse>
    install(): Promise<IpcResponse>
    uninstall(scope: UninstallScope): Promise<IpcResponse>
    start(): Promise<IpcResponse>
    stop(): Promise<IpcResponse>
    restart(): Promise<IpcResponse>
    upgrade(): Promise<IpcResponse>
    checkUpdate(): Promise<IpcResponse>
  }
  channels: {
    status(): Promise<IpcResponse>
    connect(platform: string, config: Record<string, string>): Promise<IpcResponse>
    disconnect(platform: string): Promise<IpcResponse>
  }
  doctor: {
    run(): Promise<IpcResponse>
  }
  logs: {
    recent(source: 'gateway' | 'daemon' | 'repair', lines?: number): Promise<IpcResponse>
  }
  onEvent(callback: EventCallback): void
  offEvent(callback: EventCallback): void
}

declare global {
  interface Window {
    easyclaw: EasyClawAPI
  }
}

export {}
