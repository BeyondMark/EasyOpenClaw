import type { Step, PipelineContext, StepResult } from '../types.js'

export interface VerifyStoppedDeps {
  isRunning(): boolean
}

export class VerifyStoppedStep implements Step {
  readonly id = 'verify-stopped'
  readonly name = 'Verify Process Stopped'
  readonly failurePolicy = 'abort' as const

  constructor(private readonly deps: VerifyStoppedDeps) {}

  async run(_ctx: PipelineContext): Promise<StepResult> {
    // Small delay to let process fully exit
    await new Promise(resolve => setTimeout(resolve, 500))
    if (this.deps.isRunning()) {
      return { status: 'failed', message: 'Process is still running after stop attempt' }
    }
    return { status: 'success', message: 'Process confirmed stopped' }
  }
}
