import node_net from 'node:net'
import type { Step, PipelineContext, StepResult } from '../types.js'

export class CheckPortStep implements Step {
  readonly id = 'check-port'
  readonly name = 'Check Port Availability'
  readonly failurePolicy = 'abort' as const

  async run(ctx: PipelineContext): Promise<StepResult> {
    const port = (ctx.stepData.get('port') as number) ?? 18789

    const available = await this.isPortAvailable(port)
    if (!available) {
      return { status: 'failed', message: `Port ${port} is already in use` }
    }
    return { status: 'success', message: `Port ${port} is available`, data: { port } }
  }

  private isPortAvailable(port: number): Promise<boolean> {
    return new Promise((resolve) => {
      const server = node_net.createServer()
      server.once('error', () => resolve(false))
      server.once('listening', () => {
        server.close(() => resolve(true))
      })
      server.listen(port, '127.0.0.1')
    })
  }
}
