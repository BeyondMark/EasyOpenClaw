import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class VerifyUninstallStep implements Step {
  readonly id = 'verify-uninstall'
  readonly name = 'Verify Uninstall'
  readonly failurePolicy = 'skip' as const

  async run(_ctx: PipelineContext): Promise<StepResult> {
    try {
      await execa('openclaw', ['--version'])
      return { status: 'failed', message: 'OpenClaw is still installed' }
    } catch {
      return { status: 'success', message: 'OpenClaw successfully uninstalled' }
    }
  }
}
