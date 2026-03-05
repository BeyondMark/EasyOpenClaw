import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import node_fs from 'node:fs'
import node_path from 'node:path'
import node_os from 'node:os'
import JSON5 from 'json5'
import { AiRepairer } from './ai-repairer.js'
import type { AiRepairerDeps } from './ai-repairer.js'
import { ConfigManager } from './config-manager.js'
import type {
  AiRepairAction,
  AiRepairLimits,
  ConfigFile,
  LlmProviderConfig,
} from '../shared/types.js'

// Subclass to mock the LLM call
class TestableAiRepairer extends AiRepairer {
  mockLlmResponse: { diagnosis: string; actions: AiRepairAction[] } | null = null
  mockLlmError: Error | null = null

  protected override async _callLlm(): Promise<{
    diagnosis: string
    actions: AiRepairAction[]
  }> {
    if (this.mockLlmError) {
      throw this.mockLlmError
    }
    if (!this.mockLlmResponse) {
      throw new Error('LLM call failed')
    }
    return this.mockLlmResponse
  }
}

const TEST_LLM_CONFIG: LlmProviderConfig = {
  id: 'test-provider',
  name: 'Test LLM',
  protocol: 'anthropic',
  baseUrl: 'https://api.anthropic.com',
  apiKeyRef: 'anthropic_key',
  priority: 1,
  enabled: true,
}

let tmpDir: string
let configPath: string
let configManager: ConfigManager

function writeTestConfig(config: ConfigFile): void {
  node_fs.writeFileSync(configPath, JSON5.stringify(config, null, 2))
}

function createDeps(overrides?: Partial<AiRepairerDeps>): AiRepairerDeps {
  return {
    configManager,
    getLlmConfig: () => TEST_LLM_CONFIG,
    getApiKey: async () => 'sk-test-key-123',
    ...overrides,
  }
}

function createRepairer(
  depsOverrides?: Partial<AiRepairerDeps>,
  limitsOverrides?: Partial<AiRepairLimits>,
): TestableAiRepairer {
  return new TestableAiRepairer(createDeps(depsOverrides), limitsOverrides)
}

beforeEach(() => {
  tmpDir = node_fs.mkdtempSync(node_path.join(node_os.tmpdir(), 'easyclaw-ai-repairer-test-'))
  configPath = node_path.join(tmpDir, 'config.json5')
  configManager = new ConfigManager(configPath)

  const defaultConfig: ConfigFile = {
    _version: 1,
    _lastModifiedBy: 'daemon',
    _lastModifiedAt: Date.now(),
    gateway: { port: 18789, bind: '0.0.0.0' },
  }
  writeTestConfig(defaultConfig)
})

afterEach(() => {
  node_fs.rmSync(tmpDir, { recursive: true, force: true })
})

