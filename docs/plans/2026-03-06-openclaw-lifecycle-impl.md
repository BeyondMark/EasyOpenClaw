# OpenClaw Lifecycle Management Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Rewrite OpenClaw's install/uninstall/start/stop/upgrade capabilities with a unified Step Pipeline + Platform Strategy architecture.

**Architecture:** Each lifecycle operation (install, uninstall, start, stop, upgrade) is a pipeline of reusable Steps. Platform differences (macOS/Linux/Windows) are handled by PlatformStrategy implementations injected into the pipeline context. A PipelineRunner executes steps sequentially with abort/skip/retry policies and rollback support.

**Tech Stack:** TypeScript (strict mode), Vitest, execa, Node.js built-in modules (node:fs, node:path, node:os, node:net)

**Design Doc:** `docs/plans/2026-03-06-openclaw-lifecycle-design.md`

---

## Task 1: Core Types & Interfaces

**Files:**
- Create: `src/daemon/lifecycle/types.ts`
- Modify: `src/shared/ipc-protocol.ts`
- Modify: `src/shared/types.ts`
- Test: `src/daemon/lifecycle/types.test.ts`

### Step 1: Write type definitions

Create `src/daemon/lifecycle/types.ts`:

```typescript
import type { IpcEvent } from '../../shared/ipc-protocol.js'

// --- Step abstraction ---

export type FailurePolicy = 'abort' | 'skip' | 'retry'

export interface StepResult {
  status: 'success' | 'skipped' | 'failed'
  message?: string
  data?: Record<string, unknown>
}

export interface PipelineContext {
  platform: PlatformStrategy
  dataDir: string           // ~/.easyclaw
  instanceDir: string       // ~/.easyclaw/instances/default
  config: Record<string, unknown>
  stepData: Map<string, unknown>
  signal: AbortSignal
  emit(event: IpcEvent): void
}

export interface Step {
  readonly id: string
  readonly name: string
  readonly platform?: NodeJS.Platform
  readonly failurePolicy: FailurePolicy
  readonly maxRetries?: number
  run(ctx: PipelineContext): Promise<StepResult>
  rollback?(ctx: PipelineContext): Promise<void>
}

// --- Pipeline ---

export type PipelineStatus = 'completed' | 'failed' | 'cancelled'

export interface PipelineResult {
  status: PipelineStatus
  completedSteps: string[]
  failedStep?: { id: string; error: string }
}

export interface ResumeState {
  operation: string
  completedSteps: string[]
  lastFailedStep: string
  savedAt: number
}

// --- Platform Strategy ---

export interface PlatformStrategy {
  readonly platform: NodeJS.Platform
  checkPackageManager(): Promise<boolean>
  installPackageManager(): Promise<void>
  getInstallCommand(): string
  getUninstallSteps(): string[]
  getPythonCommand(): string
  getDesktopAppInstallCmd?(): string
}

// --- Lifecycle types ---

export type LifecycleOperation = 'install' | 'uninstall' | 'start' | 'stop' | 'upgrade'

export interface UninstallScope {
  removeConfig: boolean
  removeData: boolean
  removeDesktopApp: boolean
}

export interface DependencyStatus {
  installed: boolean
  version?: string
  sufficient?: boolean   // only for node
  name?: string          // only for packageManager
}

export interface LifecycleStatusResponse {
  installed: boolean
  version?: string
  latestVersion?: string
  running: boolean
  pid?: number
  port?: number
  platform: NodeJS.Platform
  dependencies: {
    node: DependencyStatus & { sufficient: boolean }
    packageManager: DependencyStatus & { name: string }
    python: DependencyStatus
    desktopApp?: DependencyStatus
  }
}
```

### Step 2: Add lifecycle IPC types to shared protocol

Modify `src/shared/ipc-protocol.ts` — add to the `IpcRequest` union:

```typescript
// Add these to the IpcRequest union type:
| { type: 'lifecycle:status' }
| { type: 'lifecycle:install' }
| { type: 'lifecycle:uninstall'; scope: UninstallScope }
| { type: 'lifecycle:start' }
| { type: 'lifecycle:stop' }
| { type: 'lifecycle:restart' }
| { type: 'lifecycle:upgrade' }
| { type: 'lifecycle:check-update' }
```

Import `UninstallScope` from `./types.js` or define inline. Also add to `IpcEvent`:

```typescript
| { event: 'lifecycle:progress'; operation: LifecycleOperation; stepId: string; stepName: string; stepIndex: number; totalSteps: number; status: 'running' | 'success' | 'skipped' | 'failed'; message?: string }
```

### Step 3: Write a compile-check test

Create `src/daemon/lifecycle/types.test.ts`:

```typescript
import { describe, it, expect } from 'vitest'
import type { Step, PipelineContext, StepResult, PlatformStrategy, LifecycleStatusResponse } from './types.js'

describe('lifecycle types', () => {
  it('Step interface is structurally valid', () => {
    const step: Step = {
      id: 'test',
      name: 'Test Step',
      failurePolicy: 'abort',
      run: async () => ({ status: 'success' }),
    }
    expect(step.id).toBe('test')
    expect(step.failurePolicy).toBe('abort')
  })

  it('StepResult accepts all valid statuses', () => {
    const results: StepResult[] = [
      { status: 'success' },
      { status: 'skipped', message: 'not needed' },
      { status: 'failed', message: 'error', data: { code: 1 } },
    ]
    expect(results).toHaveLength(3)
  })

  it('LifecycleStatusResponse shape is correct', () => {
    const response: LifecycleStatusResponse = {
      installed: true,
      version: '2026.2.6',
      running: false,
      platform: 'darwin',
      dependencies: {
        node: { installed: true, version: '22.5.0', sufficient: true },
        packageManager: { installed: true, name: 'brew' },
        python: { installed: true, version: '3.12.0' },
        desktopApp: { installed: false },
      },
    }
    expect(response.installed).toBe(true)
  })
})
```

### Step 4: Run tests

Run: `pnpm vitest run src/daemon/lifecycle/types.test.ts`
Expected: PASS

### Step 5: Commit

```bash
git add src/daemon/lifecycle/types.ts src/daemon/lifecycle/types.test.ts src/shared/ipc-protocol.ts
git commit -m "feat(lifecycle): add core types and IPC protocol for lifecycle management"
```

---

## Task 2: PipelineRunner

**Files:**
- Create: `src/daemon/lifecycle/pipeline-runner.ts`
- Test: `src/daemon/lifecycle/pipeline-runner.test.ts`

### Step 1: Write failing tests

