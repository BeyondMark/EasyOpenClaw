import { describe, it, expect, vi, afterEach } from 'vitest'
import node_net from 'node:net'
import { CheckPortStep } from './check-port.js'
import type { PipelineContext } from '../types.js'

function makeCtx(port?: number): PipelineContext {
  const stepData = new Map<string, unknown>()
  if (port !== undefined) {
    stepData.set('port', port)
  }
  return { stepData } as unknown as PipelineContext
}

describe('CheckPortStep', () => {
  it('has correct metadata', () => {
    const step = new CheckPortStep()
    expect(step.id).toBe('check-port')
    expect(step.name).toBe('Check Port Availability')
    expect(step.failurePolicy).toBe('abort')
  })

  it('returns success when port is available', async () => {
    // Find a free port by binding to 0
    const freePort = await new Promise<number>((resolve) => {
      const srv = node_net.createServer()
      srv.listen(0, '127.0.0.1', () => {
        const addr = srv.address() as node_net.AddressInfo
        srv.close(() => resolve(addr.port))
      })
    })

    const step = new CheckPortStep()
    const result = await step.run(makeCtx(freePort))
    expect(result.status).toBe('success')
    expect(result.data).toEqual({ port: freePort })
  })

  it('returns failed when port is in use', async () => {
    // Occupy a port
    const server = node_net.createServer()
    const port = await new Promise<number>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as node_net.AddressInfo
        resolve(addr.port)
      })
    })

    try {
      const step = new CheckPortStep()
      const result = await step.run(makeCtx(port))
      expect(result.status).toBe('failed')
      expect(result.message).toContain(`Port ${port}`)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('defaults to port 18789 when not specified in context', async () => {
    const step = new CheckPortStep()
    const result = await step.run(makeCtx())
    // We just verify it ran with the default port (result depends on local state)
    expect(result.message).toContain('18789')
  })
})
