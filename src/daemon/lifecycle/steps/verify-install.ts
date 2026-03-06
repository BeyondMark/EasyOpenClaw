import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class VerifyInstallStep implements Step {
  readonly id = 'verify-install'
  readonly name = 'Verify OpenClaw Installation'
  readonly failurePolicy = 'abort' as const

  async run(_ctx: PipelineContext): Promise<StepResult> {
    try {
      const { stdout } = await execa('openclaw', ['--version'])
      const version = stdout.trim()
      return { status: 'success', data: { version } }
    } catch {
      return { status: 'failed', message: 'OpenClaw is not installed' }
    }
  }
}
