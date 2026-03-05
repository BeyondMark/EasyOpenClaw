import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { HealthCheckConfig } from '../shared/types.js'
import { HealthChecker } from './health-checker.js'
import type { HealthCheckerDeps } from './health-checker.js'

// Mock process-utils -- we control isProcessAlive and checkPortAvailable
vi.mock('./process-utils.js', () => ({
  isProcessAlive: vi.fn(),
  checkPortAvailable: vi.fn(),
}))

import { isProcessAlive, checkPortAvailable } from './process-utils.js'

const mockedIsProcessAlive = vi.mocked(isProcessAlive)
const mockedCheckPortAvailable = vi.mocked(checkPortAvailable)

function createMockDeps(overrides?: Partial<HealthCheckerDeps>): HealthCheckerDeps {
  return {
    getPid: vi.fn<() => number | null>().mockReturnValue(1234),
    getPort: vi.fn<() => number>().mockReturnValue(18789),
    checkApi: vi.fn<() => Promise<boolean>>().mockResolvedValue(true),
    ...overrides,
  }
}

/** Short config overrides for fast tests */
const FAST_CONFIG: Partial<HealthCheckConfig['routine']> = {
  interval: 50,
  unhealthyAfter: 3,
  forceRestartAfter: 6,
  recoveryAfter: 2,
  timeout: 1000,
  integrateDoctorCheck: false,
}

