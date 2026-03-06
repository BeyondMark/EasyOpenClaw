import node_fs_promises from 'node:fs/promises'
import node_path from 'node:path'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class BackupConfigStep implements Step {
  readonly id = 'backup-config'
  readonly name = 'Backup Configuration'
  readonly failurePolicy = 'abort' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const configPath = node_path.join(ctx.instanceDir, 'config.json5')
    const backupPath = `${configPath}.bak.${Date.now()}`

    try {
      await node_fs_promises.copyFile(configPath, backupPath)
      ctx.stepData.set('configBackupPath', backupPath)
      return { status: 'success', message: `Backed up to ${backupPath}`, data: { backupPath } }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return { status: 'skipped', message: 'No config to backup' }
      }
      return {
        status: 'failed',
        message: `Backup failed: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }
}
