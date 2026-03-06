import { describe, it, expect, vi } from 'vitest'
import type { PipelineContext } from '../types.js'

// Mock execa before importing the module under test
vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
import { CheckInstallStep } from './check-install.js'

const mockedExeca = vi.mocked(execa)

function makeCtx(): PipelineContext {
  return {
    platform: {} as PipelineContext['platform'],
    dataDir: '/tmp/easyclaw',
    instanceDir: '/tmp/easyclaw/instances/default',
    config: {},
    stepData: new Map(),
    signal: AbortSignal.abort(), // unused in this step
    emit: vi.fn(),
  }
}

describe('CheckInstallStep', () => {
  const step = new CheckInstallStep()

  it('has correct metadata', () => {
    expect(step.id).toBe('check-install')
    expect(step.name).toBe('Check OpenClaw Installation')
    expect(step.failurePolicy).toBe('abort')
  })

  it('returns success with version when openclaw is installed', async () => {
    mockedExeca.mockResolvedValueOnce({ stdout: '1.2.3\n' } as never)

    const result = await step.run(makeCtx())

    expect(mockedExeca).toHaveBeenCalledWith('openclaw', ['--version'])
    expect(result).toEqual({
      status: 'success',
      data: { version: '1.2.3' },
    })
  })

  it('returns failed when openclaw is not installed', async () => {
    mockedExeca.mockRejectedValueOnce(new Error('command not found'))

    const result = await step.run(makeCtx())

    expect(result).toEqual({
      status: 'failed',
      message: 'OpenClaw is not installed',
    })
  })
})