Create `src/daemon/lifecycle/pipeline-runner.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PipelineRunner } from './pipeline-runner.js'
import type { Step, PipelineContext, PipelineResult } from './types.js'

function createMockContext(overrides?: Partial<PipelineContext>): PipelineContext {
  return {
    platform: {
      platform: 'darwin',
      checkPackageManager: vi.fn(),
      installPackageManager: vi.fn(),
      getInstallCommand: vi.fn(),
      getUninstallSteps: vi.fn(),
      getPythonCommand: vi.fn(),
    },
    dataDir: '/tmp/easyclaw',
    instanceDir: '/tmp/easyclaw/instances/default',
    config: {},
    stepData: new Map(),
    signal: AbortSignal.timeout(30_000),
    emit: vi.fn(),
    ...overrides,
  }
}

function createStep(overrides: Partial<Step> & { id: string }): Step {
  return {
    name: overrides.id,
    failurePolicy: 'abort',
    run: vi.fn(async () => ({ status: 'success' as const })),
    ...overrides,
  }
}

describe('PipelineRunner', () => {
  let runner: PipelineRunner

  beforeEach(() => {
    runner = new PipelineRunner()
  })

  it('executes all steps in order and returns completed', async () => {
    const step1 = createStep({ id: 'step1' })
    const step2 = createStep({ id: 'step2' })
    const ctx = createMockContext()

    const result = await runner.run([step1, step2], ctx, 'install')
    expect(result.status).toBe('completed')
    expect(result.completedSteps).toEqual(['step1', 'step2'])
  })

  it('emits progress events for each step', async () => {
    const step1 = createStep({ id: 'step1', name: 'Step One' })
    const ctx = createMockContext()

    await runner.run([step1], ctx, 'install')
    // 'running' + 'success' = 2 emits per step
    expect(ctx.emit).toHaveBeenCalledTimes(2)
  })

  it('filters steps by platform', async () => {
    const darwinStep = createStep({ id: 'darwin-only', platform: 'darwin' })
    const linuxStep = createStep({ id: 'linux-only', platform: 'linux' })
    const ctx = createMockContext() // platform is 'darwin'

    const result = await runner.run([darwinStep, linuxStep], ctx, 'install')
    expect(result.completedSteps).toEqual(['darwin-only'])
    expect(linuxStep.run).not.toHaveBeenCalled()
  })

  it('aborts and runs rollback on failure with abort policy', async () => {
    const step1 = createStep({
      id: 'step1',
      rollback: vi.fn(async () => {}),
    })
    const step2 = createStep({
      id: 'step2',
      failurePolicy: 'abort',
      run: vi.fn(async () => ({ status: 'failed' as const, message: 'boom' })),
    })
    const step3 = createStep({ id: 'step3' })
    const ctx = createMockContext()

    const result = await runner.run([step1, step2, step3], ctx, 'install')
    expect(result.status).toBe('failed')
    expect(result.failedStep).toEqual({ id: 'step2', error: 'boom' })
    expect(step1.rollback).toHaveBeenCalled()
    expect(step3.run).not.toHaveBeenCalled()
  })

  it('skips failed step with skip policy', async () => {
    const step1 = createStep({
      id: 'step1',
      failurePolicy: 'skip',
      run: vi.fn(async () => ({ status: 'failed' as const, message: 'optional' })),
    })
    const step2 = createStep({ id: 'step2' })
    const ctx = createMockContext()

    const result = await runner.run([step1, step2], ctx, 'install')
    expect(result.status).toBe('completed')
    expect(result.completedSteps).toEqual(['step2'])
  })

  it('retries failed step with retry policy', async () => {
    let attempt = 0
    const step1 = createStep({
      id: 'step1',
      failurePolicy: 'retry',
      maxRetries: 3,
      run: vi.fn(async () => {
        attempt++
        if (attempt < 3) return { status: 'failed' as const, message: 'retry me' }
        return { status: 'success' as const }
      }),
    })
    const ctx = createMockContext()

    const result = await runner.run([step1], ctx, 'install')
    expect(result.status).toBe('completed')
    expect(attempt).toBe(3)
  })

  it('aborts after exhausting retries', async () => {
    const step1 = createStep({
      id: 'step1',
      failurePolicy: 'retry',
      maxRetries: 2,
      run: vi.fn(async () => ({ status: 'failed' as const, message: 'always fails' })),
    })
    const ctx = createMockContext()

    const result = await runner.run([step1], ctx, 'install')
    expect(result.status).toBe('failed')
    expect(step1.run).toHaveBeenCalledTimes(3) // 1 initial + 2 retries
  })

  it('resumes from a specific step', async () => {
    const step1 = createStep({ id: 'step1' })
    const step2 = createStep({ id: 'step2' })
    const step3 = createStep({ id: 'step3' })
    const ctx = createMockContext()

    const result = await runner.run([step1, step2, step3], ctx, 'install', 'step2')
    expect(step1.run).not.toHaveBeenCalled()
    expect(result.completedSteps).toEqual(['step2', 'step3'])
  })

  it('cancels on abort signal', async () => {
    const controller = new AbortController()
    const step1 = createStep({
      id: 'step1',
      run: vi.fn(async () => {
        controller.abort()
        return { status: 'success' as const }
      }),
    })
    const step2 = createStep({ id: 'step2' })
    const ctx = createMockContext({ signal: controller.signal })

    const result = await runner.run([step1, step2], ctx, 'install')
    expect(result.status).toBe('cancelled')
    expect(step2.run).not.toHaveBeenCalled()
  })
})
```

### Step 2: Run tests to verify they fail

Run: `pnpm vitest run src/daemon/lifecycle/pipeline-runner.test.ts`
Expected: FAIL — module not found

### Step 3: Implement PipelineRunner

Create `src/daemon/lifecycle/pipeline-runner.ts`:

```typescript
import type { Step, PipelineContext, PipelineResult, LifecycleOperation } from './types.js'
import type { IpcEvent } from '../../shared/ipc-protocol.js'

export class PipelineRunner {
  async run(
    steps: Step[],
    ctx: PipelineContext,
    operation: LifecycleOperation,
    resumeFrom?: string,
  ): Promise<PipelineResult> {
    // Filter by platform
    const applicable = steps.filter(
      (s) => s.platform === undefined || s.platform === ctx.platform.platform,
    )

    // Find resume index
    let startIndex = 0
    if (resumeFrom) {
      const idx = applicable.findIndex((s) => s.id === resumeFrom)
      if (idx >= 0) startIndex = idx
    }

    const completed: Step[] = []
    const completedIds: string[] = []

    for (let i = startIndex; i < applicable.length; i++) {
      // Check cancellation
      if (ctx.signal.aborted) {
        return { status: 'cancelled', completedSteps: completedIds }
      }

      const step = applicable[i]

      // Emit running
      this.emitProgress(ctx, operation, step, i, applicable.length, 'running')

      const result = await this.executeStep(step, ctx)

      if (result.status === 'success') {
        completed.push(step)
        completedIds.push(step.id)
        if (result.data) {
          ctx.stepData.set(step.id, result.data)
        }
        this.emitProgress(ctx, operation, step, i, applicable.length, 'success', result.message)
      } else if (result.status === 'skipped') {
        this.emitProgress(ctx, operation, step, i, applicable.length, 'skipped', result.message)
      } else {
        // failed
        if (step.failurePolicy === 'skip') {
          this.emitProgress(ctx, operation, step, i, applicable.length, 'skipped', result.message)
          continue
        }

        if (step.failurePolicy === 'retry') {
          const maxRetries = step.maxRetries ?? 3
          let retryResult = result
          for (let r = 0; r < maxRetries; r++) {
            retryResult = await this.executeStep(step, ctx)
            if (retryResult.status === 'success') break
          }
          if (retryResult.status === 'success') {
            completed.push(step)
            completedIds.push(step.id)
            if (retryResult.data) ctx.stepData.set(step.id, retryResult.data)
            this.emitProgress(ctx, operation, step, i, applicable.length, 'success', retryResult.message)
            continue
          }
          // Retries exhausted — fall through to abort
        }

        // abort: rollback completed steps in reverse
        this.emitProgress(ctx, operation, step, i, applicable.length, 'failed', result.message)
        await this.rollback(completed, ctx)
        return {
          status: 'failed',
          completedSteps: completedIds,
          failedStep: { id: step.id, error: result.message ?? 'Unknown error' },
        }
      }
    }

    return { status: 'completed', completedSteps: completedIds }
  }

  private async executeStep(step: Step, ctx: PipelineContext): Promise<import('./types.js').StepResult> {
    try {
      return await step.run(ctx)
    } catch (err) {
      return {
        status: 'failed',
        message: err instanceof Error ? err.message : String(err),
      }
    }
  }

  private async rollback(completed: Step[], ctx: PipelineContext): Promise<void> {
    for (const step of [...completed].reverse()) {
      if (step.rollback) {
        try {
          await step.rollback(ctx)
        } catch {
          // Rollback errors are swallowed — best-effort
        }
      }
    }
  }

  private emitProgress(
    ctx: PipelineContext,
    operation: LifecycleOperation,
    step: Step,
    index: number,
    total: number,
    status: 'running' | 'success' | 'skipped' | 'failed',
    message?: string,
  ): void {
    ctx.emit({
      event: 'lifecycle:progress',
      operation,
      stepId: step.id,
      stepName: step.name,
      stepIndex: index,
      totalSteps: total,
      status,
      message,
    } as IpcEvent)
  }
}
```

### Step 4: Run tests

Run: `pnpm vitest run src/daemon/lifecycle/pipeline-runner.test.ts`
Expected: ALL PASS

### Step 5: Commit

```bash
git add src/daemon/lifecycle/pipeline-runner.ts src/daemon/lifecycle/pipeline-runner.test.ts
git commit -m "feat(lifecycle): implement PipelineRunner with abort/skip/retry/resume"
```

---

## Task 3: Platform Strategies

**Files:**
- Create: `src/daemon/lifecycle/platform/strategy.ts` (re-export interface)
- Create: `src/daemon/lifecycle/platform/darwin.ts`
- Create: `src/daemon/lifecycle/platform/linux.ts`
- Create: `src/daemon/lifecycle/platform/win32.ts`
- Create: `src/daemon/lifecycle/platform/index.ts`
- Test: `src/daemon/lifecycle/platform/darwin.test.ts`
- Test: `src/daemon/lifecycle/platform/linux.test.ts`
- Test: `src/daemon/lifecycle/platform/win32.test.ts`

