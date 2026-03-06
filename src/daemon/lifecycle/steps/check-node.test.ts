import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CheckNodeStep } from './check-node.js'
import type { PipelineContext } from '../types.js'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'

const mockedExeca = vi.mocked(execa)

function makeMockCtx(): PipelineContext {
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

describe('CheckNodeStep', () => {
  const step = new CheckNodeStep()
  let ctx: PipelineContext

  beforeEach(() => {
    vi.clearAllMocks()
    ctx = makeMockCtx()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('check-node')
    expect(step.name).toBe('Check Node.js')
    expect(step.failurePolicy).toBe('abort')
  })

  it('returns success for Node.js 22+', async () => {
    mockedExeca.mockResolvedValueOnce({ stdout: 'v22.5.0' } as never)
    const result = await step.run(ctx)
    expect(result.status).toBe('success')
    expect(result.message).toBe('Node.js v22.5.0')
    expect(result.data).toEqual({ nodeVersion: 'v22.5.0' })
  })

  it('returns success for Node.js 23+', async () => {
    mockedExeca.mockResolvedValueOnce({ stdout: 'v23.0.0' } as never)
    const result = await step.run(ctx)
    expect(result.status).toBe('success')
  })

  it('returns failed for old Node.js version', async () => {
    mockedExeca.mockResolvedValueOnce({ stdout: 'v18.17.0' } as never)
    const result = await step.run(ctx)
    expect(result.status).toBe('failed')
    expect(result.message).toContain('too old')
    expect(result.message).toContain('v22.0.0')
  })

  it('returns failed when Node.js is not installed', async () => {
    mockedExeca.mockRejectedValueOnce(new Error('ENOENT'))
    const result = await step.run(ctx)
    expect(result.status).toBe('failed')
    expect(result.message).toContain('not installed')
  })

  it('returns failed for unparseable version', async () => {
    mockedExeca.mockResolvedValueOnce({ stdout: 'something-weird' } as never)
    const result = await step.run(ctx)
    expect(result.status).toBe('failed')
    expect(result.message).toContain('Cannot parse')
  })
})
