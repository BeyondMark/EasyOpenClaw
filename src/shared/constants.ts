import node_path from 'node:path'
import node_os from 'node:os'
import type { AiRepairLimits, FailureCategory, HealthCheckConfig, RestartPolicy } from './types.js'

// Default Gateway port
export const DEFAULT_GATEWAY_PORT = 18789

// Data directory paths
export const DATA_DIR = node_path.join(node_os.homedir(), '.easyclaw')
export const SOCKET_PATH = node_path.join(DATA_DIR, 'daemon.sock')
export const DAEMON_PID_PATH = node_path.join(DATA_DIR, 'daemon.pid')
export const HEARTBEAT_PATH = node_path.join(DATA_DIR, 'heartbeat')
export const SETTINGS_PATH = node_path.join(DATA_DIR, 'settings.json')
export const INSTALL_PROGRESS_PATH = node_path.join(DATA_DIR, 'install-progress.json')

// Instance paths (relative to DATA_DIR/instances/<name>/)
export const DEFAULT_INSTANCE = 'default'

// Config fields that require Gateway restart
export const RESTART_REQUIRED_FIELDS = [
  'gateway.port',
  'gateway.bind',
  'gateway.auth.mode',
  'gateway.tailscale.*',
]

// Config fields that can be hot-reloaded
export const HOT_RELOAD_FIELDS = [
  'gateway.auth.rateLimit.*',
  'gateway.controlUi.*',
  'skills.entries.*',
  'agents.defaults.*',
]

// AI repair safety limits
export const AI_REPAIR_LIMITS: AiRepairLimits = {
  maxAttempts: 1,
  configChangeOnly: true,
  mustBackup: true,
  rollbackOnFailure: true,
  timeout: 30_000,
  forbidden: [
    'gateway.auth.token',
    'gateway.auth.password',
    'skills.entries.*.apiKey',
    'skills.entries.*.env',
  ],
  allowed: [
    'gateway.port',
    'gateway.bind',
    'gateway.mode',
    'gateway.controlUi.*',
    'skills.allowBundled',
    'skills.load.*',
    'skills.entries.*.enabled',
    'agents.defaults.*',
  ],
}

// Health check defaults
export const HEALTH_CHECK_DEFAULTS: HealthCheckConfig = {
  routine: {
    interval: 10_000,
    timeout: 5_000,
    unhealthyAfter: 3,
    forceRestartAfter: 6,
    recoveryAfter: 2,
    integrateDoctorCheck: true,
  },
  operationVerify: {
    interval: 1_000,
    timeout: 3_000,
    maxAttempts: 15,
    checks: ['pid', 'port', 'api'],
  },
  system: {
    diskSpace: {
      warnBelow: '500MB',
      criticalBelow: '100MB',
    },
  },
  channels: {
    trigger: ['gateway_started', 'routine', 'user_request'],
    interval: 60_000,
    method: 'openclaw channels status --probe',
    onDisconnect: 'notify_only',
  },
}

// Restart policy defaults
export const RESTART_POLICY_DEFAULTS: RestartPolicy = {
  maxRetries: 5,
  backoff: [5, 10, 30, 60, 60],
  stableThreshold: 120,
  skipOnDuplicateError: true,
  aiRepair: {
    maxAttempts: 1,
    timeout: 30_000,
    rollbackOnFailure: true,
    checkAvailabilityFirst: true,
  },
}

// Failure category classification
export const RETRYABLE_CATEGORIES: FailureCategory[] = ['crash', 'unhealthy_timeout']
export const NON_RETRYABLE_CATEGORIES: FailureCategory[] = [
  'config_error',
  'port_conflict',
  'dependency_missing',
  'permission_denied',
]

// Heartbeat interval
export const HEARTBEAT_INTERVAL = 5_000
export const HEARTBEAT_STALE_THRESHOLD = 15_000