### Step 1: Write DarwinStrategy tests

Create `src/daemon/lifecycle/platform/darwin.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DarwinStrategy } from './darwin.js'

// Mock execa
vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
const mockExeca = vi.mocked(execa)

describe('DarwinStrategy', () => {
  let strategy: DarwinStrategy

  beforeEach(() => {
    strategy = new DarwinStrategy()
    vi.clearAllMocks()
  })

  it('has platform darwin', () => {
    expect(strategy.platform).toBe('darwin')
  })

  it('checkPackageManager returns true when brew exists', async () => {
    mockExeca.mockResolvedValueOnce({ stdout: '/opt/homebrew/bin/brew' } as any)
    expect(await strategy.checkPackageManager()).toBe(true)
  })

  it('checkPackageManager returns false when brew missing', async () => {
    mockExeca.mockRejectedValueOnce(new Error('not found'))
    expect(await strategy.checkPackageManager()).toBe(false)
  })

  it('getInstallCommand returns official script', () => {
    expect(strategy.getInstallCommand()).toContain('openclaw.ai/install.sh')
  })

  it('getDesktopAppInstallCmd returns brew install', () => {
    expect(strategy.getDesktopAppInstallCmd()).toBe('brew install openclaw')
  })

  it('getPythonCommand returns python3', () => {
    expect(strategy.getPythonCommand()).toBe('python3')
  })

  it('getUninstallSteps includes npm and brew', () => {
    const steps = strategy.getUninstallSteps()
    expect(steps.some(s => s.includes('npm'))).toBe(true)
    expect(steps.some(s => s.includes('brew'))).toBe(true)
  })
})
```

### Step 2: Run test to verify failure

Run: `pnpm vitest run src/daemon/lifecycle/platform/darwin.test.ts`
Expected: FAIL

### Step 3: Implement all three strategies

Create `src/daemon/lifecycle/platform/darwin.ts`:

```typescript
import { execa } from 'execa'
import type { PlatformStrategy } from '../types.js'

export class DarwinStrategy implements PlatformStrategy {
  readonly platform = 'darwin' as const

  async checkPackageManager(): Promise<boolean> {
    try {
      await execa('which', ['brew'])
      return true
    } catch {
      return false
    }
  }

  async installPackageManager(): Promise<void> {
    await execa('bash', ['-c', '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"'], {
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    })
  }

  getInstallCommand(): string {
    return 'curl -fsSL https://openclaw.ai/install.sh | bash'
  }

  getUninstallSteps(): string[] {
    return [
      'npm uninstall -g openclaw',
      'brew uninstall openclaw',
    ]
  }

  getPythonCommand(): string {
    return 'python3'
  }

  getDesktopAppInstallCmd(): string {
    return 'brew install openclaw'
  }
}
```

Create `src/daemon/lifecycle/platform/linux.ts`:

```typescript
import { execa } from 'execa'
import type { PlatformStrategy } from '../types.js'

type LinuxPkgManager = 'apt' | 'dnf' | 'pacman'

export class LinuxStrategy implements PlatformStrategy {
  readonly platform = 'linux' as const
  private detectedPkgManager: LinuxPkgManager | null = null

  async checkPackageManager(): Promise<boolean> {
    for (const pm of ['apt', 'dnf', 'pacman'] as const) {
      try {
        await execa('which', [pm])
        this.detectedPkgManager = pm
        return true
      } catch { /* try next */ }
    }
    return false
  }

  async installPackageManager(): Promise<void> {
    // Linux systems always have a package manager pre-installed.
    // If none detected, throw an error.
    throw new Error('No supported package manager found (apt, dnf, pacman)')
  }

  getInstallCommand(): string {
    return 'curl -fsSL https://openclaw.ai/install.sh | bash'
  }

  getUninstallSteps(): string[] {
    return ['npm uninstall -g openclaw']
  }

  getPythonCommand(): string {
    return 'python3'
  }

  getPythonInstallHint(): string {
    switch (this.detectedPkgManager) {
      case 'apt': return 'sudo apt install python3'
      case 'dnf': return 'sudo dnf install python3'
      case 'pacman': return 'sudo pacman -S python'
      default: return 'Install Python 3.10+ from https://python.org'
    }
  }
}
```

Create `src/daemon/lifecycle/platform/win32.ts`:

```typescript
import { execa } from 'execa'
import type { PlatformStrategy } from '../types.js'

export class Win32Strategy implements PlatformStrategy {
  readonly platform = 'win32' as const
  private hasWinget = false

  async checkPackageManager(): Promise<boolean> {
    // Try winget first, then choco
    for (const pm of ['winget', 'choco']) {
      try {
        await execa('where', [pm])
        if (pm === 'winget') this.hasWinget = true
        return true
      } catch { /* try next */ }
    }
    return false
  }

  async installPackageManager(): Promise<void> {
    // Guide user to install winget (built into modern Windows) or choco
    throw new Error('No package manager found. Please install winget (via App Installer from Microsoft Store) or Chocolatey.')
  }

  getInstallCommand(): string {
    return 'curl -fsSL https://openclaw.ai/install.sh | bash'
  }

  getUninstallSteps(): string[] {
    return ['npm uninstall -g openclaw']
  }

  getPythonCommand(): string {
    return 'python'
  }
}
```

Create `src/daemon/lifecycle/platform/index.ts`:

```typescript
import type { PlatformStrategy } from '../types.js'
import { DarwinStrategy } from './darwin.js'
import { LinuxStrategy } from './linux.js'
import { Win32Strategy } from './win32.js'

export function createPlatformStrategy(platform?: NodeJS.Platform): PlatformStrategy {
  const p = platform ?? process.platform
  switch (p) {
    case 'darwin': return new DarwinStrategy()
    case 'linux':  return new LinuxStrategy()
    case 'win32':  return new Win32Strategy()
    default: throw new Error(`Unsupported platform: ${p}`)
  }
}

export { DarwinStrategy, LinuxStrategy, Win32Strategy }
```

### Step 4: Write remaining platform tests

Create `src/daemon/lifecycle/platform/linux.test.ts` and `win32.test.ts` following the same pattern as `darwin.test.ts` (check platform field, checkPackageManager true/false, getInstallCommand, getUninstallSteps, getPythonCommand).

### Step 5: Run all platform tests

Run: `pnpm vitest run src/daemon/lifecycle/platform/`
Expected: ALL PASS

### Step 6: Commit

```bash
git add src/daemon/lifecycle/platform/
git commit -m "feat(lifecycle): implement platform strategies for macOS, Linux, Windows"
```

---

## Task 4: Shared/Reusable Steps

Steps used across multiple pipelines: `CheckInstallStep`, `VerifyInstallStep`, `StopIfRunningStep`.

**Files:**
- Create: `src/daemon/lifecycle/steps/check-install.ts`
- Create: `src/daemon/lifecycle/steps/verify-install.ts`
- Create: `src/daemon/lifecycle/steps/stop-if-running.ts`
- Test: `src/daemon/lifecycle/steps/check-install.test.ts`
- Test: `src/daemon/lifecycle/steps/verify-install.test.ts`
- Test: `src/daemon/lifecycle/steps/stop-if-running.test.ts`

### Step 1: Write CheckInstallStep test

```typescript
// src/daemon/lifecycle/steps/check-install.test.ts
import { describe, it, expect, vi } from 'vitest'
import { CheckInstallStep } from './check-install.js'
import type { PipelineContext } from '../types.js'

vi.mock('execa', () => ({ execa: vi.fn() }))
import { execa } from 'execa'
const mockExeca = vi.mocked(execa)

describe('CheckInstallStep', () => {
  const step = new CheckInstallStep()
  const ctx = { /* mock context */ } as unknown as PipelineContext

  it('returns success when openclaw is installed', async () => {
    mockExeca.mockResolvedValueOnce({ stdout: '2026.2.6' } as any)
    const result = await step.run(ctx)
    expect(result.status).toBe('success')
    expect(result.data?.version).toBe('2026.2.6')
  })

  it('returns failed when openclaw is not found', async () => {
    mockExeca.mockRejectedValueOnce(new Error('ENOENT'))
    const result = await step.run(ctx)
    expect(result.status).toBe('failed')
  })
})
```

### Step 2: Implement CheckInstallStep

