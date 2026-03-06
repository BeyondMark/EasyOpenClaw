import { describe, it, expect } from 'vitest'
import { CheckRunningStep, type CheckRunningDeps } from './check-running.js'
import type { PipelineContext } from '../types.js'

const dummyCtx = {} as PipelineContext

function makeDeps(overrides: Partial<CheckRunningDeps> = {}): CheckRunningDeps {
  return {
    isRunning: () => false,
    getPid: () => undefined,
    ...overrides,
  }
}

describe('CheckRunningStep', () => {
  it('has correct metadata', () => {
    const step = new CheckRunningStep(makeDeps())
    expect(step.id).toBe('check-running')
    expect(step.name).toBe('Check Running Instance')
    expect(step.failurePolicy).toBe('abort')
  })

  it('returns failed when instance is not running', async () => {
    const step = new CheckRunningStep(makeDeps({ isRunning: () => false }))
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('failed')
    expect(result.message).toContain('No running instance')
  })

  it('returns success with pid when instance is running', async () => {
    const step = new CheckRunningStep(
      makeDeps({ isRunning: () => true, getPid: () => 12345 }),
    )
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('success')
    expect(result.message).toContain('12345')
    expect(result.data).toEqual({ pid: 12345 })
  })

  it('returns success with undefined pid when running but pid unknown', async () => {
    const step = new CheckRunningStep(
      makeDeps({ isRunning: () => true, getPid: () => undefined }),
    )
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('success')
    expect(result.data).toEqual({ pid: undefined })
  })
})
