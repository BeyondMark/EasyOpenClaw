import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { CrashRecovery } from './crash-recovery.js'
import type { CrashRecoveryDeps } from './crash-recovery.js'
import { GatewayStateMachine } from './gateway-manager.js'
import { RESTART_POLICY_DEFAULTS } from '../shared/constants.js'

function createDeps(overrides?: Partial<CrashRecoveryDeps>): CrashRecoveryDeps {
  return {
    stateMachine: new GatewayStateMachine(),
    checkAiAvailable: vi.fn<() => Promise<boolean>>().mockResolvedValue(false),
    triggerRestart: vi.fn(),
    ...overrides,
  }
}

/** Drive the state machine to 'crashed' so CrashRecovery transitions are valid. */
function driveToStarting(sm: GatewayStateMachine): void {
  sm.transition('start') // stopped -> starting
}

function driveToCrashed(sm: GatewayStateMachine): void {
  sm.transition('start') // stopped -> starting
  sm.transition('process_exit') // starting -> crashed
}

describe('CrashRecovery', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  describe('first crash retry with backoff', () => {
    it('schedules retry after backoff[0] seconds on first crash', () => {
      const deps = createDeps()
      driveToCrashed(deps.stateMachine)

      const recovery = new CrashRecovery(deps)
      recovery.onCrash('some error', 1)

      // Should not trigger immediately
      expect(deps.triggerRestart).not.toHaveBeenCalled()

      // Advance to just before the backoff delay
      const firstBackoffMs = RESTART_POLICY_DEFAULTS.backoff[0]! * 1000
      vi.advanceTimersByTime(firstBackoffMs - 100)
      expect(deps.triggerRestart).not.toHaveBeenCalled()

      // Advance past the backoff delay
      vi.advanceTimersByTime(200)
      expect(deps.triggerRestart).toHaveBeenCalledTimes(1)

      recovery.dispose()
    })

    it('transitions state machine via retry event before triggering restart', () => {
      const deps = createDeps()
      driveToCrashed(deps.stateMachine)

      const recovery = new CrashRecovery(deps)
      recovery.onCrash('error', 1)

      const firstBackoffMs = RESTART_POLICY_DEFAULTS.backoff[0]! * 1000
      vi.advanceTimersByTime(firstBackoffMs)

      // After retry transition, state should be 'starting'
      expect(deps.stateMachine.status).toBe('starting')
      expect(deps.stateMachine.retryCount).toBe(1)
      expect(deps.triggerRestart).toHaveBeenCalledTimes(1)

      recovery.dispose()
    })
  })

  describe('duplicate stderr skips retries', () => {
    it('escalates immediately when last two crashes have identical stderr', async () => {
      const deps = createDeps({
        checkAiAvailable: vi.fn<() => Promise<boolean>>().mockResolvedValue(false),
      })

      // Drive to crashed with a first crash recorded
      driveToStarting(deps.stateMachine)
      deps.stateMachine.recordCrash({ stderr: 'EADDRINUSE', exitCode: 1 })
      deps.stateMachine.transition('process_exit') // starting -> crashed

      const recovery = new CrashRecovery(deps)

      // Second crash with same stderr -- should skip retries
      recovery.onCrash('EADDRINUSE', 1)

      // Allow async _escalate to complete
      await vi.advanceTimersByTimeAsync(0)

      // Should have transitioned to failed (AI unavailable)
      expect(deps.stateMachine.status).toBe('failed')
      expect(deps.triggerRestart).not.toHaveBeenCalled()

      recovery.dispose()
    })

    it('does not skip retries when stderr differs', () => {
      const deps = createDeps()

      driveToStarting(deps.stateMachine)
      deps.stateMachine.recordCrash({ stderr: 'error A', exitCode: 1 })
      deps.stateMachine.transition('process_exit') // starting -> crashed

      const recovery = new CrashRecovery(deps)

      // Different stderr -- should schedule retry
      recovery.onCrash('error B', 1)

      const firstBackoffMs = RESTART_POLICY_DEFAULTS.backoff[0]! * 1000
      vi.advanceTimersByTime(firstBackoffMs)

      expect(deps.triggerRestart).toHaveBeenCalledTimes(1)

      recovery.dispose()
    })
  })

  describe('retries exhausted', () => {
    it('transitions to repairing when AI is available and retries exhausted', async () => {
      const deps = createDeps({
        checkAiAvailable: vi.fn<() => Promise<boolean>>().mockResolvedValue(true),
      })
      driveToCrashed(deps.stateMachine)

      // Use a policy with maxRetries=0 so first crash exhausts retries
      const recovery = new CrashRecovery(deps, { maxRetries: 0 })
      recovery.onCrash('fatal error', 1)

      // Allow async _escalate to complete
      await vi.advanceTimersByTimeAsync(0)

      expect(deps.stateMachine.status).toBe('repairing')
      expect(deps.triggerRestart).not.toHaveBeenCalled()

      recovery.dispose()
    })

    it('transitions to failed when AI is unavailable and retries exhausted', async () => {
      const deps = createDeps({
        checkAiAvailable: vi.fn<() => Promise<boolean>>().mockResolvedValue(false),
      })
      driveToCrashed(deps.stateMachine)

      const recovery = new CrashRecovery(deps, { maxRetries: 0 })
      recovery.onCrash('fatal error', 1)

      // Allow async _escalate to complete
      await vi.advanceTimersByTimeAsync(0)

      expect(deps.stateMachine.status).toBe('failed')
      expect(deps.triggerRestart).not.toHaveBeenCalled()

      recovery.dispose()
    })

    it('escalates after retryCount reaches maxRetries', async () => {
      const deps = createDeps({
        checkAiAvailable: vi.fn<() => Promise<boolean>>().mockResolvedValue(false),
      })

      // Simulate that we have already retried maxRetries times
      // Drive through start -> crashed cycle to build up retryCount
      const sm = deps.stateMachine

      // Cycle 1: stopped -> starting -> crashed -> retry -> starting -> crashed
      sm.transition('start')
      sm.transition('process_exit')
      sm.transition('retry') // retryCount = 1
      sm.transition('process_exit')
      sm.transition('retry') // retryCount = 2
      sm.transition('process_exit')
      sm.transition('retry') // retryCount = 3
      sm.transition('process_exit')
      sm.transition('retry') // retryCount = 4
      sm.transition('process_exit')
      sm.transition('retry') // retryCount = 5 = maxRetries
      sm.transition('process_exit') // now crashed again, retryCount = 5

      const recovery = new CrashRecovery(deps)
      recovery.onCrash('error', 1)

      await vi.advanceTimersByTimeAsync(0)

      expect(sm.status).toBe('failed')

      recovery.dispose()
    })
  })

  describe('cancel', () => {
    it('cancel() prevents pending retry from firing', () => {
      const deps = createDeps()
      driveToCrashed(deps.stateMachine)

      const recovery = new CrashRecovery(deps)
      recovery.onCrash('error', 1)

      // Cancel before timer fires
      recovery.cancel()

      const firstBackoffMs = RESTART_POLICY_DEFAULTS.backoff[0]! * 1000
      vi.advanceTimersByTime(firstBackoffMs + 1000)

      expect(deps.triggerRestart).not.toHaveBeenCalled()

      recovery.dispose()
    })

    it('cancel() is safe to call multiple times', () => {
      const deps = createDeps()
      driveToCrashed(deps.stateMachine)

      const recovery = new CrashRecovery(deps)
      recovery.onCrash('error', 1)

      recovery.cancel()
      recovery.cancel()

      const firstBackoffMs = RESTART_POLICY_DEFAULTS.backoff[0]! * 1000
      vi.advanceTimersByTime(firstBackoffMs + 1000)

      expect(deps.triggerRestart).not.toHaveBeenCalled()

      recovery.dispose()
    })
  })

  describe('dispose', () => {
    it('dispose() prevents all future actions', () => {
      const deps = createDeps()
      driveToCrashed(deps.stateMachine)

      const recovery = new CrashRecovery(deps)
      recovery.dispose()

      // onCrash after dispose should be no-op
      recovery.onCrash('error', 1)

      const firstBackoffMs = RESTART_POLICY_DEFAULTS.backoff[0]! * 1000
      vi.advanceTimersByTime(firstBackoffMs + 1000)

      expect(deps.triggerRestart).not.toHaveBeenCalled()
    })

    it('dispose() cancels pending timer', () => {
      const deps = createDeps()
      driveToCrashed(deps.stateMachine)

      const recovery = new CrashRecovery(deps)
      recovery.onCrash('error', 1)
      recovery.dispose()

      const firstBackoffMs = RESTART_POLICY_DEFAULTS.backoff[0]! * 1000
      vi.advanceTimersByTime(firstBackoffMs + 1000)

      expect(deps.triggerRestart).not.toHaveBeenCalled()
    })
  })

  describe('backoff progression', () => {
    it('uses increasing backoff values for successive retries', () => {
      const deps = createDeps()
      const sm = deps.stateMachine
      const customBackoff = [1, 2, 5]
      const recovery = new CrashRecovery(deps, { backoff: customBackoff, maxRetries: 3 })

      // First crash: backoff[0] = 1s
      driveToCrashed(sm)
      recovery.onCrash('err', 1)
      vi.advanceTimersByTime(1000)
      expect(deps.triggerRestart).toHaveBeenCalledTimes(1)
      expect(sm.status).toBe('starting')

      // Second crash: backoff[1] = 2s
      sm.transition('process_exit') // starting -> crashed
      recovery.onCrash('err2', 1)
      vi.advanceTimersByTime(1500)
      expect(deps.triggerRestart).toHaveBeenCalledTimes(1) // not yet
      vi.advanceTimersByTime(600)
      expect(deps.triggerRestart).toHaveBeenCalledTimes(2)

      // Third crash: backoff[2] = 5s
      sm.transition('process_exit') // starting -> crashed
      recovery.onCrash('err3', 1)
      vi.advanceTimersByTime(4900)
      expect(deps.triggerRestart).toHaveBeenCalledTimes(2) // not yet
      vi.advanceTimersByTime(200)
      expect(deps.triggerRestart).toHaveBeenCalledTimes(3)

      recovery.dispose()
    })

    it('clamps to last backoff value when index exceeds array length', () => {
      const deps = createDeps()
      const sm = deps.stateMachine
      const recovery = new CrashRecovery(deps, { backoff: [1, 3], maxRetries: 10 })

      // Cycle through retries to get past backoff array bounds
      sm.transition('start')
      sm.transition('process_exit')
      sm.transition('retry') // retryCount = 1
      sm.transition('process_exit')
      sm.transition('retry') // retryCount = 2
      sm.transition('process_exit')
      sm.transition('retry') // retryCount = 3, beyond backoff[1]
      sm.transition('process_exit') // crashed

      // retryCount is 3, backoff = [1, 3], so should use backoff[1] = 3s
      recovery.onCrash('err', 1)
      vi.advanceTimersByTime(2900)
      expect(deps.triggerRestart).not.toHaveBeenCalled()
      vi.advanceTimersByTime(200)
      expect(deps.triggerRestart).toHaveBeenCalledTimes(1)

      recovery.dispose()
    })
  })
})
