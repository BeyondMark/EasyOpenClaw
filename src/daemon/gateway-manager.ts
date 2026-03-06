import { EventEmitter } from 'node:events'
import type { GatewayStatus, GatewayStatusDetail, FailureCategory } from '../shared/types.js'
import { EasyClawError } from '../shared/errors.js'

/**
 * All possible transition events that drive the state machine.
 */
export type TransitionEvent =
  | 'start'
  | 'stop'
  | 'verify_success'
  | 'verify_failed'
  | 'process_exit'
  | 'health_check_failed'
  | 'health_check_passed'
  | 'force_restart'
  | 'retry'
  | 'retries_exhausted_ai_available'
  | 'retries_exhausted_ai_unavailable'
  | 'repair_success'
  | 'repair_failed'
  | 'stop_complete'
  | 'stop_timeout'
  | 'config_error'
  | 'port_conflict'
  | 'dependency_missing'
  | 'permission_denied'
  | 'repair'

/**
 * Transition table: maps (currentState, event) -> nextState.
 *
 * Entries with `null` as the target indicate conditional transitions
 * that are handled with custom logic (health check counters).
 */
const TRANSITION_TABLE: Record<string, Record<string, GatewayStatus | null>> = {
  stopped: {
    start: 'starting',
  },
  starting: {
    verify_success: 'running',
    process_exit: 'crashed',
    config_error: 'failed',
    port_conflict: 'failed',
    dependency_missing: 'failed',
    permission_denied: 'failed',
  },
  running: {
    process_exit: 'crashed',
    health_check_failed: null, // conditional: 3 consecutive -> unhealthy
    health_check_passed: null, // resets failure counter, stays running
    stop: 'stopping',
  },
  unhealthy: {
    health_check_passed: null, // conditional: 2 consecutive -> running
    health_check_failed: null, // resets pass counter, stays unhealthy
    force_restart: 'crashed',
    stop: 'stopping',
  },
  stopping: {
    stop_complete: 'stopped',
    stop_timeout: 'failed',
  },
  crashed: {
    retry: 'starting',
    retries_exhausted_ai_available: 'repairing',
    retries_exhausted_ai_unavailable: 'failed',
  },
  repairing: {
    repair_success: 'running',
    repair_failed: 'failed',
  },
  failed: {
    start: 'starting',
    repair: 'repairing',
  },
}

/** Threshold: consecutive health failures before transitioning to unhealthy. */
const UNHEALTHY_THRESHOLD = 3

/** Threshold: consecutive health passes before recovering from unhealthy. */
const RECOVERY_THRESHOLD = 2

interface CrashRecord {
  stderr: string
  exitCode: number
}

/**
 * Gateway lifecycle state machine.
 *
 * Manages transitions between GatewayStatus states and emits
 * `status-changed` events on every transition.
 */
export class GatewayStateMachine extends EventEmitter {
  private _status: GatewayStatus = 'stopped'
  private _retryCount = 0
  private _consecutiveHealthFailures = 0
  private _consecutiveHealthPasses = 0
  private _crashHistory: CrashRecord[] = []
  private _pid?: number
  private _port?: number
  private _startedAt?: number
  private _failureCategory?: FailureCategory
  private _failureMessage?: string

  get status(): GatewayStatus {
    return this._status
  }

  get retryCount(): number {
    return this._retryCount
  }

  /**
   * Drive the state machine with a transition event.
   * Throws EasyClawError if the event is not valid from the current state.
   */
  transition(event: TransitionEvent): void {
    const stateTransitions = TRANSITION_TABLE[this._status]
    if (!stateTransitions || !(event in stateTransitions)) {
      throw new EasyClawError(
        `Invalid transition: cannot apply '${event}' in state '${this._status}'`,
        'INVALID_TRANSITION',
      )
    }

    const target = stateTransitions[event]

    // Handle conditional transitions (health check counters)
    if (target === null) {
      this._handleConditionalTransition(event)
      return
    }

    this._applyTransition(target, event)
  }

  /**
   * Reset the retry counter. Called externally once the gateway has been
   * running stably past the configured stableThreshold.
   */
  markStable(): void {
    this._retryCount = 0
  }

