import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class CheckPythonStep implements Step {
  readonly id = 'check-python'
  readonly name = 'Check Python'
  readonly failurePolicy = 'skip' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const cmd = ctx.platform.getPythonCommand()
    try {
      const { stdout } = await execa(cmd, ['--version'])
      const version = stdout.trim()
      return { status: 'success', message: version, data: { pythonVersion: version } }
    } catch {
      return { status: 'skipped', message: 'Python not found (optional dependency)' }
    }
  }
}
