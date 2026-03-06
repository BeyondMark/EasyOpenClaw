import type { Step, PipelineContext, StepResult } from '../types.js'

export interface CheckNotRunningDeps {
  isRunning(): boolean
}

export class CheckNotRunningStep implements Step {
  readonly id = 'check-not-running'
  readonly name = 'Check No Instance Running'
  readonly failurePolicy = 'abort' as const

  constructor(private readonly deps: CheckNotRunningDeps) {}

  async run(_ctx: PipelineContext): Promise<StepResult> {
    if (this.deps.isRunning()) {
      return { status: 'failed', message: 'An instance is already running. Stop it first.' }
    }
    return { status: 'success', message: 'No running instance' }
  }
}
