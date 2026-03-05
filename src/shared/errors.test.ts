import { describe, it, expect } from 'vitest'
import {
  EasyClawError,
  ConfigValidationError,
  PortConflictError,
  DependencyMissingError,
  IpcError,
  OperationTimeoutError,
} from './errors.js'

describe('EasyClawError', () => {
  it('has message and code', () => {
    const err = new EasyClawError('something failed', 'GENERIC_ERROR')
    expect(err.message).toBe('something failed')
    expect(err.code).toBe('GENERIC_ERROR')
    expect(err).toBeInstanceOf(Error)
    expect(err).toBeInstanceOf(EasyClawError)
    expect(err.name).toBe('EasyClawError')
  })
})

describe('ConfigValidationError', () => {
  it('has field and value info', () => {
    const err = new ConfigValidationError('port out of range', 'gateway.port', 99999)
    expect(err.message).toBe('port out of range')
    expect(err.code).toBe('CONFIG_VALIDATION')
    expect(err.field).toBe('gateway.port')
    expect(err.value).toBe(99999)
    expect(err).toBeInstanceOf(EasyClawError)
  })
})

describe('PortConflictError', () => {
  it('has port and occupier info', () => {
    const err = new PortConflictError(18789, {
      pid: 1234,
      processName: 'node',
      user: 'mark',
    })
    expect(err.message).toContain('18789')
    expect(err.code).toBe('PORT_CONFLICT')
    expect(err.port).toBe(18789)
    expect(err.occupiedBy?.pid).toBe(1234)
    expect(err).toBeInstanceOf(EasyClawError)
  })

  it('handles unknown occupier', () => {
    const err = new PortConflictError(18789, null)
    expect(err.port).toBe(18789)
    expect(err.occupiedBy).toBeNull()
  })
})

describe('DependencyMissingError', () => {
  it('has dependency name', () => {
    const err = new DependencyMissingError('openclaw')
    expect(err.message).toContain('openclaw')
    expect(err.code).toBe('DEPENDENCY_MISSING')
    expect(err.dependency).toBe('openclaw')
    expect(err).toBeInstanceOf(EasyClawError)
  })
})

describe('IpcError', () => {
  it('has request type', () => {
    const err = new IpcError('connection refused', 'gateway:start')
    expect(err.message).toBe('connection refused')
    expect(err.code).toBe('IPC_ERROR')
    expect(err.requestType).toBe('gateway:start')
    expect(err).toBeInstanceOf(EasyClawError)
  })
})

describe('OperationTimeoutError', () => {
  it('has operation info', () => {
    const err = new OperationTimeoutError('start', 15000)
    expect(err.message).toContain('start')
    expect(err.message).toContain('15000')
    expect(err.code).toBe('OPERATION_TIMEOUT')
    expect(err.operationType).toBe('start')
    expect(err.timeoutMs).toBe(15000)
    expect(err).toBeInstanceOf(EasyClawError)
  })
})
