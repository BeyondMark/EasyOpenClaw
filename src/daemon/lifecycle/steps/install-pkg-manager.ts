import type { Step, PipelineContext, StepResult } from '../types.js'

export class InstallPkgManagerStep implements Step {
  readonly id = 'install-pkg-manager'
  readonly name = 'Install Package Manager'
  readonly failurePolicy = 'skip' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    // Check if already available first
    const alreadyInstalled = await ctx.platform.checkPackageManager()
    if (alreadyInstalled) {
      return { status: 'skipped', message: 'Package manager already installed' }
    }

    try {
      await ctx.platform.installPackageManager()
      return { status: 'success', message: 'Package manager installed successfully' }
    } catch (err) {
      return {
        status: 'failed',
        message: `Failed to install package manager: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }
}
