import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PipelineRunner } from './pipeline-runner.js'
import {
  createInstallPipeline,
  createStopPipeline,
  createUninstallPipeline,
  type PipelineDeps,
} from './pipelines.js'
import type { PipelineContext } from './types.js'
import { DarwinStrategy } from './platform/darwin.js'

vi.mock('execa')
vi.mock('node:fs/promises')
vi.mock('node:net')

function makeCtx(overrides?: Partial<PipelineContext>): PipelineContext {
  return {
    platform: new DarwinStrategy(),
    dataDir: '/tmp/test-easyclaw',
    instanceDir: '/tmp/test-easyclaw/instances/default',
    config: {},
    stepData: new Map(),
    signal: AbortSignal.timeout(30_000),
    emit: vi.fn(),
    ...overrides,
  }
}

function makeStopDeps(running = true) {
  return {
    stopDeps: { isRunning: () => running, stop: vi.fn().mockResolvedValue(undefined) },
    gracefulStopDeps: { kill: vi.fn().mockResolvedValue(undefined), getPid: () => (running ? 12345 : undefined) },
    checkRunningDeps: { isRunning: () => running, getPid: () => (running ? 12345 : undefined) },
    checkNotRunningDeps: { isRunning: () => running },
    verifyStoppedDeps: { isRunning: () => false },
    spawnDeps: {
      spawnGateway: vi.fn().mockResolvedValue({ pid: 99999, kill: vi.fn() }),
      onSpawned: vi.fn(),
    },
    validateConfigDeps: {
      readConfig: () => ({ llm: { apiKeyRef: 'test-key' } }),
    },
  } satisfies PipelineDeps
}

// ---------- Install Pipeline ----------

