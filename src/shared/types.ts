// Gateway lifecycle states
export type GatewayStatus =
  | 'stopped'
  | 'starting'
  | 'running'
  | 'unhealthy'
  | 'stopping'
  | 'crashed'
  | 'repairing'
  | 'failed'

// Failure categorization for error handling
export type FailureCategory =
  | 'crash'
  | 'unhealthy_timeout'
  | 'max_retries'
  | 'config_error'
  | 'port_conflict'
  | 'dependency_missing'
  | 'permission_denied'
  | 'unknown'

// Operation lifecycle states
export type OperationState = 'pending' | 'executing' | 'verifying' | 'success' | 'failed' | 'timeout'

// Tracked operation
export interface Operation {
  id: string
  type: 'start' | 'stop' | 'restart' | 'config-reload'
  state: OperationState
  startedAt: number
  timeout: number
  verifyAttempts: number
  maxVerifyAttempts: number
  error?: string
}

// Gateway status detail sent with status-changed events
export interface GatewayStatusDetail {
  status: GatewayStatus
  pid?: number
  port?: number
  uptime?: number
  failureCategory?: FailureCategory
  failureMessage?: string
  retryCount?: number
  retryIn?: number
}

// Health check result
export interface HealthCheckResult {
  passed: boolean
  pidAlive?: boolean
  portListening?: boolean
  apiResponsive?: boolean
  diskSpace?: { available: number; warning: boolean; critical: boolean }
  doctorOutput?: string
  timestamp: number
}

// Health check configuration
export interface HealthCheckConfig {
  routine: {
    interval: number
    timeout: number
    unhealthyAfter: number
    forceRestartAfter: number
    recoveryAfter: number
    integrateDoctorCheck: boolean
  }
  operationVerify: {
    interval: number
    timeout: number
    maxAttempts: number
    checks: Array<'pid' | 'port' | 'api'>
  }
  system: {
    diskSpace: {
      warnBelow: string
      criticalBelow: string
    }
  }
  channels: {
    trigger: string[]
    interval: number
    method: string
    onDisconnect: 'notify_only'
  }
}

// Restart policy
export interface RestartPolicy {
  maxRetries: number
  backoff: number[]
  stableThreshold: number
  skipOnDuplicateError: boolean
  aiRepair: {
    maxAttempts: number
    timeout: number
    rollbackOnFailure: boolean
    checkAvailabilityFirst: boolean
  }
}

// Log rotation config
export interface LogRotation {
  maxSize: string
  maxFiles: number
  compress: boolean
}

// LLM provider configuration
export interface LlmProviderConfig {
  id: string
  name: string
  protocol: 'anthropic' | 'openai'
  baseUrl: string
  apiKeyRef: string
  priority: number
  enabled: boolean
}

// Port conflict detail
export interface PortConflictDetail {
  port: number
  occupiedBy: {
    pid: number
    processName: string
    user: string
  } | null
  isOpenClawInstance: boolean
}

// AI repair action
export interface AiRepairAction {
  type: 'config-change'
  path: string
  value: unknown
  reason: string
}

// AI repair result
export interface AiRepairResult {
  success: boolean
  actions: AiRepairAction[]
  diagnosis: string
  error?: string
  rolledBack?: boolean
}

// AI repair safety limits
export interface AiRepairLimits {
  maxAttempts: number
  configChangeOnly: boolean
  mustBackup: boolean
  rollbackOnFailure: boolean
  timeout: number
  forbidden: string[]
  allowed: string[]
}

// Channel connection status
export interface ChannelStatus {
  platform: string
  connected: boolean
  name?: string
  lastSeen?: number
  error?: string
}

// Installation progress (for resume support)
export interface InstallProgress {
  currentStep: number
  completedSteps: number[]
  startedAt: number
  lastUpdatedAt: number
  data?: Record<string, unknown>
}

// Environment check result
export interface EnvironmentCheck {
  node: { exists: boolean; version?: string; meetsMinimum: boolean }
  pnpm: { exists: boolean; version?: string }
  openclaw: { exists: boolean; version?: string; configPath?: string }
}

// Config file with version metadata
export interface ConfigFile {
  _version: number
  _lastModifiedBy: 'user' | 'ai-repair' | 'daemon'
  _lastModifiedAt: number
  [key: string]: unknown
}

// EasyOpenClaw own settings
export interface EasyClawSettings {
  llm?: LlmProviderConfig
  tray: {
    minimizeToTray: boolean
    closeAction: 'minimize' | 'quit'
  }
  autostart: boolean
}
