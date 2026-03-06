import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRequest, IpcResponse, IpcEvent } from '../shared/ipc-protocol.js'
import type { UninstallScope } from '../daemon/lifecycle/types.js'

type EventCallback = (event: IpcEvent) => void

const eventCallbacks: Set<EventCallback> = new Set()

// Listen for daemon events forwarded from main process
ipcRenderer.on('easyclaw:event', (_event, data: IpcEvent) => {
  for (const cb of eventCallbacks) {
    cb(data)
  }
})

contextBridge.exposeInMainWorld('easyclaw', {
  version: '0.1.0',

  gateway: {
    start: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'gateway:start' } satisfies IpcRequest),
    stop: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'gateway:stop' } satisfies IpcRequest),
    restart: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'gateway:restart' } satisfies IpcRequest),
    status: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'gateway:status' } satisfies IpcRequest),
    repair: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'gateway:repair' } satisfies IpcRequest),
  },

  config: {
    get: (path?: string): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'config:get', path } satisfies IpcRequest),
    set: (path: string, value: unknown, expectedVersion: number): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', {
        type: 'config:set',
        path,
        value,
        expectedVersion,
      } satisfies IpcRequest),
    reload: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'config:reload' } satisfies IpcRequest),
    validate: (config: object): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', {
        type: 'config:validate',
        config,
      } satisfies IpcRequest),
  },

  lifecycle: {
    status: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'lifecycle:status' } satisfies IpcRequest),
    install: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'lifecycle:install' } satisfies IpcRequest),
    uninstall: (scope: UninstallScope): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', {
        type: 'lifecycle:uninstall',
        scope,
      } satisfies IpcRequest),
    start: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'lifecycle:start' } satisfies IpcRequest),
    stop: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'lifecycle:stop' } satisfies IpcRequest),
    restart: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'lifecycle:restart' } satisfies IpcRequest),
    upgrade: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'lifecycle:upgrade' } satisfies IpcRequest),
    checkUpdate: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', {
        type: 'lifecycle:check-update',
      } satisfies IpcRequest),
  },

  channels: {
    status: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'channels:status' } satisfies IpcRequest),
    connect: (platform: string, config: Record<string, string>): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', {
        type: 'channels:connect',
        platform,
        config,
      } satisfies IpcRequest),
    disconnect: (platform: string): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', {
        type: 'channels:disconnect',
        platform,
      } satisfies IpcRequest),
  },

  doctor: {
    run: (): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', { type: 'doctor:run' } satisfies IpcRequest),
  },

  logs: {
    recent: (
      source: 'gateway' | 'daemon' | 'repair',
      lines?: number,
    ): Promise<IpcResponse> =>
      ipcRenderer.invoke('easyclaw:request', {
        type: 'logs:recent',
        source,
        lines,
      } satisfies IpcRequest),
  },

  onEvent: (callback: EventCallback): void => {
    eventCallbacks.add(callback)
  },

  offEvent: (callback: EventCallback): void => {
    eventCallbacks.delete(callback)
  },
})
