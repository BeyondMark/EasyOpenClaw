import { EventEmitter } from 'node:events'
import type { HealthCheckResult, HealthCheckConfig } from '../shared/types.js'
import { HEALTH_CHECK_DEFAULTS } from '../shared/constants.js'
import { isProcessAlive, checkPortAvailable } from './process-utils.js'

export interface HealthCheckerDeps {
  getPid: () => number | null
  getPort: () => number
  checkApi: () => Promise<boolean>
  checkDiskSpace?: () => Promise<{ available: number; warning: boolean; critical: boolean }>
}

export class HealthChecker extends EventEmitter {
  private readonly _deps: HealthCheckerDeps
  private readonly _config: HealthCheckConfig['routine']
  private _consecutiveFailures = 0
  private _consecutivePasses = 0
  private _isUnhealthy = false
  private _timer: ReturnType<typeof setInterval> | null = null

  constructor(deps: HealthCheckerDeps, config?: Partial<HealthCheckConfig['routine']>) {
    super()
    this._deps = deps
    this._config = { ...HEALTH_CHECK_DEFAULTS.routine, ...config }
  }

  async checkOnce(): Promise<HealthCheckResult> {
    const pid = this._deps.getPid()
    const port = this._deps.getPort()

    const pidAlive = pid !== null && isProcessAlive(pid)
    const portListening = !(await checkPortAvailable(port))

    let apiResponsive: boolean
    try {
      apiResponsive = await this._deps.checkApi()
    } catch {
      apiResponsive = false
    }

    let diskSpace: { available: number; warning: boolean; critical: boolean } | undefined
    if (this._deps.checkDiskSpace) {
      try {
        diskSpace = await this._deps.checkDiskSpace()
      } catch {
        // Disk space check is optional; swallow errors
      }
    }

    const passed = pidAlive && portListening && apiResponsive
    const result: HealthCheckResult = {
      passed,
      pidAlive,
      portListening,
      apiResponsive,
      diskSpace,
      timestamp: Date.now(),
    }

    this._processResult(result)

    return result
  }

  start(): void {
    if (this._timer !== null) {
      return
    }

    // Run immediately
    void this.checkOnce()

    this._timer = setInterval(() => {
      void this.checkOnce()
    }, this._config.interval)
  }

  stop(): void {
    if (this._timer !== null) {
      clearInterval(this._timer)
      this._timer = null
    }
  }

  isRunning(): boolean {
    return this._timer !== null
  }

  private _processResult(result: HealthCheckResult): void {
    if (result.passed) {
      this._consecutivePasses++
      this._consecutiveFailures = 0
      this.emit('health-ok', result)

      if (this._isUnhealthy && this._consecutivePasses >= this._config.recoveryAfter) {
        this._isUnhealthy = false
        this.emit('recovered')
      }
    } else {
      this._consecutiveFailures++
      this._consecutivePasses = 0
      this.emit('health-failed', result)

      if (this._consecutiveFailures >= this._config.unhealthyAfter && !this._isUnhealthy) {
        this._isUnhealthy = true
        this.emit('unhealthy', this._consecutiveFailures)
      }

      if (this._consecutiveFailures >= this._config.forceRestartAfter) {
        this.emit('force-restart')
      }
    }

    // Disk space warning
    if (result.diskSpace && (result.diskSpace.warning || result.diskSpace.critical)) {
      this.emit('disk-warning', result.diskSpace)
    }
  }
}
