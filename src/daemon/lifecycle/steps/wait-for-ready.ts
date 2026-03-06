import node_net from 'node:net'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class WaitForReadyStep implements Step {
  readonly id = 'wait-for-ready'
  readonly name = 'Wait for Gateway Ready'
  readonly failurePolicy = 'abort' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const port = (ctx.stepData.get('port') as number) ?? 18789
    const maxWait = 30_000
    const interval = 1_000
    const start = Date.now()

    while (Date.now() - start < maxWait) {
      if (ctx.signal.aborted) {
        return { status: 'failed', message: 'Cancelled while waiting for ready' }
      }
      const connected = await this.tryConnect(port)
      if (connected) {
        return { status: 'success', message: `Gateway ready on port ${port}` }
      }
      await new Promise((r) => setTimeout(r, interval))
    }

    return { status: 'failed', message: `Gateway did not become ready within ${maxWait / 1000}s` }
  }

  private tryConnect(port: number): Promise<boolean> {
    return new Promise((resolve) => {
      const socket = node_net.createConnection({ port, host: '127.0.0.1' })
      socket.once('connect', () => {
        socket.destroy()
        resolve(true)
      })
      socket.once('error', () => {
        socket.destroy()
        resolve(false)
      })
      socket.setTimeout(2000, () => {
        socket.destroy()
        resolve(false)
      })
    })
  }
}
