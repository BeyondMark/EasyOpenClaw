import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import node_fs from 'node:fs'
import node_path from 'node:path'
import node_os from 'node:os'
import JSON5 from 'json5'
import { ConfigManager } from './config-manager.js'
import { EasyClawError } from '../shared/errors.js'
import { DEFAULT_GATEWAY_PORT } from '../shared/constants.js'
import type { ConfigFile } from '../shared/types.js'

let tmpDir: string

beforeEach(() => {
  tmpDir = node_fs.mkdtempSync(node_path.join(node_os.tmpdir(), 'easyclaw-config-test-'))
})

afterEach(() => {
  node_fs.rmSync(tmpDir, { recursive: true, force: true })
})

describe('ConfigManager', () => {
  describe('read/write', () => {
    it('reads JSON5 config file', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const config: ConfigFile = {
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 18789 },
      }
      node_fs.writeFileSync(configPath, JSON5.stringify(config, null, 2))

      const manager = new ConfigManager(configPath)
      const result = manager.read()
      expect(result._version).toBe(1)
      expect(result._lastModifiedBy).toBe('daemon')
      expect(result.gateway).toEqual({ port: 18789 })
    })

    it('writes config with version increment', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const config: ConfigFile = {
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: 1000,
        gateway: { port: 18789 },
      }
      node_fs.writeFileSync(configPath, JSON5.stringify(config, null, 2))

      const manager = new ConfigManager(configPath)
      const updated: ConfigFile = {
        ...config,
        gateway: { port: 19000 },
      }
      manager.write(updated, 1, 'user')

      const result = manager.read()
      expect(result._version).toBe(2)
      expect(result._lastModifiedBy).toBe('user')
      expect(result._lastModifiedAt).toBeGreaterThan(1000)
      expect(result.gateway).toEqual({ port: 19000 })
    })

    it('throws on version mismatch (optimistic concurrency)', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const config: ConfigFile = {
        _version: 3,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 18789 },
      }
      node_fs.writeFileSync(configPath, JSON5.stringify(config, null, 2))

      const manager = new ConfigManager(configPath)
      expect(() => manager.write(config, 1, 'user')).toThrow(EasyClawError)
      expect(() => manager.write(config, 1, 'user')).toThrow('VERSION_MISMATCH')
    })

    it('creates parent directories if needed', () => {
      const configPath = node_path.join(tmpDir, 'nested', 'deep', 'config.json5')
      const manager = new ConfigManager(configPath)
      const config = ConfigManager.createDefault()

      manager.write(config, 0, 'daemon')

      expect(node_fs.existsSync(configPath)).toBe(true)
      const result = manager.read()
      expect(result._version).toBe(1)
    })
  })

  describe('validate', () => {
    it('returns empty array for valid config', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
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

    it('returns error for port out of range', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)
      const errors = manager.validate({
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 70000 },
      })
      expect(errors.length).toBeGreaterThan(0)
      expect(errors.some((e) => e.includes('port'))).toBe(true)
    })

    it('returns error for port not a number', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)
      const errors = manager.validate({
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 'abc' },
      })
      expect(errors.length).toBeGreaterThan(0)
      expect(errors.some((e) => e.includes('port'))).toBe(true)
    })

    it('returns error for missing required metadata fields', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)
      const errors = manager.validate({
        gateway: { port: 18789 },
      })
      expect(errors.length).toBeGreaterThan(0)
      expect(errors.some((e) => e.includes('_version'))).toBe(true)
    })
  })

  describe('diff', () => {
    it('detects changed top-level fields', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)
      const oldConfig = { name: 'old' }
      const newConfig = { name: 'new' }
      const changes = manager.diff(oldConfig, newConfig)
      expect(changes).toContain('name')
    })

    it('detects changed nested fields', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)
      const oldConfig = { gateway: { port: 18789, bind: '0.0.0.0' } }
      const newConfig = { gateway: { port: 19000, bind: '0.0.0.0' } }
      const changes = manager.diff(oldConfig, newConfig)
      expect(changes).toContain('gateway.port')
      expect(changes).not.toContain('gateway.bind')
    })

    it('detects added fields', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)
      const oldConfig = { gateway: { port: 18789 } }
      const newConfig = { gateway: { port: 18789, bind: '127.0.0.1' } }
      const changes = manager.diff(oldConfig, newConfig)
      expect(changes).toContain('gateway.bind')
    })

    it('detects removed fields', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)
      const oldConfig = { gateway: { port: 18789, bind: '127.0.0.1' } }
      const newConfig = { gateway: { port: 18789 } }
      const changes = manager.diff(oldConfig, newConfig)
      expect(changes).toContain('gateway.bind')
    })

    it('returns empty array for identical configs', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)
      const config = { gateway: { port: 18789 }, name: 'test' }
      const changes = manager.diff(config, { ...config })
      expect(changes).toEqual([])
    })
  })

  describe('determineReloadStrategy', () => {
    it('returns restart for gateway.port change', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)
      expect(manager.determineReloadStrategy(['gateway.port'])).toBe('restart')
    })

    it('returns restart for gateway.bind change', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)
      expect(manager.determineReloadStrategy(['gateway.bind'])).toBe('restart')
    })

    it('returns hot for skills.entries changes', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)
      expect(manager.determineReloadStrategy(['skills.entries.mySkill'])).toBe('hot')
    })

    it('returns hot for agents.defaults changes', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)
      expect(manager.determineReloadStrategy(['agents.defaults.model'])).toBe('hot')
    })

    it('returns restart when any restart-required field is in the list', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)
      expect(
        manager.determineReloadStrategy([
          'skills.entries.mySkill',
          'gateway.port',
          'agents.defaults.model',
        ]),
      ).toBe('restart')
    })

    it('returns restart for gateway.tailscale.* wildcard match', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const manager = new ConfigManager(configPath)
      expect(manager.determineReloadStrategy(['gateway.tailscale.enabled'])).toBe('restart')
      expect(manager.determineReloadStrategy(['gateway.tailscale.hostname'])).toBe('restart')
    })
  })

  describe('backupConfig', () => {
    it('creates backup file with timestamp suffix', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const config: ConfigFile = {
        _version: 1,
        _lastModifiedBy: 'daemon',
        _lastModifiedAt: Date.now(),
        gateway: { port: 18789 },
      }
      node_fs.writeFileSync(configPath, JSON5.stringify(config, null, 2))

      const manager = new ConfigManager(configPath)
      const backupPath = manager.backupConfig()

      expect(backupPath).toMatch(/config\.json5\.bak\.\d+$/)
      expect(node_fs.existsSync(backupPath)).toBe(true)
    })

    it('backup contains same content as original', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const config: ConfigFile = {
        _version: 2,
        _lastModifiedBy: 'user',
        _lastModifiedAt: Date.now(),
        gateway: { port: 19000 },
      }
      node_fs.writeFileSync(configPath, JSON5.stringify(config, null, 2))

      const manager = new ConfigManager(configPath)
      const backupPath = manager.backupConfig()

      const original = node_fs.readFileSync(configPath, 'utf-8')
      const backup = node_fs.readFileSync(backupPath, 'utf-8')
      expect(backup).toBe(original)
    })
  })

  describe('ensureConfig', () => {
    it('returns existing config if file exists', () => {
      const configPath = node_path.join(tmpDir, 'config.json5')
      const config: ConfigFile = {
        _version: 5,
        _lastModifiedBy: 'user',
        _lastModifiedAt: Date.now(),
        gateway: { port: 20000 },
      }
      node_fs.writeFileSync(configPath, JSON5.stringify(config, null, 2))

      const manager = new ConfigManager(configPath)
      const result = manager.ensureConfig()
      expect(result._version).toBe(5)
      expect(result.gateway).toEqual({ port: 20000 })
    })

    it('creates default config if file missing', () => {
      const configPath = node_path.join(tmpDir, 'nonexistent.json5')
      const manager = new ConfigManager(configPath)
      const result = manager.ensureConfig()
      expect(result._version).toBe(1)
      expect(result._lastModifiedBy).toBe('daemon')
      expect(node_fs.existsSync(configPath)).toBe(true)
    })

    it('default config has valid metadata', () => {
      const configPath = node_path.join(tmpDir, 'new-config.json5')
      const manager = new ConfigManager(configPath)
      const result = manager.ensureConfig()
      expect(typeof result._version).toBe('number')
      expect(typeof result._lastModifiedBy).toBe('string')
      expect(typeof result._lastModifiedAt).toBe('number')
      expect(result._lastModifiedAt).toBeGreaterThan(0)
    })
  })

  describe('createDefault', () => {
    it('has _version 1', () => {
      const config = ConfigManager.createDefault()
      expect(config._version).toBe(1)
    })

    it('has _lastModifiedBy daemon', () => {
      const config = ConfigManager.createDefault()
      expect(config._lastModifiedBy).toBe('daemon')
    })

    it('has gateway.port set to default', () => {
      const config = ConfigManager.createDefault()
      expect((config.gateway as Record<string, unknown>).port).toBe(DEFAULT_GATEWAY_PORT)
    })
  })
})
