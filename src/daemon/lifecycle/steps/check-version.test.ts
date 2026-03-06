import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PipelineContext } from '../types.js'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
import { CheckVersionStep } from './check-version.js'

const mockedExeca = vi.mocked(execa)

function makeCtx(): PipelineContext {
  return {
    platform: {} as PipelineContext['platform'],
    dataDir: '/tmp/easyclaw',
    instanceDir: '/tmp/easyclaw/instances/default',
    config: {},
    stepData: new Map(),
    signal: AbortSignal.timeout(5000),
    emit: vi.fn(),
  }
}

describe('CheckVersionStep', () => {
  const step = new CheckVersionStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('check-version')
    expect(step.name).toBe('Check for Updates')
    expect(step.failurePolicy).toBe('abort')
  })

  it('returns success with versions when update is available', async () => {
    mockedExeca
      .mockResolvedValueOnce({ stdout: '1.0.0\n' } as never)
      .mockResolvedValueOnce({ stdout: '1.1.0\n' } as never)

    const ctx = makeCtx()
    const result = await step.run(ctx)

    expect(mockedExeca).toHaveBeenCalledWith('openclaw', ['--version'])
    expect(mockedExeca).toHaveBeenCalledWith('npm', ['view', 'openclaw', 'version'])
    expect(result.status).toBe('success')
    expect(result.message).toContain('1.0.0')
    expect(result.message).toContain('1.1.0')
    expect(result.data).toEqual({ currentVersion: '1.0.0', latestVersion: '1.1.0' })
    expect(ctx.stepData.get('currentVersion')).toBe('1.0.0')
    expect(ctx.stepData.get('latestVersion')).toBe('1.1.0')
  })

  it('returns failed when already on latest version', async () => {
    mockedExeca
      .mockResolvedValueOnce({ stdout: '1.1.0\n' } as never)
      .mockResolvedValueOnce({ stdout: '1.1.0\n' } as never)

    const result = await step.run(makeCtx())

    expect(result.status).toBe('failed')
    expect(result.message).toContain('Already on latest')
    expect(result.message).toContain('1.1.0')
  })

  it('returns failed when version check throws', async () => {
    mockedExeca.mockRejectedValueOnce(new Error('command not found'))

    const result = await step.run(makeCtx())

    expect(result.status).toBe('failed')
    expect(result.message).toContain('Version check failed')
    expect(result.message).toContain('command not found')
  })
})
