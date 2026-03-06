import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PipelineContext, PlatformStrategy } from '../types.js'

vi.mock('node:fs/promises', () => ({
  mkdir: vi.fn(),
  access: vi.fn(),
}))

import { mkdir, access } from 'node:fs/promises'
import { InitWorkspaceStep } from './init-workspace.js'

const mockedMkdir = vi.mocked(mkdir)
const mockedAccess = vi.mocked(access)

function makeMockCtx(overrides?: Partial<PipelineContext>): PipelineContext {
  return {
    platform: {
      platform: 'darwin',
      checkPackageManager: vi.fn(),
      installPackageManager: vi.fn(),
      getInstallCommand: vi.fn(),
      getUninstallSteps: vi.fn(),
      getPythonCommand: vi.fn(),
    } as unknown as PlatformStrategy,
    dataDir: '/tmp/easyclaw',
    instanceDir: '/tmp/easyclaw/instances/default',
    config: {},
    stepData: new Map(),
    signal: AbortSignal.timeout(5000),
    emit: vi.fn(),
    ...overrides,
  }
}

describe('InitWorkspaceStep', () => {
  const step = new InitWorkspaceStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('init-workspace')
    expect(step.name).toBe('Initialize Workspace')
    expect(step.failurePolicy).toBe('abort')
  })

  it('creates dataDir and instanceDir when they do not exist', async () => {
    mockedAccess.mockRejectedValue(new Error('ENOENT'))
    mockedMkdir.mockResolvedValue(undefined)

    const ctx = makeMockCtx()
    const result = await step.run(ctx)

    expect(mockedMkdir).toHaveBeenCalledWith('/tmp/easyclaw', { recursive: true })
    expect(mockedMkdir).toHaveBeenCalledWith('/tmp/easyclaw/instances/default', { recursive: true })
    expect(result.status).toBe('success')
    expect(result.message).toContain('created')
  })

  it('succeeds when directories already exist', async () => {
    mockedAccess.mockResolvedValue(undefined)
    mockedMkdir.mockResolvedValue(undefined)

    const ctx = makeMockCtx()
    const result = await step.run(ctx)

    expect(result.status).toBe('success')
  })

  it('returns failed when mkdir throws', async () => {
    mockedAccess.mockRejectedValue(new Error('ENOENT'))
    mockedMkdir.mockRejectedValue(new Error('EPERM: operation not permitted'))

    const ctx = makeMockCtx()
    const result = await step.run(ctx)

    expect(result.status).toBe('failed')
    expect(result.message).toContain('EPERM')
  })
})
