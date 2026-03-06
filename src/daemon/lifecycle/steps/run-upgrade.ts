import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class RunUpgradeStep implements Step {
  readonly id = 'run-upgrade'
  readonly name = 'Upgrade OpenClaw'
  readonly failurePolicy = 'retry' as const
  readonly maxRetries = 2

  async run(ctx: PipelineContext): Promise<StepResult> {
    const cmd = ctx.platform.getInstallCommand()
    try {
      await execa('bash', ['-c', cmd], { timeout: 120_000 })
      return { status: 'success', message: 'OpenClaw upgraded successfully' }
    } catch (err) {
      return {
        status: 'failed',
        message: `Upgrade failed: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }
}
