import { writeHeartbeat } from './process-utils.js'
import { HEARTBEAT_INTERVAL } from '../shared/constants.js'

/**
 * Periodically writes a timestamp to a heartbeat file so that external
 * observers (the Electron main process, CLI tooling) can verify the daemon
 * is alive.
 */
export class Heartbeat {
  private readonly filePath: string
  private readonly intervalMs: number
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(filePath: string, intervalMs?: number) {
    this.filePath = filePath
    this.intervalMs = intervalMs ?? HEARTBEAT_INTERVAL
  }

  /** Begin writing heartbeat file periodically. Writes immediately on start. */
  start(): void {
    if (this.timer !== null) return

    // Write immediately so callers can read the file right after start()
    writeHeartbeat(this.filePath)

    this.timer = setInterval(() => {
      writeHeartbeat(this.filePath)
    }, this.intervalMs)
  }

  /** Stop the periodic heartbeat writes. */
  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  /** Returns true if the heartbeat interval is currently active. */
  isRunning(): boolean {
    return this.timer !== null
  }
}