describe('HealthChecker', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('checkOnce', () => {
    it('returns passed=true when PID alive, port in use, API responsive', async () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false) // port in use = listening
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      const result = await checker.checkOnce()

      expect(result.passed).toBe(true)
      expect(result.pidAlive).toBe(true)
      expect(result.portListening).toBe(true)
      expect(result.apiResponsive).toBe(true)
    })

    it('returns passed=false when PID not alive', async () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(false)
      mockedCheckPortAvailable.mockResolvedValue(false)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      const result = await checker.checkOnce()

      expect(result.passed).toBe(false)
      expect(result.pidAlive).toBe(false)
    })

    it('returns passed=false when port not listening', async () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(true) // port available = NOT listening
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      const result = await checker.checkOnce()

      expect(result.passed).toBe(false)
      expect(result.portListening).toBe(false)
    })

    it('returns passed=false when API not responsive', async () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(false)

      const result = await checker.checkOnce()

      expect(result.passed).toBe(false)
      expect(result.apiResponsive).toBe(false)
    })

    it('includes disk space info when checkDiskSpace provided', async () => {
      const diskSpace = { available: 1024, warning: false, critical: false }
      const deps = createMockDeps({
        checkDiskSpace: vi.fn<() => Promise<{ available: number; warning: boolean; critical: boolean }>>().mockResolvedValue(diskSpace),
      })
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)

      const result = await checker.checkOnce()

      expect(result.diskSpace).toEqual(diskSpace)
    })

    it('result has timestamp', async () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)

      const before = Date.now()
      const result = await checker.checkOnce()
      const after = Date.now()

      expect(result.timestamp).toBeGreaterThanOrEqual(before)
      expect(result.timestamp).toBeLessThanOrEqual(after)
    })

    it('returns passed=false when PID is null', async () => {
      const deps = createMockDeps({
        getPid: vi.fn<() => number | null>().mockReturnValue(null),
      })
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedCheckPortAvailable.mockResolvedValue(false)

      const result = await checker.checkOnce()

      expect(result.passed).toBe(false)
      expect(result.pidAlive).toBe(false)
    })
  })

  describe('consecutive failure tracking', () => {
    it('emits health-failed on each failed check', async () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(false)
      mockedCheckPortAvailable.mockResolvedValue(true)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(false)

      const failedResults: unknown[] = []
      checker.on('health-failed', (result) => failedResults.push(result))

      await checker.checkOnce()
      await checker.checkOnce()

      expect(failedResults).toHaveLength(2)
    })

    it('emits unhealthy after 3 consecutive failures', async () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(false)
      mockedCheckPortAvailable.mockResolvedValue(true)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(false)

      const unhealthyCounts: number[] = []
      checker.on('unhealthy', (count) => unhealthyCounts.push(count))

      await checker.checkOnce() // 1
      await checker.checkOnce() // 2
      expect(unhealthyCounts).toHaveLength(0)

      await checker.checkOnce() // 3 -> unhealthy
      expect(unhealthyCounts).toHaveLength(1)
      expect(unhealthyCounts[0]).toBe(3)
    })

    it('resets failure count on success', async () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      // Fail twice
      mockedIsProcessAlive.mockReturnValue(false)
      mockedCheckPortAvailable.mockResolvedValue(true)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(false)
      await checker.checkOnce()
      await checker.checkOnce()

      // Succeed once
      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)
      await checker.checkOnce()

      // Fail again -- unhealthy should not trigger at count 1
      const unhealthyCounts: number[] = []
      checker.on('unhealthy', (count) => unhealthyCounts.push(count))

      mockedIsProcessAlive.mockReturnValue(false)
      mockedCheckPortAvailable.mockResolvedValue(true)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(false)
      await checker.checkOnce()

      expect(unhealthyCounts).toHaveLength(0) // only 1 failure, not 3
    })

    it('emits recovered after 2 consecutive passes following unhealthy', async () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      // Drive to unhealthy (3 consecutive failures)
      mockedIsProcessAlive.mockReturnValue(false)
      mockedCheckPortAvailable.mockResolvedValue(true)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(false)
      await checker.checkOnce()
      await checker.checkOnce()
      await checker.checkOnce()

      // Now recover
      let recoveredEmitted = false
      checker.on('recovered', () => {
        recoveredEmitted = true
      })

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      await checker.checkOnce() // 1 pass
      expect(recoveredEmitted).toBe(false)

      await checker.checkOnce() // 2 passes -> recovered
      expect(recoveredEmitted).toBe(true)
    })

    it('emits force-restart after 6 consecutive failures', async () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(false)
      mockedCheckPortAvailable.mockResolvedValue(true)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(false)

      let forceRestartEmitted = false
      checker.on('force-restart', () => {
        forceRestartEmitted = true
      })

      for (let i = 0; i < 5; i++) {
        await checker.checkOnce()
      }
      expect(forceRestartEmitted).toBe(false)

      await checker.checkOnce() // 6th failure
      expect(forceRestartEmitted).toBe(true)
    })

    it('emits health-ok on successful check', async () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      const okResults: unknown[] = []
      checker.on('health-ok', (result) => okResults.push(result))

      await checker.checkOnce()

      expect(okResults).toHaveLength(1)
    })

    it('does not emit unhealthy more than once without recovery', async () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(false)
      mockedCheckPortAvailable.mockResolvedValue(true)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(false)

      const unhealthyCounts: number[] = []
      checker.on('unhealthy', (count) => unhealthyCounts.push(count))

      // 5 consecutive failures -- unhealthy emitted at 3, not again at 4 or 5
      for (let i = 0; i < 5; i++) {
        await checker.checkOnce()
      }

      expect(unhealthyCounts).toHaveLength(1)
      expect(unhealthyCounts[0]).toBe(3)
    })
  })

  describe('routine checking', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('start() begins periodic checks', async () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      const okResults: unknown[] = []
      checker.on('health-ok', (result) => okResults.push(result))

      checker.start()

      // The immediate check
      await vi.advanceTimersByTimeAsync(0)
      expect(okResults.length).toBeGreaterThanOrEqual(1)

      // Another interval tick
      await vi.advanceTimersByTimeAsync(FAST_CONFIG.interval!)
      expect(okResults.length).toBeGreaterThanOrEqual(2)

      checker.stop()
    })

    it('stop() ends periodic checks', async () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      const okResults: unknown[] = []
      checker.on('health-ok', (result) => okResults.push(result))

      checker.start()
      await vi.advanceTimersByTimeAsync(0) // immediate check

      const countAfterStart = okResults.length

      checker.stop()

      await vi.advanceTimersByTimeAsync(FAST_CONFIG.interval! * 5)

      // No additional checks should have been made
      expect(okResults.length).toBe(countAfterStart)
    })

    it('isRunning() reflects state', () => {
      const deps = createMockDeps()
      const checker = new HealthChecker(deps, FAST_CONFIG)

      expect(checker.isRunning()).toBe(false)

      checker.start()
      expect(checker.isRunning()).toBe(true)

      checker.stop()
      expect(checker.isRunning()).toBe(false)
    })
  })

  describe('disk space', () => {
    it('emits disk-warning when disk space is warning', async () => {
      const diskSpace = { available: 256, warning: true, critical: false }
      const deps = createMockDeps({
        checkDiskSpace: vi.fn<() => Promise<{ available: number; warning: boolean; critical: boolean }>>().mockResolvedValue(diskSpace),
      })
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)

      const warnings: unknown[] = []
      checker.on('disk-warning', (ds) => warnings.push(ds))

      await checker.checkOnce()

      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toEqual(diskSpace)
    })

    it('does not emit disk-warning when space is ok', async () => {
      const diskSpace = { available: 2048, warning: false, critical: false }
      const deps = createMockDeps({
        checkDiskSpace: vi.fn<() => Promise<{ available: number; warning: boolean; critical: boolean }>>().mockResolvedValue(diskSpace),
      })
      const checker = new HealthChecker(deps, FAST_CONFIG)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)

      const warnings: unknown[] = []
      checker.on('disk-warning', (ds) => warnings.push(ds))

      await checker.checkOnce()

      expect(warnings).toHaveLength(0)
    })
  })
})
