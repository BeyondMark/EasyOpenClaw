import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { PipelineContext } from '../types.js'

vi.mock('node:fs/promises', () => ({
  default: {
    copyFile: vi.fn(),
    unlink: vi.fn(),
  },
}))

import node_fs_promises from 'node:fs/promises'
import { RestoreConfigStep } from './restore-config.js'

const mockedCopyFile = vi.mocked(node_fs_promises.copyFile)
const mockedUnlink = vi.mocked(node_fs_promises.unlink)

function makeCtx(stepData?: Map<string, unknown>): PipelineContext {
  return {
    platform: {} as PipelineContext['platform'],
    dataDir: '/tmp/easyclaw',
    instanceDir: '/tmp/easyclaw/instances/default',
    config: {},
    stepData: stepData ?? new Map(),
    signal: AbortSignal.timeout(5000),
    emit: vi.fn(),
  }
}

describe('RestoreConfigStep', () => {
  const step = new RestoreConfigStep()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('has correct metadata', () => {
    expect(step.id).toBe('restore-config')
    expect(step.name).toBe('Restore Configuration')
    expect(step.failurePolicy).toBe('skip')
  })

  it('returns skipped when no backup path exists', async () => {
    const result = await step.run(makeCtx())

    expect(result.status).toBe('skipped')
    expect(result.message).toContain('No backup to restore')
  })

  it('restores config from backup and cleans up', async () => {
    mockedCopyFile.mockResolvedValueOnce(undefined)
    mockedUnlink.mockResolvedValueOnce(undefined)

    const stepData = new Map<string, unknown>([
      ['configBackupPath', '/tmp/easyclaw/instances/default/config.json5.bak.123'],
    ])
    const result = await step.run(makeCtx(stepData))

    expect(mockedCopyFile).toHaveBeenCalledWith(
      '/tmp/easyclaw/instances/default/config.json5.bak.123',
      '/tmp/easyclaw/instances/default/config.json5',
    )
    expect(mockedUnlink).toHaveBeenCalledWith('/tmp/easyclaw/instances/default/config.json5.bak.123')
    expect(result.status).toBe('success')
    expect(result.message).toContain('restored from backup')
  })

  it('still succeeds if backup cleanup fails', async () => {
    mockedCopyFile.mockResolvedValueOnce(undefined)
    mockedUnlink.mockRejectedValueOnce(new Error('unlink failed'))

    const stepData = new Map<string, unknown>([
      ['configBackupPath', '/tmp/easyclaw/instances/default/config.json5.bak.123'],
    ])
    const result = await step.run(makeCtx(stepData))

    expect(result.status).toBe('success')
  })

  it('returns failed when copy fails', async () => {
    mockedCopyFile.mockRejectedValueOnce(new Error('Permission denied'))

    const stepData = new Map<string, unknown>([
      ['configBackupPath', '/tmp/easyclaw/instances/default/config.json5.bak.123'],
    ])
    const result = await step.run(makeCtx(stepData))

    expect(result.status).toBe('failed')
    expect(result.message).toContain('Restore failed')
    expect(result.message).toContain('Permission denied')
  })
})