describe('Install Pipeline Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('completes full install on macOS with all deps present', async () => {
    const { execa } = await import('execa')
    const mockExeca = vi.mocked(execa)

    // Each execa call in order:
    // 1. CheckNodeStep: node --version
    // 2. CheckPkgManagerStep: which brew (via DarwinStrategy.checkPackageManager)
    // 3. InstallPkgManagerStep: which brew (re-checks, already installed -> skip)
    // 4. CheckPythonStep: python3 --version
    // 5. RunInstallScriptStep: curl -fsSL ...
    // 6. InstallDesktopAppStep: brew install openclaw
    // 7. VerifyInstallStep: openclaw --version
    mockExeca.mockImplementation((async (cmd: string, args?: string[]) => {
      if (cmd === 'node' && args?.[0] === '--version') {
        return { stdout: 'v22.5.0', stderr: '', exitCode: 0 }
      }
      if (cmd === 'which' && args?.[0] === 'brew') {
        return { stdout: '/opt/homebrew/bin/brew', stderr: '', exitCode: 0 }
      }
      if (cmd === 'python3' && args?.[0] === '--version') {
        return { stdout: 'Python 3.12.0', stderr: '', exitCode: 0 }
      }
      if (cmd === 'curl') {
        return { stdout: '', stderr: '', exitCode: 0 }
      }
      if (cmd === 'brew') {
        return { stdout: '', stderr: '', exitCode: 0 }
      }
      if (cmd === 'openclaw' && args?.[0] === '--version') {
        return { stdout: '1.0.0', stderr: '', exitCode: 0 }
      }
      return { stdout: '', stderr: '', exitCode: 0 }
    }) as any)

    // Mock fs for InitWorkspaceStep
    const fsp = await import('node:fs/promises')
    vi.mocked(fsp.access).mockRejectedValue(new Error('ENOENT'))
    vi.mocked(fsp.mkdir).mockResolvedValue(undefined)

    const runner = new PipelineRunner()
    const steps = createInstallPipeline()
    const ctx = makeCtx()

    const result = await runner.run(steps, ctx, 'install')

    expect(result.status).toBe('completed')
    expect(result.completedSteps).toContain('check-node')
    expect(result.completedSteps).toContain('verify-install')
    expect(result.completedSteps).toContain('init-workspace')
    expect(ctx.emit).toHaveBeenCalled()
  })

  it('fails install when Node.js version is too old', async () => {
    const { execa } = await import('execa')
    const mockExeca = vi.mocked(execa)

    mockExeca.mockImplementation((async (cmd: string, args?: string[]) => {
      if (cmd === 'node' && args?.[0] === '--version') {
        return { stdout: 'v18.0.0', stderr: '', exitCode: 0 }
      }
      return { stdout: '', stderr: '', exitCode: 0 }
    }) as any)

    const runner = new PipelineRunner()
    const steps = createInstallPipeline()
    const ctx = makeCtx()

    const result = await runner.run(steps, ctx, 'install')

    expect(result.status).toBe('failed')
    expect(result.failedStep?.id).toBe('check-node')
    expect(result.failedStep?.error).toContain('too old')
  })

  it('fails install when Node.js is not installed', async () => {
    const { execa } = await import('execa')
    const mockExeca = vi.mocked(execa)

    mockExeca.mockImplementation((async () => {
      throw new Error('command not found: node')
    }) as any)

    const runner = new PipelineRunner()
    const steps = createInstallPipeline()
    const ctx = makeCtx()

    const result = await runner.run(steps, ctx, 'install')

    expect(result.status).toBe('failed')
    expect(result.failedStep?.id).toBe('check-node')
    expect(result.failedStep?.error).toContain('not installed')
  })

  it('skips python check failure and continues', async () => {
    const { execa } = await import('execa')
    const mockExeca = vi.mocked(execa)

    mockExeca.mockImplementation((async (cmd: string, args?: string[]) => {
      if (cmd === 'node' && args?.[0] === '--version') {
        return { stdout: 'v22.5.0', stderr: '', exitCode: 0 }
      }
      if (cmd === 'which' && args?.[0] === 'brew') {
        return { stdout: '/opt/homebrew/bin/brew', stderr: '', exitCode: 0 }
      }
      if (cmd === 'python3') {
        throw new Error('command not found: python3')
      }
      if (cmd === 'openclaw' && args?.[0] === '--version') {
        return { stdout: '1.0.0', stderr: '', exitCode: 0 }
      }
      return { stdout: '', stderr: '', exitCode: 0 }
    }) as any)

    const fsp = await import('node:fs/promises')
    vi.mocked(fsp.access).mockRejectedValue(new Error('ENOENT'))
    vi.mocked(fsp.mkdir).mockResolvedValue(undefined)

    const runner = new PipelineRunner()
    const steps = createInstallPipeline()
    const ctx = makeCtx()

    const result = await runner.run(steps, ctx, 'install')

    // Python check has failurePolicy 'skip', so pipeline should still succeed
    expect(result.status).toBe('completed')
    expect(result.completedSteps).toContain('check-node')
    expect(result.completedSteps).toContain('init-workspace')
  })

  it('fails install when openclaw verification fails', async () => {
    const { execa } = await import('execa')
    const mockExeca = vi.mocked(execa)

    mockExeca.mockImplementation((async (cmd: string, args?: string[]) => {
      if (cmd === 'node' && args?.[0] === '--version') {
        return { stdout: 'v22.5.0', stderr: '', exitCode: 0 }
      }
      if (cmd === 'which') {
        return { stdout: '/opt/homebrew/bin/brew', stderr: '', exitCode: 0 }
      }
      if (cmd === 'python3') {
        return { stdout: 'Python 3.12.0', stderr: '', exitCode: 0 }
      }
      if (cmd === 'openclaw') {
        throw new Error('command not found: openclaw')
      }
      return { stdout: '', stderr: '', exitCode: 0 }
    }) as any)

    const runner = new PipelineRunner()
    const steps = createInstallPipeline()
    const ctx = makeCtx()

    const result = await runner.run(steps, ctx, 'install')

    expect(result.status).toBe('failed')
    expect(result.failedStep?.id).toBe('verify-install')
  })

  it('is cancellable via AbortSignal', async () => {
    const controller = new AbortController()
    controller.abort()

    const runner = new PipelineRunner()
    const steps = createInstallPipeline()
    const ctx = makeCtx({ signal: controller.signal })

    const result = await runner.run(steps, ctx, 'install')

    expect(result.status).toBe('cancelled')
  })
})

// ---------- Stop Pipeline ----------

describe('Stop Pipeline Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('completes full stop when instance is running', async () => {
    const deps = makeStopDeps(true)
    // After graceful stop, verify-stopped should report not running
    const runner = new PipelineRunner()
    const steps = createStopPipeline(deps)
    const ctx = makeCtx()

    const result = await runner.run(steps, ctx, 'stop')

    expect(result.status).toBe('completed')
    expect(result.completedSteps).toContain('check-running')
    expect(result.completedSteps).toContain('graceful-stop')
    expect(result.completedSteps).toContain('verify-stopped')
    expect(deps.gracefulStopDeps.kill).toHaveBeenCalled()
  })

  it('fails stop when no instance is running', async () => {
    const deps = makeStopDeps(false)
    const runner = new PipelineRunner()
    const steps = createStopPipeline(deps)
    const ctx = makeCtx()

    const result = await runner.run(steps, ctx, 'stop')

    expect(result.status).toBe('failed')
    expect(result.failedStep?.id).toBe('check-running')
    expect(result.failedStep?.error).toContain('No running instance')
  })

  it('force-kill step is skipped when no PID', async () => {
    const deps = makeStopDeps(true)
    // Override getPid to return undefined for force-kill
    deps.gracefulStopDeps.getPid = () => undefined
    const runner = new PipelineRunner()
    const steps = createStopPipeline(deps)
    const ctx = makeCtx()

    const result = await runner.run(steps, ctx, 'stop')

    expect(result.status).toBe('completed')
    // force-kill should be skipped (no PID), not in completedSteps
    expect(result.completedSteps).not.toContain('force-kill')
  })
})

