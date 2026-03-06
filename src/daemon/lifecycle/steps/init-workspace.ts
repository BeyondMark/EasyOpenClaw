import { mkdir, access } from 'node:fs/promises'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class InitWorkspaceStep implements Step {
  readonly id = 'init-workspace'
  readonly name = 'Initialize Workspace'
  readonly failurePolicy = 'abort' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    try {
      let created = false

      for (const dir of [ctx.dataDir, ctx.instanceDir]) {
        const exists = await access(dir).then(() => true, () => false)
        if (!exists) {
          await mkdir(dir, { recursive: true })
          created = true
        }
      }

      return {
        status: 'success',
        message: created ? 'Workspace directories created' : 'Workspace directories already exist',
      }
    } catch (err) {
      return {
        status: 'failed',
        message: `Failed to initialize workspace: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }
}
