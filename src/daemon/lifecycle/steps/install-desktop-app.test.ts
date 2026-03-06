import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PipelineContext, PlatformStrategy } from '../types.js'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
import { InstallDesktopAppStep } from './install-desktop-app.js'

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
      getDesktopAppInstallCmd: vi.fn().mockReturnValue('brew install --cask openclaw'),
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

describe('InstallDesktopAppStep', () => {
  const step = new InstallDesktopAppStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('install-desktop-app')
    expect(step.name).toBe('Install Desktop App')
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

  it('runs the desktop app install command and returns success', async () => {
    const ctx = makeMockCtx()
    mockedExeca.mockResolvedValueOnce({ stdout: 'installed' } as never)

    const result = await step.run(ctx)

    expect(mockedExeca).toHaveBeenCalledWith('brew', ['install', '--cask', 'openclaw'])
    expect(result.status).toBe('success')
    expect(result.message).toContain('installed')
  })

  it('returns failed when install command throws', async () => {
    const ctx = makeMockCtx()
    mockedExeca.mockRejectedValueOnce(new Error('Cask not found'))

    const result = await step.run(ctx)

    expect(result.status).toBe('failed')
    expect(result.message).toContain('Cask not found')
  })
})
