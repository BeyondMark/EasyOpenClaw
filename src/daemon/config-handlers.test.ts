import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  handleConfigGet,
  handleConfigSet,
  handleConfigValidate,
  handleConfigReload,
  getNestedValue,
  setNestedValue,
} from './config-handlers.js'
import type { ConfigManager } from './config-manager.js'
import type { ConfigFile } from '../shared/types.js'
import { EasyClawError } from '../shared/errors.js'

// ── Mock factory ────────────────────────────────────────────────────

function createMockConfigManager(overrides: Partial<ConfigManager> = {}): ConfigManager {
  const base: ConfigFile = {
    _version: 1,
    _lastModifiedBy: 'daemon',
    _lastModifiedAt: 1000,
    gateway: { port: 18789 },
  }

  return {
    read: vi.fn(() => base),
    write: vi.fn(),
    validate: vi.fn(() => []),
    diff: vi.fn((_old: Record<string, unknown>, _new: Record<string, unknown>) => []),
    determineReloadStrategy: vi.fn(() => 'hot' as const),
    backupConfig: vi.fn(() => '/tmp/backup'),
    ensureConfig: vi.fn(() => base),
    ...overrides,
  } as unknown as ConfigManager
}

// ── getNestedValue / setNestedValue ─────────────────────────────────

describe('getNestedValue', () => {
  it('returns top-level value', () => {
    const obj = { name: 'test' }
    expect(getNestedValue(obj, 'name')).toBe('test')
  })

  it('returns deeply nested value', () => {
    const obj = { gateway: { tailscale: { enabled: true } } }
    expect(getNestedValue(obj, 'gateway.tailscale.enabled')).toBe(true)
  })

  it('returns undefined for missing path', () => {
    const obj = { gateway: { port: 18789 } }
    expect(getNestedValue(obj, 'gateway.nonexistent')).toBeUndefined()
  })

  it('returns undefined when intermediate is not an object', () => {
    const obj = { gateway: 'not-an-object' }
    expect(getNestedValue(obj, 'gateway.port')).toBeUndefined()
  })

  it('returns undefined when intermediate is null', () => {
    const obj = { gateway: null }
    expect(getNestedValue(obj as Record<string, unknown>, 'gateway.port')).toBeUndefined()
  })
})

describe('setNestedValue', () => {
  it('sets top-level value', () => {
    const obj: Record<string, unknown> = {}
    setNestedValue(obj, 'name', 'test')
    expect(obj.name).toBe('test')
  })

  it('sets deeply nested value', () => {
    const obj: Record<string, unknown> = { gateway: { port: 18789 } }
    setNestedValue(obj, 'gateway.port', 19000)
    expect((obj.gateway as Record<string, unknown>).port).toBe(19000)
  })

  it('creates intermediate objects when missing', () => {
    const obj: Record<string, unknown> = {}
    setNestedValue(obj, 'gateway.tailscale.enabled', true)
    expect(
      ((obj.gateway as Record<string, unknown>).tailscale as Record<string, unknown>).enabled,
    ).toBe(true)
  })

  it('overwrites non-object intermediate with object', () => {
    const obj: Record<string, unknown> = { gateway: 'old-string' }
    setNestedValue(obj, 'gateway.port', 18789)
    expect((obj.gateway as Record<string, unknown>).port).toBe(18789)
  })
})

// ── handleConfigGet ─────────────────────────────────────────────────

