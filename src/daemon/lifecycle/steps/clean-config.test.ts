import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PipelineContext, UninstallScope } from '../types.js'

vi.mock('node:fs/promises', () => ({
  default: {
    rm: vi.fn(),
  },
}))

vi.mock('node:os', () => ({
  default: {
    homedir: vi.fn().mockReturnValue('/home/testuser'),
  },
}))

import node_fs_promises from 'node:fs/promises'
import { CleanConfigStep } from './clean-config.js'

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

describe('CleanConfigStep', () => {
  const step = new CleanConfigStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('clean-config')
    expect(step.name).toBe('Remove Configuration')
    expect(step.failurePolicy).toBe('skip')
  })

  it('skips when no uninstall scope is set', async () => {
    const ctx = makeCtx()

    const result = await step.run(ctx)

    expect(result.status).toBe('skipped')
    expect(result.message).toContain('keep config')
  })

  it('skips when removeConfig is false', async () => {
    const ctx = makeCtx({ removeConfig: false })

    const result = await step.run(ctx)

    expect(result.status).toBe('skipped')
  })

  it('removes config paths when removeConfig is true', async () => {
    const ctx = makeCtx({ removeConfig: true })
    mockedRm.mockResolvedValue(undefined)

    const result = await step.run(ctx)

    expect(mockedRm).toHaveBeenCalledWith('/home/testuser/.openclaw/config.json5', {
      recursive: true,
      force: true,
    })
    expect(mockedRm).toHaveBeenCalledWith('/home/testuser/.config/openclaw', {
      recursive: true,
      force: true,
    })
    expect(result.status).toBe('success')
    expect(result.message).toContain('Configuration removed')
  })

  it('succeeds even if rm throws for some paths', async () => {
    const ctx = makeCtx({ removeConfig: true })
    mockedRm
      .mockRejectedValueOnce(new Error('ENOENT'))
      .mockResolvedValueOnce(undefined)

    const result = await step.run(ctx)

    expect(result.status).toBe('success')
  })
})
