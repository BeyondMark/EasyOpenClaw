import type { Step, PipelineContext, StepResult } from '../types.js'
import type { GracefulStopDeps } from './graceful-stop.js'

export class ForceKillStep implements Step {
  readonly id = 'force-kill'
  readonly name = 'Force Kill Process'
  readonly failurePolicy = 'skip' as const

  constructor(private readonly deps: GracefulStopDeps) {}

  async run(_ctx: PipelineContext): Promise<StepResult> {
    const pid = this.deps.getPid()
    if (!pid) return { status: 'skipped', message: 'No PID to kill' }
    try {
      process.kill(pid, 'SIGKILL')
      return { status: 'success', message: `Force killed PID ${pid}` }
    } catch (err) {
      // Process may have already exited
      if ((err as NodeJS.ErrnoException).code === 'ESRCH') {
        return { status: 'success', message: 'Process already exited' }
      }
      return {
        status: 'failed',
        message: `Force kill failed: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
  }
}
