import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import node_path from 'node:path'
import node_os from 'node:os'
import node_fs from 'node:fs'
import node_crypto from 'node:crypto'
import { IpcServer } from './ipc-server.js'
import { IpcClient } from '../main/daemon-client.js'
import type { IpcRequest, IpcResponse, IpcEvent } from '../shared/ipc-protocol.js'

function tmpSocket(): string {
  return node_path.join(
    node_os.tmpdir(),
    `easyclaw-test-${Date.now()}-${node_crypto.randomUUID().slice(0, 8)}.sock`,
  )
}

describe('IpcServer', () => {
  let server: IpcServer
  let client: IpcClient
  let socketPath: string

  beforeEach(() => {
    socketPath = tmpSocket()
    server = new IpcServer(socketPath)
    client = new IpcClient(socketPath)
  })

  afterEach(async () => {
    try {
      await client.disconnect()
    } catch {
      // already disconnected
    }
    try {
      await server.stop()
    } catch {
      // already stopped
    }
    try {
      node_fs.unlinkSync(socketPath)
    } catch {
      // already removed
    }
  })

  it('accepts connections and handles request/response', async () => {
    server.onRequest(async (req: IpcRequest) => {
      if (req.type === 'gateway:status') {
        return { ok: true, data: { status: 'running' } } as IpcResponse
      }
      return { ok: false, error: 'unknown', code: 'UNKNOWN' } as IpcResponse
    })

    await server.start()
    await client.connect()

    const response = await client.request({ type: 'gateway:status' })
    expect(response.ok).toBe(true)
    if (response.ok) {
      expect(response.data).toEqual({ status: 'running' })
    }
  })

  it('pushes events to connected clients', async () => {
    server.onRequest(async () => ({ ok: true, data: null }) as IpcResponse)

    await server.start()
    await client.connect()

    const received: IpcEvent[] = []
    client.onEvent((event) => {
      received.push(event)
    })

    const event: IpcEvent = {
      event: 'gateway:status-changed',
      status: 'running',
      detail: { status: 'running', pid: 1234, port: 18789 },
    }
    server.broadcast(event)

    // Give the event time to arrive
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(received).toHaveLength(1)
    expect(received[0]!.event).toBe('gateway:status-changed')
  })

  it('sets socket file permissions to 0600', async () => {
    if (process.platform === 'win32') return

    server.onRequest(async () => ({ ok: true, data: null }) as IpcResponse)
    await server.start()

    const stat = node_fs.statSync(socketPath)
    // 0o600 = owner read+write only
    const mode = stat.mode & 0o777
    expect(mode).toBe(0o600)
  })

  it('cleans up stale socket file on start', async () => {
    // Create a stale socket file
    node_fs.writeFileSync(socketPath, '')

    server.onRequest(async () => ({ ok: true, data: null }) as IpcResponse)
    await server.start()
    await client.connect()

    const response = await client.request({ type: 'gateway:status' })
    expect(response.ok).toBe(true)
  })

  it('handles multiple concurrent clients', async () => {
    server.onRequest(async (req: IpcRequest) => {
      if (req.type === 'gateway:status') {
        return { ok: true, data: { status: 'running' } } as IpcResponse
      }
      return { ok: true, data: null } as IpcResponse
    })

    await server.start()

    const client2 = new IpcClient(socketPath)
    try {
      await client.connect()
      await client2.connect()

      const [res1, res2] = await Promise.all([
        client.request({ type: 'gateway:status' }),
        client2.request({ type: 'gateway:start' }),
      ])

      expect(res1.ok).toBe(true)
      expect(res2.ok).toBe(true)
      if (res1.ok) {
        expect(res1.data).toEqual({ status: 'running' })
      }
    } finally {
      await client2.disconnect()
    }
  })

  it('handles client disconnect gracefully', async () => {
    server.onRequest(async () => ({ ok: true, data: null }) as IpcResponse)

    await server.start()
    await client.connect()
    await client.disconnect()

    // Server should still work for new clients
    const client2 = new IpcClient(socketPath)
    try {
      await client2.connect()
      const res = await client2.request({ type: 'gateway:status' })
      expect(res.ok).toBe(true)
    } finally {
      await client2.disconnect()
    }
  })

  it('returns error for unknown request types', async () => {
    server.onRequest(async () => {
      return { ok: false, error: 'Unknown request type', code: 'UNKNOWN_REQUEST' } as IpcResponse
    })

    await server.start()
    await client.connect()

    const res = await client.request({ type: 'doctor:run' })
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('UNKNOWN_REQUEST')
    }
  })

  it('broadcasts events to multiple clients', async () => {
    server.onRequest(async () => ({ ok: true, data: null }) as IpcResponse)

    await server.start()

    const client2 = new IpcClient(socketPath)
    try {
      await client.connect()
      await client2.connect()

      const received1: IpcEvent[] = []
      const received2: IpcEvent[] = []
      client.onEvent((ev) => received1.push(ev))
      client2.onEvent((ev) => received2.push(ev))

      const event: IpcEvent = { event: 'repair:started' }
      server.broadcast(event)

      await new Promise((resolve) => setTimeout(resolve, 100))

      expect(received1).toHaveLength(1)
      expect(received2).toHaveLength(1)
      expect(received1[0]!.event).toBe('repair:started')
      expect(received2[0]!.event).toBe('repair:started')
    } finally {
      await client2.disconnect()
    }
  })
})
