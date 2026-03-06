import { describe, it, expect, vi } from 'vitest'
import type { PipelineContext } from '../types.js'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
import { VerifyInstallStep } from './verify-install.js'

const mockedExeca = vi.mocked(execa)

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

describe('VerifyInstallStep', () => {
  const step = new VerifyInstallStep()

  it('has correct metadata', () => {
    expect(step.id).toBe('verify-install')
    expect(step.name).toBe('Verify OpenClaw Installation')
    expect(step.failurePolicy).toBe('abort')
  })

  it('returns success with version when openclaw is installed', async () => {
    mockedExeca.mockResolvedValueOnce({ stdout: '2.0.0\n' } as never)

    const result = await step.run(makeCtx())

    expect(mockedExeca).toHaveBeenCalledWith('openclaw', ['--version'])
    expect(result).toEqual({
      status: 'success',
      data: { version: '2.0.0' },
    })
  })

  it('returns failed when openclaw is not installed', async () => {
    mockedExeca.mockRejectedValueOnce(new Error('ENOENT'))

    const result = await step.run(makeCtx())

    expect(result).toEqual({
      status: 'failed',
      message: 'OpenClaw is not installed',
    })
  })
})
