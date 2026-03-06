import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PipelineContext, PlatformStrategy } from '../types.js'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
import { RunInstallScriptStep } from './run-install-script.js'

const mockedExeca = vi.mocked(execa)

function makeMockCtx(overrides?: Partial<PlatformStrategy>): PipelineContext {
  return {
    platform: {
      platform: 'darwin',
      checkPackageManager: vi.fn(),
      installPackageManager: vi.fn(),
      getInstallCommand: vi.fn().mockReturnValue('pnpm add -g openclaw'),
      getUninstallSteps: vi.fn(),
      getPythonCommand: vi.fn(),
      ...overrides,
    } as unknown as PlatformStrategy,
    dataDir: '/tmp/easyclaw',
    instanceDir: '/tmp/easyclaw/instances/default',
    config: {},
    stepData: new Map(),
    signal: AbortSignal.timeout(5000),
    emit: vi.fn(),
  }
}

describe('RunInstallScriptStep', () => {
  const step = new RunInstallScriptStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('run-install-script')
    expect(step.name).toBe('Install OpenClaw')
    expect(step.failurePolicy).toBe('abort')
  })

  it('runs the platform install command and returns success', async () => {
    const ctx = makeMockCtx()
    mockedExeca.mockResolvedValueOnce({ stdout: 'added openclaw@1.0.0' } as never)

    const result = await step.run(ctx)

    expect(mockedExeca).toHaveBeenCalledWith('pnpm', ['add', '-g', 'openclaw'])
    expect(result.status).toBe('success')
    expect(result.message).toContain('installed')
  })

  it('returns failed when install command throws', async () => {
    const ctx = makeMockCtx()
    mockedExeca.mockRejectedValueOnce(new Error('EACCES: permission denied'))

    const result = await step.run(ctx)

    expect(result.status).toBe('failed')
    expect(result.message).toContain('EACCES: permission denied')
  })

  it('uses the install command from the platform strategy', async () => {
    const ctx = makeMockCtx({
      getInstallCommand: vi.fn().mockReturnValue('npm install -g openclaw'),
    })
    mockedExeca.mockResolvedValueOnce({ stdout: '' } as never)

    await step.run(ctx)

    expect(mockedExeca).toHaveBeenCalledWith('npm', ['install', '-g', 'openclaw'])
  })
})
