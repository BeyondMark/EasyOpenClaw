import { describe, it, expect } from 'vitest'
import type { Step, PipelineContext, StepResult, PlatformStrategy, LifecycleStatusResponse } from './types.js'

describe('lifecycle types', () => {
  it('Step interface is structurally valid', () => {
    const step: Step = {
      id: 'test',
      name: 'Test Step',
      failurePolicy: 'abort',
      run: async () => ({ status: 'success' }),
    }
    expect(step.id).toBe('test')
    expect(step.failurePolicy).toBe('abort')
  })

  it('StepResult accepts all valid statuses', () => {
    const results: StepResult[] = [
      { status: 'success' },
      { status: 'skipped', message: 'not needed' },
      { status: 'failed', message: 'error', data: { code: 1 } },
    ]
    expect(results).toHaveLength(3)
  })

  it('LifecycleStatusResponse shape is correct', () => {
    const response: LifecycleStatusResponse = {
      installed: true,
      version: '2026.2.6',
      running: false,
      platform: 'darwin',
      dependencies: {
        node: { installed: true, version: '22.5.0', sufficient: true },
        packageManager: { installed: true, name: 'brew' },
        python: { installed: true, version: '3.12.0' },
        desktopApp: { installed: false },
      },
    }
    expect(response.installed).toBe(true)
  })
})
