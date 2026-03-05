import { ipcMain } from 'electron'
import type { IpcClient } from '../daemon-client.js'
import type { IpcRequest } from '../../shared/ipc-protocol.js'

export function registerIpcHandlers(getClient: () => IpcClient | null): void {
  // Forward all renderer IPC calls to daemon
  ipcMain.handle('easyclaw:request', async (_event, request: IpcRequest) => {
    const client = getClient()
    if (!client) {
      return { ok: false, error: 'Daemon not connected', code: 'DAEMON_DISCONNECTED' }
    }
    return client.request(request)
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
