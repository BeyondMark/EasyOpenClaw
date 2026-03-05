import { describe, it, expectTypeOf } from 'vitest'
import type {
  GatewayStatus,
  FailureCategory,
  OperationState,
  Operation,
  GatewayStatusDetail,
  HealthCheckResult,
  HealthCheckConfig,
  LlmProviderConfig,
  PortConflictDetail,
  AiRepairAction,
  AiRepairResult,
  AiRepairLimits,
  ChannelStatus,
  InstallProgress,
  EnvironmentCheck,
  ConfigFile,
  RestartPolicy,
  LogRotation,
  EasyClawSettings,
} from './types.js'

describe('types', () => {
  it('GatewayStatus has all expected values', () => {
    expectTypeOf<GatewayStatus>().toEqualTypeOf<
      | 'stopped'
      | 'starting'
      | 'running'
      | 'unhealthy'
      | 'stopping'
      | 'crashed'
      | 'repairing'
      | 'failed'
    >()
  })

  it('FailureCategory has all expected values', () => {
    expectTypeOf<FailureCategory>().toEqualTypeOf<
      | 'crash'
      | 'unhealthy_timeout'
      | 'max_retries'
      | 'config_error'
      | 'port_conflict'
      | 'dependency_missing'
      | 'permission_denied'
      | 'unknown'
    >()
  })

  it('OperationState has all expected values', () => {
    expectTypeOf<OperationState>().toEqualTypeOf<
      'pending' | 'executing' | 'verifying' | 'success' | 'failed' | 'timeout'
    >()
  })

  it('Operation has required fields', () => {
    expectTypeOf<Operation>().toHaveProperty('id')
    expectTypeOf<Operation>().toHaveProperty('type')
    expectTypeOf<Operation>().toHaveProperty('state')
    expectTypeOf<Operation>().toHaveProperty('startedAt')
    expectTypeOf<Operation>().toHaveProperty('timeout')
    expectTypeOf<Operation>().toHaveProperty('verifyAttempts')
    expectTypeOf<Operation>().toHaveProperty('maxVerifyAttempts')
  })

  it('LlmProviderConfig has protocol field', () => {
    expectTypeOf<LlmProviderConfig>().toHaveProperty('protocol')
    expectTypeOf<LlmProviderConfig>().toHaveProperty('baseUrl')
    expectTypeOf<LlmProviderConfig>().toHaveProperty('apiKeyRef')
  })

  it('PortConflictDetail has required fields', () => {
    expectTypeOf<PortConflictDetail>().toHaveProperty('port')
    expectTypeOf<PortConflictDetail>().toHaveProperty('occupiedBy')
    expectTypeOf<PortConflictDetail>().toHaveProperty('isOpenClawInstance')
  })

  it('AiRepairAction has required fields', () => {
    expectTypeOf<AiRepairAction>().toHaveProperty('type')
    expectTypeOf<AiRepairAction>().toHaveProperty('path')
    expectTypeOf<AiRepairAction>().toHaveProperty('value')
    expectTypeOf<AiRepairAction>().toHaveProperty('reason')
  })

  it('AiRepairResult has required fields', () => {
    expectTypeOf<AiRepairResult>().toHaveProperty('success')
    expectTypeOf<AiRepairResult>().toHaveProperty('actions')
    expectTypeOf<AiRepairResult>().toHaveProperty('diagnosis')
  })

  it('AiRepairLimits has safety fields', () => {
    expectTypeOf<AiRepairLimits>().toHaveProperty('maxAttempts')
    expectTypeOf<AiRepairLimits>().toHaveProperty('configChangeOnly')
    expectTypeOf<AiRepairLimits>().toHaveProperty('mustBackup')
    expectTypeOf<AiRepairLimits>().toHaveProperty('rollbackOnFailure')
    expectTypeOf<AiRepairLimits>().toHaveProperty('timeout')
    expectTypeOf<AiRepairLimits>().toHaveProperty('forbidden')
    expectTypeOf<AiRepairLimits>().toHaveProperty('allowed')
  })

  it('ChannelStatus has required fields', () => {
    expectTypeOf<ChannelStatus>().toHaveProperty('platform')
    expectTypeOf<ChannelStatus>().toHaveProperty('connected')
  })

  it('InstallProgress has step tracking', () => {
    expectTypeOf<InstallProgress>().toHaveProperty('currentStep')
    expectTypeOf<InstallProgress>().toHaveProperty('completedSteps')
  })

  it('EnvironmentCheck has detection results', () => {
    expectTypeOf<EnvironmentCheck>().toHaveProperty('node')
    expectTypeOf<EnvironmentCheck>().toHaveProperty('pnpm')
    expectTypeOf<EnvironmentCheck>().toHaveProperty('openclaw')
  })

  it('ConfigFile has version metadata', () => {
    expectTypeOf<ConfigFile>().toHaveProperty('_version')
    expectTypeOf<ConfigFile>().toHaveProperty('_lastModifiedBy')
    expectTypeOf<ConfigFile>().toHaveProperty('_lastModifiedAt')
  })

  it('RestartPolicy has required fields', () => {
    expectTypeOf<RestartPolicy>().toHaveProperty('maxRetries')
    expectTypeOf<RestartPolicy>().toHaveProperty('backoff')
    expectTypeOf<RestartPolicy>().toHaveProperty('stableThreshold')
    expectTypeOf<RestartPolicy>().toHaveProperty('skipOnDuplicateError')
    expectTypeOf<RestartPolicy>().toHaveProperty('aiRepair')
  })

  it('LogRotation has required fields', () => {
    expectTypeOf<LogRotation>().toHaveProperty('maxSize')
    expectTypeOf<LogRotation>().toHaveProperty('maxFiles')
    expectTypeOf<LogRotation>().toHaveProperty('compress')
  })

  it('EasyClawSettings has required fields', () => {
    expectTypeOf<EasyClawSettings>().toHaveProperty('llm')
    expectTypeOf<EasyClawSettings>().toHaveProperty('tray')
    expectTypeOf<EasyClawSettings>().toHaveProperty('autostart')
  })

  it('GatewayStatusDetail has status and optional fields', () => {
    expectTypeOf<GatewayStatusDetail>().toHaveProperty('status')
  })

  it('HealthCheckResult has passed field', () => {
    expectTypeOf<HealthCheckResult>().toHaveProperty('passed')
  })

  it('HealthCheckConfig has routine and operationVerify', () => {
    expectTypeOf<HealthCheckConfig>().toHaveProperty('routine')
    expectTypeOf<HealthCheckConfig>().toHaveProperty('operationVerify')
    expectTypeOf<HealthCheckConfig>().toHaveProperty('system')
    expectTypeOf<HealthCheckConfig>().toHaveProperty('channels')
  })
})
