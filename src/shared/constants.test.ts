import { describe, it, expect } from 'vitest'
import {
  DEFAULT_GATEWAY_PORT,
  DATA_DIR,
  SOCKET_PATH,
  DAEMON_PID_PATH,
  HEARTBEAT_PATH,
  RESTART_REQUIRED_FIELDS,
  HOT_RELOAD_FIELDS,
  AI_REPAIR_LIMITS,
  HEALTH_CHECK_DEFAULTS,
  RESTART_POLICY_DEFAULTS,
  RETRYABLE_CATEGORIES,
  NON_RETRYABLE_CATEGORIES,
} from './constants.js'

describe('constants', () => {
  it('DEFAULT_GATEWAY_PORT is 18789', () => {
    expect(DEFAULT_GATEWAY_PORT).toBe(18789)
  })

  it('DATA_DIR points to ~/.easyclaw', () => {
    expect(DATA_DIR).toContain('.easyclaw')
  })

  it('SOCKET_PATH is under DATA_DIR', () => {
    expect(SOCKET_PATH).toContain('.easyclaw')
    expect(SOCKET_PATH).toContain('daemon.sock')
  })

  it('DAEMON_PID_PATH is under DATA_DIR', () => {
    expect(DAEMON_PID_PATH).toContain('daemon.pid')
  })

  it('HEARTBEAT_PATH is under DATA_DIR', () => {
    expect(HEARTBEAT_PATH).toContain('heartbeat')
  })

  it('RESTART_REQUIRED_FIELDS includes port and bind', () => {
    expect(RESTART_REQUIRED_FIELDS).toContain('gateway.port')
    expect(RESTART_REQUIRED_FIELDS).toContain('gateway.bind')
    expect(RESTART_REQUIRED_FIELDS).toContain('gateway.auth.mode')
  })

  it('HOT_RELOAD_FIELDS includes skills and agents', () => {
    expect(HOT_RELOAD_FIELDS).toContain('skills.entries.*')
    expect(HOT_RELOAD_FIELDS).toContain('agents.defaults.*')
  })

  it('AI_REPAIR_LIMITS has safety constraints', () => {
    expect(AI_REPAIR_LIMITS.maxAttempts).toBe(1)
    expect(AI_REPAIR_LIMITS.configChangeOnly).toBe(true)
    expect(AI_REPAIR_LIMITS.mustBackup).toBe(true)
    expect(AI_REPAIR_LIMITS.rollbackOnFailure).toBe(true)
    expect(AI_REPAIR_LIMITS.timeout).toBe(30_000)
    expect(AI_REPAIR_LIMITS.forbidden).toContain('gateway.auth.token')
    expect(AI_REPAIR_LIMITS.allowed).toContain('gateway.port')
  })

  it('HEALTH_CHECK_DEFAULTS has routine and operationVerify', () => {
    expect(HEALTH_CHECK_DEFAULTS.routine.interval).toBe(10_000)
    expect(HEALTH_CHECK_DEFAULTS.routine.unhealthyAfter).toBe(3)
    expect(HEALTH_CHECK_DEFAULTS.routine.forceRestartAfter).toBe(6)
    expect(HEALTH_CHECK_DEFAULTS.routine.recoveryAfter).toBe(2)
    expect(HEALTH_CHECK_DEFAULTS.operationVerify.interval).toBe(1_000)
    expect(HEALTH_CHECK_DEFAULTS.operationVerify.maxAttempts).toBe(15)
  })

  it('RESTART_POLICY_DEFAULTS has correct values', () => {
    expect(RESTART_POLICY_DEFAULTS.maxRetries).toBe(5)
    expect(RESTART_POLICY_DEFAULTS.backoff).toEqual([5, 10, 30, 60, 60])
    expect(RESTART_POLICY_DEFAULTS.stableThreshold).toBe(120)
    expect(RESTART_POLICY_DEFAULTS.skipOnDuplicateError).toBe(true)
  })

  it('RETRYABLE_CATEGORIES includes crash and unhealthy_timeout', () => {
    expect(RETRYABLE_CATEGORIES).toContain('crash')
    expect(RETRYABLE_CATEGORIES).toContain('unhealthy_timeout')
  })

  it('NON_RETRYABLE_CATEGORIES includes config and port errors', () => {
    expect(NON_RETRYABLE_CATEGORIES).toContain('config_error')
    expect(NON_RETRYABLE_CATEGORIES).toContain('port_conflict')
    expect(NON_RETRYABLE_CATEGORIES).toContain('dependency_missing')
    expect(NON_RETRYABLE_CATEGORIES).toContain('permission_denied')
  })
})
