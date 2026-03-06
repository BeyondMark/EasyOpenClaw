import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CheckPkgManagerStep } from './check-pkg-manager.js'
import type { PipelineContext, PlatformStrategy } from '../types.js'

function makeMockCtx(overrides?: Partial<PlatformStrategy>): PipelineContext {
  return {
    platform: {
      platform: 'darwin',
      checkPackageManager: vi.fn().mockResolvedValue(true),
      installPackageManager: vi.fn(),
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

describe('CheckPkgManagerStep', () => {
  const step = new CheckPkgManagerStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('check-pkg-manager')
    expect(step.name).toBe('Check Package Manager')
    expect(step.failurePolicy).toBe('skip')
  })

  it('returns success when package manager is available', async () => {
    const ctx = makeMockCtx({ checkPackageManager: vi.fn().mockResolvedValue(true) })
    const result = await step.run(ctx)
    expect(result.status).toBe('success')
    expect(result.message).toContain('available')
  })

  it('returns skipped when package manager is not found', async () => {
    const ctx = makeMockCtx({ checkPackageManager: vi.fn().mockResolvedValue(false) })
    const result = await step.run(ctx)
    expect(result.status).toBe('skipped')
    expect(result.message).toContain('not found')
  })
})
