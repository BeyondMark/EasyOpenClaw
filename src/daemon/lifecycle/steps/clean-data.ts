import node_fs_promises from 'node:fs/promises'
import type { Step, PipelineContext, StepResult, UninstallScope } from '../types.js'

export class CleanDataStep implements Step {
  readonly id = 'clean-data'
  readonly name = 'Remove Data'
  readonly failurePolicy = 'skip' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const scope = ctx.stepData.get('uninstall-scope') as UninstallScope | undefined
    if (!scope?.removeData) {
      return { status: 'skipped', message: 'User chose to keep data' }
    }

    const dataPaths = [ctx.instanceDir, ctx.dataDir]

    for (const p of dataPaths) {
      try {
        await node_fs_promises.rm(p, { recursive: true, force: true })
      } catch {
        /* ignore - path may not exist */
      }
    }

    return { status: 'success', message: 'Data removed' }
  }
}