```typescript
// src/daemon/lifecycle/steps/check-install.ts
import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class CheckInstallStep implements Step {
  readonly id = 'check-install'
  readonly name = 'Check OpenClaw Installation'
  readonly failurePolicy = 'abort' as const

  async run(_ctx: PipelineContext): Promise<StepResult> {
    try {
      const { stdout } = await execa('openclaw', ['--version'])
      const version = stdout.trim()
      return { status: 'success', data: { version } }
    } catch {
      return { status: 'failed', message: 'OpenClaw is not installed' }
    }
  }
}
```

### Step 3: Implement VerifyInstallStep and StopIfRunningStep

`VerifyInstallStep` — same as CheckInstallStep but named differently for pipeline clarity (reuse or subclass).

`StopIfRunningStep` — needs a dependency to check/stop the gateway:

```typescript
// src/daemon/lifecycle/steps/stop-if-running.ts
import type { Step, PipelineContext, StepResult } from '../types.js'

export interface StopIfRunningDeps {
  isRunning(): boolean
  stop(): Promise<void>
}

export class StopIfRunningStep implements Step {
  readonly id = 'stop-if-running'
  readonly name = 'Stop Running Instance'
  readonly failurePolicy = 'abort' as const

  constructor(private readonly deps: StopIfRunningDeps) {}

  async run(_ctx: PipelineContext): Promise<StepResult> {
    if (!this.deps.isRunning()) {
      return { status: 'skipped', message: 'No running instance' }
    }
    try {
      await this.deps.stop()
      return { status: 'success', message: 'Instance stopped' }
    } catch (err) {
      return { status: 'failed', message: `Failed to stop: ${err instanceof Error ? err.message : String(err)}` }
    }
  }
}
```

### Step 4: Run tests

Run: `pnpm vitest run src/daemon/lifecycle/steps/`
Expected: ALL PASS

### Step 5: Commit

```bash
git add src/daemon/lifecycle/steps/check-install.ts src/daemon/lifecycle/steps/check-install.test.ts \
  src/daemon/lifecycle/steps/verify-install.ts src/daemon/lifecycle/steps/verify-install.test.ts \
  src/daemon/lifecycle/steps/stop-if-running.ts src/daemon/lifecycle/steps/stop-if-running.test.ts
git commit -m "feat(lifecycle): add shared reusable steps (check-install, verify-install, stop-if-running)"
```

---

## Task 5: Install Pipeline Steps

**Files:** Create all install-specific steps under `src/daemon/lifecycle/steps/`:
- `check-node.ts` + `check-node.test.ts`
- `check-pkg-manager.ts` + `check-pkg-manager.test.ts`
- `install-pkg-manager.ts` + `install-pkg-manager.test.ts`
- `check-python.ts` + `check-python.test.ts`
- `run-install-script.ts` + `run-install-script.test.ts`
- `install-desktop-app.ts` + `install-desktop-app.test.ts`
- `init-workspace.ts` + `init-workspace.test.ts`

### Step 1: Write CheckNodeStep

```typescript
// src/daemon/lifecycle/steps/check-node.ts
import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

const MIN_NODE_MAJOR = 22
const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)/

export class CheckNodeStep implements Step {
  readonly id = 'check-node'
  readonly name = 'Check Node.js'
  readonly failurePolicy = 'abort' as const

  async run(_ctx: PipelineContext): Promise<StepResult> {
    try {
      const { stdout } = await execa('node', ['--version'])
      const version = stdout.trim()
      const match = VERSION_RE.exec(version)
      if (!match) {
        return { status: 'failed', message: `Cannot parse Node.js version: ${version}` }
      }
      const major = parseInt(match[1], 10)
      if (major < MIN_NODE_MAJOR) {
        return {
          status: 'failed',
          message: `Node.js ${version} is too old. Minimum required: v${MIN_NODE_MAJOR}.0.0`,
        }
      }
      return { status: 'success', message: `Node.js ${version}`, data: { nodeVersion: version } }
    } catch {
      return { status: 'failed', message: 'Node.js is not installed. Please install Node.js 22+.' }
    }
  }
}
```

### Step 2: Write RunInstallScriptStep

