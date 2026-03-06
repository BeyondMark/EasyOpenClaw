import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PipelineContext, PlatformStrategy } from '../types.js'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
import { RunUpgradeStep } from './run-upgrade.js'

const mockedExeca = vi.mocked(execa)

function makeCtx(): PipelineContext {
  return {
    platform: {
      platform: 'darwin',
      checkPackageManager: vi.fn(),
      installPackageManager: vi.fn(),
      getInstallCommand: vi.fn().mockReturnValue('npm install -g openclaw'),
      getUninstallSteps: vi.fn(),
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

describe('RunUpgradeStep', () => {
  const step = new RunUpgradeStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('run-upgrade')
    expect(step.name).toBe('Upgrade OpenClaw')
    expect(step.failurePolicy).toBe('retry')
    expect(step.maxRetries).toBe(2)
  })

  it('runs install command and returns success', async () => {
    mockedExeca.mockResolvedValueOnce({ stdout: 'done' } as never)
    const ctx = makeCtx()

    const result = await step.run(ctx)

    expect(ctx.platform.getInstallCommand).toHaveBeenCalled()
    expect(mockedExeca).toHaveBeenCalledWith('bash', ['-c', 'npm install -g openclaw'], { timeout: 120_000 })
    expect(result.status).toBe('success')
    expect(result.message).toContain('upgraded successfully')
  })

  it('returns failed when upgrade command throws', async () => {
    mockedExeca.mockRejectedValueOnce(new Error('npm ERR! network'))
    const ctx = makeCtx()

    const result = await step.run(ctx)

    expect(result.status).toBe('failed')
    expect(result.message).toContain('Upgrade failed')
    expect(result.message).toContain('npm ERR! network')
  })
})
