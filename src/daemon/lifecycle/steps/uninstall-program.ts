import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class UninstallProgramStep implements Step {
  readonly id = 'uninstall-program'
  readonly name = 'Uninstall OpenClaw'
  readonly failurePolicy = 'abort' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const steps = ctx.platform.getUninstallSteps()
    const errors: string[] = []

    for (const cmd of steps) {
      try {
        const [bin, ...args] = cmd.split(' ')
        await execa(bin, args)
      } catch (err) {
        errors.push(`${cmd}: ${err instanceof Error ? err.message : String(err)}`)
      }
    }

    if (errors.length === steps.length) {
      return { status: 'failed', message: errors.join('; ') }
    }
    return { status: 'success' }
  }
}
