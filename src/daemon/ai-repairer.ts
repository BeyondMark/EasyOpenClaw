import node_fs from 'node:fs'
import type {
  AiRepairAction,
  AiRepairResult,
  AiRepairLimits,
  ConfigFile,
  LlmProviderConfig,
} from '../shared/types.js'
import { AI_REPAIR_LIMITS } from '../shared/constants.js'
import { ConfigManager } from './config-manager.js'

/**
 * Context gathered for the LLM to diagnose and repair Gateway issues.
 */
export interface RepairContext {
  stderr: string
  exitCode: number | null
  config: Record<string, unknown>
  systemInfo: {
    platform: string
    nodeVersion: string
    arch: string
  }
}

/**
 * Dependencies injected into AiRepairer for testability.
 */
export interface AiRepairerDeps {
  configManager: ConfigManager
  getLlmConfig: () => LlmProviderConfig | null
  getApiKey: (ref: string) => Promise<string | null>
}

/**
 * AI-powered repairer that uses LLM to diagnose Gateway issues
 * and apply safe config-only fixes within strict safety limits.
 */
export class AiRepairer {
  private readonly deps: AiRepairerDeps
  private readonly limits: AiRepairLimits

  constructor(deps: AiRepairerDeps, limits?: Partial<AiRepairLimits>) {
    this.deps = deps
    this.limits = { ...AI_REPAIR_LIMITS, ...limits }
  }

  /**
   * Check whether AI repair is available (LLM configured with a valid API key).
   */
  async checkAvailability(): Promise<boolean> {
    const llmConfig = this.deps.getLlmConfig()
    if (!llmConfig) {
      return false
    }

    const apiKey = await this.deps.getApiKey(llmConfig.apiKeyRef)
    if (!apiKey) {
      return false
    }

    return true
  }

  /**
   * Gather diagnostic context from stderr, exit code, current config, and system info.
   */
  collectContext(stderr: string, exitCode: number | null): RepairContext {
    const config = this.deps.configManager.read()

    // Strip metadata fields from the config sent to LLM
    const metadataKeys = new Set(['_version', '_lastModifiedBy', '_lastModifiedAt'])
    const configData: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(config)) {
      if (!metadataKeys.has(key)) {
        configData[key] = value
      }
    }

