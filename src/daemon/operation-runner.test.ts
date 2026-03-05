import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { Operation } from '../shared/types.js'
import { OperationRunner } from './operation-runner.js'
import type { OperationRunnerDeps } from './operation-runner.js'

// Mock process-utils -- we control isProcessAlive and checkPortAvailable
vi.mock('./process-utils.js', () => ({
  isProcessAlive: vi.fn(),
  checkPortAvailable: vi.fn(),
}))

// Mock stderr-parser
vi.mock('./stderr-parser.js', () => ({
  parseStderr: vi.fn(),
}))

import { isProcessAlive, checkPortAvailable } from './process-utils.js'
import { parseStderr } from './stderr-parser.js'

const mockedIsProcessAlive = vi.mocked(isProcessAlive)
const mockedCheckPortAvailable = vi.mocked(checkPortAvailable)
const mockedParseStderr = vi.mocked(parseStderr)

function createMockDeps(overrides?: Partial<OperationRunnerDeps>): OperationRunnerDeps {
  return {
    spawnGateway: vi.fn<() => Promise<{ pid: number; kill: (signal?: string) => void; stderr: string }>>().mockResolvedValue({
      pid: 1234,
      kill: vi.fn(),
      stderr: '',
    }),
    getGatewayPid: vi.fn<() => number | null>().mockReturnValue(1234),
    getGatewayPort: vi.fn<() => number>().mockReturnValue(18789),
    checkApi: vi.fn<() => Promise<boolean>>().mockResolvedValue(true),
    ...overrides,
  }
}

/** Short config overrides for fast tests */
const FAST_VERIFY = { verifyInterval: 10, verifyTimeout: 200, maxVerifyAttempts: 3 }

