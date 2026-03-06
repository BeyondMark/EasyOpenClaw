import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PipelineContext } from '../types.js'

vi.mock('node:fs/promises', () => ({
  default: {
    copyFile: vi.fn(),
  },
}))

import node_fs_promises from 'node:fs/promises'
import { BackupConfigStep } from './backup-config.js'

const mockedCopyFile = vi.mocked(node_fs_promises.copyFile)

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

describe('BackupConfigStep', () => {
  const step = new BackupConfigStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('backup-config')
    expect(step.name).toBe('Backup Configuration')
    expect(step.failurePolicy).toBe('abort')
  })

  it('copies config file and returns success', async () => {
    mockedCopyFile.mockResolvedValueOnce(undefined)
    const ctx = makeCtx()

    const result = await step.run(ctx)

    expect(mockedCopyFile).toHaveBeenCalledOnce()
    expect(result.status).toBe('success')
    expect(result.message).toContain('Backed up to')
    expect(result.data?.backupPath).toBeDefined()
    expect(ctx.stepData.get('configBackupPath')).toBeDefined()
  })

  it('returns skipped when config file does not exist (ENOENT)', async () => {
    const enoentError = Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
    mockedCopyFile.mockRejectedValueOnce(enoentError)

    const result = await step.run(makeCtx())

    expect(result.status).toBe('skipped')
    expect(result.message).toContain('No config to backup')
  })

  it('returns failed on other file system errors', async () => {
    const permError = Object.assign(new Error('Permission denied'), { code: 'EACCES' })
    mockedCopyFile.mockRejectedValueOnce(permError)

    const result = await step.run(makeCtx())

    expect(result.status).toBe('failed')
    expect(result.message).toContain('Backup failed')
    expect(result.message).toContain('Permission denied')
  })
})
