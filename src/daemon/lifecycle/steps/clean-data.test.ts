import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PipelineContext, UninstallScope } from '../types.js'

vi.mock('node:fs/promises', () => ({
  default: {
    rm: vi.fn(),
  },
}))

import node_fs_promises from 'node:fs/promises'
import { CleanDataStep } from './clean-data.js'

const mockedRm = vi.mocked(node_fs_promises.rm)

function makeCtx(scope?: Partial<UninstallScope>): PipelineContext {
  const ctx: PipelineContext = {
    platform: {} as PipelineContext['platform'],
    dataDir: '/tmp/easyclaw',
    instanceDir: '/tmp/easyclaw/instances/default',
    config: {},
    stepData: new Map(),
    signal: AbortSignal.timeout(5000),
    emit: vi.fn(),
  }
  if (scope) {
    ctx.stepData.set('uninstall-scope', {
      removeConfig: false,
      removeData: false,
      removeDesktopApp: false,
      ...scope,
    } satisfies UninstallScope)
  }
  return ctx
}

describe('CleanDataStep', () => {
  const step = new CleanDataStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('clean-data')
    expect(step.name).toBe('Remove Data')
    expect(step.failurePolicy).toBe('skip')
  })

  it('skips when no uninstall scope is set', async () => {
    const ctx = makeCtx()

    const result = await step.run(ctx)

    expect(result.status).toBe('skipped')
    expect(result.message).toContain('keep data')
  })

  it('skips when removeData is false', async () => {
    const ctx = makeCtx({ removeData: false })

    const result = await step.run(ctx)

    expect(result.status).toBe('skipped')
  })

  it('removes instanceDir and dataDir when removeData is true', async () => {
    const ctx = makeCtx({ removeData: true })
    mockedRm.mockResolvedValue(undefined)

    const result = await step.run(ctx)

    expect(mockedRm).toHaveBeenCalledWith('/tmp/easyclaw/instances/default', {
      recursive: true,
      force: true,
    })
    expect(mockedRm).toHaveBeenCalledWith('/tmp/easyclaw', {
      recursive: true,
      force: true,
    })
    expect(result.status).toBe('success')
    expect(result.message).toContain('Data removed')
  })

  it('succeeds even if rm throws for some paths', async () => {
    const ctx = makeCtx({ removeData: true })
    mockedRm
      .mockRejectedValueOnce(new Error('EPERM'))
      .mockResolvedValueOnce(undefined)

    const result = await step.run(ctx)

    expect(result.status).toBe('success')
  })
})
