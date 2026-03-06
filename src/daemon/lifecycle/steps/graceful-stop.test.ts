import { describe, it, expect, vi } from 'vitest'
import { GracefulStopStep, type GracefulStopDeps } from './graceful-stop.js'
import type { PipelineContext } from '../types.js'

const dummyCtx = {} as PipelineContext

function makeDeps(overrides: Partial<GracefulStopDeps> = {}): GracefulStopDeps {
  return {
    kill: vi.fn(async () => {}),
    getPid: () => undefined,
    ...overrides,
  }
}

describe('GracefulStopStep', () => {
  it('has correct metadata', () => {
    const step = new GracefulStopStep(makeDeps())
    expect(step.id).toBe('graceful-stop')
    expect(step.name).toBe('Graceful Shutdown')
    expect(step.failurePolicy).toBe('abort')
  })

  it('returns success when kill succeeds', async () => {
    const deps = makeDeps()
    const step = new GracefulStopStep(deps)
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('success')
    expect(result.message).toContain('stopped')
    expect(deps.kill).toHaveBeenCalledOnce()
  })

  it('returns failed when kill throws', async () => {
    const step = new GracefulStopStep(
      makeDeps({ kill: vi.fn(async () => { throw new Error('connection refused') }) }),
    )
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('failed')
    expect(result.message).toContain('connection refused')
  })

  it('returns failed with string error when kill throws non-Error', async () => {
    const step = new GracefulStopStep(
      makeDeps({ kill: vi.fn(async () => { throw 'unexpected' }) }),
    )
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('failed')
    expect(result.message).toContain('unexpected')
  })
})
