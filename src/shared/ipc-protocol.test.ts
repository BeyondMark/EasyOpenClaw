import { describe, it, expect, expectTypeOf } from 'vitest'
import type { IpcRequest, IpcResponse, IpcEvent } from './ipc-protocol.js'

describe('IPC protocol', () => {
  it('IpcRequest covers gateway operations', () => {
    const startReq: IpcRequest = { type: 'gateway:start' }
    const stopReq: IpcRequest = { type: 'gateway:stop' }
    const restartReq: IpcRequest = { type: 'gateway:restart' }
    const statusReq: IpcRequest = { type: 'gateway:status' }
    const repairReq: IpcRequest = { type: 'gateway:repair' }

    expect(startReq.type).toBe('gateway:start')
    expect(stopReq.type).toBe('gateway:stop')
    expect(restartReq.type).toBe('gateway:restart')
    expect(statusReq.type).toBe('gateway:status')
    expect(repairReq.type).toBe('gateway:repair')
  })

  it('IpcRequest covers config operations', () => {
    const getReq: IpcRequest = { type: 'config:get' }
    const getPathReq: IpcRequest = { type: 'config:get', path: 'gateway.port' }
    const setReq: IpcRequest = {
      type: 'config:set',
      path: 'gateway.port',
      value: 18790,
      expectedVersion: 1,
    }
    const reloadReq: IpcRequest = { type: 'config:reload' }
    const validateReq: IpcRequest = { type: 'config:validate', config: {} }

    expect(getReq.type).toBe('config:get')
    expect(getPathReq.path).toBe('gateway.port')
    expect(setReq.type).toBe('config:set')
    expect(setReq.path).toBe('gateway.port')
    expect(setReq.value).toBe(18790)
    expect(setReq.expectedVersion).toBe(1)
    expect(reloadReq.type).toBe('config:reload')
    expect(validateReq.type).toBe('config:validate')
  })

  it('IpcRequest covers channels, doctor, logs', () => {
    const channels: IpcRequest = { type: 'channels:status' }
    const doctor: IpcRequest = { type: 'doctor:run' }
    const logs: IpcRequest = { type: 'logs:recent', source: 'gateway', lines: 100 }

    expect(channels.type).toBe('channels:status')
    expect(doctor.type).toBe('doctor:run')
    expect(logs.type).toBe('logs:recent')
    expect(logs.source).toBe('gateway')
    expect(logs.lines).toBe(100)
  })

  it('IpcRequest covers channels:connect and channels:disconnect', () => {
    const connectReq: IpcRequest = {
      type: 'channels:connect',
      platform: 'telegram',
      config: { token: 'abc123' },
    }
    const disconnectReq: IpcRequest = {
      type: 'channels:disconnect',
      platform: 'whatsapp',
    }

    expect(connectReq.type).toBe('channels:connect')
    expect(connectReq.platform).toBe('telegram')
    expect(connectReq.config).toEqual({ token: 'abc123' })
    expect(disconnectReq.type).toBe('channels:disconnect')
    expect(disconnectReq.platform).toBe('whatsapp')
  })

  it('IpcResponse represents success', () => {
    const success: IpcResponse = { ok: true, data: { status: 'running' } }
    expect(success.ok).toBe(true)
    if (success.ok) {
      expect(success.data).toEqual({ status: 'running' })
    }
  })

  it('IpcResponse represents failure', () => {
    const failure: IpcResponse = { ok: false, error: 'not found', code: 'NOT_FOUND' }
    expect(failure.ok).toBe(false)
    if (!failure.ok) {
      expect(failure.error).toBe('not found')
      expect(failure.code).toBe('NOT_FOUND')
    }
  })

  it('IpcEvent covers all event types', () => {
    expectTypeOf<IpcEvent>().toMatchTypeOf<{ event: string }>()
  })

  it('IpcEvent gateway:status-changed has status and detail', () => {
    const event: IpcEvent = {
      event: 'gateway:status-changed',
      status: 'running',
      detail: { status: 'running', pid: 1234, port: 18789 },
    }
    expect(event.event).toBe('gateway:status-changed')
  })

  it('IpcEvent gateway:crash has exitCode and restartIn', () => {
    const event: IpcEvent = {
      event: 'gateway:crash',
      exitCode: 1,
      restartIn: 5,
    }
    expect(event.event).toBe('gateway:crash')
    expect(event.exitCode).toBe(1)
    expect(event.restartIn).toBe(5)
  })

  it('IpcEvent repair events', () => {
    const started: IpcEvent = { event: 'repair:started' }
    const result: IpcEvent = {
      event: 'repair:result',
      result: { success: true, actions: [], diagnosis: 'fixed port' },
    }
    expect(started.event).toBe('repair:started')
    expect(result.event).toBe('repair:result')
  })
})
