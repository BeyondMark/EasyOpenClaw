import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class InstallDesktopAppStep implements Step {
  readonly id = 'install-desktop-app'
  readonly name = 'Install Desktop App'
  readonly failurePolicy = 'skip' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const cmdString = ctx.platform.getDesktopAppInstallCmd?.()
    if (!cmdString) {
      return { status: 'skipped', message: 'Desktop app installation not available on this platform' }
    }

    const [cmd, ...args] = cmdString.split(' ')
    try {
      await execa(cmd, args)
      return { status: 'success', message: 'Desktop app installed successfully' }
    } catch (err) {
      return {
        status: 'failed',
        message: `Desktop app installation failed: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }
}
