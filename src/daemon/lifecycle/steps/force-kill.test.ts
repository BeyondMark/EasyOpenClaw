import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ForceKillStep } from './force-kill.js'
import type { GracefulStopDeps } from './graceful-stop.js'
import type { PipelineContext } from '../types.js'

const dummyCtx = {} as PipelineContext

function makeDeps(overrides: Partial<GracefulStopDeps> = {}): GracefulStopDeps {
  return {
    kill: vi.fn(async () => {}),
    getPid: () => undefined,
    ...overrides,
  }
}

describe('ForceKillStep', () => {
  let killSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    killSpy = vi.spyOn(process, 'kill').mockImplementation(() => true)
  })

  afterEach(() => {
    killSpy.mockRestore()
  })

  it('has correct metadata', () => {
    const step = new ForceKillStep(makeDeps())
    expect(step.id).toBe('force-kill')
    expect(step.name).toBe('Force Kill Process')
    expect(step.failurePolicy).toBe('skip')
  })

  it('returns skipped when no pid', async () => {
    const step = new ForceKillStep(makeDeps({ getPid: () => undefined }))
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('skipped')
    expect(result.message).toContain('No PID')
  })

  it('returns success when process is killed', async () => {
    const step = new ForceKillStep(makeDeps({ getPid: () => 99999 }))
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('success')
    expect(result.message).toContain('99999')
    expect(killSpy).toHaveBeenCalledWith(99999, 'SIGKILL')
  })

  it('returns success when process already exited (ESRCH)', async () => {
    const err = Object.assign(new Error('No such process'), { code: 'ESRCH' })
    killSpy.mockImplementation(() => { throw err })

    const step = new ForceKillStep(makeDeps({ getPid: () => 99999 }))
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('success')
    expect(result.message).toContain('already exited')
  })

  it('returns failed when kill throws unexpected error', async () => {
    killSpy.mockImplementation(() => { throw new Error('permission denied') })

    const step = new ForceKillStep(makeDeps({ getPid: () => 99999 }))
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('failed')
    expect(result.message).toContain('permission denied')
  })
})
