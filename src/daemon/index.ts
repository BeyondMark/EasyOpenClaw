import node_fs from 'node:fs'
import node_path from 'node:path'
import {
  DATA_DIR,
  SOCKET_PATH,
  DAEMON_PID_PATH,
  HEARTBEAT_PATH,
  DEFAULT_INSTANCE,
} from '../shared/constants.js'
import { IpcServer } from './ipc-server.js'
import { GatewayStateMachine } from './gateway-manager.js'
import { Heartbeat } from './heartbeat.js'
import { writePidFile, removePidFile } from './process-utils.js'
import type { IpcRequest, IpcResponse } from '../shared/ipc-protocol.js'
import { Installer } from './installer.js'
import { handleInstallCheck, handleInstallRun } from './install-flow.js'

// Ensure data directories exist
const instanceDir = node_path.join(DATA_DIR, 'instances', DEFAULT_INSTANCE)
node_fs.mkdirSync(instanceDir, { recursive: true })
node_fs.mkdirSync(node_path.join(instanceDir, 'logs'), { recursive: true })

// Initialize components
const stateMachine = new GatewayStateMachine()
const heartbeat = new Heartbeat(HEARTBEAT_PATH)
const ipcServer = new IpcServer(SOCKET_PATH)
const installer = new Installer(DATA_DIR)

// Write PID file
writePidFile(DAEMON_PID_PATH, process.pid)

// Handle IPC requests
ipcServer.onRequest(async (req: IpcRequest): Promise<IpcResponse> => {
  switch (req.type) {
    case 'gateway:status':
      return { ok: true, data: stateMachine.getDetail() }
    case 'install:check':
      return handleInstallCheck(installer)
    case 'install:run':
      return handleInstallRun(installer)
    default:
      return { ok: false, error: `Unknown request: ${req.type}`, code: 'UNKNOWN_REQUEST' }
  }
})

// Start services
async function main(): Promise<void> {
  heartbeat.start()
  await ipcServer.start()

  // Broadcast status changes
  stateMachine.on('status-changed', (newStatus) => {
    ipcServer.broadcast({
      event: 'gateway:status-changed',
      status: newStatus,
      detail: stateMachine.getDetail(),
    })
  })

  console.log(`Daemon started (PID: ${process.pid})`)
}

// Graceful shutdown
function shutdown(): void {
  heartbeat.stop()
  removePidFile(DAEMON_PID_PATH)
  ipcServer.stop().catch(() => {})
  process.exit(0)
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err)
  // Log but don't exit - attempt recovery
})
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason)
})

main().catch((err) => {
  console.error('Failed to start daemon:', err)
  process.exit(1)
})
