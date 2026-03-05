import node_fs from 'node:fs'
import node_path from 'node:path'
import JSON5 from 'json5'
import type { ConfigFile } from '../shared/types.js'
import { EasyClawError } from '../shared/errors.js'
import { RESTART_REQUIRED_FIELDS, DEFAULT_GATEWAY_PORT } from '../shared/constants.js'

/**
 * Manages reading, writing, validating, and versioning JSON5 config files
 * with optimistic concurrency control and hot-reload determination.
 */
export class ConfigManager {
  private readonly configPath: string

  constructor(configPath: string) {
    this.configPath = configPath
  }

  /**
   * Read and parse the JSON5 config file.
   * Ensures metadata fields exist with sensible defaults.
   */
  read(): ConfigFile {
    if (!node_fs.existsSync(this.configPath)) {
      throw new EasyClawError(
        `Config file not found: ${this.configPath}`,
        'CONFIG_NOT_FOUND',
      )
    }

    const raw = node_fs.readFileSync(this.configPath, 'utf-8')
    const parsed = JSON5.parse(raw) as Record<string, unknown>

    // Ensure metadata fields exist with defaults
    if (parsed._version === undefined) {
      parsed._version = 1
    }
    if (parsed._lastModifiedBy === undefined) {
      parsed._lastModifiedBy = 'daemon'
    }
    if (parsed._lastModifiedAt === undefined) {
      parsed._lastModifiedAt = Date.now()
    }

    return parsed as ConfigFile
  }

  /**
   * Write config with optimistic concurrency control.
   * Throws if the on-disk version doesn't match expectedVersion.
   */
  write(
    config: ConfigFile,
    expectedVersion: number,
    modifiedBy: ConfigFile['_lastModifiedBy'],
  ): void {
    // Ensure parent directories exist
    const dir = node_path.dirname(this.configPath)
    node_fs.mkdirSync(dir, { recursive: true })

    // Check optimistic concurrency if file exists
    if (node_fs.existsSync(this.configPath)) {
      const current = this.read()
      if (current._version !== expectedVersion) {
        throw new EasyClawError(
          `VERSION_MISMATCH: expected ${expectedVersion}, found ${current._version}`,
          'VERSION_MISMATCH',
        )
      }
    } else {
      // For new files, expectedVersion must be 0 (no prior version)
      if (expectedVersion !== 0) {
        throw new EasyClawError(
          `VERSION_MISMATCH: file does not exist, expected version 0`,
          'VERSION_MISMATCH',
        )
      }
    }

    const updated: ConfigFile = {
      ...config,
      _version: expectedVersion + 1,
      _lastModifiedBy: modifiedBy,
      _lastModifiedAt: Date.now(),
    }

    node_fs.writeFileSync(this.configPath, JSON5.stringify(updated, null, 2), 'utf-8')
  }

  /**
   * Validate a config object. Returns an array of error strings.
   * Empty array means the config is valid.
   */
  validate(config: Record<string, unknown>): string[] {
    const errors: string[] = []

    // Check required metadata fields
    if (config._version === undefined) {
      errors.push('Missing required field: _version')
    } else if (typeof config._version !== 'number') {
      errors.push('_version must be a number')
    }

    if (config._lastModifiedBy === undefined) {
      errors.push('Missing required field: _lastModifiedBy')
    }

    if (config._lastModifiedAt === undefined) {
      errors.push('Missing required field: _lastModifiedAt')
    }

    // Validate gateway.port if present
    const gateway = config.gateway as Record<string, unknown> | undefined
    if (gateway && gateway.port !== undefined) {
      if (typeof gateway.port !== 'number') {
        errors.push('gateway.port must be a number')
      } else if (gateway.port < 1 || gateway.port > 65535) {
        errors.push('gateway.port must be between 1 and 65535')
      }
    }

    return errors
  }

  /**
   * Compare two config objects and return dot-notation paths that differ.
   * Handles nested objects recursively.
   */
  diff(
    oldConfig: Record<string, unknown>,
    newConfig: Record<string, unknown>,
  ): string[] {
    const oldFlat = flattenObject(oldConfig)
    const newFlat = flattenObject(newConfig)

    const changed: string[] = []
    const allKeys = new Set([...Object.keys(oldFlat), ...Object.keys(newFlat)])

    for (const key of allKeys) {
      const oldVal = oldFlat[key]
      const newVal = newFlat[key]

      if (oldVal === undefined && newVal !== undefined) {
        // Added
        changed.push(key)
      } else if (oldVal !== undefined && newVal === undefined) {
        // Removed
        changed.push(key)
      } else if (oldVal !== newVal) {
        // Changed
        changed.push(key)
      }
    }

    return changed
  }

  /**
   * Determine if changed config paths require a full restart or can be hot-reloaded.
   * If any changed path matches a restart-required pattern, returns 'restart'.
   */
  determineReloadStrategy(changedPaths: string[]): 'hot' | 'restart' {
    for (const changedPath of changedPaths) {
      for (const pattern of RESTART_REQUIRED_FIELDS) {
        if (matchesPattern(pattern, changedPath)) {
          return 'restart'
        }
      }
    }
    return 'hot'
  }

  /**
   * Create a backup of the config file.
   * Returns the path to the backup file.
   */
  backupConfig(): string {
    const timestamp = Date.now()
    const backupPath = `${this.configPath}.bak.${timestamp}`
    node_fs.copyFileSync(this.configPath, backupPath)
    return backupPath
  }

  /**
   * Ensure a config file exists. If missing, creates a default one.
   * Returns the config.
   */
  ensureConfig(): ConfigFile {
    if (node_fs.existsSync(this.configPath)) {
      return this.read()
    }

    const defaultConfig = ConfigManager.createDefault()

    // Ensure parent directories exist
    const dir = node_path.dirname(this.configPath)
    node_fs.mkdirSync(dir, { recursive: true })

    node_fs.writeFileSync(
      this.configPath,
      JSON5.stringify(defaultConfig, null, 2),
      'utf-8',
    )

    return defaultConfig
  }

  /**
   * Create a default ConfigFile with sensible initial values.
   */
  static createDefault(): ConfigFile {
    return {
      _version: 1,
      _lastModifiedBy: 'daemon',
      _lastModifiedAt: Date.now(),
      gateway: {
        port: DEFAULT_GATEWAY_PORT,
      },
    }
  }
}

/**
 * Flatten a nested object into dot-notation key-value pairs.
 * Only leaf values are included.
 */
function flattenObject(
  obj: Record<string, unknown>,
  prefix = '',
): Record<string, unknown> {
  const result: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key

    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flattenObject(value as Record<string, unknown>, path))
    } else {
      result[path] = value
    }
  }

  return result
}

/**
 * Match a config path against a pattern that supports wildcards.
 * 'gateway.tailscale.*' matches 'gateway.tailscale.enabled', 'gateway.tailscale.hostname', etc.
 */
function matchesPattern(pattern: string, path: string): boolean {
  // Exact match
  if (pattern === path) {
    return true
  }

  // Wildcard match: convert 'gateway.tailscale.*' to regex
  if (pattern.includes('*')) {
    const regexStr = '^' + pattern.replace(/\./g, '\\.').replace(/\*/g, '[^.]+') + '$'
    const regex = new RegExp(regexStr)
    return regex.test(path)
  }

  return false
}
