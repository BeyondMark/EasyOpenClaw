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
