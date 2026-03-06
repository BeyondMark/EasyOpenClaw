import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class UpgradeDesktopAppStep implements Step {
  readonly id = 'upgrade-desktop-app'
  readonly name = 'Upgrade Desktop App'
  readonly failurePolicy = 'skip' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const cmdString = ctx.platform.getDesktopAppInstallCmd?.()
    if (!cmdString) {
      return { status: 'skipped', message: 'Desktop app upgrade not available on this platform' }
    }

    const [cmd, ...args] = cmdString.split(' ')
    try {
      await execa(cmd, args)
      return { status: 'success', message: 'Desktop app upgraded successfully' }
    } catch (err) {
      return {
        status: 'failed',
        message: `Desktop app upgrade failed: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }
}
