import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CheckPythonStep } from './check-python.js'
import type { PipelineContext, PlatformStrategy } from '../types.js'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'

const mockedExeca = vi.mocked(execa)

function makeMockCtx(overrides?: Partial<PlatformStrategy>): PipelineContext {
  return {
    platform: {
      platform: 'darwin',
      checkPackageManager: vi.fn(),
      installPackageManager: vi.fn(),
      getInstallCommand: vi.fn(),
      getUninstallSteps: vi.fn(),
      getPythonCommand: vi.fn().mockReturnValue('python3'),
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

describe('CheckPythonStep', () => {
  const step = new CheckPythonStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('check-python')
    expect(step.name).toBe('Check Python')
    expect(step.failurePolicy).toBe('skip')
  })

  it('returns success when Python is available', async () => {
    const ctx = makeMockCtx()
    mockedExeca.mockResolvedValueOnce({ stdout: 'Python 3.11.5' } as never)
    const result = await step.run(ctx)
    expect(result.status).toBe('success')
    expect(result.message).toBe('Python 3.11.5')
    expect(result.data).toEqual({ pythonVersion: 'Python 3.11.5' })
    expect(mockedExeca).toHaveBeenCalledWith('python3', ['--version'])
  })

  it('returns skipped when Python is not found', async () => {
    const ctx = makeMockCtx()
    mockedExeca.mockRejectedValueOnce(new Error('ENOENT'))
    const result = await step.run(ctx)
    expect(result.status).toBe('skipped')
    expect(result.message).toContain('optional')
  })

  it('uses the platform python command', async () => {
    const ctx = makeMockCtx({ getPythonCommand: vi.fn().mockReturnValue('python') })
    mockedExeca.mockResolvedValueOnce({ stdout: 'Python 3.10.0' } as never)
    await step.run(ctx)
    expect(mockedExeca).toHaveBeenCalledWith('python', ['--version'])
  })
})
