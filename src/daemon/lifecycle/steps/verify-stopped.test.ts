import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { VerifyStoppedStep, type VerifyStoppedDeps } from './verify-stopped.js'
import type { PipelineContext } from '../types.js'

const dummyCtx = {} as PipelineContext

function makeDeps(overrides: Partial<VerifyStoppedDeps> = {}): VerifyStoppedDeps {
  return {
    isRunning: () => false,
    ...overrides,
  }
}

describe('VerifyStoppedStep', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('has correct metadata', () => {
    const step = new VerifyStoppedStep(makeDeps())
    expect(step.id).toBe('verify-stopped')
    expect(step.name).toBe('Verify Process Stopped')
    expect(step.failurePolicy).toBe('abort')
  })

  it('returns success when process is not running', async () => {
    const step = new VerifyStoppedStep(makeDeps({ isRunning: () => false }))
    const promise = step.run(dummyCtx)
    await vi.advanceTimersByTimeAsync(500)
    const result = await promise
    expect(result.status).toBe('success')
    expect(result.message).toContain('confirmed stopped')
  })

  it('returns failed when process is still running', async () => {
    const step = new VerifyStoppedStep(makeDeps({ isRunning: () => true }))
    const promise = step.run(dummyCtx)
    await vi.advanceTimersByTimeAsync(500)
    const result = await promise
    expect(result.status).toBe('failed')
    expect(result.message).toContain('still running')
  })
})