// ---------- Uninstall Pipeline ----------

describe('Uninstall Pipeline Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('completes full uninstall with all scope options', async () => {
    const { execa } = await import('execa')
    const mockExeca = vi.mocked(execa)

    // UninstallProgramStep: npm uninstall -g openclaw, brew uninstall openclaw
    // UninstallDesktopAppStep: brew uninstall openclaw
    // VerifyUninstallStep: openclaw --version should fail
    mockExeca.mockImplementation((async (cmd: string, args?: string[]) => {
      if (cmd === 'openclaw' && args?.[0] === '--version') {
        throw new Error('command not found: openclaw')
      }
      // All uninstall commands succeed
      return { stdout: '', stderr: '', exitCode: 0 }
    }) as any)

    const fsp = await import('node:fs/promises')
    vi.mocked(fsp.rm).mockResolvedValue(undefined)

    const deps = makeStopDeps(false) // Not running
    const runner = new PipelineRunner()
    const steps = createUninstallPipeline(deps)
    const ctx = makeCtx()

    // Set uninstall scope for full cleanup
    ctx.stepData.set('uninstall-scope', {
      removeConfig: true,
      removeData: true,
      removeDesktopApp: true,
    })

    const result = await runner.run(steps, ctx, 'uninstall')

    expect(result.status).toBe('completed')
    expect(result.completedSteps).toContain('uninstall-program')
    expect(ctx.emit).toHaveBeenCalled()
  })

  it('skips config/data removal when scope opts out', async () => {
    const { execa } = await import('execa')
    const mockExeca = vi.mocked(execa)

    mockExeca.mockImplementation((async (cmd: string, args?: string[]) => {
      if (cmd === 'openclaw' && args?.[0] === '--version') {
        throw new Error('command not found')
      }
      return { stdout: '', stderr: '', exitCode: 0 }
    }) as any)

    const deps = makeStopDeps(false)
    const runner = new PipelineRunner()
    const steps = createUninstallPipeline(deps)
    const ctx = makeCtx()

    // No scope set — clean-config/clean-data/uninstall-desktop-app should skip
    const result = await runner.run(steps, ctx, 'uninstall')

    expect(result.status).toBe('completed')
    // These steps skip when no scope is set (failurePolicy 'skip')
    expect(result.completedSteps).not.toContain('clean-config')
    expect(result.completedSteps).not.toContain('clean-data')
    expect(result.completedSteps).not.toContain('uninstall-desktop-app')
  })

  it('stops running instance before uninstall', async () => {
    const { execa } = await import('execa')
    const mockExeca = vi.mocked(execa)

    mockExeca.mockImplementation((async (cmd: string, args?: string[]) => {
      if (cmd === 'openclaw' && args?.[0] === '--version') {
        throw new Error('command not found')
      }
      return { stdout: '', stderr: '', exitCode: 0 }
    }) as any)

    const deps = makeStopDeps(true) // Running
    const runner = new PipelineRunner()
    const steps = createUninstallPipeline(deps)
    const ctx = makeCtx()

    const result = await runner.run(steps, ctx, 'uninstall')

    expect(result.status).toBe('completed')
    expect(result.completedSteps).toContain('stop-if-running')
    expect(deps.stopDeps.stop).toHaveBeenCalled()
  })

  it('fails uninstall when all uninstall commands fail', async () => {
    const { execa } = await import('execa')
    const mockExeca = vi.mocked(execa)

    mockExeca.mockImplementation((async () => {
      throw new Error('command failed')
    }) as any)

    const deps = makeStopDeps(false)
    const runner = new PipelineRunner()
    const steps = createUninstallPipeline(deps)
    const ctx = makeCtx()

    const result = await runner.run(steps, ctx, 'uninstall')

    expect(result.status).toBe('failed')
    expect(result.failedStep?.id).toBe('uninstall-program')
  })
})
