import { describe, it, expect, vi } from 'vitest'
import { handleGatewayRepair } from './gateway-handlers.js'
import type { GatewayRepairDeps } from './gateway-handlers.js'
import { GatewayStateMachine } from './gateway-manager.js'
import type { AiRepairer } from './ai-repairer.js'
import type { IpcEvent } from '../shared/ipc-protocol.js'
import type { AiRepairResult } from '../shared/types.js'

// ── Mock factory ────────────────────────────────────────────────────

function createRepairDeps(overrides: Partial<GatewayRepairDeps> = {}): GatewayRepairDeps {
  return {
    stateMachine: new GatewayStateMachine(),
    broadcast: vi.fn(),
    ...overrides,
  }
}

interface MockAiRepairer {
  checkAvailability: () => Promise<boolean>
  collectContext: (stderr: string, exitCode: number | null) => unknown
  validateActions: (actions: unknown[]) => { valid: unknown[]; rejected: unknown[] }
  repair: (stderr: string, exitCode: number | null) => Promise<AiRepairResult>
}

function createMockAiRepairer(overrides: Partial<MockAiRepairer> = {}): AiRepairer {
  return {
    checkAvailability: vi.fn(async () => true),
    collectContext: vi.fn(() => ({
      stderr: '',
      exitCode: null,
      config: {},
      systemInfo: { platform: 'linux', nodeVersion: 'v22.0.0', arch: 'x64' },
    })),
    validateActions: vi.fn(() => ({ valid: [], rejected: [] })),
    repair: vi.fn(async () => ({
      success: true,
      actions: [],
      diagnosis: 'Fixed the issue',
    })),
    ...overrides,
  } as unknown as AiRepairer
}

// Helper to extract broadcast calls of a specific event type
function getBroadcasts(deps: GatewayRepairDeps, eventName: string): IpcEvent[] {
  const broadcastFn = deps.broadcast as ReturnType<typeof vi.fn>
  return broadcastFn.mock.calls
    .map((call: unknown[]) => call[0] as IpcEvent)
    .filter((event: IpcEvent) => event.event === eventName)
}

// ── handleGatewayRepair ─────────────────────────────────────────────

describe('handleGatewayRepair', () => {
  function getRepairingStateMachine(): GatewayStateMachine {
    const sm = new GatewayStateMachine()
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('process_exit')
    sm.transition('retries_exhausted_ai_available')
    return sm
  }

  it('transitions to repair_failed when AI is unavailable', async () => {
    const sm = getRepairingStateMachine()
    const deps = createRepairDeps({ stateMachine: sm })

    const repairer = createMockAiRepairer({
      checkAvailability: vi.fn(async () => false),
    })

    await handleGatewayRepair(deps, repairer, 'some error', 1)

    expect(sm.status).toBe('failed')

    const repairResults = getBroadcasts(deps, 'repair:result')
    expect(repairResults.length).toBe(1)
    const result = (repairResults[0] as { event: 'repair:result'; result: AiRepairResult }).result
    expect(result.success).toBe(false)
    expect(result.error).toContain('unavailable')
  })

  it('transitions to repair_success when AI repair succeeds', async () => {
    const sm = getRepairingStateMachine()
    const deps = createRepairDeps({ stateMachine: sm })

    const repairResult: AiRepairResult = {
      success: true,
      actions: [{ type: 'config-change', path: 'gateway.port', value: 19000, reason: 'fix' }],
      diagnosis: 'Port conflict resolved',
    }
    const repairer = createMockAiRepairer({
      repair: vi.fn(async () => repairResult),
    })

    await handleGatewayRepair(deps, repairer, 'EADDRINUSE', 1)

    expect(sm.status).toBe('running')

    // Should broadcast repair:started and repair:result
    const startedEvents = getBroadcasts(deps, 'repair:started')
    expect(startedEvents.length).toBe(1)

    const resultEvents = getBroadcasts(deps, 'repair:result')
    expect(resultEvents.length).toBe(1)
    const broadcast = (resultEvents[0] as { event: 'repair:result'; result: AiRepairResult })
      .result
    expect(broadcast.success).toBe(true)
    expect(broadcast.diagnosis).toBe('Port conflict resolved')
  })

  it('transitions to repair_failed when AI repair fails', async () => {
    const sm = getRepairingStateMachine()
    const deps = createRepairDeps({ stateMachine: sm })

    const repairResult: AiRepairResult = {
      success: false,
      actions: [],
      diagnosis: 'Could not determine fix',
      error: 'LLM returned no repair actions',
    }
    const repairer = createMockAiRepairer({
      repair: vi.fn(async () => repairResult),
    })

    await handleGatewayRepair(deps, repairer, 'unknown error', 1)

    expect(sm.status).toBe('failed')

    const resultEvents = getBroadcasts(deps, 'repair:result')
    expect(resultEvents.length).toBe(1)
    const broadcast = (resultEvents[0] as { event: 'repair:result'; result: AiRepairResult })
      .result
    expect(broadcast.success).toBe(false)
  })

  it('handles unexpected errors during repair gracefully', async () => {
    const sm = getRepairingStateMachine()
    const deps = createRepairDeps({ stateMachine: sm })

    const repairer = createMockAiRepairer({
      repair: vi.fn(async () => {
        throw new Error('Network timeout')
      }),
    })

    await handleGatewayRepair(deps, repairer, 'some error', 1)

    expect(sm.status).toBe('failed')

    const resultEvents = getBroadcasts(deps, 'repair:result')
    expect(resultEvents.length).toBe(1)
    const broadcast = (resultEvents[0] as { event: 'repair:result'; result: AiRepairResult })
      .result
    expect(broadcast.success).toBe(false)
    expect(broadcast.error).toContain('Network timeout')
  })

  it('broadcasts repair:started before calling repair', async () => {
    const sm = getRepairingStateMachine()
    const broadcastFn = vi.fn()
    const deps = createRepairDeps({ stateMachine: sm, broadcast: broadcastFn })

    const repairer = createMockAiRepairer()

    await handleGatewayRepair(deps, repairer, 'error', 1)

    // Find the order of repair:started relative to repair:result
    const events = broadcastFn.mock.calls.map((call: unknown[]) => (call[0] as IpcEvent).event)
    const startedIndex = events.indexOf('repair:started')
    const resultIndex = events.indexOf('repair:result')

    expect(startedIndex).toBeGreaterThanOrEqual(0)
    expect(resultIndex).toBeGreaterThan(startedIndex)
  })

  it('broadcasts status-changed after repair transition', async () => {
    const sm = getRepairingStateMachine()
    const deps = createRepairDeps({ stateMachine: sm })

    const repairer = createMockAiRepairer()

    await handleGatewayRepair(deps, repairer, 'error', 1)

    // Should have at least one status-changed event after repair
    const statusEvents = getBroadcasts(deps, 'gateway:status-changed')
    expect(statusEvents.length).toBeGreaterThanOrEqual(1)
  })
})
