import type { Step, PipelineContext, StepResult } from '../types.js'

export interface CheckRunningDeps {
  isRunning(): boolean
  getPid(): number | undefined
}

export class CheckRunningStep implements Step {
  readonly id = 'check-running'
  readonly name = 'Check Running Instance'
  readonly failurePolicy = 'abort' as const

  constructor(private readonly deps: CheckRunningDeps) {}

  async run(_ctx: PipelineContext): Promise<StepResult> {
    if (!this.deps.isRunning()) {
      return { status: 'failed', message: 'No running instance to stop' }
    }
    const pid = this.deps.getPid()
    return { status: 'success', message: `Instance running (PID: ${pid})`, data: { pid } }
  }
}
