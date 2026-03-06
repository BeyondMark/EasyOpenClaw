import type { Step, PipelineContext, StepResult } from '../types.js'

export class CheckPkgManagerStep implements Step {
  readonly id = 'check-pkg-manager'
  readonly name = 'Check Package Manager'
  readonly failurePolicy = 'skip' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const found = await ctx.platform.checkPackageManager()
    if (found) {
      return { status: 'success', message: 'Package manager is available' }
    }
    return { status: 'skipped', message: 'Package manager not found, will attempt installation' }
  }
}
