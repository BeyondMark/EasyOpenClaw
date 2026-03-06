import node_fs_promises from 'node:fs/promises'
import node_path from 'node:path'
import node_os from 'node:os'
import type { Step, PipelineContext, StepResult, UninstallScope } from '../types.js'

export class CleanConfigStep implements Step {
  readonly id = 'clean-config'
  readonly name = 'Remove Configuration'
  readonly failurePolicy = 'skip' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const scope = ctx.stepData.get('uninstall-scope') as UninstallScope | undefined
    if (!scope?.removeConfig) {
      return { status: 'skipped', message: 'User chose to keep config' }
    }

    const configPaths = [
      node_path.join(node_os.homedir(), '.openclaw', 'config.json5'),
      node_path.join(node_os.homedir(), '.config', 'openclaw'),
    ]

    for (const p of configPaths) {
      try {
        await node_fs_promises.rm(p, { recursive: true, force: true })
      } catch {
        /* ignore - path may not exist */
      }
    }

    return { status: 'success', message: 'Configuration removed' }
  }
}
