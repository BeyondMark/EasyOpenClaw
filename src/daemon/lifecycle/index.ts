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
import { execa } from 'execa'

export interface LifecycleManagerDeps {
  dataDir: string
  instanceDir: string
  broadcast(event: IpcEvent): void
  spawnGateway(options: { port: number; dataDir: string }): Promise<{ pid: number; kill(): Promise<void> }>
  killGateway(): Promise<void>
  isRunning(): boolean
  getPid(): number | undefined
  readConfig(): Record<string, unknown>
  getPort(): number
}

const RESUME_FILE = 'resume-state.json'

export class LifecycleManager {
  private readonly runner = new PipelineRunner()
  private readonly platform = createPlatformStrategy()
  private operating = false

  constructor(private readonly deps: LifecycleManagerDeps) {}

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

    void this.runner.run(steps, ctx, 'uninstall').then(() => {
      this.operating = false
    })
    return { ok: true, data: null }
  }

  async handleStart(): Promise<IpcResponse> {
    if (this.operating) return { ok: false, error: 'Another operation is in progress', code: 'BUSY' }
    this.operating = true
    const steps = createStartPipeline(this.createPipelineDeps())
    const ctx = this.createContext()
    ctx.stepData.set('port', this.deps.getPort())

    void this.runner.run(steps, ctx, 'start').then(() => {
      this.operating = false
    })
    return { ok: true, data: null }
  }

  async handleStop(): Promise<IpcResponse> {
    if (this.operating) return { ok: false, error: 'Another operation is in progress', code: 'BUSY' }
    this.operating = true
    const steps = createStopPipeline(this.createPipelineDeps())
    const ctx = this.createContext()

    void this.runner.run(steps, ctx, 'stop').then(() => {
      this.operating = false
    })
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

    void this.runner.run(steps, ctx, 'upgrade').then(() => {
      this.operating = false
    })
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
    const [nodeCheck, pkgMgrCheck, pythonCheck, openclawCheck] = await Promise.all([
      this.checkBinary('node', ['--version']),
      this.platform.checkPackageManager(),
      this.checkBinary(this.platform.getPythonCommand(), ['--version']),
      this.checkBinary('openclaw', ['--version']),
    ])

    return {
      installed: openclawCheck.installed,
      version: openclawCheck.version,
      running: this.deps.isRunning(),
      pid: this.deps.getPid(),
      port: this.deps.getPort(),
      platform: process.platform,
      dependencies: {
        node: {
          installed: nodeCheck.installed,
          version: nodeCheck.version,
          sufficient: nodeCheck.installed && this.isNodeSufficient(nodeCheck.version),
        },
        packageManager: {
          installed: pkgMgrCheck,
          name: this.platform.platform === 'darwin' ? 'brew' : 'system',
        },
        python: {
          installed: pythonCheck.installed,
          version: pythonCheck.version,
        },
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
      signal: AbortSignal.timeout(300_000),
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
        getPid: () => this.deps.getPid(),
      },
      validateConfigDeps: {
        readConfig: () => this.deps.readConfig(),
      },
      checkRunningDeps: {
        isRunning: () => this.deps.isRunning(),
        getPid: () => this.deps.getPid(),
      },
      checkNotRunningDeps: {
        isRunning: () => this.deps.isRunning(),
      },
      verifyStoppedDeps: {
        isRunning: () => this.deps.isRunning(),
      },
    }
  }

  private saveResume(operation: string, completedSteps: string[], lastFailedStep: string): void {
    const state: ResumeState = { operation, completedSteps, lastFailedStep, savedAt: Date.now() }
    const filePath = node_path.join(this.deps.dataDir, RESUME_FILE)
    try {
      node_fs.mkdirSync(this.deps.dataDir, { recursive: true })
      node_fs.writeFileSync(filePath, JSON.stringify(state, null, 2))
    } catch {
      /* best-effort: resume state is not critical */
    }
  }

  private loadResume(operation: string): string | undefined {
    try {
      const filePath = node_path.join(this.deps.dataDir, RESUME_FILE)
      const content = node_fs.readFileSync(filePath, 'utf-8')
      const state = JSON.parse(content) as ResumeState
      if (state.operation === operation) return state.lastFailedStep
    } catch {
      /* no resume state */
    }
    return undefined
  }

  private clearResume(): void {
    try {
      node_fs.unlinkSync(node_path.join(this.deps.dataDir, RESUME_FILE))
    } catch {
      /* ignore */
    }
  }
}
