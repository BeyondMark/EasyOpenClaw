import { execa } from 'execa'
import type { Step, PipelineContext, StepResult } from '../types.js'

const MIN_NODE_MAJOR = 22
const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)/

export class CheckNodeStep implements Step {
  readonly id = 'check-node'
  readonly name = 'Check Node.js'
  readonly failurePolicy = 'abort' as const

  async run(_ctx: PipelineContext): Promise<StepResult> {
    try {
      const { stdout } = await execa('node', ['--version'])
      const version = stdout.trim()
      const match = VERSION_RE.exec(version)
      if (!match) {
        return { status: 'failed', message: `Cannot parse Node.js version: ${version}` }
      }
      const major = parseInt(match[1], 10)
      if (major < MIN_NODE_MAJOR) {
        return {
          status: 'failed',
          message: `Node.js ${version} is too old. Minimum required: v${MIN_NODE_MAJOR}.0.0`,
        }
      }
      return { status: 'success', message: `Node.js ${version}`, data: { nodeVersion: version } }
    } catch {
      return { status: 'failed', message: 'Node.js is not installed. Please install Node.js 22+.' }
    }
  }
}