describe('OperationRunner', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('runStart', () => {
    it('transitions through pending -> executing -> verifying -> success', async () => {
      const deps = createMockDeps()
      const runner = new OperationRunner(deps, FAST_VERIFY)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false) // port in use = good
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      const states: string[] = []
      runner.on('operation:progress', (op: Operation) => {
        states.push(op.state)
      })

      const result = await runner.runStart()

      expect(result.state).toBe('success')
      expect(result.type).toBe('start')
      expect(states).toContain('pending')
      expect(states).toContain('executing')
      expect(states).toContain('verifying')
      expect(states).toContain('success')
      // Verify ordering
      expect(states.indexOf('pending')).toBeLessThan(states.indexOf('executing'))
      expect(states.indexOf('executing')).toBeLessThan(states.indexOf('verifying'))
      expect(states.indexOf('verifying')).toBeLessThan(states.indexOf('success'))
    })

    it('returns success when PID alive, port listening, API responsive', async () => {
      const deps = createMockDeps()
      const runner = new OperationRunner(deps, FAST_VERIFY)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false) // port NOT available = it's in use
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      const result = await runner.runStart()

      expect(result.state).toBe('success')
      expect(deps.spawnGateway).toHaveBeenCalledOnce()
      expect(result.verifyAttempts).toBeGreaterThanOrEqual(1)
    })

    it('returns failed with failure category on stderr error', async () => {
      const deps = createMockDeps({
        spawnGateway: vi.fn().mockResolvedValue({
          pid: 1234,
          kill: vi.fn(),
          stderr: 'Error: listen EADDRINUSE: address already in use :::18789',
        }),
      })
      const runner = new OperationRunner(deps, FAST_VERIFY)

      mockedParseStderr.mockReturnValue('port_conflict')

      const result = await runner.runStart()

      expect(result.state).toBe('failed')
      expect(result.error).toBeDefined()
      expect(result.error).toContain('port_conflict')
    })

    it('returns timeout after max verify attempts', async () => {
      const deps = createMockDeps()
      const runner = new OperationRunner(deps, FAST_VERIFY)

      // Verification always fails: PID alive but port not bound, API not ready
      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(true) // port available = NOT bound yet
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(false)

      const result = await runner.runStart()

      expect(result.state).toBe('timeout')
      expect(result.verifyAttempts).toBe(3)
    })

    it('emits operation:progress events for each state change', async () => {
      const deps = createMockDeps()
      const runner = new OperationRunner(deps, FAST_VERIFY)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      const events: Operation[] = []
      runner.on('operation:progress', (op: Operation) => {
        events.push({ ...op })
      })

      await runner.runStart()

      expect(events.length).toBeGreaterThanOrEqual(4) // pending, executing, verifying, success
      expect(events[0].state).toBe('pending')
      expect(events[events.length - 1].state).toBe('success')
    })

    it('retries verification when checks partially fail then succeed', async () => {
      const deps = createMockDeps()
      const runner = new OperationRunner(deps, FAST_VERIFY)

      // First attempt: port not ready; second attempt: all good
      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable
        .mockResolvedValueOnce(true) // 1st: port still available = not listening
        .mockResolvedValue(false) // 2nd+: port in use = good
      deps.checkApi = vi
        .fn<() => Promise<boolean>>()
        .mockResolvedValueOnce(false) // 1st: API not ready
        .mockResolvedValue(true) // 2nd+: API ready

      const result = await runner.runStart()

      expect(result.state).toBe('success')
      expect(result.verifyAttempts).toBe(2)
    })
  })

  describe('runStop', () => {
    it('sends SIGTERM and verifies process exit + port release', async () => {
      const deps = createMockDeps({
        getGatewayPid: vi.fn().mockReturnValue(5678),
      })
      const runner = new OperationRunner(deps, FAST_VERIFY)

      mockedIsProcessAlive.mockReturnValue(false) // process exited
      mockedCheckPortAvailable.mockResolvedValue(true) // port released

      const result = await runner.runStop()

      expect(result.state).toBe('success')
      expect(result.type).toBe('stop')
    })

    it('returns success when process exits and port is released', async () => {
      const deps = createMockDeps({
        getGatewayPid: vi.fn().mockReturnValue(5678),
      })
      const runner = new OperationRunner(deps, FAST_VERIFY)

      mockedIsProcessAlive.mockReturnValue(false) // process is gone
      mockedCheckPortAvailable.mockResolvedValue(true) // port freed

      const result = await runner.runStop()

      expect(result.state).toBe('success')
      expect(result.verifyAttempts).toBeGreaterThanOrEqual(1)
    })

    it('returns timeout if process does not exit within timeout', async () => {
      const deps = createMockDeps({
        getGatewayPid: vi.fn().mockReturnValue(5678),
      })
      const runner = new OperationRunner(deps, FAST_VERIFY)

      // Process never dies, port never released
      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)

      const result = await runner.runStop()

      expect(result.state).toBe('timeout')
      expect(result.verifyAttempts).toBe(3)
    })

    it('returns failed when no gateway PID is available', async () => {
      const deps = createMockDeps({
        getGatewayPid: vi.fn().mockReturnValue(null),
      })
      const runner = new OperationRunner(deps, FAST_VERIFY)

      const result = await runner.runStop()

      expect(result.state).toBe('failed')
      expect(result.error).toBeDefined()
    })
  })

  describe('runRestart', () => {
    it('runs stop then start sequentially', async () => {
      const deps = createMockDeps({
        getGatewayPid: vi.fn().mockReturnValue(5678),
      })
      const runner = new OperationRunner(deps, FAST_VERIFY)

      // Stop succeeds
      mockedIsProcessAlive
        .mockReturnValueOnce(false) // stop verify: process exited
        .mockReturnValue(true) // start verify: process alive
      mockedCheckPortAvailable
        .mockResolvedValueOnce(true) // stop verify: port released
        .mockResolvedValue(false) // start verify: port in use
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      const result = await runner.runRestart()

      expect(result.state).toBe('success')
      expect(result.type).toBe('restart')
      expect(deps.spawnGateway).toHaveBeenCalledOnce() // start was called
    })

    it('fails if stop fails', async () => {
      const deps = createMockDeps({
        getGatewayPid: vi.fn().mockReturnValue(null), // no PID -> stop fails
      })
      const runner = new OperationRunner(deps, FAST_VERIFY)

      const result = await runner.runRestart()

      expect(result.state).toBe('failed')
      expect(result.type).toBe('restart')
      expect(deps.spawnGateway).not.toHaveBeenCalled() // start never called
    })

    it('fails if stop times out', async () => {
      const deps = createMockDeps({
        getGatewayPid: vi.fn().mockReturnValue(5678),
      })
      const runner = new OperationRunner(deps, FAST_VERIFY)

      // Process never exits during stop
      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)

      const result = await runner.runRestart()

      expect(result.state).toBe('failed')
      expect(result.type).toBe('restart')
      expect(deps.spawnGateway).not.toHaveBeenCalled()
    })
  })

  describe('operation state tracking', () => {
    it('creates operation with unique ID', async () => {
      const deps = createMockDeps()
      const runner = new OperationRunner(deps, FAST_VERIFY)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      const op1 = await runner.runStart()
      const op2 = await runner.runStart()

      expect(op1.id).toBeDefined()
      expect(op2.id).toBeDefined()
      expect(op1.id).not.toBe(op2.id)
      // UUID format check
      expect(op1.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      )
    })

    it('tracks startedAt timestamp', async () => {
      const deps = createMockDeps()
      const runner = new OperationRunner(deps, FAST_VERIFY)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      const before = Date.now()
      const result = await runner.runStart()
      const after = Date.now()

      expect(result.startedAt).toBeGreaterThanOrEqual(before)
      expect(result.startedAt).toBeLessThanOrEqual(after)
    })

    it('counts verify attempts', async () => {
      const deps = createMockDeps()
      const runner = new OperationRunner(deps, FAST_VERIFY)

      // Fail twice, succeed on third
      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(true)
        .mockResolvedValue(false)
      deps.checkApi = vi
        .fn<() => Promise<boolean>>()
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(false)
        .mockResolvedValue(true)

      const result = await runner.runStart()

      expect(result.state).toBe('success')
      expect(result.verifyAttempts).toBe(3)
    })

    it('sets timeout and maxVerifyAttempts from config', async () => {
      const deps = createMockDeps()
      const runner = new OperationRunner(deps, {
        verifyInterval: 5,
        verifyTimeout: 100,
        maxVerifyAttempts: 2,
      })

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(true) // always fails verify
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(false)

      const result = await runner.runStart()

      expect(result.state).toBe('timeout')
      expect(result.timeout).toBe(100)
      expect(result.maxVerifyAttempts).toBe(2)
      expect(result.verifyAttempts).toBe(2)
    })
  })
})
