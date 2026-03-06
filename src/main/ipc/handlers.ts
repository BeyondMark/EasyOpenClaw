import { ipcMain } from 'electron'
import type { IpcClient } from '../daemon-client.js'
import type { IpcRequest, IpcResponse } from '../../shared/ipc-protocol.js'

/** Requests that may take significantly longer than the default 10s timeout. */
const LONG_RUNNING_TIMEOUT_MS: Partial<Record<IpcRequest['type'], number>> = {
  'gateway:repair': 60_000,
  'doctor:run': 30_000,
  'lifecycle:install': 300_000,
  'lifecycle:uninstall': 60_000,
  'lifecycle:upgrade': 300_000,
  'lifecycle:start': 60_000,
}

export function registerIpcHandlers(getClient: () => IpcClient | null): void {
  // Forward all renderer IPC calls to daemon
  ipcMain.handle('easyclaw:request', async (_event, request: IpcRequest): Promise<IpcResponse> => {
    const client = getClient()
    if (!client) {
      return { ok: false, error: 'Daemon not connected', code: 'DAEMON_DISCONNECTED' }
    }
    try {
      const timeout = LONG_RUNNING_TIMEOUT_MS[request.type]
      return await client.request(request, timeout)
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        code: 'IPC_REQUEST_FAILED',
      }
    }
  })
}

export function setupEventForwarding(
  client: IpcClient,
  sendToRenderer: (event: string, data: unknown) => void,
): void {
  client.onEvent((event) => {
    sendToRenderer('easyclaw:event', event)
  })
}
