import type { Step, PipelineContext, PipelineResult, StepResult, LifecycleOperation } from './types.js'
import type { IpcEvent } from '../../shared/ipc-protocol.js'

export class PipelineRunner {
  async run(
    steps: Step[],
    ctx: PipelineContext,
    operation: LifecycleOperation,
    resumeFrom?: string,
  ): Promise<PipelineResult> {
    // Filter by platform
    const applicable = steps.filter(
      (s) => s.platform === undefined || s.platform === ctx.platform.platform,
    )

    // Find resume index
    let startIndex = 0
    if (resumeFrom) {
      const idx = applicable.findIndex((s) => s.id === resumeFrom)
      if (idx >= 0) startIndex = idx
    }

    const completed: Step[] = []
    const completedIds: string[] = []

    for (let i = startIndex; i < applicable.length; i++) {
      // Check cancellation
      if (ctx.signal.aborted) {
        return { status: 'cancelled', completedSteps: completedIds }
      }

      const step = applicable[i]

      // Emit running
      this.emitProgress(ctx, operation, step, i, applicable.length, 'running')

      const result = await this.executeStep(step, ctx)

      if (result.status === 'success') {
        completed.push(step)
        completedIds.push(step.id)
        if (result.data) {
          ctx.stepData.set(step.id, result.data)
        }
        this.emitProgress(ctx, operation, step, i, applicable.length, 'success', result.message)
      } else if (result.status === 'skipped') {
        this.emitProgress(ctx, operation, step, i, applicable.length, 'skipped', result.message)
      } else {
        // failed
        if (step.failurePolicy === 'skip') {
          this.emitProgress(ctx, operation, step, i, applicable.length, 'skipped', result.message)
          continue
        }

        if (step.failurePolicy === 'retry') {
          const maxRetries = step.maxRetries ?? 3
          let retryResult = result
          for (let r = 0; r < maxRetries; r++) {
            retryResult = await this.executeStep(step, ctx)
            if (retryResult.status === 'success') break
          }
          if (retryResult.status === 'success') {
            completed.push(step)
            completedIds.push(step.id)
            if (retryResult.data) ctx.stepData.set(step.id, retryResult.data)
            this.emitProgress(ctx, operation, step, i, applicable.length, 'success', retryResult.message)
            continue
          }
          // Retries exhausted — fall through to abort
        }

        // abort: rollback completed steps in reverse
        this.emitProgress(ctx, operation, step, i, applicable.length, 'failed', result.message)
        await this.rollback(completed, ctx)
        return {
          status: 'failed',
          completedSteps: completedIds,
          failedStep: { id: step.id, error: result.message ?? 'Unknown error' },
        }
      }
    }

    return { status: 'completed', completedSteps: completedIds }
  }

  private async executeStep(step: Step, ctx: PipelineContext): Promise<StepResult> {
    try {
      return await step.run(ctx)
    } catch (err) {
      return {
        status: 'failed',
        message: err instanceof Error ? err.message : String(err),
      }
    }
  }

  private async rollback(completed: Step[], ctx: PipelineContext): Promise<void> {
    for (const step of [...completed].reverse()) {
      if (step.rollback) {
        try {
          await step.rollback(ctx)
        } catch {
          // Rollback errors are swallowed — best-effort
        }
      }
    }
  }

  private emitProgress(
    ctx: PipelineContext,
    operation: LifecycleOperation,
    step: Step,
    index: number,
    total: number,
    status: 'running' | 'success' | 'skipped' | 'failed',
    message?: string,
  ): void {
    ctx.emit({
      event: 'lifecycle:progress',
      operation,
      stepId: step.id,
      stepName: step.name,
      stepIndex: index,
      totalSteps: total,
      status,
      message,
    } as IpcEvent)
  }
}
