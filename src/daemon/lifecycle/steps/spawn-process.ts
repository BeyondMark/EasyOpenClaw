import type { Step, PipelineContext, StepResult } from '../types.js'

export interface SpawnResult {
  pid: number
  kill(): Promise<void>
}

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
