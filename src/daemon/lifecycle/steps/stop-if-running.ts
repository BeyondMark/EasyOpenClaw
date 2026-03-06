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
      return {
        status: 'failed',
        message: `Failed to stop: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }
}
