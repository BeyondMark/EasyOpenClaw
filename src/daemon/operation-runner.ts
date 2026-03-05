import { EventEmitter } from 'node:events'
import node_crypto from 'node:crypto'
import type { Operation, OperationState } from '../shared/types.js'
import { HEALTH_CHECK_DEFAULTS } from '../shared/constants.js'
import { parseStderr } from './stderr-parser.js'
import { isProcessAlive, checkPortAvailable } from './process-utils.js'

export interface OperationRunnerDeps {
  spawnGateway: () => Promise<{ pid: number; kill: (signal?: string) => void; stderr: string }>
  getGatewayPid: () => number | null
  getGatewayPort: () => number
  checkApi: () => Promise<boolean>
}

export interface OperationRunnerConfig {
  verifyInterval: number
  verifyTimeout: number
  maxVerifyAttempts: number
}

function defaultConfig(): OperationRunnerConfig {
  const ov = HEALTH_CHECK_DEFAULTS.operationVerify
  return {
    verifyInterval: ov.interval,
    verifyTimeout: ov.timeout,
    maxVerifyAttempts: ov.maxAttempts,
  }
}

function createOperation(
  type: Operation['type'],
  config: OperationRunnerConfig,
): Operation {
  return {
    id: node_crypto.randomUUID(),
    type,
    state: 'pending',
    startedAt: Date.now(),
    timeout: config.verifyTimeout,
    verifyAttempts: 0,
    maxVerifyAttempts: config.maxVerifyAttempts,
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Executes and verifies Gateway operations (start/stop/restart).
 *
 * Emits `operation:progress` on every state transition with the current
 * Operation snapshot.
 */
export class OperationRunner extends EventEmitter {
  private readonly _deps: OperationRunnerDeps
  private readonly _config: OperationRunnerConfig
  private _lastKill: ((signal?: string) => void) | null = null

  constructor(deps: OperationRunnerDeps, config?: Partial<OperationRunnerConfig>) {
    super()
    this._deps = deps
    this._config = { ...defaultConfig(), ...config }
  }

  // ------------------------------------------------------------------
  // Public API
  // ------------------------------------------------------------------

  async runStart(): Promise<Operation> {
    const op = createOperation('start', this._config)
    this._emitProgress(op)

    // Executing: spawn the gateway
    this._setState(op, 'executing')

    const spawnResult = await this._deps.spawnGateway()
    this._lastKill = spawnResult.kill

    // Check stderr immediately after spawn
    if (spawnResult.stderr) {
      const category = parseStderr(spawnResult.stderr)
      if (category !== 'unknown') {
        this._setState(op, 'failed')
        op.error = `Startup failed (${category}): ${spawnResult.stderr}`
        this._emitProgress(op)
        return op
      }
    }

    // Verifying
    this._setState(op, 'verifying')

    const pid = spawnResult.pid
    const port = this._deps.getGatewayPort()

    while (op.verifyAttempts < op.maxVerifyAttempts) {
      op.verifyAttempts++

      const pidAlive = isProcessAlive(pid)
      const portInUse = !(await checkPortAvailable(port))
      const apiReady = await this._deps.checkApi()

      if (pidAlive && portInUse && apiReady) {
        this._setState(op, 'success')
        return op
      }

      if (op.verifyAttempts < op.maxVerifyAttempts) {
        await delay(this._config.verifyInterval)
      }
    }

    // Max attempts exhausted
    this._setState(op, 'timeout')
    return op
  }

  async runStop(): Promise<Operation> {
    const op = createOperation('stop', this._config)
    this._emitProgress(op)

    const pid = this._deps.getGatewayPid()

    if (pid === null) {
      this._setState(op, 'failed')
      op.error = 'No gateway process to stop (PID is null)'
      this._emitProgress(op)
      return op
    }

    // Executing: send SIGTERM
    this._setState(op, 'executing')

    try {
      process.kill(pid, 'SIGTERM')
    } catch {
      // Process may already be dead -- continue to verify
    }

    // Verifying
    this._setState(op, 'verifying')

    const port = this._deps.getGatewayPort()

    while (op.verifyAttempts < op.maxVerifyAttempts) {
      op.verifyAttempts++

      const processGone = !isProcessAlive(pid)
      const portReleased = await checkPortAvailable(port)

      if (processGone && portReleased) {
        this._setState(op, 'success')
        return op
      }

      if (op.verifyAttempts < op.maxVerifyAttempts) {
        await delay(this._config.verifyInterval)
      }
    }

    // Timeout -- escalate to SIGKILL
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // Ignore if already gone
    }

    // One final check after SIGKILL
    await delay(this._config.verifyInterval)

    const finalGone = !isProcessAlive(pid)
    const finalPortReleased = await checkPortAvailable(port)

    if (finalGone && finalPortReleased) {
      this._setState(op, 'success')
      return op
    }

    this._setState(op, 'timeout')
    return op
  }

  async runRestart(): Promise<Operation> {
    const op = createOperation('restart', this._config)
    this._emitProgress(op)

    // Phase 1: Stop
    this._setState(op, 'executing')

    const stopResult = await this.runStop()

    if (stopResult.state !== 'success') {
      this._setState(op, 'failed')
      op.error = `Restart failed during stop phase: ${stopResult.error ?? stopResult.state}`
      this._emitProgress(op)
      return op
    }

    // Phase 2: Start
    const startResult = await this.runStart()

    // Map the start result onto the restart operation
    op.state = startResult.state
    op.verifyAttempts = startResult.verifyAttempts
    op.error = startResult.error
    this._emitProgress(op)

    return op
  }

  // ------------------------------------------------------------------
  // Private helpers
  // ------------------------------------------------------------------

  private _setState(op: Operation, state: OperationState): void {
    op.state = state
    this._emitProgress(op)
  }

  private _emitProgress(op: Operation): void {
    this.emit('operation:progress', { ...op })
  }
}
