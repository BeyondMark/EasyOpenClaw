import type { GatewayStateMachine } from './gateway-manager.js'
import type { RestartPolicy } from '../shared/types.js'
import { RESTART_POLICY_DEFAULTS } from '../shared/constants.js'

/**
 * Dependencies injected into CrashRecovery for testability.
 */
export interface CrashRecoveryDeps {
  stateMachine: GatewayStateMachine
  checkAiAvailable: () => Promise<boolean>
  triggerRestart: () => void
}

/**
 * Crash recovery scheduler that implements backoff-based retry
 * and escalation to AI repair when retries are exhausted.
 */
export class CrashRecovery {
  private readonly _deps: CrashRecoveryDeps
  private readonly _policy: RestartPolicy
  private _pendingTimer: ReturnType<typeof setTimeout> | null = null
  private _disposed = false

  constructor(deps: CrashRecoveryDeps, policy?: Partial<RestartPolicy>) {
    this._deps = deps
    this._policy = { ...RESTART_POLICY_DEFAULTS, ...policy }
  }

  /**
   * Called when the gateway crashes. Records the crash and initiates
   * the retry flow according to the backoff policy.
   */
  onCrash(stderr: string, exitCode: number): void {
    if (this._disposed) return

    // Record the crash on the state machine
    this._deps.stateMachine.recordCrash({ stderr, exitCode })

    // Check for duplicate errors -- skip retries if the same error repeats
    if (this._policy.skipOnDuplicateError && this._deps.stateMachine.shouldSkipRetries()) {
      void this._escalate()
      return
    }

    // Check if retries are exhausted
    const retryCount = this._deps.stateMachine.retryCount
    if (retryCount >= this._policy.maxRetries) {
      void this._escalate()
      return
    }

    // Schedule the next retry with backoff delay
    const backoffIndex = Math.min(retryCount, this._policy.backoff.length - 1)
    const delaySec = this._policy.backoff[backoffIndex]!
    const delayMs = delaySec * 1000

    this._pendingTimer = setTimeout(() => {
      this._pendingTimer = null
      if (this._disposed) return

      // Transition to starting via retry event
      this._deps.stateMachine.transition('retry')
      this._deps.triggerRestart()
    }, delayMs)
  }

  /**
   * Cancel any pending retry timer.
   */
  cancel(): void {
    if (this._pendingTimer !== null) {
      clearTimeout(this._pendingTimer)
      this._pendingTimer = null
    }
  }

  /**
   * Dispose the crash recovery instance, cancelling all pending work.
   */
  dispose(): void {
    this._disposed = true
    this.cancel()
  }

  /**
   * Escalate to AI repair or transition to failed state
   * when retries are exhausted or duplicate errors detected.
   */
  private async _escalate(): Promise<void> {
    if (this._disposed) return

    const available = await this._deps.checkAiAvailable()
    if (this._disposed) return

    if (available) {
      this._deps.stateMachine.transition('retries_exhausted_ai_available')
    } else {
      this._deps.stateMachine.transition('retries_exhausted_ai_unavailable')
    }
  }
}