describe('handleConfigGet', () => {
  it('returns full config when no path is provided', async () => {
    const cm = createMockConfigManager()
    const res = await handleConfigGet(cm)

    expect(res.ok).toBe(true)
    if (res.ok) {
      const data = res.data as ConfigFile
      expect(data._version).toBe(1)
      expect(data.gateway).toEqual({ port: 18789 })
    }
  })

  it('returns full config when path is empty string', async () => {
    const cm = createMockConfigManager()
    const res = await handleConfigGet(cm, '')

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect((res.data as ConfigFile)._version).toBe(1)
    }
  })

  it('returns nested value by dot-notation path', async () => {
    const cm = createMockConfigManager()
    const res = await handleConfigGet(cm, 'gateway.port')

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data).toBe(18789)
    }
  })

  it('returns undefined (ok:true) for non-existent path', async () => {
    const cm = createMockConfigManager()
    const res = await handleConfigGet(cm, 'nonexistent.deep.path')

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data).toBeUndefined()
    }
  })

  it('returns error when configManager.read() throws EasyClawError', async () => {
    const cm = createMockConfigManager({
      read: vi.fn(() => {
        throw new EasyClawError('Config file not found', 'CONFIG_NOT_FOUND')
      }),
    })
    const res = await handleConfigGet(cm)

    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('CONFIG_NOT_FOUND')
      expect(res.error).toContain('Config file not found')
    }
  })

  it('returns generic error when configManager.read() throws unexpected error', async () => {
    const cm = createMockConfigManager({
      read: vi.fn(() => {
        throw new Error('disk failure')
      }),
    })
    const res = await handleConfigGet(cm)

    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('CONFIG_GET_FAILED')
      expect(res.error).toContain('disk failure')
    }
  })
})

// ── handleConfigSet ─────────────────────────────────────────────────

describe('handleConfigSet', () => {
  it('writes value and returns reloadStrategy', async () => {
    const writeFn = vi.fn()
    const cm = createMockConfigManager({
      write: writeFn,
      diff: vi.fn(() => ['gateway.port']),
      determineReloadStrategy: vi.fn(() => 'restart' as const),
    })

    const res = await handleConfigSet(cm, 'gateway.port', 19000, 1)

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data).toEqual({ reloadStrategy: 'restart' })
    }

    expect(writeFn).toHaveBeenCalledOnce()
    const writtenConfig = writeFn.mock.calls[0]![0] as ConfigFile
    expect((writtenConfig.gateway as Record<string, unknown>).port).toBe(19000)
    expect(writeFn.mock.calls[0]![1]).toBe(1) // expectedVersion
    expect(writeFn.mock.calls[0]![2]).toBe('user') // modifiedBy
  })

  it('returns hot strategy for non-restart fields', async () => {
    const cm = createMockConfigManager({
      diff: vi.fn(() => ['skills.entries.mySkill']),
      determineReloadStrategy: vi.fn(() => 'hot' as const),
    })

    const res = await handleConfigSet(cm, 'skills.entries.mySkill', { enabled: true }, 1)

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data).toEqual({ reloadStrategy: 'hot' })
    }
  })

  it('returns error on version mismatch', async () => {
    const cm = createMockConfigManager({
      write: vi.fn(() => {
        throw new EasyClawError('VERSION_MISMATCH: expected 5, found 1', 'VERSION_MISMATCH')
      }),
    })

    const res = await handleConfigSet(cm, 'gateway.port', 19000, 5)

    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('VERSION_MISMATCH')
      expect(res.error).toContain('VERSION_MISMATCH')
    }
  })

  it('returns error on validation failure', async () => {
    const cm = createMockConfigManager({
      validate: vi.fn(() => ['gateway.port must be a number']),
    })

    const res = await handleConfigSet(cm, 'gateway.port', 'invalid', 1)

    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('VALIDATION_FAILED')
      expect(res.error).toContain('gateway.port must be a number')
    }
  })

  it('does not write when validation fails', async () => {
    const writeFn = vi.fn()
    const cm = createMockConfigManager({
      write: writeFn,
      validate: vi.fn(() => ['invalid field']),
    })

    await handleConfigSet(cm, 'gateway.port', 'bad', 1)

    expect(writeFn).not.toHaveBeenCalled()
  })

  it('creates nested path that did not exist', async () => {
    const writeFn = vi.fn()
    const cm = createMockConfigManager({
      write: writeFn,
    })

    const res = await handleConfigSet(cm, 'gateway.tailscale.enabled', true, 1)

    expect(res.ok).toBe(true)
    const writtenConfig = writeFn.mock.calls[0]![0] as Record<string, unknown>
    const gateway = writtenConfig.gateway as Record<string, unknown>
    const tailscale = gateway.tailscale as Record<string, unknown>
    expect(tailscale.enabled).toBe(true)
  })
})

