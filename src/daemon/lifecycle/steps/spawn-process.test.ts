import { describe, it, expect, vi } from 'vitest'
import { SpawnProcessStep, type SpawnDeps, type SpawnResult } from './spawn-process.js'
import type { PipelineContext } from '../types.js'

function makeCtx(port?: number): PipelineContext {
  const stepData = new Map<string, unknown>()
  if (port !== undefined) {
    stepData.set('port', port)
  }
  return {
    stepData,
    instanceDir: '/home/user/.easyclaw/instances/default',
  } as unknown as PipelineContext
}

function makeDeps(overrides: Partial<SpawnDeps> = {}): SpawnDeps {
  const mockResult: SpawnResult = {
    pid: 42,
    kill: vi.fn().mockResolvedValue(undefined),
  }
  return {
    spawnGateway: vi.fn().mockResolvedValue(mockResult),
    onSpawned: vi.fn(),
    ...overrides,
  }
}

describe('SpawnProcessStep', () => {
  it('has correct metadata', () => {
    const step = new SpawnProcessStep(makeDeps())
    expect(step.id).toBe('spawn-process')
    expect(step.name).toBe('Start OpenClaw Process')
    expect(step.failurePolicy).toBe('abort')
  })

  it('returns success with pid and port on successful spawn', async () => {
    const deps = makeDeps()
    const step = new SpawnProcessStep(deps)
    const result = await step.run(makeCtx(9999))

    expect(result.status).toBe('success')
    expect(result.data).toEqual({ pid: 42, port: 9999 })
    expect(deps.spawnGateway).toHaveBeenCalledWith({
      port: 9999,
      dataDir: '/home/user/.easyclaw/instances/default',
    })
    expect(deps.onSpawned).toHaveBeenCalled()
  })

  it('defaults to port 18789 when not in context', async () => {
    const deps = makeDeps()
    const step = new SpawnProcessStep(deps)
    await step.run(makeCtx())

    expect(deps.spawnGateway).toHaveBeenCalledWith(
      expect.objectContaining({ port: 18789 }),
    )
  })

  it('returns failed when spawn throws', async () => {
    const deps = makeDeps({
      spawnGateway: vi.fn().mockRejectedValue(new Error('ENOENT: gateway not found')),
      onSpawned: vi.fn(),
    })
    const step = new SpawnProcessStep(deps)
    const result = await step.run(makeCtx())

    expect(result.status).toBe('failed')
    expect(result.message).toContain('ENOENT: gateway not found')
    expect(deps.onSpawned).not.toHaveBeenCalled()
  })

  it('has a rollback method', async () => {
    const step = new SpawnProcessStep(makeDeps())
    expect(step.rollback).toBeDefined()
    // rollback is a no-op (kill handled via onSpawned callback)
    await expect(step.rollback!({} as PipelineContext)).resolves.toBeUndefined()
  })
})
