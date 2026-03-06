import type { Step, PipelineContext, StepResult } from '../types.js'

export interface ValidateConfigDeps {
  readConfig(): Record<string, unknown>
}

export class ValidateConfigStep implements Step {
  readonly id = 'validate-config'
  readonly name = 'Validate Configuration'
  readonly failurePolicy = 'abort' as const

  constructor(private readonly deps: ValidateConfigDeps) {}

  async run(_ctx: PipelineContext): Promise<StepResult> {
    const config = this.deps.readConfig()
    const missing: string[] = []

    const llm = config.llm as Record<string, unknown> | undefined
    if (!llm || !llm.apiKeyRef) {
      missing.push('LLM API Key')
    }

    if (missing.length > 0) {
      return {
        status: 'failed',
        message: `Missing configuration: ${missing.join(', ')}`,
        data: { missingItems: missing },
      }
    }

    return { status: 'success' }
  }
}
