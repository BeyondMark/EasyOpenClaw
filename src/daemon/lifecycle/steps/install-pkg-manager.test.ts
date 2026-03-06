import { describe, it, expect, vi, beforeEach } from 'vitest'
import { InstallPkgManagerStep } from './install-pkg-manager.js'
import type { PipelineContext, PlatformStrategy } from '../types.js'

function makeMockCtx(overrides?: Partial<PlatformStrategy>): PipelineContext {
  return {
    platform: {
      platform: 'darwin',
      checkPackageManager: vi.fn().mockResolvedValue(false),
      installPackageManager: vi.fn().mockResolvedValue(undefined),
      getInstallCommand: vi.fn(),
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

describe('InstallPkgManagerStep', () => {
  const step = new InstallPkgManagerStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('install-pkg-manager')
    expect(step.name).toBe('Install Package Manager')
    expect(step.failurePolicy).toBe('skip')
  })

  it('skips when package manager is already installed', async () => {
    const ctx = makeMockCtx({ checkPackageManager: vi.fn().mockResolvedValue(true) })
    const result = await step.run(ctx)
    expect(result.status).toBe('skipped')
    expect(result.message).toContain('already installed')
    expect(ctx.platform.installPackageManager).not.toHaveBeenCalled()
  })

  it('installs when package manager is not available', async () => {
    const ctx = makeMockCtx({
      checkPackageManager: vi.fn().mockResolvedValue(false),
      installPackageManager: vi.fn().mockResolvedValue(undefined),
    })
    const result = await step.run(ctx)
    expect(result.status).toBe('success')
    expect(ctx.platform.installPackageManager).toHaveBeenCalledOnce()
  })

  it('returns failed when installation throws', async () => {
    const ctx = makeMockCtx({
      checkPackageManager: vi.fn().mockResolvedValue(false),
      installPackageManager: vi.fn().mockRejectedValue(new Error('brew not available')),
    })
    const result = await step.run(ctx)
    expect(result.status).toBe('failed')
    expect(result.message).toContain('brew not available')
  })
})