describe('AiRepairer', () => {
  describe('checkAvailability', () => {
    it('returns true when LLM config and API key exist', async () => {
      const repairer = createRepairer()
      const available = await repairer.checkAvailability()
      expect(available).toBe(true)
    })

    it('returns false when no LLM config', async () => {
      const repairer = createRepairer({ getLlmConfig: () => null })
      const available = await repairer.checkAvailability()
      expect(available).toBe(false)
    })

    it('returns false when API key missing', async () => {
      const repairer = createRepairer({ getApiKey: async () => null })
      const available = await repairer.checkAvailability()
      expect(available).toBe(false)
    })
  })

  describe('collectContext', () => {
    it('includes stderr and exit code', () => {
      const repairer = createRepairer()
      const ctx = repairer.collectContext('Error: EADDRINUSE', 1)
      expect(ctx.stderr).toBe('Error: EADDRINUSE')
      expect(ctx.exitCode).toBe(1)
    })

    it('includes current config', () => {
      const repairer = createRepairer()
      const ctx = repairer.collectContext('some error', 1)
      expect(ctx.config).toBeDefined()
      expect(ctx.config.gateway).toEqual({ port: 18789, bind: '0.0.0.0' })
    })

    it('includes system info', () => {
      const repairer = createRepairer()
      const ctx = repairer.collectContext('some error', 1)
      expect(ctx.systemInfo).toBeDefined()
      expect(ctx.systemInfo.platform).toBe(process.platform)
      expect(ctx.systemInfo.nodeVersion).toBe(process.version)
      expect(ctx.systemInfo.arch).toBe(process.arch)
    })
  })

  describe('validateActions', () => {
    it('accepts actions on allowed paths', () => {
      const repairer = createRepairer()
      const actions: AiRepairAction[] = [
        { type: 'config-change', path: 'gateway.port', value: 19000, reason: 'port conflict' },
      ]
      const result = repairer.validateActions(actions)
      expect(result.valid).toHaveLength(1)
      expect(result.rejected).toHaveLength(0)
    })

    it('rejects actions on forbidden paths', () => {
      const repairer = createRepairer()
      const actions: AiRepairAction[] = [
        {
          type: 'config-change',
          path: 'gateway.auth.token',
          value: 'new-token',
          reason: 'update auth',
        },
      ]
      const result = repairer.validateActions(actions)
      expect(result.valid).toHaveLength(0)
      expect(result.rejected).toHaveLength(1)
    })

    it('rejects actions on paths not in allowed list', () => {
      const repairer = createRepairer()
      const actions: AiRepairAction[] = [
        {
          type: 'config-change',
          path: 'some.unknown.path',
          value: 'something',
          reason: 'unknown field',
        },
      ]
      const result = repairer.validateActions(actions)
      expect(result.valid).toHaveLength(0)
      expect(result.rejected).toHaveLength(1)
    })

    it('supports wildcard matching in allowed list', () => {
      const repairer = createRepairer()
      const actions: AiRepairAction[] = [
        {
          type: 'config-change',
          path: 'agents.defaults.model',
          value: 'gpt-4',
          reason: 'change model',
        },
        {
          type: 'config-change',
          path: 'gateway.controlUi.enabled',
          value: true,
          reason: 'enable UI',
        },
      ]
      const result = repairer.validateActions(actions)
      expect(result.valid).toHaveLength(2)
      expect(result.rejected).toHaveLength(0)
    })

    it('supports wildcard matching in forbidden list', () => {
      const repairer = createRepairer()
      const actions: AiRepairAction[] = [
        {
          type: 'config-change',
          path: 'skills.entries.mySkill.apiKey',
          value: 'secret',
          reason: 'set key',
        },
        {
          type: 'config-change',
          path: 'skills.entries.mySkill.env',
          value: { FOO: 'bar' },
          reason: 'set env',
        },
      ]
      const result = repairer.validateActions(actions)
      expect(result.valid).toHaveLength(0)
      expect(result.rejected).toHaveLength(2)
    })

    it('returns both valid and rejected lists', () => {
      const repairer = createRepairer()
      const actions: AiRepairAction[] = [
        { type: 'config-change', path: 'gateway.port', value: 19000, reason: 'change port' },
        {
          type: 'config-change',
          path: 'gateway.auth.token',
          value: 'secret',
          reason: 'change token',
        },
        {
          type: 'config-change',
          path: 'agents.defaults.model',
          value: 'gpt-4',
          reason: 'change model',
        },
      ]
      const result = repairer.validateActions(actions)
      expect(result.valid).toHaveLength(2)
      expect(result.rejected).toHaveLength(1)
      expect(result.valid[0]!.path).toBe('gateway.port')
      expect(result.valid[1]!.path).toBe('agents.defaults.model')
      expect(result.rejected[0]!.path).toBe('gateway.auth.token')
    })
  })

  describe('repair', () => {
    it('backs up config before repair', async () => {
      const backupSpy = vi.spyOn(configManager, 'backupConfig')
      const repairer = createRepairer()
      repairer.mockLlmResponse = {
        diagnosis: 'Port conflict detected',
        actions: [
          { type: 'config-change', path: 'gateway.port', value: 19000, reason: 'port conflict' },
        ],
      }

      await repairer.repair('Error: EADDRINUSE', 1)
      expect(backupSpy).toHaveBeenCalled()
    })

    it('applies valid actions to config', async () => {
      const repairer = createRepairer()
      repairer.mockLlmResponse = {
        diagnosis: 'Port conflict detected',
        actions: [
          { type: 'config-change', path: 'gateway.port', value: 19000, reason: 'port conflict' },
        ],
      }

      const result = await repairer.repair('Error: EADDRINUSE', 1)
      expect(result.success).toBe(true)
      expect(result.actions).toHaveLength(1)
      expect(result.diagnosis).toBe('Port conflict detected')

      // Verify config was actually updated
      const updatedConfig = configManager.read()
      expect((updatedConfig.gateway as Record<string, unknown>).port).toBe(19000)
    })

    it('rolls back on failure when rollbackOnFailure is true', async () => {
      const repairer = createRepairer()
      repairer.mockLlmResponse = {
        diagnosis: 'Port conflict detected',
        actions: [
          { type: 'config-change', path: 'gateway.port', value: 19000, reason: 'port conflict' },
        ],
      }

      // Mock configManager.write to throw after backup
      const originalWrite = configManager.write.bind(configManager)
      let callCount = 0
      vi.spyOn(configManager, 'write').mockImplementation((...args) => {
        callCount++
        if (callCount === 1) {
          throw new Error('Write failed')
        }
        return originalWrite(...args)
      })

      const result = await repairer.repair('Error: EADDRINUSE', 1)
      expect(result.success).toBe(false)
      expect(result.rolledBack).toBe(true)
      expect(result.error).toBeDefined()
    })

    it('returns result with diagnosis and actions', async () => {
      const repairer = createRepairer()
      repairer.mockLlmResponse = {
        diagnosis: 'Gateway bind address is misconfigured',
        actions: [
          {
            type: 'config-change',
            path: 'gateway.bind',
            value: '127.0.0.1',
            reason: 'fix bind address',
          },
        ],
      }

      const result = await repairer.repair('Error: EADDRNOTAVAIL', 1)
      expect(result.success).toBe(true)
      expect(result.diagnosis).toBe('Gateway bind address is misconfigured')
      expect(result.actions).toHaveLength(1)
      expect(result.actions[0]!.path).toBe('gateway.bind')
    })

    it('returns error result when LLM unavailable', async () => {
      const repairer = createRepairer({ getLlmConfig: () => null })

      const result = await repairer.repair('Error: something broke', 1)
      expect(result.success).toBe(false)
      expect(result.error).toBeDefined()
      expect(result.actions).toHaveLength(0)
    })

    it('returns error result when all actions rejected', async () => {
      const repairer = createRepairer()
      repairer.mockLlmResponse = {
        diagnosis: 'Auth token needs updating',
        actions: [
          {
            type: 'config-change',
            path: 'gateway.auth.token',
            value: 'new-token',
            reason: 'update auth',
          },
        ],
      }

      const result = await repairer.repair('Error: auth failed', 1)
      expect(result.success).toBe(false)
      expect(result.error).toContain('rejected')
      expect(result.diagnosis).toBe('Auth token needs updating')
    })

    it('returns error result when LLM call throws', async () => {
      const repairer = createRepairer()
      repairer.mockLlmError = new Error('API rate limit exceeded')

      const result = await repairer.repair('Error: something broke', 1)
      expect(result.success).toBe(false)
      expect(result.error).toContain('API rate limit exceeded')
    })

    it('sets _lastModifiedBy to ai-repair when applying changes', async () => {
      const repairer = createRepairer()
      repairer.mockLlmResponse = {
        diagnosis: 'Port conflict detected',
        actions: [
          { type: 'config-change', path: 'gateway.port', value: 19000, reason: 'port conflict' },
        ],
      }

      await repairer.repair('Error: EADDRINUSE', 1)
      const updatedConfig = configManager.read()
      expect(updatedConfig._lastModifiedBy).toBe('ai-repair')
    })
  })
})
