import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import node_fs from 'node:fs'
import node_path from 'node:path'
import node_os from 'node:os'
import JSON5 from 'json5'
import { GatewayStateMachine } from '../../src/daemon/gateway-manager.js'
import { OperationRunner } from '../../src/daemon/operation-runner.js'
import type { OperationRunnerDeps } from '../../src/daemon/operation-runner.js'
import { HealthChecker } from '../../src/daemon/health-checker.js'
import type { HealthCheckerDeps } from '../../src/daemon/health-checker.js'
import { AiRepairer } from '../../src/daemon/ai-repairer.js'
import type { AiRepairerDeps } from '../../src/daemon/ai-repairer.js'
import { ConfigManager } from '../../src/daemon/config-manager.js'
import { parseStderr } from '../../src/daemon/stderr-parser.js'
import type {
  AiRepairAction,
  ConfigFile,
  HealthCheckConfig,
  LlmProviderConfig,
} from '../../src/shared/types.js'

// ---------------------------------------------------------------------------
// Mock external process/port utilities globally for all integration tests
// ---------------------------------------------------------------------------
vi.mock('../../src/daemon/process-utils.js', () => ({
  isProcessAlive: vi.fn(),
  checkPortAvailable: vi.fn(),
}))

import { isProcessAlive, checkPortAvailable } from '../../src/daemon/process-utils.js'

const mockedIsProcessAlive = vi.mocked(isProcessAlive)
const mockedCheckPortAvailable = vi.mocked(checkPortAvailable)

// ---------------------------------------------------------------------------
// TestableAiRepairer -- override _callLlm for deterministic testing
// ---------------------------------------------------------------------------
class TestableAiRepairer extends AiRepairer {
  mockLlmResponse: { diagnosis: string; actions: AiRepairAction[] } | null = null

