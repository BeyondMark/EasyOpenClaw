import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PipelineContext } from '../types.js'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
import { VerifyUninstallStep } from './verify-uninstall.js'

const mockedExeca = vi.mocked(execa)

function makeCtx(): PipelineContext {
  return {
    platform: {} as PipelineContext['platform'],
    dataDir: '/tmp/easyclaw',
    instanceDir: '/tmp/easyclaw/instances/default',
    config: {},
    stepData: new Map(),
    signal: AbortSignal.timeout(5000),
    emit: vi.fn(),
  }
}

describe('VerifyUninstallStep', () => {
  const step = new VerifyUninstallStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('verify-uninstall')
    expect(step.name).toBe('Verify Uninstall')
    expect(step.failurePolicy).toBe('skip')
  })

  it('returns success when openclaw command is not found', async () => {
    mockedExeca.mockRejectedValueOnce(new Error('ENOENT'))

    const result = await step.run(makeCtx())

    expect(mockedExeca).toHaveBeenCalledWith('openclaw', ['--version'])
    expect(result.status).toBe('success')
    expect(result.message).toContain('successfully uninstalled')
  })

  it('returns failed when openclaw is still installed', async () => {
    mockedExeca.mockResolvedValueOnce({ stdout: '2.0.0' } as never)

    const result = await step.run(makeCtx())

    expect(result.status).toBe('failed')
    expect(result.message).toContain('still installed')
  })
})
