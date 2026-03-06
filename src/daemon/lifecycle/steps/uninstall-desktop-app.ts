import { execa } from 'execa'
import type { Step, PipelineContext, StepResult, UninstallScope } from '../types.js'

export class UninstallDesktopAppStep implements Step {
  readonly id = 'uninstall-desktop-app'
  readonly name = 'Uninstall Desktop App'
  readonly failurePolicy = 'skip' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const scope = ctx.stepData.get('uninstall-scope') as UninstallScope | undefined
    if (!scope?.removeDesktopApp) {
      return { status: 'skipped', message: 'Desktop app removal not requested' }
    }

    const cmdString = ctx.platform.getDesktopAppInstallCmd?.()
    if (!cmdString) {
      return { status: 'skipped', message: 'No desktop app uninstall command available' }
    }

    // Reuse the install cmd pattern but for uninstall
    const [cmd, ...args] = 'brew uninstall openclaw'.split(' ')
    try {
      await execa(cmd, args)
      return { status: 'success', message: 'Desktop app uninstalled' }
    } catch (err) {
      return {
        status: 'failed',
        message: `Desktop app uninstall failed: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }
}
