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
      return {
        status: 'failed',
        message: `Graceful stop failed: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }
}
