import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class CheckVersionStep implements Step {
  readonly id = 'check-version'
  readonly name = 'Check for Updates'
  readonly failurePolicy = 'abort' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    try {
      const { stdout: current } = await execa('openclaw', ['--version'])
      const { stdout: latest } = await execa('npm', ['view', 'openclaw', 'version'])

      const currentVer = current.trim()
      const latestVer = latest.trim()

      if (currentVer === latestVer) {
        return { status: 'failed', message: `Already on latest version (${currentVer})` }
      }

      ctx.stepData.set('currentVersion', currentVer)
      ctx.stepData.set('latestVersion', latestVer)
      return {
        status: 'success',
        message: `Update available: ${currentVer} → ${latestVer}`,
        data: { currentVersion: currentVer, latestVersion: latestVer },
      }
    } catch (err) {
      return {
        status: 'failed',
        message: `Version check failed: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }
}
