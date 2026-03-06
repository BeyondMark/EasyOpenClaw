import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PipelineRunner } from './pipeline-runner.js'
import type { Step, PipelineContext, PipelineResult } from './types.js'

function createMockContext(overrides?: Partial<PipelineContext>): PipelineContext {
  return {
    platform: {
      platform: 'darwin',
      checkPackageManager: vi.fn(),
      installPackageManager: vi.fn(),
      getInstallCommand: vi.fn(),
      getUninstallSteps: vi.fn(),
      getPythonCommand: vi.fn(),
    },
    dataDir: '/tmp/easyclaw',
    instanceDir: '/tmp/easyclaw/instances/default',
    config: {},
    stepData: new Map(),
    signal: AbortSignal.timeout(30_000),
    emit: vi.fn(),
    ...overrides,
  }
}

function createStep(overrides: Partial<Step> & { id: string }): Step {
  return {
    name: overrides.id,
    failurePolicy: 'abort',
    run: vi.fn(async () => ({ status: 'success' as const })),
    ...overrides,
  }
}

describe('PipelineRunner', () => {
  let runner: PipelineRunner

  beforeEach(() => {
    runner = new PipelineRunner()
  })

  it('executes all steps in order and returns completed', async () => {
    const step1 = createStep({ id: 'step1' })
    const step2 = createStep({ id: 'step2' })
    const ctx = createMockContext()

    const result = await runner.run([step1, step2], ctx, 'install')
    expect(result.status).toBe('completed')
    expect(result.completedSteps).toEqual(['step1', 'step2'])
  })

  it('emits progress events for each step', async () => {
    const step1 = createStep({ id: 'step1', name: 'Step One' })
    const ctx = createMockContext()

    await runner.run([step1], ctx, 'install')
    // 'running' + 'success' = 2 emits per step
    expect(ctx.emit).toHaveBeenCalledTimes(2)
  })

  it('filters steps by platform', async () => {
    const darwinStep = createStep({ id: 'darwin-only', platform: 'darwin' })
    const linuxStep = createStep({ id: 'linux-only', platform: 'linux' })
    const ctx = createMockContext() // platform is 'darwin'

    const result = await runner.run([darwinStep, linuxStep], ctx, 'install')
    expect(result.completedSteps).toEqual(['darwin-only'])
    expect(linuxStep.run).not.toHaveBeenCalled()
  })

  it('aborts and runs rollback on failure with abort policy', async () => {
    const step1 = createStep({
      id: 'step1',
      rollback: vi.fn(async () => {}),
    })
    const step2 = createStep({
      id: 'step2',
      failurePolicy: 'abort',
      run: vi.fn(async () => ({ status: 'failed' as const, message: 'boom' })),
    })
    const step3 = createStep({ id: 'step3' })
    const ctx = createMockContext()

    const result = await runner.run([step1, step2, step3], ctx, 'install')
    expect(result.status).toBe('failed')
    expect(result.failedStep).toEqual({ id: 'step2', error: 'boom' })
    expect(step1.rollback).toHaveBeenCalled()
    expect(step3.run).not.toHaveBeenCalled()
  })

  it('skips failed step with skip policy', async () => {
    const step1 = createStep({
      id: 'step1',
      failurePolicy: 'skip',
      run: vi.fn(async () => ({ status: 'failed' as const, message: 'optional' })),
    })
    const step2 = createStep({ id: 'step2' })
    const ctx = createMockContext()

    const result = await runner.run([step1, step2], ctx, 'install')
    expect(result.status).toBe('completed')
    expect(result.completedSteps).toEqual(['step2'])
  })

  it('retries failed step with retry policy', async () => {
    let attempt = 0
    const step1 = createStep({
      id: 'step1',
      failurePolicy: 'retry',
      maxRetries: 3,
      run: vi.fn(async () => {
        attempt++
        if (attempt < 3) return { status: 'failed' as const, message: 'retry me' }
        return { status: 'success' as const }
      }),
    })
    const ctx = createMockContext()

    const result = await runner.run([step1], ctx, 'install')
    expect(result.status).toBe('completed')
    expect(attempt).toBe(3)
  })

  it('aborts after exhausting retries', async () => {
    const step1 = createStep({
      id: 'step1',
      failurePolicy: 'retry',
      maxRetries: 2,
      run: vi.fn(async () => ({ status: 'failed' as const, message: 'always fails' })),
    })
    const ctx = createMockContext()

    const result = await runner.run([step1], ctx, 'install')
    expect(result.status).toBe('failed')
    expect(step1.run).toHaveBeenCalledTimes(3) // 1 initial + 2 retries
  })

  it('resumes from a specific step', async () => {
    const step1 = createStep({ id: 'step1' })
    const step2 = createStep({ id: 'step2' })
    const step3 = createStep({ id: 'step3' })
    const ctx = createMockContext()

    const result = await runner.run([step1, step2, step3], ctx, 'install', 'step2')
    expect(step1.run).not.toHaveBeenCalled()
    expect(result.completedSteps).toEqual(['step2', 'step3'])
  })

  it('cancels on abort signal', async () => {
    const controller = new AbortController()
    const step1 = createStep({
      id: 'step1',
      run: vi.fn(async () => {
        controller.abort()
        return { status: 'success' as const }
      }),
    })
    const step2 = createStep({ id: 'step2' })
    const ctx = createMockContext({ signal: controller.signal })

    const result = await runner.run([step1, step2], ctx, 'install')
    expect(result.status).toBe('cancelled')
    expect(step2.run).not.toHaveBeenCalled()
  })
})
