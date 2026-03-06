import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GatewayStateMachine } from './gateway-manager.js'
import { EasyClawError } from '../shared/errors.js'

describe('GatewayStateMachine', () => {
  let sm: GatewayStateMachine

  beforeEach(() => {
    sm = new GatewayStateMachine()
  })

  it('starts in stopped state', () => {
    expect(sm.status).toBe('stopped')
  })

  it('transitions stopped -> starting on start()', () => {
    sm.transition('start')
    expect(sm.status).toBe('starting')
  })

  it('transitions starting -> running on verify_success', () => {
    sm.transition('start')
    sm.transition('verify_success')
    expect(sm.status).toBe('running')
  })

  it('transitions running -> crashed on process_exit', () => {
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('process_exit')
    expect(sm.status).toBe('crashed')
  })

  it('transitions running -> unhealthy on health_check_failed (3x)', () => {
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('health_check_failed')
    sm.transition('health_check_failed')
    sm.transition('health_check_failed')
    expect(sm.status).toBe('unhealthy')
  })

  it('does NOT transition to unhealthy on fewer than 3 failures', () => {
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('health_check_failed')
    expect(sm.status).toBe('running')
    sm.transition('health_check_failed')
    expect(sm.status).toBe('running')
  })

  it('resets health failure count on health_check_passed', () => {
    sm.transition('start')
    sm.transition('verify_success')
    // Accumulate 2 failures
    sm.transition('health_check_failed')
    sm.transition('health_check_failed')
    expect(sm.status).toBe('running')
    // Pass resets the counter
    sm.transition('health_check_passed')
    expect(sm.status).toBe('running')
    // Now 2 more failures should NOT trigger unhealthy (counter was reset)
    sm.transition('health_check_failed')
    sm.transition('health_check_failed')
    expect(sm.status).toBe('running')
  })

  it('transitions unhealthy -> running on health_check_passed (2x)', () => {
    sm.transition('start')
    sm.transition('verify_success')
    // Become unhealthy
    sm.transition('health_check_failed')
    sm.transition('health_check_failed')
    sm.transition('health_check_failed')
    expect(sm.status).toBe('unhealthy')
    // 1 pass is not enough
    sm.transition('health_check_passed')
    expect(sm.status).toBe('unhealthy')
    // 2nd pass recovers
    sm.transition('health_check_passed')
    expect(sm.status).toBe('running')
  })

  it('transitions crashed -> starting on retry', () => {
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('process_exit')
    expect(sm.status).toBe('crashed')
    sm.transition('retry')
    expect(sm.status).toBe('starting')
  })

  it('transitions crashed -> repairing when retries_exhausted_ai_available', () => {
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('process_exit')
    sm.transition('retries_exhausted_ai_available')
    expect(sm.status).toBe('repairing')
  })

  it('transitions crashed -> failed when retries_exhausted_ai_unavailable', () => {
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('process_exit')
    sm.transition('retries_exhausted_ai_unavailable')
    expect(sm.status).toBe('failed')
  })

  it('transitions starting -> failed on config_error', () => {
    sm.transition('start')
    sm.transition('config_error')
    expect(sm.status).toBe('failed')
  })

  it('transitions starting -> failed on port_conflict', () => {
    sm.transition('start')
    sm.transition('port_conflict')
    expect(sm.status).toBe('failed')
  })

  it('transitions starting -> failed on dependency_missing', () => {
    sm.transition('start')
    sm.transition('dependency_missing')
    expect(sm.status).toBe('failed')
  })

  it('transitions starting -> failed on permission_denied', () => {
    sm.transition('start')
    sm.transition('permission_denied')
    expect(sm.status).toBe('failed')
  })

  it('transitions repairing -> running on repair_success', () => {
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('process_exit')
    sm.transition('retries_exhausted_ai_available')
    sm.transition('repair_success')
    expect(sm.status).toBe('running')
  })

  it('transitions repairing -> failed on repair_failed', () => {
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('process_exit')
    sm.transition('retries_exhausted_ai_available')
    sm.transition('repair_failed')
    expect(sm.status).toBe('failed')
  })

  it('transitions failed -> starting on start (user retry)', () => {
    sm.transition('start')
    sm.transition('config_error')
    expect(sm.status).toBe('failed')
    sm.transition('start')
    expect(sm.status).toBe('starting')
  })

  it('transitions failed -> repairing on repair (user AI retry)', () => {
    sm.transition('start')
    sm.transition('config_error')
    expect(sm.status).toBe('failed')
    sm.transition('repair')
    expect(sm.status).toBe('repairing')
  })

  it('transitions running -> stopping on stop', () => {
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('stop')
    expect(sm.status).toBe('stopping')
  })

  it('transitions stopping -> stopped on stop_complete', () => {
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('stop')
    sm.transition('stop_complete')
    expect(sm.status).toBe('stopped')
  })

  it('transitions stopping -> failed on stop_timeout', () => {
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('stop')
    sm.transition('stop_timeout')
    expect(sm.status).toBe('failed')
  })

  it('rejects invalid transitions', () => {
    // stopped state should reject verify_success
    expect(() => sm.transition('verify_success')).toThrow(EasyClawError)
    expect(() => sm.transition('verify_success')).toThrow(/Invalid transition/)
  })

  it('resets retry counter after markStable()', () => {
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('process_exit')
    sm.transition('retry')
    expect(sm.retryCount).toBe(1)
    sm.transition('verify_success')
    sm.markStable()
    expect(sm.retryCount).toBe(0)
  })

  it('skips retries on duplicate stderr via shouldSkipRetries()', () => {
    // No crashes yet, should not skip
    expect(sm.shouldSkipRetries()).toBe(false)

    // Record one crash
    sm.recordCrash({ stderr: 'Error: EADDRINUSE', exitCode: 1 })
    expect(sm.shouldSkipRetries()).toBe(false)

    // Record same crash again
    sm.recordCrash({ stderr: 'Error: EADDRINUSE', exitCode: 1 })
    expect(sm.shouldSkipRetries()).toBe(true)

    // Record a different crash
    sm.recordCrash({ stderr: 'Error: ENOENT', exitCode: 1 })
    expect(sm.shouldSkipRetries()).toBe(false)
  })

  it('emits status-changed events', () => {
    const listener = vi.fn()
    sm.on('status-changed', listener)

    sm.transition('start')
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith('starting', 'stopped')

    sm.transition('verify_success')
    expect(listener).toHaveBeenCalledTimes(2)
    expect(listener).toHaveBeenCalledWith('running', 'starting')
  })

  it('increments retry count on retry transition', () => {
    expect(sm.retryCount).toBe(0)

    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('process_exit')
    sm.transition('retry')
    expect(sm.retryCount).toBe(1)

    sm.transition('verify_success')
    sm.transition('process_exit')
    sm.transition('retry')
    expect(sm.retryCount).toBe(2)
  })

  describe('getDetail()', () => {
    it('returns status detail with current status', () => {
      const detail = sm.getDetail()
      expect(detail.status).toBe('stopped')
      expect(detail.retryCount).toBe(0)
    })

    it('includes pid and port when set', () => {
      sm.transition('start')
      sm.transition('verify_success')
      const detail = sm.getDetail()
      expect(detail.status).toBe('running')
    })

    it('includes pid after setPid()', () => {
      sm.setPid(12345)
      const detail = sm.getDetail()
      expect(detail.pid).toBe(12345)
    })

    it('includes port after setPort()', () => {
      sm.setPort(18789)
      const detail = sm.getDetail()
      expect(detail.port).toBe(18789)
    })

    it('clears pid when setPid(undefined) is called', () => {
      sm.setPid(12345)
      expect(sm.getDetail().pid).toBe(12345)
      sm.setPid(undefined)
      expect(sm.getDetail().pid).toBeUndefined()
    })

    it('clears port when setPort(undefined) is called', () => {
      sm.setPort(18789)
      expect(sm.getDetail().port).toBe(18789)
      sm.setPort(undefined)
      expect(sm.getDetail().port).toBeUndefined()
    })
  })

  describe('unhealthy force_restart', () => {
    it('transitions unhealthy -> crashed after 6 consecutive failures via force_restart', () => {
      sm.transition('start')
      sm.transition('verify_success')
      // Become unhealthy (3 failures)
      sm.transition('health_check_failed')
      sm.transition('health_check_failed')
      sm.transition('health_check_failed')
      expect(sm.status).toBe('unhealthy')
      // force_restart triggers crash
      sm.transition('force_restart')
      expect(sm.status).toBe('crashed')
    })
  })

  describe('unhealthy stop', () => {
    it('transitions unhealthy -> stopping on stop', () => {
      sm.transition('start')
      sm.transition('verify_success')
      sm.transition('health_check_failed')
      sm.transition('health_check_failed')
      sm.transition('health_check_failed')
      expect(sm.status).toBe('unhealthy')
      sm.transition('stop')
      expect(sm.status).toBe('stopping')
    })
  })

  describe('starting process_exit', () => {
    it('transitions starting -> crashed on process_exit', () => {
      sm.transition('start')
      sm.transition('process_exit')
      expect(sm.status).toBe('crashed')
    })
  })

  describe('health check counter interactions in unhealthy state', () => {
    it('resets consecutive health passes on health_check_failed in unhealthy', () => {
      sm.transition('start')
      sm.transition('verify_success')
      // Become unhealthy
      sm.transition('health_check_failed')
      sm.transition('health_check_failed')
      sm.transition('health_check_failed')
      expect(sm.status).toBe('unhealthy')
      // 1 pass, then a failure
      sm.transition('health_check_passed')
      sm.transition('health_check_failed')
      // Now need 2 more passes to recover (counter was reset)
      sm.transition('health_check_passed')
      expect(sm.status).toBe('unhealthy')
      sm.transition('health_check_passed')
      expect(sm.status).toBe('running')
    })
  })
})
