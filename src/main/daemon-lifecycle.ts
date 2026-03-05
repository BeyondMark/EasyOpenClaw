import node_path from 'node:path'
import node_fs from 'node:fs'
import { fork } from 'node:child_process'
import { IpcClient } from './daemon-client.js'
import {
  readPidFile,
  isProcessAlive,
  isHeartbeatFresh,
  removePidFile,
} from '../daemon/process-utils.js'
import {
  DAEMON_PID_PATH,
  HEARTBEAT_PATH,
  SOCKET_PATH,
  DATA_DIR,
  HEARTBEAT_STALE_THRESHOLD,
} from '../shared/constants.js'

export class DaemonLifecycle {
  private client: IpcClient | null = null

  async ensureDaemon(): Promise<IpcClient> {
    const pid = readPidFile(DAEMON_PID_PATH)

    if (pid !== null && isProcessAlive(pid)) {
      if (isHeartbeatFresh(HEARTBEAT_PATH, HEARTBEAT_STALE_THRESHOLD)) {
        // Daemon is running and healthy
        return this.connectToDaemon()
      } else {
        // Daemon is stuck, kill and respawn
        await this.killStaleDaemon(pid)
      }
    }

    // Spawn new daemon
    await this.spawnDaemon()
    return this.connectToDaemon()
  }

  private async spawnDaemon(): Promise<void> {
    // Ensure data directory exists
    node_fs.mkdirSync(DATA_DIR, { recursive: true })

    const daemonPathCandidates = [
      node_path.join(process.cwd(), 'dist/main/daemon/index.js'),
      node_path.join(import.meta.dirname, '../daemon/index.mjs'),
    ]
    const daemonPath = daemonPathCandidates.find((candidate) => node_fs.existsSync(candidate))
    if (!daemonPath) {
      throw new Error(
        `Daemon entry not found. Tried: ${daemonPathCandidates.join(', ')}`,
      )
    }

    // Spawn daemon as detached process using ELECTRON_RUN_AS_NODE
    const child = fork(daemonPath, [], {
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    })
    child.unref()

    // Wait for daemon to start and write its PID file
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }

  private async connectToDaemon(): Promise<IpcClient> {
    if (this.client) return this.client
    this.client = new IpcClient(SOCKET_PATH)
    await this.client.connect()
    return this.client
  }

  private async killStaleDaemon(pid: number): Promise<void> {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // Process may already be dead
    }
    removePidFile(DAEMON_PID_PATH)
    // Clean up stale socket
    try {
      node_fs.unlinkSync(SOCKET_PATH)
    } catch {
      // Socket may not exist
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  getClient(): IpcClient | null {
    return this.client
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      await this.client.disconnect()
      this.client = null
    }
  }
}