    return {
      stderr,
      exitCode,
      config: configData,
      systemInfo: {
        platform: process.platform,
        nodeVersion: process.version,
        arch: process.arch,
      },
    }
  }

  /**
   * Validate proposed repair actions against the safety limits.
   * Actions on forbidden paths are rejected; actions must also be on an allowed path.
   */
  validateActions(
    actions: AiRepairAction[],
  ): { valid: AiRepairAction[]; rejected: AiRepairAction[] } {
    const valid: AiRepairAction[] = []
    const rejected: AiRepairAction[] = []

    for (const action of actions) {
      if (this.isForbidden(action.path)) {
        rejected.push(action)
      } else if (this.isAllowed(action.path)) {
        valid.push(action)
      } else {
        rejected.push(action)
      }
    }

    return { valid, rejected }
  }

  /**
   * Run the full repair flow: check availability, collect context, call LLM,
   * validate and apply actions, with backup and rollback support.
   */
  async repair(stderr: string, exitCode: number | null): Promise<AiRepairResult> {
    // Check LLM availability
    const available = await this.checkAvailability()
    if (!available) {
      return {
        success: false,
        actions: [],
        diagnosis: '',
        error: 'AI repair unavailable: no LLM provider configured or API key missing',
      }
    }

    const llmConfig = this.deps.getLlmConfig()!
    const apiKey = (await this.deps.getApiKey(llmConfig.apiKeyRef))!

    // Collect context
    const context = this.collectContext(stderr, exitCode)

    // Backup config before making changes
    let backupPath: string | undefined
    if (this.limits.mustBackup) {
      backupPath = this.deps.configManager.backupConfig()
    }

    // Call LLM for diagnosis and repair actions
    let llmResult: { diagnosis: string; actions: AiRepairAction[] }
    try {
      llmResult = await this._callLlm(context, apiKey, llmConfig)
    } catch (err) {
      return {
        success: false,
        actions: [],
        diagnosis: '',
        error: `LLM call failed: ${err instanceof Error ? err.message : String(err)}`,
      }
    }

    // Validate the proposed actions
    const { valid, rejected } = this.validateActions(llmResult.actions)

    if (valid.length === 0) {
      const reason =
        rejected.length > 0
          ? `All ${rejected.length} proposed action(s) were rejected by safety limits`
          : 'LLM returned no repair actions'
      return {
        success: false,
        actions: [],
        diagnosis: llmResult.diagnosis,
        error: reason,
      }
    }

    // Apply valid actions to config
    try {
      const currentConfig = this.deps.configManager.read()
      const updatedConfig = this.applyActions(currentConfig, valid)
      this.deps.configManager.write(updatedConfig, currentConfig._version, 'ai-repair')
    } catch (err) {
      // Rollback if configured
      if (this.limits.rollbackOnFailure && backupPath) {
        this.restoreBackup(backupPath)
      }

      return {
        success: false,
        actions: valid,
        diagnosis: llmResult.diagnosis,
        error: `Failed to apply repair: ${err instanceof Error ? err.message : String(err)}`,
        rolledBack: this.limits.rollbackOnFailure,
      }
    }

    return {
      success: true,
      actions: valid,
      diagnosis: llmResult.diagnosis,
    }
  }

  /**
   * Call the LLM for diagnosis and repair suggestions.
   * This method is protected so tests can override it.
   */
  protected async _callLlm(
    _context: RepairContext,
    _apiKey: string,
    _config: LlmProviderConfig,
  ): Promise<{ diagnosis: string; actions: AiRepairAction[] }> {
    // Real implementation will call @anthropic-ai/sdk or openai SDK.
    // For now, throw to indicate it must be overridden or properly implemented.
    throw new Error('_callLlm not implemented')
  }

  /**
   * Check if a config path matches any pattern in the forbidden list.
   */
  private isForbidden(path: string): boolean {
    return this.limits.forbidden.some((pattern) => matchesPattern(pattern, path))
  }

  /**
   * Check if a config path matches any pattern in the allowed list.
   */
  private isAllowed(path: string): boolean {
    return this.limits.allowed.some((pattern) => matchesPattern(pattern, path))
  }

  /**
   * Apply a list of config-change actions to a config object.
   * Sets values at dot-notation paths.
   */
  private applyActions(config: ConfigFile, actions: AiRepairAction[]): ConfigFile {
    const updated = JSON.parse(JSON.stringify(config)) as ConfigFile

    for (const action of actions) {
      setNestedValue(updated, action.path, action.value)
    }

    return updated
  }

  /**
   * Restore config from a backup file.
   */
  private restoreBackup(backupPath: string): void {
    if (node_fs.existsSync(backupPath)) {
      const configPath = backupPath.replace(/\.bak\.\d+$/, '')
      node_fs.copyFileSync(backupPath, configPath)
    }
  }
}

/**
 * Match a config path against a glob-style pattern.
 * Supports '*' as a single-segment wildcard (matches any non-dot characters).
 */
function matchesPattern(pattern: string, path: string): boolean {
  if (pattern === path) {
    return true
  }

  if (pattern.includes('*')) {
    const regexStr = '^' + pattern.replace(/\./g, '\\.').replace(/\*/g, '[^.]+') + '$'
    const regex = new RegExp(regexStr)
    return regex.test(path)
  }

  return false
}

/**
 * Set a value at a dot-notation path in a nested object.
 */
function setNestedValue(obj: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split('.')
  let current: Record<string, unknown> = obj

  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i]!
    if (current[key] === undefined || typeof current[key] !== 'object' || current[key] === null) {
      current[key] = {}
    }
    current = current[key] as Record<string, unknown>
  }

  const lastKey = parts[parts.length - 1]!
  current[lastKey] = value
}
