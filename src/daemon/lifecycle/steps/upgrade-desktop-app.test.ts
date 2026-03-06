import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PipelineContext, PlatformStrategy } from '../types.js'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
import { UpgradeDesktopAppStep } from './upgrade-desktop-app.js'

const mockedExeca = vi.mocked(execa)

function makeMockCtx(overrides?: Partial<PlatformStrategy>): PipelineContext {
  return {
    platform: {
      platform: 'darwin',
      checkPackageManager: vi.fn(),
      installPackageManager: vi.fn(),
      getInstallCommand: vi.fn(),
      getUninstallSteps: vi.fn(),
      getPythonCommand: vi.fn(),
      getDesktopAppInstallCmd: vi.fn().mockReturnValue('brew upgrade --cask openclaw'),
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

describe('UpgradeDesktopAppStep', () => {
  const step = new UpgradeDesktopAppStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('upgrade-desktop-app')
    expect(step.name).toBe('Upgrade Desktop App')
    expect(step.failurePolicy).toBe('skip')
  })

  it('skips when platform has no desktop app install command', async () => {
    const ctx = makeMockCtx({
      getDesktopAppInstallCmd: undefined,
    })

    const result = await step.run(ctx)

    expect(result.status).toBe('skipped')
    expect(result.message).toContain('not available')
  })

  it('skips when getDesktopAppInstallCmd returns undefined', async () => {
    const ctx = makeMockCtx({
      getDesktopAppInstallCmd: vi.fn().mockReturnValue(undefined),
    })

    const result = await step.run(ctx)

    expect(result.status).toBe('skipped')
    expect(result.message).toContain('not available')
  })

  it('runs the upgrade command and returns success', async () => {
    const ctx = makeMockCtx()
    mockedExeca.mockResolvedValueOnce({ stdout: 'upgraded' } as never)

    const result = await step.run(ctx)

    expect(mockedExeca).toHaveBeenCalledWith('brew', ['upgrade', '--cask', 'openclaw'])
    expect(result.status).toBe('success')
    expect(result.message).toContain('upgraded')
  })

  it('returns failed when upgrade command throws', async () => {
    const ctx = makeMockCtx()
    mockedExeca.mockRejectedValueOnce(new Error('Cask not installed'))

    const result = await step.run(ctx)

    expect(result.status).toBe('failed')
    expect(result.message).toContain('Cask not installed')
  })
})