// ── handleConfigValidate ────────────────────────────────────────────

describe('handleConfigValidate', () => {
  it('returns valid:true for valid config', async () => {
    const cm = createMockConfigManager({
      validate: vi.fn(() => []),
    })

    const res = await handleConfigValidate(cm, {
      _version: 1,
      _lastModifiedBy: 'daemon',
      _lastModifiedAt: Date.now(),
      gateway: { port: 18789 },
    })

    expect(res.ok).toBe(true)
    if (res.ok) {
      const data = res.data as { valid: boolean; errors: string[] }
      expect(data.valid).toBe(true)
      expect(data.errors).toEqual([])
    }
  })

  it('returns valid:false with error list for invalid config', async () => {
    const cm = createMockConfigManager({
      validate: vi.fn(() => ['gateway.port must be a number', 'Missing required field: _version']),
    })

    const res = await handleConfigValidate(cm, { gateway: { port: 'bad' } })

    expect(res.ok).toBe(true)
    if (res.ok) {
      const data = res.data as { valid: boolean; errors: string[] }
      expect(data.valid).toBe(false)
      expect(data.errors).toHaveLength(2)
    }
  })

  it('returns error when validate throws', async () => {
    const cm = createMockConfigManager({
      validate: vi.fn(() => {
        throw new Error('unexpected')
      }),
    })

    const res = await handleConfigValidate(cm, {})

    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('CONFIG_VALIDATE_FAILED')
    }
  })
})

// ── handleConfigReload ──────────────────────────────────────────────

describe('handleConfigReload', () => {
  let originalKill: typeof process.kill

  beforeEach(() => {
    originalKill = process.kill
    process.kill = vi.fn() as unknown as typeof process.kill
  })

  afterEach(() => {
    process.kill = originalKill
  })

  it('sends SIGHUP for hot reload strategy', async () => {
    const cm = createMockConfigManager({
      determineReloadStrategy: vi.fn(() => 'hot' as const),
    })
    const triggerRestart = vi.fn()

    const res = await handleConfigReload(cm, 12345, triggerRestart)

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data).toEqual({ strategy: 'hot' })
    }
    expect(process.kill).toHaveBeenCalledWith(12345, 'SIGHUP')
    expect(triggerRestart).not.toHaveBeenCalled()
  })

  it('calls triggerRestart for restart strategy', async () => {
    const cm = createMockConfigManager({
      diff: vi.fn(() => ['gateway.port']),
      determineReloadStrategy: vi.fn(() => 'restart' as const),
    })
    const triggerRestart = vi.fn(async () => {})

    const res = await handleConfigReload(cm, 12345, triggerRestart)

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data).toEqual({ strategy: 'restart' })
    }
    expect(triggerRestart).toHaveBeenCalledOnce()
    expect(process.kill).not.toHaveBeenCalled()
  })

  it('returns error when gateway is not running and strategy is hot', async () => {
    const cm = createMockConfigManager({
      determineReloadStrategy: vi.fn(() => 'hot' as const),
    })
    const triggerRestart = vi.fn()

    const res = await handleConfigReload(cm, null, triggerRestart)

    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('GATEWAY_NOT_RUNNING')
    }
  })

  it('returns error when configManager.read() throws', async () => {
    const cm = createMockConfigManager({
      read: vi.fn(() => {
        throw new EasyClawError('Config file not found', 'CONFIG_NOT_FOUND')
      }),
    })
    const triggerRestart = vi.fn()

    const res = await handleConfigReload(cm, 12345, triggerRestart)

    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('CONFIG_NOT_FOUND')
    }
  })

  it('returns error when triggerRestart throws', async () => {
    const cm = createMockConfigManager({
      diff: vi.fn(() => ['gateway.port']),
      determineReloadStrategy: vi.fn(() => 'restart' as const),
    })
    const triggerRestart = vi.fn(async () => {
      throw new Error('restart failed')
    })

    const res = await handleConfigReload(cm, 12345, triggerRestart)

    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('CONFIG_RELOAD_FAILED')
      expect(res.error).toContain('restart failed')
    }
  })
})
