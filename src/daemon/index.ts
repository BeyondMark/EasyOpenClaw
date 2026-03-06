import node_fs from 'node:fs'
import node_path from 'node:path'
import { execa } from 'execa'
import {
  DATA_DIR,
  SOCKET_PATH,
  DAEMON_PID_PATH,
  HEARTBEAT_PATH,
  DEFAULT_INSTANCE,
  DEFAULT_GATEWAY_PORT,
  RESTART_POLICY_DEFAULTS,
} from '../shared/constants.js'
import { EasyClawError } from '../shared/errors.js'
import { IpcServer } from './ipc-server.js'
import { GatewayStateMachine } from './gateway-manager.js'
import { Heartbeat } from './heartbeat.js'
import { writePidFile, removePidFile } from './process-utils.js'
import { handleGatewayRepair } from './gateway-handlers.js'
import type { GatewayRepairDeps } from './gateway-handlers.js'
import {
  handleConfigGet,
  handleConfigSet,
  handleConfigReload,
  handleConfigValidate,
} from './config-handlers.js'
import { ConfigManager } from './config-manager.js'
import { LogManager } from './log-manager.js'
import { ChannelManager } from './channel-manager.js'
import { AiRepairer } from './ai-repairer.js'
import type { AiRepairerDeps } from './ai-repairer.js'
import { OperationRunner } from './operation-runner.js'
import { CrashRecovery } from './crash-recovery.js'
import { HealthChecker } from './health-checker.js'
import { diagnose } from './fallback-diagnostics.js'
import { LifecycleManager } from './lifecycle/index.js'
import {
  spawnGateway,
  checkPortAvailable,
} from './gateway-spawner.js'
import type { SpawnResult } from './gateway-spawner.js'
import type { IpcRequest, IpcResponse } from '../shared/ipc-protocol.js'
import type { GatewayStatus, LlmProviderConfig } from '../shared/types.js'

// ---------------------------------------------------------------------------
// Instance directory setup
// ---------------------------------------------------------------------------

const instanceDir = node_path.join(DATA_DIR, 'instances', DEFAULT_INSTANCE)
const logsDir = node_path.join(instanceDir, 'logs')
const configPath = node_path.join(instanceDir, 'config.json5')

node_fs.mkdirSync(instanceDir, { recursive: true })
node_fs.mkdirSync(logsDir, { recursive: true })

// ---------------------------------------------------------------------------
// Core components
// ---------------------------------------------------------------------------

const stateMachine = new GatewayStateMachine()
const heartbeat = new Heartbeat(HEARTBEAT_PATH)
const ipcServer = new IpcServer(SOCKET_PATH)
// ---------------------------------------------------------------------------
// Phase 1 modules
// ---------------------------------------------------------------------------

const configManager = new ConfigManager(configPath)
const logManager = new LogManager(logsDir)

const channelManager = new ChannelManager({
  execCommand: async (cmd: string, args: string[]) => {
    const result = await execa(cmd, args)
    return { stdout: result.stdout, stderr: result.stderr }
  },
})

// ---------------------------------------------------------------------------
// Daemon-level state
// ---------------------------------------------------------------------------

let currentSpawnResult: SpawnResult | null = null
let lastCrashContext: { stderr: string; exitCode: number | null } | null = null

// ---------------------------------------------------------------------------
// AiRepairer (conditional — depends on LLM config availability)
// ---------------------------------------------------------------------------

