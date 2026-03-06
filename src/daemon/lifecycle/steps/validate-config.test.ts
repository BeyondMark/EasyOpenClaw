import { describe, it, expect } from 'vitest'
import { ValidateConfigStep, type ValidateConfigDeps } from './validate-config.js'
import type { PipelineContext } from '../types.js'

const dummyCtx = {} as PipelineContext

function makeDeps(overrides: Partial<ValidateConfigDeps> = {}): ValidateConfigDeps {
  return {
    readConfig: () => ({ llm: { apiKeyRef: 'encrypted:abc123' } }),
    ...overrides,
  }
}

describe('ValidateConfigStep', () => {
  it('has correct metadata', () => {
    const step = new ValidateConfigStep(makeDeps())
    expect(step.id).toBe('validate-config')
    expect(step.name).toBe('Validate Configuration')
    expect(step.failurePolicy).toBe('abort')
  })

  it('returns success when config is valid', async () => {
    const step = new ValidateConfigStep(makeDeps())
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('success')
  })

  it('returns failed when llm config is missing', async () => {
    const step = new ValidateConfigStep(makeDeps({ readConfig: () => ({}) }))
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('failed')
    expect(result.message).toContain('LLM API Key')
    expect(result.data).toEqual({ missingItems: ['LLM API Key'] })
  })

  it('returns failed when llm.apiKeyRef is missing', async () => {
    const step = new ValidateConfigStep(makeDeps({ readConfig: () => ({ llm: {} }) }))
    const result = await step.run(dummyCtx)
    expect(result.status).toBe('failed')
    expect(result.message).toContain('LLM API Key')
  })
})
