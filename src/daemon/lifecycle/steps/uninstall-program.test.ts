import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PipelineContext, PlatformStrategy } from '../types.js'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
import { UninstallProgramStep } from './uninstall-program.js'

const mockedExeca = vi.mocked(execa)

function makeCtx(uninstallSteps: string[] = ['npm uninstall -g openclaw']): PipelineContext {
  return {
    platform: {
      platform: 'darwin',
      checkPackageManager: vi.fn(),
      installPackageManager: vi.fn(),
      getInstallCommand: vi.fn(),
      getUninstallSteps: vi.fn().mockReturnValue(uninstallSteps),
      getPythonCommand: vi.fn(),
    } as unknown as PlatformStrategy,
    dataDir: '/tmp/easyclaw',
    instanceDir: '/tmp/easyclaw/instances/default',
    config: {},
    stepData: new Map(),
    signal: AbortSignal.timeout(5000),
    emit: vi.fn(),
  }
}

describe('UninstallProgramStep', () => {
  const step = new UninstallProgramStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('uninstall-program')
    expect(step.name).toBe('Uninstall OpenClaw')
    expect(step.failurePolicy).toBe('abort')
  })

  it('returns success when all commands succeed', async () => {
    const ctx = makeCtx(['npm uninstall -g openclaw', 'rm -rf /usr/local/bin/openclaw'])
    mockedExeca.mockResolvedValue({} as never)

    const result = await step.run(ctx)

    expect(mockedExeca).toHaveBeenCalledTimes(2)
    expect(mockedExeca).toHaveBeenCalledWith('npm', ['uninstall', '-g', 'openclaw'])
    expect(mockedExeca).toHaveBeenCalledWith('rm', ['-rf', '/usr/local/bin/openclaw'])
    expect(result.status).toBe('success')
  })

  it('returns success when at least one command succeeds', async () => {
    const ctx = makeCtx(['cmd-fail', 'cmd-ok'])
    mockedExeca
      .mockRejectedValueOnce(new Error('command not found'))
      .mockResolvedValueOnce({} as never)

    const result = await step.run(ctx)

    expect(result.status).toBe('success')
  })

  it('returns failed when all commands fail', async () => {
    const ctx = makeCtx(['cmd1', 'cmd2'])
    mockedExeca
      .mockRejectedValueOnce(new Error('fail1'))
      .mockRejectedValueOnce(new Error('fail2'))

    const result = await step.run(ctx)

    expect(result.status).toBe('failed')
    expect(result.message).toContain('fail1')
    expect(result.message).toContain('fail2')
  })

  it('handles non-Error thrown values', async () => {
    const ctx = makeCtx(['cmd1'])
    mockedExeca.mockRejectedValueOnce('string error')

    const result = await step.run(ctx)

    expect(result.status).toBe('failed')
    expect(result.message).toContain('string error')
  })
})
