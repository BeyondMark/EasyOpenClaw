import type { ConfigManager } from './config-manager.js'
import type { IpcResponse } from '../shared/ipc-protocol.js'
import type { ConfigFile } from '../shared/types.js'
import { EasyClawError } from '../shared/errors.js'

// ── Dot-notation helpers ────────────────────────────────────────────

/**
 * Retrieve a deeply nested value from an object using a dot-notation path.
 * Returns `undefined` when any segment along the path does not exist.
 */
function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  const segments = path.split('.')
  let current: unknown = obj

  for (const segment of segments) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined
    }
    current = (current as Record<string, unknown>)[segment]
  }

  return current
}

/**
 * Set a deeply nested value on an object using a dot-notation path.
 * Intermediate objects are created when they do not exist.
 */
function setNestedValue(obj: Record<string, unknown>, path: string, value: unknown): void {
  const segments = path.split('.')
  let current: Record<string, unknown> = obj

  for (let i = 0; i < segments.length - 1; i++) {
    const segment = segments[i]!
    const next = current[segment]

    if (next === null || next === undefined || typeof next !== 'object') {
      const created: Record<string, unknown> = {}
      current[segment] = created
      current = created
    } else {
      current = next as Record<string, unknown>
    }
  }

  current[segments[segments.length - 1]!] = value
}

// ── Handlers ────────────────────────────────────────────────────────

/**
 * Handle `config:get` — return the full config or a nested value by dot-notation path.
 */
export async function handleConfigGet(
  configManager: ConfigManager,
  path?: string,
): Promise<IpcResponse> {
  try {
    const config = configManager.read()

    if (path === undefined || path === '') {
      return { ok: true, data: config }
    }

    const value = getNestedValue(config as Record<string, unknown>, path)
    return { ok: true, data: value }
  } catch (err) {
    if (err instanceof EasyClawError) {
      return { ok: false, error: err.message, code: err.code }
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      code: 'CONFIG_GET_FAILED',
    }
  }
}

/**
 * Handle `config:set` — read current config, apply dot-notation change,
 * validate, and write with optimistic concurrency. Returns the reload strategy
 * (hot | restart) so the caller knows what action is needed.
 */
export async function handleConfigSet(
  configManager: ConfigManager,
  path: string,
  value: unknown,
  expectedVersion: number,
): Promise<IpcResponse> {
  try {
    const current = configManager.read()
    const updated: ConfigFile = { ...current }

    // Apply the value at the given dot-notation path
    setNestedValue(updated as Record<string, unknown>, path, value)

    // Validate the modified config
    const errors = configManager.validate(updated as Record<string, unknown>)
    if (errors.length > 0) {
      return { ok: false, error: errors.join('; '), code: 'VALIDATION_FAILED' }
    }

    // Write with optimistic concurrency
    configManager.write(updated, expectedVersion, 'user')

    // Determine reload strategy
    const changedPaths = configManager.diff(
      current as Record<string, unknown>,
      updated as Record<string, unknown>,
    )
    const reloadStrategy = configManager.determineReloadStrategy(changedPaths)

    return { ok: true, data: { reloadStrategy } }
  } catch (err) {
    if (err instanceof EasyClawError) {
      return { ok: false, error: err.message, code: err.code }
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      code: 'CONFIG_SET_FAILED',
    }
  }
}

/**
 * Handle `config:validate` — validate an arbitrary config object
 * and return the list of validation errors (empty when valid).
 */
export async function handleConfigValidate(
  configManager: ConfigManager,
  config: Record<string, unknown>,
): Promise<IpcResponse> {
  try {
    const errors = configManager.validate(config)
    return { ok: true, data: { valid: errors.length === 0, errors } }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      code: 'CONFIG_VALIDATE_FAILED',
    }
  }
}

/**
 * Handle `config:reload` — read the on-disk config, diff it against the
 * previous snapshot to determine the reload strategy, then:
 *   - hot  → send SIGHUP to the gateway process
 *   - restart → call the provided triggerRestart callback
 */
export async function handleConfigReload(
  configManager: ConfigManager,
  gatewayPid: number | null,
  triggerRestart: () => Promise<void>,
): Promise<IpcResponse> {
  try {
    const config = configManager.read()

    // Diff against the previous version stored on disk is not possible
    // because ConfigManager only has a single read(). Instead we determine
    // strategy from the full set of non-metadata keys (conservative: treat
    // every user-facing field as "changed" when the caller does not provide
    // a previous snapshot).
    //
    // In practice the daemon tracks the "last applied" config externally.
    // Here we use an empty object as the "old" config, so every field is
    // considered changed — the strategy will be 'restart' if any restart-
    // required field is present in the config.
    const changedPaths = configManager.diff({}, config as Record<string, unknown>)
    const strategy = configManager.determineReloadStrategy(changedPaths)

    if (strategy === 'hot') {
      if (gatewayPid === null) {
        return { ok: false, error: 'Gateway is not running', code: 'GATEWAY_NOT_RUNNING' }
      }
      process.kill(gatewayPid, 'SIGHUP')
      return { ok: true, data: { strategy: 'hot' } }
    }

    // strategy === 'restart'
    await triggerRestart()
    return { ok: true, data: { strategy: 'restart' } }
  } catch (err) {
    if (err instanceof EasyClawError) {
      return { ok: false, error: err.message, code: err.code }
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      code: 'CONFIG_RELOAD_FAILED',
    }
  }
}

export { getNestedValue, setNestedValue }
