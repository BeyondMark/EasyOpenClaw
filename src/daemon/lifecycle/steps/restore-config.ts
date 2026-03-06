import node_fs_promises from 'node:fs/promises'
import node_path from 'node:path'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class RestoreConfigStep implements Step {
  readonly id = 'restore-config'
  readonly name = 'Restore Configuration'
  readonly failurePolicy = 'skip' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const backupPath = ctx.stepData.get('configBackupPath') as string | undefined
    if (!backupPath) {
      return { status: 'skipped', message: 'No backup to restore' }
    }

    const configPath = node_path.join(ctx.instanceDir, 'config.json5')
    try {
      await node_fs_promises.copyFile(backupPath, configPath)
      // Clean up backup file
      await node_fs_promises.unlink(backupPath).catch(() => {})
      return { status: 'success', message: 'Configuration restored from backup' }
    } catch (err) {
      return {
        status: 'failed',
        message: `Restore failed: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }
}