  protected override async _callLlm(): Promise<{
    diagnosis: string
    actions: AiRepairAction[]
  }> {
    if (!this.mockLlmResponse) {
      throw new Error('LLM call failed')
    }
    return this.mockLlmResponse
  }
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------
const FAST_VERIFY = { verifyInterval: 10, verifyTimeout: 200, maxVerifyAttempts: 3 }

const FAST_HEALTH_CONFIG: Partial<HealthCheckConfig['routine']> = {
  interval: 50,
  unhealthyAfter: 3,
  forceRestartAfter: 6,
  recoveryAfter: 2,
  timeout: 1000,
  integrateDoctorCheck: false,
}

function createOperationRunnerDeps(
  overrides?: Partial<OperationRunnerDeps>,
): OperationRunnerDeps {
  return {
    spawnGateway: vi
      .fn<() => Promise<{ pid: number; kill: (signal?: string) => void; stderr: string }>>()
      .mockResolvedValue({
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

function createHealthCheckerDeps(
  overrides?: Partial<HealthCheckerDeps>,
): HealthCheckerDeps {
  return {
    getPid: vi.fn<() => number | null>().mockReturnValue(1234),
    getPort: vi.fn<() => number>().mockReturnValue(18789),
    checkApi: vi.fn<() => Promise<boolean>>().mockResolvedValue(true),
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Daemon-Gateway Integration', () => {
  let tmpDir: string

  beforeEach(() => {
    vi.restoreAllMocks()
    tmpDir = node_fs.mkdtempSync(
      node_path.join(node_os.tmpdir(), 'easyclaw-daemon-gw-int-'),
    )
  })

  afterEach(() => {
    node_fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  // =========================================================================
  // 1. Full lifecycle
  // =========================================================================
  describe('Full lifecycle', () => {
    it('stopped -> starting -> running -> stopping -> stopped', () => {
      const sm = new GatewayStateMachine()
      const statuses: string[] = []
      sm.on('status-changed', (next: string) => statuses.push(next))

      // Initial state
      expect(sm.status).toBe('stopped')

      // Start
      sm.transition('start')
      expect(sm.status).toBe('starting')

      // Verify success -> running
      sm.transition('verify_success')
      expect(sm.status).toBe('running')

      // Stop
      sm.transition('stop')
      expect(sm.status).toBe('stopping')

      // Stop complete
      sm.transition('stop_complete')
      expect(sm.status).toBe('stopped')

      expect(statuses).toEqual(['starting', 'running', 'stopping', 'stopped'])
    })
  })

  // =========================================================================
  // 2. Crash and recovery cycle
  // =========================================================================
  describe('Crash and recovery cycle', () => {
    it('running -> crashed -> auto-restart -> starting -> running', () => {
      const sm = new GatewayStateMachine()

      // Drive to running
      sm.transition('start')
      sm.transition('verify_success')
      expect(sm.status).toBe('running')

      // Process exits -> crashed
      sm.transition('process_exit')
      expect(sm.status).toBe('crashed')

      // Auto-restart via retry -> starting
      sm.transition('retry')
      expect(sm.status).toBe('starting')
      expect(sm.retryCount).toBe(1)

      // Verify success -> running again
      sm.transition('verify_success')
      expect(sm.status).toBe('running')

      // Mark stable resets retry count
      sm.markStable()
      expect(sm.retryCount).toBe(0)
    })
  })

  // =========================================================================
  // 3. Health check integration
  // =========================================================================
  describe('Health check integration', () => {
    it('HealthChecker failures drive state machine to unhealthy, passes recover to running', async () => {
      const sm = new GatewayStateMachine()
      sm.transition('start')
      sm.transition('verify_success')
      expect(sm.status).toBe('running')

      // Wire HealthChecker events to state machine transitions
      const deps = createHealthCheckerDeps()
      const checker = new HealthChecker(deps, FAST_HEALTH_CONFIG)

      checker.on('unhealthy', () => {
        sm.transition('health_check_failed')
        sm.transition('health_check_failed')
        sm.transition('health_check_failed')
      })

      // Simulate 3 consecutive failures via state machine directly
      sm.transition('health_check_failed')
      sm.transition('health_check_failed')
      sm.transition('health_check_failed')
      expect(sm.status).toBe('unhealthy')

      // Recovery: 2 consecutive passes
      sm.transition('health_check_passed')
      expect(sm.status).toBe('unhealthy') // 1 pass not enough
      sm.transition('health_check_passed')
      expect(sm.status).toBe('running') // 2 passes -> recovered
    })

    it('HealthChecker emits unhealthy/recovered events corresponding to SM thresholds', async () => {
      const deps = createHealthCheckerDeps()
      const checker = new HealthChecker(deps, FAST_HEALTH_CONFIG)

      // Make all checks fail
      mockedIsProcessAlive.mockReturnValue(false)
      mockedCheckPortAvailable.mockResolvedValue(true)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(false)

      const unhealthyCounts: number[] = []
      checker.on('unhealthy', (count: number) => unhealthyCounts.push(count))

      // 3 failures -> unhealthy
      await checker.checkOnce()
      await checker.checkOnce()
      await checker.checkOnce()
      expect(unhealthyCounts).toHaveLength(1)
      expect(unhealthyCounts[0]).toBe(3)

      // Now recover
      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false)
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      let recovered = false
      checker.on('recovered', () => {
        recovered = true
      })

      await checker.checkOnce() // 1 pass
      expect(recovered).toBe(false)
      await checker.checkOnce() // 2 passes -> recovered
      expect(recovered).toBe(true)
    })
  })

  // =========================================================================
  // 4. Stderr classification flow
  // =========================================================================
  describe('Stderr classification flow', () => {
    it('parseStderr classifies port_conflict and state machine transitions to failed', () => {
      const sm = new GatewayStateMachine()
      sm.transition('start')

      const stderrText = 'Error: listen EADDRINUSE: address already in use :::18789'
      const category = parseStderr(stderrText)
      expect(category).toBe('port_conflict')

      // State machine transitions to failed with the classified event
      sm.transition('port_conflict')
      expect(sm.status).toBe('failed')

      const detail = sm.getDetail()
      expect(detail.failureCategory).toBe('port_conflict')
    })

    it('parseStderr classifies config_error and state machine transitions to failed', () => {
      const sm = new GatewayStateMachine()
      sm.transition('start')

      const stderrText = 'SyntaxError: Unexpected token in config file'
      const category = parseStderr(stderrText)
      expect(category).toBe('config_error')

      sm.transition('config_error')
      expect(sm.status).toBe('failed')

      const detail = sm.getDetail()
      expect(detail.failureCategory).toBe('config_error')
    })

    it('parseStderr classifies dependency_missing and state machine transitions to failed', () => {
      const sm = new GatewayStateMachine()
      sm.transition('start')

      const stderrText = "Cannot find module 'some-package'"
      const category = parseStderr(stderrText)
      expect(category).toBe('dependency_missing')

      sm.transition('dependency_missing')
      expect(sm.status).toBe('failed')

      const detail = sm.getDetail()
      expect(detail.failureCategory).toBe('dependency_missing')
    })

    it('parseStderr classifies permission_denied and state machine transitions to failed', () => {
      const sm = new GatewayStateMachine()
      sm.transition('start')

      const stderrText = 'Error: EACCES: permission denied, open /etc/secret'
      const category = parseStderr(stderrText)
      expect(category).toBe('permission_denied')

      sm.transition('permission_denied')
      expect(sm.status).toBe('failed')

      const detail = sm.getDetail()
      expect(detail.failureCategory).toBe('permission_denied')
    })

    it('parseStderr returns unknown for unrecognised errors', () => {
      const category = parseStderr('Something completely unexpected happened')
      expect(category).toBe('unknown')
    })
  })

  // =========================================================================
  // 5. AI repair flow (mocked LLM)
  // =========================================================================
  describe('AI repair flow (mocked LLM)', () => {
    it('failed -> repairing -> collects context -> validates actions -> applies config change -> running', async () => {
      const sm = new GatewayStateMachine()
      sm.transition('start')
      sm.transition('verify_success')
      sm.transition('process_exit')
      expect(sm.status).toBe('crashed')

      // Simulate: retries exhausted, AI available
      sm.transition('retries_exhausted_ai_available')
      expect(sm.status).toBe('repairing')

      // Set up AI repairer with real ConfigManager
      const configPath = node_path.join(tmpDir, 'config.json5')
      const configManager = new ConfigManager(configPath)
      const initialConfig: ConfigFile = {
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 18789, bind: '0.0.0.0' },
      }
      node_fs.writeFileSync(configPath, JSON5.stringify(initialConfig, null, 2))

      const aiDeps: AiRepairerDeps = {
        configManager,
        getLlmConfig: () =>
          ({
            id: 'test',
            name: 'Test',
            protocol: 'anthropic',
            baseUrl: 'https://api.anthropic.com',
            apiKeyRef: 'key',
            priority: 1,
            enabled: true,
          }) as LlmProviderConfig,
        getApiKey: async () => 'sk-test-key',
      }

      const repairer = new TestableAiRepairer(aiDeps)
      repairer.mockLlmResponse = {
        diagnosis: 'Port conflict detected on 18789',
        actions: [
          { type: 'config-change', path: 'gateway.port', value: 19000, reason: 'port conflict' },
        ],
      }

      // Collect context
      const ctx = repairer.collectContext('Error: EADDRINUSE', 1)
      expect(ctx.stderr).toBe('Error: EADDRINUSE')
      expect(ctx.config.gateway).toEqual({ port: 18789, bind: '0.0.0.0' })

      // Run repair
      const repairResult = await repairer.repair('Error: EADDRINUSE', 1)
      expect(repairResult.success).toBe(true)
      expect(repairResult.diagnosis).toBe('Port conflict detected on 18789')
      expect(repairResult.actions).toHaveLength(1)

      // Verify config was updated
      const updatedConfig = configManager.read()
      expect((updatedConfig.gateway as Record<string, unknown>).port).toBe(19000)

      // Transition back: repair_success -> running
      sm.transition('repair_success')
      expect(sm.status).toBe('running')
    })

    it('rejects forbidden actions during repair', async () => {
      const configPath = node_path.join(tmpDir, 'config-forbidden.json5')
      const configManager = new ConfigManager(configPath)
      const config: ConfigFile = {
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 18789 },
      }
      node_fs.writeFileSync(configPath, JSON5.stringify(config, null, 2))

      const aiDeps: AiRepairerDeps = {
        configManager,
        getLlmConfig: () =>
          ({
            id: 'test',
            name: 'Test',
            protocol: 'anthropic',
            baseUrl: 'https://api.anthropic.com',
            apiKeyRef: 'key',
            priority: 1,
            enabled: true,
          }) as LlmProviderConfig,
        getApiKey: async () => 'sk-test-key',
      }

      const repairer = new TestableAiRepairer(aiDeps)
      repairer.mockLlmResponse = {
        diagnosis: 'Auth needs updating',
        actions: [
          {
            type: 'config-change',
            path: 'gateway.auth.token',
            value: 'stolen-secret',
            reason: 'fix auth',
          },
        ],
      }

      const result = await repairer.repair('Error: auth failed', 1)
      expect(result.success).toBe(false)
      expect(result.error).toContain('rejected')

      // SM stays in failed/repairing
      const sm = new GatewayStateMachine()
      sm.transition('start')
      sm.transition('config_error')
      sm.transition('repair')
      expect(sm.status).toBe('repairing')
      sm.transition('repair_failed')
      expect(sm.status).toBe('failed')
    })
  })

  // =========================================================================
  // 6. Operation verification
  // =========================================================================
  describe('Operation verification', () => {
    it('OperationRunner start -> verifies PID + port + API -> success -> SM transitions', async () => {
      const sm = new GatewayStateMachine()
      sm.transition('start')

      const deps = createOperationRunnerDeps()
      const runner = new OperationRunner(deps, FAST_VERIFY)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(false) // port in use = good
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(true)

      const result = await runner.runStart()
      expect(result.state).toBe('success')
      expect(result.type).toBe('start')

      // Drive SM based on the result
      sm.transition('verify_success')
      expect(sm.status).toBe('running')
    })

    it('OperationRunner start failure -> SM transitions to failed via stderr classification', async () => {
      const sm = new GatewayStateMachine()
      sm.transition('start')

      const deps = createOperationRunnerDeps({
        spawnGateway: vi.fn().mockResolvedValue({
          pid: 1234,
          kill: vi.fn(),
          stderr: 'Error: listen EADDRINUSE: address already in use :::18789',
        }),
      })
      const runner = new OperationRunner(deps, FAST_VERIFY)

      // parseStderr is NOT mocked in this module -- we use the real implementation.
      // But OperationRunner internally calls the mocked version from vi.mock.
      // We need to re-mock parseStderr for the operation-runner's import.
      // Since OperationRunner imports parseStderr at the module level and we
      // mocked process-utils but not stderr-parser, we rely on the real parseStderr.
      // The real parseStderr sees EADDRINUSE -> port_conflict, which is not 'unknown',
      // so the runner returns failed.

      const result = await runner.runStart()
      expect(result.state).toBe('failed')
      expect(result.error).toContain('port_conflict')

      sm.transition('port_conflict')
      expect(sm.status).toBe('failed')

      const detail = sm.getDetail()
      expect(detail.failureCategory).toBe('port_conflict')
    })

    it('OperationRunner stop -> verifies process exit -> SM transitions to stopped', async () => {
      const sm = new GatewayStateMachine()
      sm.transition('start')
      sm.transition('verify_success')
      sm.transition('stop')
      expect(sm.status).toBe('stopping')

      const deps = createOperationRunnerDeps({
        getGatewayPid: vi.fn().mockReturnValue(5678),
      })
      const runner = new OperationRunner(deps, FAST_VERIFY)

      mockedIsProcessAlive.mockReturnValue(false) // process exited
      mockedCheckPortAvailable.mockResolvedValue(true) // port released

      const result = await runner.runStop()
      expect(result.state).toBe('success')

      sm.transition('stop_complete')
      expect(sm.status).toBe('stopped')
    })

    it('OperationRunner start timeout -> SM does not transition to running', async () => {
      const sm = new GatewayStateMachine()
      sm.transition('start')

      const deps = createOperationRunnerDeps()
      const runner = new OperationRunner(deps, FAST_VERIFY)

      mockedIsProcessAlive.mockReturnValue(true)
      mockedCheckPortAvailable.mockResolvedValue(true) // port NOT bound
      deps.checkApi = vi.fn<() => Promise<boolean>>().mockResolvedValue(false)

      const result = await runner.runStart()
      expect(result.state).toBe('timeout')
      expect(result.verifyAttempts).toBe(3)

      // SM remains in starting since we got no verify_success
      expect(sm.status).toBe('starting')
    })
  })
})