const aiRepairerDeps: AiRepairerDeps = {
  configManager,
  getLlmConfig: (): LlmProviderConfig | null => {
    // Read LLM provider config from the instance config file.
    // Returns null if not configured.
    try {
      const config = configManager.read()
      const llm = config.llm as LlmProviderConfig | undefined
      if (llm && llm.enabled && llm.apiKeyRef) {
        return llm
      }
      return null
    } catch {
      return null
    }
  },
  getApiKey: async (ref: string): Promise<string | null> => {
    // Read API key from the instance .env file.
    // ref is the key name (e.g. "ANTHROPIC_API_KEY").
    try {
      const envPath = node_path.join(instanceDir, '.env')
      const content = node_fs.readFileSync(envPath, 'utf-8')
      for (const line of content.split('\n')) {
        const trimmed = line.trim()
        if (trimmed.startsWith('#') || !trimmed.includes('=')) continue
        const eqIdx = trimmed.indexOf('=')
        const key = trimmed.slice(0, eqIdx).trim()
        const value = trimmed.slice(eqIdx + 1).trim()
        if (key === ref) {
          // Strip surrounding quotes if present
          return value.replace(/^["']|["']$/g, '')
        }
      }
      return null
    } catch {
      return null
    }
  },
}

const aiRepairer = new AiRepairer(aiRepairerDeps)

// ---------------------------------------------------------------------------
// OperationRunner
// ---------------------------------------------------------------------------

const operationRunner = new OperationRunner({
  spawnGateway: async () => {
    const result = await spawnGateway({
      port: stateMachine.getDetail().port ?? DEFAULT_GATEWAY_PORT,
      dataDir: instanceDir,
    })
    return {
      pid: result.pid,
      kill: (signal?: string) => {
        // OperationRunner uses a simplified kill interface
        if (signal === 'SIGKILL') {
          try { process.kill(result.pid, 'SIGKILL') } catch { /* ignore */ }
        }
      },
      stderr: result.stderrChunks.join(''),
    }
  },
  getGatewayPid: () => stateMachine.getDetail().pid ?? null,
  getGatewayPort: () => stateMachine.getDetail().port ?? DEFAULT_GATEWAY_PORT,
  checkApi: async () => {
    // Simple API check — attempt a TCP connection to the gateway port
    const port = stateMachine.getDetail().port ?? DEFAULT_GATEWAY_PORT
    const portInUse = !(await checkPortAvailable(port))
    return portInUse
  },
})

// Forward operation:progress events as IPC broadcasts
operationRunner.on('operation:progress', (op) => {
  ipcServer.broadcast({ event: 'operation:progress', op })
})

// ---------------------------------------------------------------------------
// Gateway handler dependencies
// ---------------------------------------------------------------------------

const gatewayRepairDeps: GatewayRepairDeps = {
  stateMachine,
  broadcast: (event) => ipcServer.broadcast(event),
}


// ---------------------------------------------------------------------------
// CrashRecovery
// ---------------------------------------------------------------------------

const crashRecovery = new CrashRecovery({
  stateMachine,
  checkAiAvailable: () => aiRepairer.checkAvailability(),
  triggerRestart: () => {
    void lifecycleManager.handleRestart()
  },
})

// ---------------------------------------------------------------------------
// HealthChecker
// ---------------------------------------------------------------------------

const healthChecker = new HealthChecker({
  getPid: () => stateMachine.getDetail().pid ?? null,
  getPort: () => stateMachine.getDetail().port ?? DEFAULT_GATEWAY_PORT,
  checkApi: async () => {
    const gwPort = stateMachine.getDetail().port ?? DEFAULT_GATEWAY_PORT
    const portInUse = !(await checkPortAvailable(gwPort))
    return portInUse
  },
})

// Forward health checker events to the state machine
healthChecker.on('health-ok', () => {
  const status = stateMachine.status
  if (status === 'running' || status === 'unhealthy') {
    stateMachine.transition('health_check_passed')
  }
})

healthChecker.on('health-failed', () => {
  const status = stateMachine.status
  if (status === 'running' || status === 'unhealthy') {
    stateMachine.transition('health_check_failed')
  }
})

// Stability timer: after gateway runs for stableThreshold seconds, mark stable
let stableTimer: ReturnType<typeof setTimeout> | null = null

// ---------------------------------------------------------------------------
// LifecycleManager (pipeline-based operations)
// ---------------------------------------------------------------------------

const lifecycleManager = new LifecycleManager({
  dataDir: DATA_DIR,
  instanceDir,
  broadcast: (event) => ipcServer.broadcast(event),
  isRunning: () => stateMachine.status === 'running' || stateMachine.status === 'unhealthy',
  getPid: () => stateMachine.getDetail().pid,
  getPort: () => stateMachine.getDetail().port ?? DEFAULT_GATEWAY_PORT,
  killGateway: async () => {
    if (currentSpawnResult) {
      await currentSpawnResult.kill()
      currentSpawnResult = null
    }
  },
  spawnGateway: async (options) => {
    const result = await spawnGateway(options)
    currentSpawnResult = result
    return { pid: result.pid, kill: result.kill }
  },
  readConfig: () => {
    try {
      return configManager.read() as Record<string, unknown>
    } catch {
      return {}
    }
  },
})

// ---------------------------------------------------------------------------
// Helper: triggerRestart for config:reload
// ---------------------------------------------------------------------------

async function triggerRestart(): Promise<void> {
  await lifecycleManager.handleRestart()
}

// ---------------------------------------------------------------------------
// Write PID file
// ---------------------------------------------------------------------------

writePidFile(DAEMON_PID_PATH, process.pid)

// ---------------------------------------------------------------------------
// IPC request handler
// ---------------------------------------------------------------------------

ipcServer.onRequest(async (req: IpcRequest): Promise<IpcResponse> => {
  try {
    switch (req.type) {
      // ── Gateway ──────────────────────────────────────────────────
      case 'gateway:status':
        return { ok: true, data: stateMachine.getDetail() }

      case 'gateway:start':
        return lifecycleManager.handleStart()

      case 'gateway:stop':
        return lifecycleManager.handleStop()

      case 'gateway:restart':
        return lifecycleManager.handleRestart()

      case 'gateway:repair': {
        const status = stateMachine.status
        if (status !== 'failed' && status !== 'crashed') {
          return {
            ok: false,
            error: `Cannot repair gateway in state '${status}'`,
            code: 'INVALID_STATE',
          }
        }
        ipcServer.broadcast({ event: 'repair:started' })
        void handleGatewayRepair(
          gatewayRepairDeps,
          aiRepairer,
          lastCrashContext?.stderr ?? '',
          lastCrashContext?.exitCode ?? null,
        )
        return { ok: true, data: stateMachine.getDetail() }
      }

      // ── Config ───────────────────────────────────────────────────
      case 'config:get':
        return handleConfigGet(configManager, req.path)

      case 'config:set':
        return handleConfigSet(configManager, req.path, req.value, req.expectedVersion)

      case 'config:reload':
        return handleConfigReload(
          configManager,
          currentSpawnResult?.pid ?? null,
          triggerRestart,
        )

      case 'config:validate':
        return handleConfigValidate(configManager, req.config as Record<string, unknown>)

      // ── Channels ─────────────────────────────────────────────────
      case 'channels:status': {
        try {
          const channels = await channelManager.getStatus()
          return { ok: true, data: channels }
        } catch (err) {
          if (err instanceof EasyClawError) {
            return { ok: false, error: err.message, code: err.code }
          }
          return {
            ok: false,
            error: err instanceof Error ? err.message : String(err),
            code: 'CHANNELS_STATUS_FAILED',
          }
        }
      }

      case 'channels:connect': {
        try {
          await channelManager.connect(req.platform, req.config)
          return { ok: true, data: null }
        } catch (err) {
          if (err instanceof EasyClawError) {
            return { ok: false, error: err.message, code: err.code }
          }
          return {
            ok: false,
            error: err instanceof Error ? err.message : String(err),
            code: 'CHANNELS_CONNECT_FAILED',
          }
        }
      }

      case 'channels:disconnect': {
        try {
          await channelManager.disconnect(req.platform)
          return { ok: true, data: null }
        } catch (err) {
          if (err instanceof EasyClawError) {
            return { ok: false, error: err.message, code: err.code }
          }
          return {
            ok: false,
            error: err instanceof Error ? err.message : String(err),
            code: 'CHANNELS_DISCONNECT_FAILED',
          }
        }
      }

      // ── Doctor ───────────────────────────────────────────────────
      case 'doctor:run': {
        const result = diagnose(
          lastCrashContext?.stderr ?? '',
          lastCrashContext?.exitCode ?? null,
        )
        return { ok: true, data: result }
      }

      // ── Logs ─────────────────────────────────────────────────────
      case 'logs:recent': {
        const logs = logManager.getRecentLogs(req.source, req.lines ?? 100)
        return { ok: true, data: logs }
      }

      // ── Lifecycle ────────────────────────────────────────────────
      case 'lifecycle:status':
        return lifecycleManager.handleStatus()

      case 'lifecycle:install':
        return lifecycleManager.handleInstall()

      case 'lifecycle:uninstall':
        return lifecycleManager.handleUninstall(req.scope)

      case 'lifecycle:start':
        return lifecycleManager.handleStart()

      case 'lifecycle:stop':
        return lifecycleManager.handleStop()

      case 'lifecycle:restart':
        return lifecycleManager.handleRestart()

      case 'lifecycle:upgrade':
        return lifecycleManager.handleUpgrade()

      case 'lifecycle:check-update':
        return lifecycleManager.handleCheckUpdate()

      // ── Unknown ──────────────────────────────────────────────────
      default:
        return {
          ok: false,
          error: `Unknown request: ${(req as { type: string }).type}`,
          code: 'UNKNOWN_REQUEST',
        }
    }
  } catch (err) {
    if (err instanceof EasyClawError) {
      return { ok: false, error: err.message, code: err.code }
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      code: 'INTERNAL_ERROR',
    }
  }
})

// ---------------------------------------------------------------------------
// Start services
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  // Ensure config file exists with defaults
  configManager.ensureConfig()

  heartbeat.start()
  await ipcServer.start()

  // Broadcast status changes and coordinate subsystems
  stateMachine.on('status-changed', (newStatus: GatewayStatus, oldStatus: GatewayStatus) => {
    ipcServer.broadcast({
      event: 'gateway:status-changed',
      status: newStatus,
      detail: stateMachine.getDetail(),
    })

    // Track crash context for doctor:run and gateway:repair
    if (newStatus === 'crashed' || newStatus === 'failed') {
      const detail = stateMachine.getDetail()
      if (detail.failureMessage) {
        lastCrashContext = {
          stderr: detail.failureMessage,
          exitCode: null,
        }
      }
    }

    // ── CrashRecovery: trigger on crash ──
    if (newStatus === 'crashed' && lastCrashContext) {
      crashRecovery.onCrash(
        lastCrashContext.stderr,
        lastCrashContext.exitCode ?? 1,
      )
    }

    // ── HealthChecker: start when running, stop otherwise ──
    if (newStatus === 'running') {
      if (!healthChecker.isRunning()) {
        healthChecker.start()
      }
    } else if (
      newStatus === 'stopped' ||
      newStatus === 'failed' ||
      newStatus === 'crashed'
    ) {
      healthChecker.stop()
    }

    // ── Stability timer: start on running, cancel on departure ──
    if (newStatus === 'running' && oldStatus !== 'unhealthy') {
      // Clear any existing timer (shouldn't happen, but be safe)
      if (stableTimer !== null) {
        clearTimeout(stableTimer)
      }
      stableTimer = setTimeout(() => {
        stableTimer = null
        if (stateMachine.status === 'running') {
          stateMachine.markStable()
        }
      }, RESTART_POLICY_DEFAULTS.stableThreshold * 1000)
    }

    // Cancel stability timer if gateway leaves running (except for unhealthy,
    // which can recover back to running)
    if (
      oldStatus === 'running' &&
      newStatus !== 'unhealthy' &&
      stableTimer !== null
    ) {
      clearTimeout(stableTimer)
      stableTimer = null
    }

    // ── Cancel pending crash recovery on manual stop or restart ──
    if (newStatus === 'stopping' || newStatus === 'stopped') {
      crashRecovery.cancel()
    }
  })

  console.log(`Daemon started (PID: ${process.pid})`)
}

// ---------------------------------------------------------------------------
// Graceful shutdown
// ---------------------------------------------------------------------------

function shutdown(): void {
  crashRecovery.dispose()
  healthChecker.stop()
  if (stableTimer !== null) {
    clearTimeout(stableTimer)
    stableTimer = null
  }

  heartbeat.stop()
  removePidFile(DAEMON_PID_PATH)

  // Kill gateway process if running
  if (currentSpawnResult) {
    currentSpawnResult.kill().catch(() => {})
    currentSpawnResult = null
  }

  ipcServer.stop().catch(() => {})
  process.exit(0)
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err)
  logManager.log('daemon', 'error', `Uncaught exception: ${err.message}`)
  // Log but don't exit - attempt recovery
})
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason)
  const message = reason instanceof Error ? reason.message : String(reason)
  logManager.log('daemon', 'error', `Unhandled rejection: ${message}`)
})

main().catch((err) => {
  console.error('Failed to start daemon:', err)
  process.exit(1)
})
