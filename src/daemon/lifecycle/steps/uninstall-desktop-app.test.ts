import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PipelineContext, PlatformStrategy, UninstallScope } from '../types.js'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
import { UninstallDesktopAppStep } from './uninstall-desktop-app.js'

const mockedExeca = vi.mocked(execa)

function makeCtx(
  opts: { platform?: NodeJS.Platform; scope?: Partial<UninstallScope>; hasDesktopCmd?: boolean } = {},
): PipelineContext {
  const { platform = 'darwin', scope, hasDesktopCmd = true } = opts
  const ctx: PipelineContext = {
    platform: {
      platform,
      checkPackageManager: vi.fn(),
      installPackageManager: vi.fn(),
      getInstallCommand: vi.fn(),
      getUninstallSteps: vi.fn(),
      getPythonCommand: vi.fn(),
      ...(hasDesktopCmd
        ? { getDesktopAppInstallCmd: vi.fn().mockReturnValue('brew uninstall openclaw') }
        : {}),
    } as unknown as PlatformStrategy,
    dataDir: '/tmp/easyclaw',
    instanceDir: '/tmp/easyclaw/instances/default',
    config: {},
    stepData: new Map(),
    signal: AbortSignal.timeout(5000),
    emit: vi.fn(),
  }
  if (scope) {
    ctx.stepData.set('uninstall-scope', {
      removeConfig: false,
      removeData: false,
      removeDesktopApp: false,
      ...scope,
    } satisfies UninstallScope)
  }
  return ctx
}

describe('UninstallDesktopAppStep', () => {
  const step = new UninstallDesktopAppStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('uninstall-desktop-app')
    expect(step.name).toBe('Uninstall Desktop App')
    expect(step.failurePolicy).toBe('skip')
  })

  it('skips when no uninstall scope is set', async () => {
    const ctx = makeCtx()

    const result = await step.run(ctx)

    expect(result.status).toBe('skipped')
  })

  it('skips when removeDesktopApp is false', async () => {
    const ctx = makeCtx({ scope: { removeDesktopApp: false } })

    const result = await step.run(ctx)

    expect(result.status).toBe('skipped')
  })

  it('skips when platform has no desktop app command', async () => {
    const ctx = makeCtx({ scope: { removeDesktopApp: true }, hasDesktopCmd: false })

    const result = await step.run(ctx)

    expect(result.status).toBe('skipped')
  })

  it('runs uninstall command and returns success', async () => {
    const ctx = makeCtx({ scope: { removeDesktopApp: true } })
    mockedExeca.mockResolvedValueOnce({} as never)

    const result = await step.run(ctx)

    expect(mockedExeca).toHaveBeenCalledWith('brew', ['uninstall', 'openclaw'])
    expect(result.status).toBe('success')
  })

  it('returns failed when command throws', async () => {
    const ctx = makeCtx({ scope: { removeDesktopApp: true } })
    mockedExeca.mockRejectedValueOnce(new Error('not installed'))

    const result = await step.run(ctx)

    expect(result.status).toBe('failed')
    expect(result.message).toContain('not installed')
  })
})
