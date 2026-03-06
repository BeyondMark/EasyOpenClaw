import { describe, it, expect } from 'vitest'
import { CheckNotRunningStep, type CheckNotRunningDeps } from './check-not-running.js'
import type { PipelineContext } from '../types.js'

const dummyCtx = {} as PipelineContext

function makeDeps(overrides: Partial<CheckNotRunningDeps> = {}): CheckNotRunningDeps {
  return {
    isRunning: () => false,
    ...overrides,
  }
}

describe('CheckNotRunningStep', () => {
  it('has correct metadata', () => {
    const step = new CheckNotRunningStep(makeDeps())
    expect(step.id).toBe('check-not-running')
    expect(step.name).toBe('Check No Instance Running')
    expect(step.failurePolicy).toBe('abort')
  })

  it('returns success when no instance is running', async () => {
    const step = new CheckNotRunningStep(makeDeps({ isRunning: () => false }))
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('success')
    expect(result.message).toContain('No running instance')
  })

  it('returns failed when an instance is already running', async () => {
    const step = new CheckNotRunningStep(makeDeps({ isRunning: () => true }))
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('failed')
    expect(result.message).toContain('already running')
  })
})
