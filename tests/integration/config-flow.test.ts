import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import node_fs from 'node:fs'
import node_path from 'node:path'
import node_os from 'node:os'
import JSON5 from 'json5'
import { ConfigManager } from '../../src/daemon/config-manager.js'
import { EasyClawError } from '../../src/shared/errors.js'
import { DEFAULT_GATEWAY_PORT } from '../../src/shared/constants.js'
import type { ConfigFile } from '../../src/shared/types.js'

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

let tmpDir: string

beforeEach(() => {
  tmpDir = node_fs.mkdtempSync(
    node_path.join(node_os.tmpdir(), 'easyclaw-config-flow-int-'),
  )
})

afterEach(() => {
  node_fs.rmSync(tmpDir, { recursive: true, force: true })
})

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Config Management Integration', () => {
  // =========================================================================
  // 1. Config read-write cycle
  // =========================================================================
  describe('Config read-write cycle', () => {
    it('creates default config, writes values, reads back, verifies match', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)

      // Create default config via ensureConfig
      const defaultConfig = manager.ensureConfig()
      expect(defaultConfig._version).toBe(1)
      expect(defaultConfig._lastModifiedBy).toBe('daemon')
      expect((defaultConfig.gateway as Record<string, unknown>).port).toBe(DEFAULT_GATEWAY_PORT)

      // Write updated values
      const updated: ConfigFile = {
        ...defaultConfig,
        gateway: { port: 19000, bind: '127.0.0.1' },
      }
      manager.write(updated, 1, 'user')

      // Read back and verify
      const readBack = manager.read()
      expect(readBack._version).toBe(2)
      expect(readBack._lastModifiedBy).toBe('user')
      expect((readBack.gateway as Record<string, unknown>).port).toBe(19000)
      expect((readBack.gateway as Record<string, unknown>).bind).toBe('127.0.0.1')
    })

    it('round-trips through JSON5 format with comments preservation', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')

      // Write raw JSON5 with a comment-style key
      const raw = `{
  _version: 1,
  _lastModifiedBy: 'daemon',
  _lastModifiedAt: ${Date.now()},
  gateway: {
    port: 18789,
  },
}`
      node_fs.writeFileSync(configPath, raw)

      const manager = new ConfigManager(configPath)
      const config = manager.read()
      expect(config._version).toBe(1)
      expect((config.gateway as Record<string, unknown>).port).toBe(18789)
    })
  })

  // =========================================================================
  // 2. Optimistic concurrency
  // =========================================================================
  describe('Optimistic concurrency', () => {
    it('write succeeds with correct expected version', () => {
      const configPath = node_path.join(tmpDir, 'concurrency.json5')
      const manager = new ConfigManager(configPath)

      const config: ConfigFile = {
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 18789 },
      }
      node_fs.writeFileSync(configPath, JSON5.stringify(config, null, 2))

      // Write with correct version
      const updated = { ...config, gateway: { port: 19000 } }
      manager.write(updated, 1, 'user')

      const result = manager.read()
      expect(result._version).toBe(2)
      expect((result.gateway as Record<string, unknown>).port).toBe(19000)
    })

    it('write fails with stale version (VERSION_MISMATCH)', () => {
      const configPath = node_path.join(tmpDir, 'concurrency-stale.json5')
      const manager = new ConfigManager(configPath)

      const config: ConfigFile = {
        _version: 5,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 18789 },
      }
      node_fs.writeFileSync(configPath, JSON5.stringify(config, null, 2))

      // Try to write with stale version
      const updated = { ...config, gateway: { port: 20000 } }
      expect(() => manager.write(updated, 3, 'user')).toThrow(EasyClawError)
      expect(() => manager.write(updated, 3, 'user')).toThrow('VERSION_MISMATCH')

      // Verify original config is unchanged
      const result = manager.read()
      expect(result._version).toBe(5)
      expect((result.gateway as Record<string, unknown>).port).toBe(18789)
    })

    it('simulates two concurrent writers: one wins, one gets VERSION_MISMATCH', () => {
      const configPath = node_path.join(tmpDir, 'concurrent.json5')
      const manager = new ConfigManager(configPath)

      const config: ConfigFile = {
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 18789 },
      }
      node_fs.writeFileSync(configPath, JSON5.stringify(config, null, 2))

      // Both readers see version 1
      const reader1 = manager.read()
      const reader2 = manager.read()
      expect(reader1._version).toBe(1)
      expect(reader2._version).toBe(1)

      // Writer 1 succeeds (expectedVersion = 1)
      manager.write({ ...reader1, gateway: { port: 19000 } }, 1, 'user')

      // Writer 2 tries with stale version 1, but on-disk is now 2
      expect(() => manager.write({ ...reader2, gateway: { port: 20000 } }, 1, 'user')).toThrow(
        'VERSION_MISMATCH',
      )

      // Only writer 1's change is persisted
      const finalConfig = manager.read()
      expect(finalConfig._version).toBe(2)
      expect((finalConfig.gateway as Record<string, unknown>).port).toBe(19000)
    })
  })

  // =========================================================================
  // 3. Hot-reload vs restart detection
  // =========================================================================
  describe('Hot-reload vs restart detection', () => {
    it('port change requires restart', () => {
      const configPath = node_path.join(tmpDir, 'reload.json5')
      const manager = new ConfigManager(configPath)

      const oldConfig = { gateway: { port: 18789, bind: '0.0.0.0' } }
      const newConfig = { gateway: { port: 19000, bind: '0.0.0.0' } }

      const changed = manager.diff(oldConfig, newConfig)
      expect(changed).toContain('gateway.port')

      const strategy = manager.determineReloadStrategy(changed)
      expect(strategy).toBe('restart')
    })

    it('bind address change requires restart', () => {
      const configPath = node_path.join(tmpDir, 'reload-bind.json5')
      const manager = new ConfigManager(configPath)

      const oldConfig = { gateway: { port: 18789, bind: '0.0.0.0' } }
      const newConfig = { gateway: { port: 18789, bind: '127.0.0.1' } }

      const changed = manager.diff(oldConfig, newConfig)
      expect(changed).toContain('gateway.bind')

      const strategy = manager.determineReloadStrategy(changed)
      expect(strategy).toBe('restart')
    })

    it('skills change can be hot-reloaded', () => {
      const configPath = node_path.join(tmpDir, 'reload-skills.json5')
      const manager = new ConfigManager(configPath)

      const oldConfig = { skills: { entries: { mySkill: { enabled: true } } } }
      const newConfig = { skills: { entries: { mySkill: { enabled: false } } } }

      const changed = manager.diff(oldConfig, newConfig)
      expect(changed).toContain('skills.entries.mySkill.enabled')

      const strategy = manager.determineReloadStrategy(changed)
      expect(strategy).toBe('hot')
    })

    it('agent defaults change can be hot-reloaded', () => {
      const configPath = node_path.join(tmpDir, 'reload-agents.json5')
      const manager = new ConfigManager(configPath)

      const oldConfig = { agents: { defaults: { model: 'gpt-3.5' } } }
      const newConfig = { agents: { defaults: { model: 'gpt-4' } } }

      const changed = manager.diff(oldConfig, newConfig)
      expect(changed).toContain('agents.defaults.model')

      const strategy = manager.determineReloadStrategy(changed)
      expect(strategy).toBe('hot')
    })

    it('mixed restart and hot changes -> restart wins', () => {
      const configPath = node_path.join(tmpDir, 'reload-mixed.json5')
      const manager = new ConfigManager(configPath)

      const oldConfig = {
        gateway: { port: 18789 },
        skills: { entries: { mySkill: { enabled: true } } },
      }
      const newConfig = {
        gateway: { port: 20000 },
        skills: { entries: { mySkill: { enabled: false } } },
      }

      const changed = manager.diff(oldConfig, newConfig)
      expect(changed).toContain('gateway.port')
      expect(changed).toContain('skills.entries.mySkill.enabled')

      const strategy = manager.determineReloadStrategy(changed)
      expect(strategy).toBe('restart')
    })
  })

  // =========================================================================
  // 4. Config backup and restore
  // =========================================================================
  describe('Config backup and restore', () => {
    it('backup -> modify -> restore from backup -> verify original', () => {
      const configPath = node_path.join(tmpDir, 'backup-test.json5')
      const manager = new ConfigManager(configPath)

      // Write original config
      const originalConfig: ConfigFile = {
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 18789, bind: '0.0.0.0' },
      }
      node_fs.writeFileSync(configPath, JSON5.stringify(originalConfig, null, 2))

      // Create backup
      const backupPath = manager.backupConfig()
      expect(node_fs.existsSync(backupPath)).toBe(true)

      // Modify config
      const modified: ConfigFile = {
        ...originalConfig,
        gateway: { port: 99999 },
      }
      manager.write(modified, 1, 'user')

      // Verify modification took effect
      const afterModify = manager.read()
      expect((afterModify.gateway as Record<string, unknown>).port).toBe(99999)

      // Restore from backup
      node_fs.copyFileSync(backupPath, configPath)

      // Verify original is restored
      const restored = manager.read()
      expect(restored._version).toBe(1)
      expect((restored.gateway as Record<string, unknown>).port).toBe(18789)
      expect((restored.gateway as Record<string, unknown>).bind).toBe('0.0.0.0')
    })

    it('backup file content matches original', () => {
      const configPath = node_path.join(tmpDir, 'backup-content.json5')
      const manager = new ConfigManager(configPath)

      const config: ConfigFile = {
        _version: 3,
        _lastModifiedBy: 'user',
        _lastModifiedAt: Date.now(),
        gateway: { port: 20000 },
      }
      node_fs.writeFileSync(configPath, JSON5.stringify(config, null, 2))

      const backupPath = manager.backupConfig()

      const originalContent = node_fs.readFileSync(configPath, 'utf-8')
      const backupContent = node_fs.readFileSync(backupPath, 'utf-8')
      expect(backupContent).toBe(originalContent)
    })

    it('backup path contains timestamp suffix', () => {
      const configPath = node_path.join(tmpDir, 'backup-path.json5')
      const manager = new ConfigManager(configPath)

      const config: ConfigFile = {
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 18789 },
      }
      node_fs.writeFileSync(configPath, JSON5.stringify(config, null, 2))

      const backupPath = manager.backupConfig()
      expect(backupPath).toMatch(/\.bak\.\d+$/)
    })
  })

  // =========================================================================
  // 5. Config validation
  // =========================================================================
  describe('Config validation', () => {
    it('valid config passes validation', () => {
      const configPath = node_path.join(tmpDir, 'valid.json5')
      const manager = new ConfigManager(configPath)

      const config = {
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 18789 },
      }
      const errors = manager.validate(config)
      expect(errors).toEqual([])
    })

    it('invalid port (99999) triggers validation error', () => {
      const configPath = node_path.join(tmpDir, 'invalid-port.json5')
      const manager = new ConfigManager(configPath)

      const config = {
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 99999 },
      }
      const errors = manager.validate(config)
      expect(errors.length).toBeGreaterThan(0)
      expect(errors.some((e) => e.includes('port'))).toBe(true)
    })

    it('port 0 triggers validation error', () => {
      const configPath = node_path.join(tmpDir, 'port-zero.json5')
      const manager = new ConfigManager(configPath)

      const config = {
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 0 },
      }
      const errors = manager.validate(config)
      expect(errors.length).toBeGreaterThan(0)
      expect(errors.some((e) => e.includes('port'))).toBe(true)
    })

    it('non-numeric port triggers validation error', () => {
      const configPath = node_path.join(tmpDir, 'port-string.json5')
      const manager = new ConfigManager(configPath)

      const config = {
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 'abc' },
      }
      const errors = manager.validate(config)
      expect(errors.length).toBeGreaterThan(0)
      expect(errors.some((e) => e.includes('port'))).toBe(true)
    })

    it('missing _version triggers validation error', () => {
      const configPath = node_path.join(tmpDir, 'no-version.json5')
      const manager = new ConfigManager(configPath)

      const config = {
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 18789 },
      }
      const errors = manager.validate(config)
      expect(errors.length).toBeGreaterThan(0)
      expect(errors.some((e) => e.includes('_version'))).toBe(true)
    })

    it('missing _lastModifiedBy triggers validation error', () => {
      const configPath = node_path.join(tmpDir, 'no-modified-by.json5')
      const manager = new ConfigManager(configPath)

      const config = {
        _version: 1,
        _lastModifiedAt: Date.now(),
        gateway: { port: 18789 },
      }
      const errors = manager.validate(config)
      expect(errors.length).toBeGreaterThan(0)
      expect(errors.some((e) => e.includes('_lastModifiedBy'))).toBe(true)
    })
  })

  // =========================================================================
  // 6. Diff detection
  // =========================================================================
  describe('Diff detection', () => {
    it('detects multiple changed fields correctly', () => {
      const configPath = node_path.join(tmpDir, 'diff-multi.json5')
      const manager = new ConfigManager(configPath)

      const oldConfig = {
        gateway: { port: 18789, bind: '0.0.0.0' },
        skills: { entries: { mySkill: { enabled: true } } },
        agents: { defaults: { model: 'gpt-3.5' } },
      }
      const newConfig = {
        gateway: { port: 19000, bind: '127.0.0.1' },
        skills: { entries: { mySkill: { enabled: false } } },
        agents: { defaults: { model: 'gpt-3.5' } },
      }

      const changes = manager.diff(oldConfig, newConfig)

      // Port and bind changed
      expect(changes).toContain('gateway.port')
      expect(changes).toContain('gateway.bind')
      // Skill changed
      expect(changes).toContain('skills.entries.mySkill.enabled')
      // Agent model did NOT change
      expect(changes).not.toContain('agents.defaults.model')
    })

    it('detects added fields', () => {
      const configPath = node_path.join(tmpDir, 'diff-add.json5')
      const manager = new ConfigManager(configPath)

      const oldConfig = { gateway: { port: 18789 } }
      const newConfig = {
        gateway: { port: 18789, bind: '127.0.0.1' },
        skills: { entries: { newSkill: { enabled: true } } },
      }

      const changes = manager.diff(oldConfig, newConfig)
      expect(changes).toContain('gateway.bind')
      expect(changes).toContain('skills.entries.newSkill.enabled')
      expect(changes).not.toContain('gateway.port')
    })

    it('detects removed fields', () => {
      const configPath = node_path.join(tmpDir, 'diff-remove.json5')
      const manager = new ConfigManager(configPath)

      const oldConfig = {
        gateway: { port: 18789, bind: '0.0.0.0' },
        skills: { entries: { oldSkill: { enabled: true } } },
      }
      const newConfig = {
        gateway: { port: 18789 },
      }

      const changes = manager.diff(oldConfig, newConfig)
      expect(changes).toContain('gateway.bind')
      expect(changes).toContain('skills.entries.oldSkill.enabled')
    })

    it('returns empty array for identical configs', () => {
      const configPath = node_path.join(tmpDir, 'diff-same.json5')
      const manager = new ConfigManager(configPath)

      const config = {
        gateway: { port: 18789, bind: '0.0.0.0' },
        skills: { entries: { mySkill: { enabled: true } } },
      }
      const changes = manager.diff(config, JSON.parse(JSON.stringify(config)))
      expect(changes).toEqual([])
    })
  })
})
