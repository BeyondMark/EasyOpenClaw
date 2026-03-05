// Base error class for all EasyOpenClaw errors
export class EasyClawError extends Error {
  readonly code: string

  constructor(message: string, code: string) {
    super(message)
    this.code = code
    this.name = 'EasyClawError'
  }
}

// Config validation failure
export class ConfigValidationError extends EasyClawError {
  readonly field: string
  readonly value: unknown

  constructor(message: string, field: string, value: unknown) {
    super(message, 'CONFIG_VALIDATION')
    this.field = field
    this.value = value
    this.name = 'ConfigValidationError'
  }
}

// Port occupied by another process
export class PortConflictError extends EasyClawError {
  readonly port: number
  readonly occupiedBy: { pid: number; processName: string; user: string } | null

  constructor(
    port: number,
    occupiedBy: { pid: number; processName: string; user: string } | null,
  ) {
    super(`Port ${port} is already in use`, 'PORT_CONFLICT')
    this.port = port
    this.occupiedBy = occupiedBy
    this.name = 'PortConflictError'
  }
}

// Required dependency not installed
export class DependencyMissingError extends EasyClawError {
  readonly dependency: string

  constructor(dependency: string) {
    super(`Required dependency not found: ${dependency}`, 'DEPENDENCY_MISSING')
    this.dependency = dependency
    this.name = 'DependencyMissingError'
  }
}

// IPC communication error
export class IpcError extends EasyClawError {
  readonly requestType: string

  constructor(message: string, requestType: string) {
    super(message, 'IPC_ERROR')
    this.requestType = requestType
    this.name = 'IpcError'
  }
}

// Operation timed out
export class OperationTimeoutError extends EasyClawError {
  readonly operationType: string
  readonly timeoutMs: number

  constructor(operationType: string, timeoutMs: number) {
    super(`Operation '${operationType}' timed out after ${timeoutMs}ms`, 'OPERATION_TIMEOUT')
    this.operationType = operationType
    this.timeoutMs = timeoutMs
    this.name = 'OperationTimeoutError'
  }
}