```typescript
// src/daemon/lifecycle/steps/run-install-script.ts
import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class RunInstallScriptStep implements Step {
  readonly id = 'run-install-script'
  readonly name = 'Install OpenClaw'
  readonly failurePolicy = 'retry' as const
  readonly maxRetries = 2

  async run(ctx: PipelineContext): Promise<StepResult> {
    const cmd = ctx.platform.getInstallCommand()
    try {
      await execa('bash', ['-c', cmd], { timeout: 120_000 })
      return { status: 'success', message: 'OpenClaw installed successfully' }
    } catch (err) {
      return {
        status: 'failed',
        message: `Install script failed: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }

  async rollback(_ctx: PipelineContext): Promise<void> {
    try {
      await execa('npm', ['uninstall', '-g', 'openclaw'])
    } catch { /* best effort */ }
  }
}
```

### Step 3: Write InstallDesktopAppStep (macOS only)

```typescript
// src/daemon/lifecycle/steps/install-desktop-app.ts
import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class InstallDesktopAppStep implements Step {
  readonly id = 'install-desktop-app'
  readonly name = 'Install OpenClaw Desktop App'
  readonly platform = 'darwin' as const
  readonly failurePolicy = 'skip' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const cmd = ctx.platform.getDesktopAppInstallCmd?.()
    if (!cmd) return { status: 'skipped', message: 'No desktop app for this platform' }

    try {
      const [bin, ...args] = cmd.split(' ')
      await execa(bin, args, { timeout: 120_000 })
      return { status: 'success', message: 'Desktop app installed' }
    } catch (err) {
      return {
        status: 'failed',
        message: `Desktop app install failed: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }
}
```

### Step 4: Write remaining steps

Follow the same pattern for `check-pkg-manager.ts`, `install-pkg-manager.ts`, `check-python.ts`, `init-workspace.ts`. Each step:
- Implements `Step` interface
- Has a matching `.test.ts` with mocked `execa`
- Uses `ctx.platform` for platform-specific logic

`InitWorkspaceStep` creates `~/.openclaw/workspace` directory and syncs bundled skills (reuse `Installer.syncBundledSkillsForInstance` logic).

### Step 5: Run all step tests

Run: `pnpm vitest run src/daemon/lifecycle/steps/`
Expected: ALL PASS

### Step 6: Commit

```bash
git add src/daemon/lifecycle/steps/
git commit -m "feat(lifecycle): implement install pipeline steps"
```

---

## Task 6: Uninstall Pipeline Steps

**Files:** Create under `src/daemon/lifecycle/steps/`:
- `uninstall-program.ts` + test
- `uninstall-desktop-app.ts` + test
- `clean-config.ts` + test
- `clean-data.ts` + test
- `verify-uninstall.ts` + test

### Key implementation notes

`UninstallProgramStep` receives `UninstallScope` from context:

```typescript
// src/daemon/lifecycle/steps/uninstall-program.ts
import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class UninstallProgramStep implements Step {
  readonly id = 'uninstall-program'
  readonly name = 'Uninstall OpenClaw'
  readonly failurePolicy = 'abort' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const steps = ctx.platform.getUninstallSteps()
    const errors: string[] = []

    for (const cmd of steps) {
      try {
        const [bin, ...args] = cmd.split(' ')
        await execa(bin, args)
      } catch (err) {
        errors.push(`${cmd}: ${err instanceof Error ? err.message : String(err)}`)
      }
    }

    // At least one command should succeed
    if (errors.length === steps.length) {
      return { status: 'failed', message: errors.join('; ') }
    }
    return { status: 'success' }
  }
}
```

`CleanConfigStep` and `CleanDataStep` check `scope` from `ctx.stepData.get('uninstall-scope')`:

```typescript
// src/daemon/lifecycle/steps/clean-config.ts
import node_fs_promises from 'node:fs/promises'
import node_path from 'node:path'
import node_os from 'node:os'
import type { Step, PipelineContext, StepResult, UninstallScope } from '../types.js'

export class CleanConfigStep implements Step {
  readonly id = 'clean-config'
  readonly name = 'Remove Configuration'
  readonly failurePolicy = 'skip' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const scope = ctx.stepData.get('uninstall-scope') as UninstallScope | undefined
    if (!scope?.removeConfig) {
      return { status: 'skipped', message: 'User chose to keep config' }
    }

    const configPaths = [
      node_path.join(node_os.homedir(), '.openclaw', 'config.json5'),
      node_path.join(node_os.homedir(), '.config', 'openclaw'),
    ]

    for (const p of configPaths) {
      try {
        await node_fs_promises.rm(p, { recursive: true, force: true })
      } catch { /* ignore */ }
    }

    return { status: 'success', message: 'Configuration removed' }
  }
}
```

### Commit

```bash
git add src/daemon/lifecycle/steps/uninstall-*.ts src/daemon/lifecycle/steps/clean-*.ts src/daemon/lifecycle/steps/verify-uninstall.*
git commit -m "feat(lifecycle): implement uninstall pipeline steps"
```

---

## Task 7: Start Pipeline Steps

**Files:** Create under `src/daemon/lifecycle/steps/`:
- `check-not-running.ts` + test
- `validate-config.ts` + test
- `check-port.ts` + test
- `spawn-process.ts` + test
- `wait-for-ready.ts` + test

### Key implementation: SpawnProcessStep

Reuses existing `GatewaySpawner`:

```typescript
// src/daemon/lifecycle/steps/spawn-process.ts
import type { Step, PipelineContext, StepResult } from '../types.js'
import type { SpawnResult } from '../../gateway-spawner.js'

export interface SpawnDeps {
  spawnGateway(options: { port: number; dataDir: string }): Promise<SpawnResult>
  onSpawned(result: SpawnResult): void
}

export class SpawnProcessStep implements Step {
  readonly id = 'spawn-process'
  readonly name = 'Start OpenClaw Process'
  readonly failurePolicy = 'abort' as const

  constructor(private readonly deps: SpawnDeps) {}

  async run(ctx: PipelineContext): Promise<StepResult> {
    const port = (ctx.stepData.get('port') as number) ?? 18789
    try {
      const result = await this.deps.spawnGateway({ port, dataDir: ctx.instanceDir })
      this.deps.onSpawned(result)
      return { status: 'success', data: { pid: result.pid, port } }
    } catch (err) {
      return { status: 'failed', message: `Failed to spawn: ${err instanceof Error ? err.message : String(err)}` }
    }
  }

  async rollback(_ctx: PipelineContext): Promise<void> {
    // Kill is handled by the LifecycleManager via onSpawned callback
  }
}
```

### Key implementation: ValidateConfigStep

```typescript
// src/daemon/lifecycle/steps/validate-config.ts
import type { Step, PipelineContext, StepResult } from '../types.js'

export interface ValidateConfigDeps {
  readConfig(): Record<string, unknown>
}

export class ValidateConfigStep implements Step {
  readonly id = 'validate-config'
  readonly name = 'Validate Configuration'
  readonly failurePolicy = 'abort' as const

  constructor(private readonly deps: ValidateConfigDeps) {}

  async run(_ctx: PipelineContext): Promise<StepResult> {
    const config = this.deps.readConfig()
    const missing: string[] = []

    // Check LLM provider configuration
    const llm = config.llm as Record<string, unknown> | undefined
    if (!llm || !llm.apiKeyRef) {
      missing.push('LLM API Key')
    }

    if (missing.length > 0) {
      return {
        status: 'failed',
        message: `Missing configuration: ${missing.join(', ')}`,
        data: { missingItems: missing },
      }
    }

    return { status: 'success' }
  }
}
```

### Commit

```bash
git add src/daemon/lifecycle/steps/check-not-running.* src/daemon/lifecycle/steps/validate-config.* \
  src/daemon/lifecycle/steps/check-port.* src/daemon/lifecycle/steps/spawn-process.* \
  src/daemon/lifecycle/steps/wait-for-ready.*
git commit -m "feat(lifecycle): implement start pipeline steps"
```

---

## Task 8: Stop Pipeline Steps

**Files:** Create under `src/daemon/lifecycle/steps/`:
- `check-running.ts` + test
- `graceful-stop.ts` + test
- `force-kill.ts` + test
- `verify-stopped.ts` + test

### Key implementation: GracefulStopStep

```typescript
// src/daemon/lifecycle/steps/graceful-stop.ts
import type { Step, PipelineContext, StepResult } from '../types.js'

export interface GracefulStopDeps {
  kill(): Promise<void>
  getPid(): number | undefined
}

export class GracefulStopStep implements Step {
  readonly id = 'graceful-stop'
  readonly name = 'Graceful Shutdown'
  readonly failurePolicy = 'abort' as const

  constructor(private readonly deps: GracefulStopDeps) {}

  async run(_ctx: PipelineContext): Promise<StepResult> {
    try {
      await this.deps.kill()
      return { status: 'success', message: 'Process stopped' }
    } catch (err) {
      // Graceful stop failed — ForceKillStep will handle it
      return { status: 'failed', message: `Graceful stop failed: ${err instanceof Error ? err.message : String(err)}` }
    }
  }
}
```

### Commit

```bash
git add src/daemon/lifecycle/steps/check-running.* src/daemon/lifecycle/steps/graceful-stop.* \
  src/daemon/lifecycle/steps/force-kill.* src/daemon/lifecycle/steps/verify-stopped.*
git commit -m "feat(lifecycle): implement stop pipeline steps"
```

---

## Task 9: Upgrade Pipeline Steps

**Files:** Create under `src/daemon/lifecycle/steps/`:
- `check-version.ts` + test
- `backup-config.ts` + test
- `run-upgrade.ts` + test
- `upgrade-desktop-app.ts` + test
- `restore-config.ts` + test

### Key implementation: CheckVersionStep

```typescript
// src/daemon/lifecycle/steps/check-version.ts
import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class CheckVersionStep implements Step {
  readonly id = 'check-version'
  readonly name = 'Check for Updates'
  readonly failurePolicy = 'abort' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    try {
      const { stdout: current } = await execa('openclaw', ['--version'])
      const { stdout: latest } = await execa('npm', ['view', 'openclaw', 'version'])

      const currentVer = current.trim()
      const latestVer = latest.trim()

      if (currentVer === latestVer) {
        return { status: 'failed', message: `Already on latest version (${currentVer})` }
      }

      ctx.stepData.set('currentVersion', currentVer)
      ctx.stepData.set('latestVersion', latestVer)
      return {
        status: 'success',
        message: `Update available: ${currentVer} → ${latestVer}`,
        data: { currentVersion: currentVer, latestVersion: latestVer },
      }
    } catch (err) {
      return { status: 'failed', message: `Version check failed: ${err instanceof Error ? err.message : String(err)}` }
    }
  }
}
```

### Key implementation: BackupConfigStep

```typescript
// src/daemon/lifecycle/steps/backup-config.ts
import node_fs_promises from 'node:fs/promises'
import node_path from 'node:path'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class BackupConfigStep implements Step {
  readonly id = 'backup-config'
  readonly name = 'Backup Configuration'
  readonly failurePolicy = 'abort' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const configDir = node_path.join(ctx.instanceDir, 'config.json5')
    const backupPath = `${configDir}.bak.${Date.now()}`

    try {
      await node_fs_promises.copyFile(configDir, backupPath)
      ctx.stepData.set('configBackupPath', backupPath)
      return { status: 'success', message: `Backed up to ${backupPath}`, data: { backupPath } }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return { status: 'skipped', message: 'No config to backup' }
      }
      return { status: 'failed', message: `Backup failed: ${err instanceof Error ? err.message : String(err)}` }
    }
  }
}
```

### Commit

```bash
git add src/daemon/lifecycle/steps/check-version.* src/daemon/lifecycle/steps/backup-config.* \
  src/daemon/lifecycle/steps/run-upgrade.* src/daemon/lifecycle/steps/upgrade-desktop-app.* \
  src/daemon/lifecycle/steps/restore-config.*
git commit -m "feat(lifecycle): implement upgrade pipeline steps"
```

---

## Task 10: LifecycleManager

The orchestrator that assembles pipelines and handles IPC requests.

**Files:**
- Create: `src/daemon/lifecycle/index.ts`
- Create: `src/daemon/lifecycle/pipelines.ts` (pipeline assembly)
- Test: `src/daemon/lifecycle/index.test.ts`

### Step 1: Create pipeline assembly

```typescript
// src/daemon/lifecycle/pipelines.ts
import type { Step, UninstallScope } from './types.js'
import type { StopIfRunningDeps } from './steps/stop-if-running.js'
import type { SpawnDeps } from './steps/spawn-process.js'
import type { GracefulStopDeps } from './steps/graceful-stop.js'
import type { ValidateConfigDeps } from './steps/validate-config.js'

import { CheckNodeStep } from './steps/check-node.js'
import { CheckPkgManagerStep } from './steps/check-pkg-manager.js'
import { InstallPkgManagerStep } from './steps/install-pkg-manager.js'
import { CheckPythonStep } from './steps/check-python.js'
import { RunInstallScriptStep } from './steps/run-install-script.js'
import { InstallDesktopAppStep } from './steps/install-desktop-app.js'
import { VerifyInstallStep } from './steps/verify-install.js'
import { InitWorkspaceStep } from './steps/init-workspace.js'
import { StopIfRunningStep } from './steps/stop-if-running.js'
import { UninstallProgramStep } from './steps/uninstall-program.js'
import { UninstallDesktopAppStep } from './steps/uninstall-desktop-app.js'
import { CleanConfigStep } from './steps/clean-config.js'
import { CleanDataStep } from './steps/clean-data.js'
import { VerifyUninstallStep } from './steps/verify-uninstall.js'
import { CheckInstallStep } from './steps/check-install.js'
import { CheckNotRunningStep } from './steps/check-not-running.js'
import { ValidateConfigStep } from './steps/validate-config.js'
import { CheckPortStep } from './steps/check-port.js'
import { SpawnProcessStep } from './steps/spawn-process.js'
import { WaitForReadyStep } from './steps/wait-for-ready.js'
import { CheckRunningStep } from './steps/check-running.js'
import { GracefulStopStep } from './steps/graceful-stop.js'
import { ForceKillStep } from './steps/force-kill.js'
import { VerifyStoppedStep } from './steps/verify-stopped.js'
import { CheckVersionStep } from './steps/check-version.js'
import { BackupConfigStep } from './steps/backup-config.js'
import { RunUpgradeStep } from './steps/run-upgrade.js'
import { UpgradeDesktopAppStep } from './steps/upgrade-desktop-app.js'
import { RestoreConfigStep } from './steps/restore-config.js'

export interface PipelineDeps {
  stopDeps: StopIfRunningDeps
  spawnDeps: SpawnDeps
  gracefulStopDeps: GracefulStopDeps
  validateConfigDeps: ValidateConfigDeps
}

export function createInstallPipeline(): Step[] {
  return [
    new CheckNodeStep(),
    new CheckPkgManagerStep(),
    new InstallPkgManagerStep(),
    new CheckPythonStep(),
    new RunInstallScriptStep(),
    new InstallDesktopAppStep(),
    new VerifyInstallStep(),
    new InitWorkspaceStep(),
  ]
}

export function createUninstallPipeline(deps: PipelineDeps): Step[] {
  return [
    new StopIfRunningStep(deps.stopDeps),
    new UninstallProgramStep(),
    new UninstallDesktopAppStep(),
    new CleanConfigStep(),
    new CleanDataStep(),
    new VerifyUninstallStep(),
  ]
}

export function createStartPipeline(deps: PipelineDeps): Step[] {
  return [
    new CheckInstallStep(),
    new CheckNotRunningStep(),
    new ValidateConfigStep(deps.validateConfigDeps),
    new CheckPortStep(),
    new SpawnProcessStep(deps.spawnDeps),
    new WaitForReadyStep(),
  ]
}

export function createStopPipeline(deps: PipelineDeps): Step[] {
  return [
    new CheckRunningStep(),
    new GracefulStopStep(deps.gracefulStopDeps),
    new ForceKillStep(deps.gracefulStopDeps),
    new VerifyStoppedStep(),
  ]
}

export function createUpgradePipeline(deps: PipelineDeps): Step[] {
  return [
    new CheckInstallStep(),
    new CheckVersionStep(),
    new StopIfRunningStep(deps.stopDeps),
    new BackupConfigStep(),
    new RunUpgradeStep(),
    new UpgradeDesktopAppStep(),
    new VerifyInstallStep(),
    new RestoreConfigStep(),
  ]
}
```

### Step 2: Create LifecycleManager

```typescript
// src/daemon/lifecycle/index.ts
import node_path from 'node:path'
import node_fs from 'node:fs'
import { PipelineRunner } from './pipeline-runner.js'
import { createPlatformStrategy } from './platform/index.js'
import {
  createInstallPipeline,
  createUninstallPipeline,
  createStartPipeline,
  createStopPipeline,
  createUpgradePipeline,
} from './pipelines.js'
import type { PipelineContext, UninstallScope, LifecycleStatusResponse, ResumeState } from './types.js'
import type { IpcEvent, IpcResponse } from '../../shared/ipc-protocol.js'
import type { GatewayStateMachine } from '../gateway-manager.js'
import type { SpawnResult } from '../gateway-spawner.js'
import { execa } from 'execa'

export interface LifecycleManagerDeps {
  dataDir: string
  instanceDir: string
  stateMachine: GatewayStateMachine
  broadcast(event: IpcEvent): void
  spawnGateway(options: { port: number; dataDir: string }): Promise<SpawnResult>
  killGateway(): Promise<void>
  isRunning(): boolean
  readConfig(): Record<string, unknown>
  getPort(): number
}

const RESUME_FILE = 'resume-state.json'

export class LifecycleManager {
  private readonly runner = new PipelineRunner()
  private readonly platform = createPlatformStrategy()
  private operating = false

  constructor(private readonly deps: LifecycleManagerDeps) {}

  // --- IPC Handlers ---

  async handleStatus(): Promise<IpcResponse> {
    try {
      const status = await this.getStatus()
      return { ok: true, data: status }
    } catch (err) {
      return { ok: false, error: String(err), code: 'LIFECYCLE_STATUS_FAILED' }
    }
  }

  async handleInstall(): Promise<IpcResponse> {
    if (this.operating) return { ok: false, error: 'Another operation is in progress', code: 'BUSY' }
    this.operating = true
    const steps = createInstallPipeline()
    const ctx = this.createContext()
    const resumeFrom = this.loadResume('install')

    // Fire and forget — progress via events
    void this.runner.run(steps, ctx, 'install', resumeFrom).then((result) => {
      if (result.status === 'completed') {
        this.clearResume()
      } else if (result.status === 'failed' && result.failedStep) {
        this.saveResume('install', result.completedSteps, result.failedStep.id)
      }
      this.operating = false
    })

    return { ok: true, data: null }
  }

  async handleUninstall(scope: UninstallScope): Promise<IpcResponse> {
    if (this.operating) return { ok: false, error: 'Another operation is in progress', code: 'BUSY' }
    this.operating = true
    const steps = createUninstallPipeline(this.createPipelineDeps())
    const ctx = this.createContext()
    ctx.stepData.set('uninstall-scope', scope)

    void this.runner.run(steps, ctx, 'uninstall').then(() => { this.operating = false })
    return { ok: true, data: null }
  }

  async handleStart(): Promise<IpcResponse> {
    if (this.operating) return { ok: false, error: 'Another operation is in progress', code: 'BUSY' }
    this.operating = true
    const steps = createStartPipeline(this.createPipelineDeps())
    const ctx = this.createContext()
    ctx.stepData.set('port', this.deps.getPort())

    void this.runner.run(steps, ctx, 'start').then(() => { this.operating = false })
    return { ok: true, data: null }
  }

  async handleStop(): Promise<IpcResponse> {
    if (this.operating) return { ok: false, error: 'Another operation is in progress', code: 'BUSY' }
    this.operating = true
    const steps = createStopPipeline(this.createPipelineDeps())
    const ctx = this.createContext()

    void this.runner.run(steps, ctx, 'stop').then(() => { this.operating = false })
    return { ok: true, data: null }
  }

  async handleRestart(): Promise<IpcResponse> {
    if (this.operating) return { ok: false, error: 'Another operation is in progress', code: 'BUSY' }
    this.operating = true
    const stopSteps = createStopPipeline(this.createPipelineDeps())
    const startSteps = createStartPipeline(this.createPipelineDeps())
    const ctx = this.createContext()
    ctx.stepData.set('port', this.deps.getPort())

    void (async () => {
      const stopResult = await this.runner.run(stopSteps, ctx, 'stop')
      if (stopResult.status === 'completed') {
        await this.runner.run(startSteps, ctx, 'start')
      }
      this.operating = false
    })()

    return { ok: true, data: null }
  }

  async handleUpgrade(): Promise<IpcResponse> {
    if (this.operating) return { ok: false, error: 'Another operation is in progress', code: 'BUSY' }
    this.operating = true
    const wasRunning = this.deps.isRunning()
    const steps = createUpgradePipeline(this.createPipelineDeps())
    const ctx = this.createContext()
    ctx.stepData.set('wasRunning', wasRunning)

    void this.runner.run(steps, ctx, 'upgrade').then(() => { this.operating = false })
    return { ok: true, data: null }
  }

  async handleCheckUpdate(): Promise<IpcResponse> {
    try {
      const { stdout: current } = await execa('openclaw', ['--version'])
      const { stdout: latest } = await execa('npm', ['view', 'openclaw', 'version'])
      return {
        ok: true,
        data: {
          currentVersion: current.trim(),
          latestVersion: latest.trim(),
          hasUpdate: current.trim() !== latest.trim(),
        },
      }
    } catch (err) {
      return { ok: false, error: String(err), code: 'CHECK_UPDATE_FAILED' }
    }
  }

  // --- Internal ---

  private async getStatus(): Promise<LifecycleStatusResponse> {
    const detail = this.deps.stateMachine.getDetail()

    // Check dependencies in parallel
    const [nodeCheck, pkgMgrCheck, pythonCheck, openclawCheck] = await Promise.all([
      this.checkBinary('node', ['--version']),
      this.platform.checkPackageManager(),
      this.checkBinary(this.platform.getPythonCommand(), ['--version']),
      this.checkBinary('openclaw', ['--version']),
    ])

    return {
      installed: openclawCheck.installed,
      version: openclawCheck.version,
      running: detail.status === 'running' || detail.status === 'unhealthy',
      pid: detail.pid,
      port: detail.port,
      platform: process.platform,
      dependencies: {
        node: {
          installed: nodeCheck.installed,
          version: nodeCheck.version,
          sufficient: nodeCheck.installed && this.isNodeSufficient(nodeCheck.version),
        },
        packageManager: { installed: pkgMgrCheck, name: this.platform.platform === 'darwin' ? 'brew' : 'system' },
        python: { installed: pythonCheck.installed, version: pythonCheck.version },
        ...(this.platform.platform === 'darwin' ? { desktopApp: { installed: false } } : {}),
      },
    }
  }

  private async checkBinary(cmd: string, args: string[]): Promise<{ installed: boolean; version?: string }> {
    try {
      const { stdout } = await execa(cmd, args)
      return { installed: true, version: stdout.trim() }
    } catch {
      return { installed: false }
    }
  }

  private isNodeSufficient(version?: string): boolean {
    if (!version) return false
    const match = /^v?(\d+)/.exec(version)
    return match ? parseInt(match[1], 10) >= 22 : false
  }

  private createContext(): PipelineContext {
    return {
      platform: this.platform,
      dataDir: this.deps.dataDir,
      instanceDir: this.deps.instanceDir,
      config: {},
      stepData: new Map(),
      signal: AbortSignal.timeout(300_000), // 5 min global timeout
      emit: (event) => this.deps.broadcast(event),
    }
  }

  private createPipelineDeps() {
    return {
      stopDeps: {
        isRunning: () => this.deps.isRunning(),
        stop: () => this.deps.killGateway(),
      },
      spawnDeps: {
        spawnGateway: this.deps.spawnGateway,
        onSpawned: () => {},
      },
      gracefulStopDeps: {
        kill: () => this.deps.killGateway(),
        getPid: () => this.deps.stateMachine.getDetail().pid,
      },
      validateConfigDeps: {
        readConfig: () => this.deps.readConfig(),
      },
    }
  }

  // --- Resume state ---

  private saveResume(operation: string, completedSteps: string[], lastFailedStep: string): void {
    const state: ResumeState = { operation, completedSteps, lastFailedStep, savedAt: Date.now() }
    const filePath = node_path.join(this.deps.dataDir, RESUME_FILE)
    node_fs.writeFileSync(filePath, JSON.stringify(state, null, 2))
  }

  private loadResume(operation: string): string | undefined {
    try {
      const filePath = node_path.join(this.deps.dataDir, RESUME_FILE)
      const content = node_fs.readFileSync(filePath, 'utf-8')
      const state = JSON.parse(content) as ResumeState
      if (state.operation === operation) return state.lastFailedStep
    } catch { /* no resume state */ }
    return undefined
  }

  private clearResume(): void {
    try {
      node_fs.unlinkSync(node_path.join(this.deps.dataDir, RESUME_FILE))
    } catch { /* ignore */ }
  }
}
```

### Step 3: Write tests and run

Test `LifecycleManager` with fully mocked deps. Verify each handler returns `{ ok: true }`, emits progress events, and handles the `operating` lock.

Run: `pnpm vitest run src/daemon/lifecycle/`
Expected: ALL PASS

### Step 4: Commit

```bash
git add src/daemon/lifecycle/index.ts src/daemon/lifecycle/pipelines.ts src/daemon/lifecycle/index.test.ts
git commit -m "feat(lifecycle): implement LifecycleManager orchestrator"
```

---

## Task 11: Daemon Integration

Wire LifecycleManager into the daemon's IPC router.

**Files:**
- Modify: `src/daemon/index.ts`

### Step 1: Add LifecycleManager import and instantiation

Add to `src/daemon/index.ts` after existing component creation:

```typescript
import { LifecycleManager } from './lifecycle/index.js'

const lifecycleManager = new LifecycleManager({
  dataDir: DATA_DIR,
  instanceDir,
  stateMachine,
  broadcast: (event) => ipcServer.broadcast(event),
  spawnGateway: async (options) => {
    const result = await spawnGateway(options)
    currentSpawnResult = result
    return result
  },
  killGateway: async () => {
    if (currentSpawnResult) {
      await currentSpawnResult.kill()
      currentSpawnResult = null
    }
  },
  isRunning: () => {
    const s = stateMachine.status
    return s === 'running' || s === 'unhealthy'
  },
  readConfig: () => {
    try { return configManager.read() } catch { return {} }
  },
  getPort: () => stateMachine.getDetail().port ?? DEFAULT_GATEWAY_PORT,
})
```

### Step 2: Replace IPC routes

In the `ipcServer.onRequest` switch, replace:

```typescript
// Replace these cases:
case 'gateway:start': ...    → case 'lifecycle:start': return lifecycleManager.handleStart()
case 'gateway:stop': ...     → case 'lifecycle:stop': return lifecycleManager.handleStop()
case 'gateway:restart': ...  → case 'lifecycle:restart': return lifecycleManager.handleRestart()
case 'install:check': ...    → case 'lifecycle:status': return lifecycleManager.handleStatus()
case 'install:run': ...      → case 'lifecycle:install': return lifecycleManager.handleInstall()

// Add new cases:
case 'lifecycle:uninstall': return lifecycleManager.handleUninstall(req.scope)
case 'lifecycle:upgrade': return lifecycleManager.handleUpgrade()
case 'lifecycle:check-update': return lifecycleManager.handleCheckUpdate()

// Keep unchanged:
case 'gateway:status': ...   (still needed for status-changed events)
case 'gateway:repair': ...   (unchanged)
```

### Step 3: Update timeout config in main/ipc/handlers.ts

Add lifecycle timeouts:

```typescript
const LONG_RUNNING_TIMEOUT_MS: Partial<Record<IpcRequest['type'], number>> = {
  'lifecycle:install': 300_000,   // 5 min
  'lifecycle:uninstall': 60_000,
  'lifecycle:upgrade': 300_000,
  'lifecycle:start': 60_000,
  'gateway:repair': 60_000,
  'doctor:run': 30_000,
}
```

### Step 4: Run existing tests to verify no regressions

Run: `pnpm vitest run`
Expected: ALL PASS (may need test updates for changed IPC types)

### Step 5: Commit

```bash
git add src/daemon/index.ts src/main/ipc/handlers.ts
git commit -m "feat(lifecycle): wire LifecycleManager into daemon IPC router"
```

---

## Task 12: Preload & Renderer Integration

**Files:**
- Modify: `src/main/preload.ts`
- Create: `src/renderer/hooks/useLifecycle.ts`
- Create: `src/renderer/pages/InstanceManagement.tsx`

### Step 1: Update preload.ts

Replace `gateway.start/stop/restart` and `install.*` with `lifecycle.*`:

```typescript
// Add to preload.ts contextBridge.exposeInMainWorld:
lifecycle: {
  status: (): Promise<IpcResponse> =>
    ipcRenderer.invoke('easyclaw:request', { type: 'lifecycle:status' } satisfies IpcRequest),
  install: (): Promise<IpcResponse> =>
    ipcRenderer.invoke('easyclaw:request', { type: 'lifecycle:install' } satisfies IpcRequest),
  uninstall: (scope: UninstallScope): Promise<IpcResponse> =>
    ipcRenderer.invoke('easyclaw:request', { type: 'lifecycle:uninstall', scope } satisfies IpcRequest),
  start: (): Promise<IpcResponse> =>
    ipcRenderer.invoke('easyclaw:request', { type: 'lifecycle:start' } satisfies IpcRequest),
  stop: (): Promise<IpcResponse> =>
    ipcRenderer.invoke('easyclaw:request', { type: 'lifecycle:stop' } satisfies IpcRequest),
  restart: (): Promise<IpcResponse> =>
    ipcRenderer.invoke('easyclaw:request', { type: 'lifecycle:restart' } satisfies IpcRequest),
  upgrade: (): Promise<IpcResponse> =>
    ipcRenderer.invoke('easyclaw:request', { type: 'lifecycle:upgrade' } satisfies IpcRequest),
  checkUpdate: (): Promise<IpcResponse> =>
    ipcRenderer.invoke('easyclaw:request', { type: 'lifecycle:check-update' } satisfies IpcRequest),
},
```

Keep old `gateway.status` and `gateway.repair` entries.

### Step 2: Create useLifecycle hook

```typescript
// src/renderer/hooks/useLifecycle.ts
import { useState, useEffect, useCallback } from 'react'
import type { LifecycleStatusResponse, UninstallScope } from '../../daemon/lifecycle/types.js'

interface LifecycleProgress {
  operation: string
  stepId: string
  stepName: string
  stepIndex: number
  totalSteps: number
  status: 'running' | 'success' | 'skipped' | 'failed'
  message?: string
}

export function useLifecycle() {
  const [status, setStatus] = useState<LifecycleStatusResponse | null>(null)
  const [progress, setProgress] = useState<LifecycleProgress | null>(null)
  const [isOperating, setIsOperating] = useState(false)

  const refreshStatus = useCallback(async () => {
    const res = await window.easyclaw.lifecycle.status()
    if (res.ok) setStatus(res.data as LifecycleStatusResponse)
  }, [])

  useEffect(() => {
    refreshStatus()

    const handler = (event: any) => {
      if (event.event === 'lifecycle:progress') {
        setProgress(event)
        setIsOperating(event.status === 'running')
        if (event.status !== 'running') refreshStatus()
      }
    }

    window.easyclaw.onEvent(handler)
    return () => window.easyclaw.offEvent(handler)
  }, [refreshStatus])

  const install = useCallback(async () => {
    setIsOperating(true)
    await window.easyclaw.lifecycle.install()
  }, [])

  const uninstall = useCallback(async (scope: UninstallScope) => {
    setIsOperating(true)
    await window.easyclaw.lifecycle.uninstall(scope)
  }, [])

  const start = useCallback(async () => {
    setIsOperating(true)
    await window.easyclaw.lifecycle.start()
  }, [])

  const stop = useCallback(async () => {
    setIsOperating(true)
    await window.easyclaw.lifecycle.stop()
  }, [])

  const upgrade = useCallback(async () => {
    setIsOperating(true)
    await window.easyclaw.lifecycle.upgrade()
  }, [])

  const checkUpdate = useCallback(async () => {
    const res = await window.easyclaw.lifecycle.checkUpdate()
    if (res.ok) return res.data as { hasUpdate: boolean; currentVersion: string; latestVersion: string }
    return null
  }, [])

  return { status, progress, isOperating, install, uninstall, start, stop, upgrade, checkUpdate, refreshStatus }
}
```

### Step 3: Create InstanceManagement page

Create `src/renderer/pages/InstanceManagement.tsx` with:
- `StatusPanel`: displays `status.installed`, `status.version`, `status.running`, dependency badges
- `ActionBar`: buttons with disable rules per design
- `ProgressPanel`: renders `progress.stepId/stepName/status` list
- `UninstallDialog`: modal with checkboxes for scope selection

Use existing project styling patterns from other pages (Dashboard.tsx, ConfigChannels.tsx).

### Step 4: Update global.d.ts

Add `lifecycle` property to the `Window.easyclaw` type declaration.

### Step 5: Update router/navigation

Add route for InstanceManagement page. Update sidebar/navigation component.

### Step 6: Commit

```bash
git add src/main/preload.ts src/renderer/hooks/useLifecycle.ts src/renderer/pages/InstanceManagement.tsx \
  src/renderer/global.d.ts
git commit -m "feat(lifecycle): add renderer integration - useLifecycle hook and InstanceManagement page"
```

---

## Task 13: Cleanup & Dashboard Update

**Files:**
- Delete: `src/daemon/installer.ts`
- Delete: `src/daemon/install-flow.ts`
- Delete: `src/daemon/installer.test.ts`
- Delete: `src/daemon/install-flow.test.ts`
- Modify: `src/daemon/gateway-handlers.ts` — remove `handleGatewayStart`, `handleGatewayStop`, `handleGatewayRestart`; keep `handleGatewayRepair`
- Modify: `src/daemon/index.ts` — remove old imports
- Modify: `src/renderer/pages/Dashboard.tsx` — replace gateway start/stop buttons with `lifecycle:start/stop`
- Modify: `src/renderer/hooks/useGatewayStatus.ts` — remove `isOpenClawInstalled` (now in `useLifecycle`)

### Step 1: Remove old files

```bash
git rm src/daemon/installer.ts src/daemon/install-flow.ts \
  src/daemon/installer.test.ts src/daemon/install-flow.test.ts
```

### Step 2: Clean up gateway-handlers.ts

Keep only `handleGatewayRepair` and its types. Remove `handleGatewayStart`, `handleGatewayStop`, `handleGatewayRestart`, `GatewayHandlerDeps`, `GatewayStopDeps` (move repair deps inline).

### Step 3: Update Dashboard.tsx

Replace:
```typescript
// Old: window.easyclaw.gateway.start()
// New: window.easyclaw.lifecycle.start()
```

### Step 4: Run full test suite

Run: `pnpm vitest run`
Expected: ALL PASS

### Step 5: Commit

```bash
git add -A
git commit -m "refactor(lifecycle): remove old installer/gateway-handlers, update Dashboard"
```

---

## Task 14: Integration Tests

**Files:**
- Create: `src/daemon/lifecycle/integration.test.ts`

### Step 1: Write integration test

Test the full install pipeline with all steps mocked at the `execa` level:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PipelineRunner } from './pipeline-runner.js'
import { createInstallPipeline } from './pipelines.js'
import type { PipelineContext } from './types.js'
import { DarwinStrategy } from './platform/darwin.js'

vi.mock('execa')

describe('Install Pipeline Integration', () => {
  it('completes full install on macOS with all deps present', async () => {
    // Mock all execa calls to succeed
    const { execa } = await import('execa')
    const mockExeca = vi.mocked(execa)
    mockExeca.mockResolvedValue({ stdout: 'v22.5.0' } as any)

    const runner = new PipelineRunner()
    const steps = createInstallPipeline()
    const ctx: PipelineContext = {
      platform: new DarwinStrategy(),
      dataDir: '/tmp/test-easyclaw',
      instanceDir: '/tmp/test-easyclaw/instances/default',
      config: {},
      stepData: new Map(),
      signal: AbortSignal.timeout(30_000),
      emit: vi.fn(),
    }

    const result = await runner.run(steps, ctx, 'install')
    expect(result.status).toBe('completed')
    expect(ctx.emit).toHaveBeenCalled()
  })
})
```

### Step 2: Run

Run: `pnpm vitest run src/daemon/lifecycle/integration.test.ts`
Expected: PASS

### Step 3: Commit

```bash
git add src/daemon/lifecycle/integration.test.ts
git commit -m "test(lifecycle): add integration tests for install pipeline"
```

---

## Summary: Execution Order

| Task | Description | Depends On |
|------|-------------|------------|
| 1 | Core Types & IPC Protocol | - |
| 2 | PipelineRunner | 1 |
| 3 | Platform Strategies | 1 |
| 4 | Shared Steps | 1 |
| 5 | Install Steps | 1, 3 |
| 6 | Uninstall Steps | 1, 4 |
| 7 | Start Steps | 1, 4 |
| 8 | Stop Steps | 1 |
| 9 | Upgrade Steps | 1, 4 |
| 10 | LifecycleManager | 2-9 |
| 11 | Daemon Integration | 10 |
| 12 | Preload & Renderer | 11 |
| 13 | Cleanup | 11, 12 |
| 14 | Integration Tests | 10 |

Tasks 2-4 can run in parallel. Tasks 5-9 can run in parallel. Tasks 13-14 can run in parallel.
