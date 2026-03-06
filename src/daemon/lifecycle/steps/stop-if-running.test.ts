import { describe, it, expect, vi } from 'vitest'
import type { PipelineContext } from '../types.js'
import { StopIfRunningStep } from './stop-if-running.js'
import type { StopIfRunningDeps } from './stop-if-running.js'

function makeCtx(): PipelineContext {
  return {
    platform: {} as PipelineContext['platform'],
    dataDir: '/tmp/easyclaw',
    instanceDir: '/tmp/easyclaw/instances/default',
    config: {},
    stepData: new Map(),
    signal: AbortSignal.abort(),
    emit: vi.fn(),
  }
}

function makeDeps(overrides: Partial<StopIfRunningDeps> = {}): StopIfRunningDeps {
  return {
    isRunning: overrides.isRunning ?? vi.fn(() => false),
    stop: overrides.stop ?? vi.fn(async () => {}),
  }
}

describe('StopIfRunningStep', () => {
  it('has correct metadata', () => {
    const step = new StopIfRunningStep(makeDeps())
    expect(step.id).toBe('stop-if-running')
    expect(step.name).toBe('Stop Running Instance')
    expect(step.failurePolicy).toBe('abort')
  })

  it('returns skipped when no instance is running', async () => {
    const deps = makeDeps({ isRunning: vi.fn(() => false) })
    const step = new StopIfRunningStep(deps)

    const result = await step.run(makeCtx())

    expect(deps.isRunning).toHaveBeenCalled()
    expect(deps.stop).not.toHaveBeenCalled()
    expect(result).toEqual({
      status: 'skipped',
      message: 'No running instance',
    })
  })

  it('returns success when instance is running and stop succeeds', async () => {
    const deps = makeDeps({
      isRunning: vi.fn(() => true),
      stop: vi.fn(async () => {}),
    })
    const step = new StopIfRunningStep(deps)

    const result = await step.run(makeCtx())

    expect(deps.isRunning).toHaveBeenCalled()
    expect(deps.stop).toHaveBeenCalled()
    expect(result).toEqual({
      status: 'success',
      message: 'Instance stopped',
    })
  })

  it('returns failed when stop throws an error', async () => {
    const deps = makeDeps({
      isRunning: vi.fn(() => true),
      stop: vi.fn(async () => {
        throw new Error('SIGTERM timeout')
      }),
    })
    const step = new StopIfRunningStep(deps)

    const result = await step.run(makeCtx())

    expect(result).toEqual({
      status: 'failed',
      message: 'Failed to stop: SIGTERM timeout',
    })
  })

  it('handles non-Error thrown values', async () => {
    const deps = makeDeps({
      isRunning: vi.fn(() => true),
      stop: vi.fn(async () => {
        throw 'unexpected string error'
      }),
    })
    const step = new StopIfRunningStep(deps)

    const result = await step.run(makeCtx())

    expect(result).toEqual({
      status: 'failed',
      message: 'Failed to stop: unexpected string error',
    })
  })
})