  /**
   * Record a crash for duplicate-error detection.
   */
  recordCrash(info: CrashRecord): void {
    this._crashHistory.push(info)
  }

  /**
   * Returns true if the last two recorded crashes have identical stderr,
   * indicating a persistent issue that retrying will not resolve.
   */
  shouldSkipRetries(): boolean {
    if (this._crashHistory.length < 2) {
      return false
    }
    const last = this._crashHistory[this._crashHistory.length - 1]
    const prev = this._crashHistory[this._crashHistory.length - 2]
    return last.stderr === prev.stderr
  }

  /**
   * Set the process ID of the running gateway.
   * Pass `undefined` to clear.
   */
  setPid(pid: number | undefined): void {
    this._pid = pid
  }

  /**
   * Set the port the gateway is listening on.
   * Pass `undefined` to clear.
   */
  setPort(port: number | undefined): void {
    this._port = port
  }

  /**
   * Return a snapshot of the current state machine detail,
   * suitable for IPC status reporting.
   */
  getDetail(): GatewayStatusDetail {
    const detail: GatewayStatusDetail = {
      status: this._status,
      retryCount: this._retryCount,
    }

    if (this._pid !== undefined) {
      detail.pid = this._pid
    }
    if (this._port !== undefined) {
      detail.port = this._port
    }
    if (this._startedAt !== undefined) {
      detail.uptime = Date.now() - this._startedAt
    }
    if (this._failureCategory !== undefined) {
      detail.failureCategory = this._failureCategory
    }
    if (this._failureMessage !== undefined) {
      detail.failureMessage = this._failureMessage
    }

    return detail
  }

  // ---- Private helpers ----

  private _handleConditionalTransition(event: TransitionEvent): void {
    if (this._status === 'running') {
      if (event === 'health_check_failed') {
        this._consecutiveHealthFailures++
        this._consecutiveHealthPasses = 0
        if (this._consecutiveHealthFailures >= UNHEALTHY_THRESHOLD) {
          this._applyTransition('unhealthy', event)
        }
        // Otherwise stay in running; no event emitted for sub-threshold failures
        return
      }
      if (event === 'health_check_passed') {
        this._consecutiveHealthFailures = 0
        this._consecutiveHealthPasses = 0
        // Stay in running
        return
      }
    }

    if (this._status === 'unhealthy') {
      if (event === 'health_check_passed') {
        this._consecutiveHealthPasses++
        this._consecutiveHealthFailures = 0
        if (this._consecutiveHealthPasses >= RECOVERY_THRESHOLD) {
          this._applyTransition('running', event)
        }
        // Otherwise stay in unhealthy
        return
      }
      if (event === 'health_check_failed') {
        this._consecutiveHealthFailures++
        this._consecutiveHealthPasses = 0
        // Stay in unhealthy
        return
      }
    }
  }

  private _applyTransition(newStatus: GatewayStatus, event: TransitionEvent): void {
    const oldStatus = this._status
    this._status = newStatus

    // Side effects based on transition
    if (event === 'retry') {
      this._retryCount++
    }

    if (newStatus === 'running') {
      this._consecutiveHealthFailures = 0
      this._consecutiveHealthPasses = 0
      this._failureCategory = undefined
      this._failureMessage = undefined
      if (oldStatus === 'starting') {
        this._startedAt = Date.now()
      }
    }

    if (newStatus === 'failed') {
      this._failureCategory = this._eventToFailureCategory(event)
    }

    if (newStatus === 'stopped') {
      this._pid = undefined
      this._port = undefined
      this._startedAt = undefined
      this._failureCategory = undefined
      this._failureMessage = undefined
    }

    this.emit('status-changed', newStatus, oldStatus)
  }

  private _eventToFailureCategory(event: TransitionEvent): FailureCategory {
    switch (event) {
      case 'config_error':
        return 'config_error'
      case 'port_conflict':
        return 'port_conflict'
      case 'dependency_missing':
        return 'dependency_missing'
      case 'permission_denied':
        return 'permission_denied'
      case 'retries_exhausted_ai_unavailable':
        return 'max_retries'
      case 'stop_timeout':
        return 'unknown'
      case 'repair_failed':
        return 'unknown'
      default:
        return 'unknown'
    }
  }
}
