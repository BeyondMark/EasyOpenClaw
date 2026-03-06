import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class RunInstallScriptStep implements Step {
  readonly id = 'run-install-script'
  readonly name = 'Install OpenClaw'
  readonly failurePolicy = 'abort' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const cmdString = ctx.platform.getInstallCommand()
    const [cmd, ...args] = cmdString.split(' ')
    try {
      await execa(cmd, args)
      return { status: 'success', message: 'OpenClaw installed successfully' }
    } catch (err) {
      return {
        status: 'failed',
        message: `Installation failed: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }
}
