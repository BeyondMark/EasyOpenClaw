import type { ChannelStatus } from '../shared/types.js'
import { EasyClawError, DependencyMissingError } from '../shared/errors.js'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ChannelManagerDeps {
  execCommand: (cmd: string, args: string[]) => Promise<{ stdout: string; stderr: string }>
}

// ---------------------------------------------------------------------------
// ChannelManager
// ---------------------------------------------------------------------------

/**
 * Manages OpenClaw messaging channel connections by delegating to the
 * `openclaw channels` CLI commands.
 *
 * Accepts an `execCommand` dependency so callers can inject their own
 * executor (defaults to execa in production, vi.fn() in tests).
 */
export class ChannelManager {
  private readonly exec: ChannelManagerDeps['execCommand']

  constructor(deps: ChannelManagerDeps) {
    this.exec = deps.execCommand
  }

  // -----------------------------------------------------------------------
  // Status
  // -----------------------------------------------------------------------

  /**
   * Query the status of all connected channels.
   *
   * Runs `openclaw channels status --json` and parses the JSON output
   * into an array of {@link ChannelStatus} objects.
   */
  async getStatus(): Promise<ChannelStatus[]> {
    const { stdout } = await this.runCommand('openclaw', [
      'channels',
      'status',
      '--json',
    ])

    try {
      const parsed: unknown = JSON.parse(stdout)

      if (!Array.isArray(parsed)) {
        throw new EasyClawError(
          'Unexpected channels status output: expected a JSON array',
          'CHANNEL_PARSE_ERROR',
        )
      }

      return parsed as ChannelStatus[]
    } catch (err) {
      if (err instanceof EasyClawError) {
        throw err
      }
      throw new EasyClawError(
        `Failed to parse channels status output: ${(err as Error).message}`,
        'CHANNEL_PARSE_ERROR',
      )
    }
  }

  // -----------------------------------------------------------------------
  // Connect
  // -----------------------------------------------------------------------

  /**
   * Connect a messaging platform with the given configuration key-value pairs.
   *
   * Runs `openclaw channels connect <platform> --config KEY=VALUE ...`
   */
  async connect(platform: string, config: Record<string, string>): Promise<void> {
    const args = ['channels', 'connect', platform]

    for (const [key, value] of Object.entries(config)) {
      args.push('--config', `${key}=${value}`)
    }

    await this.runCommand('openclaw', args)
  }

  // -----------------------------------------------------------------------
  // Disconnect
  // -----------------------------------------------------------------------

  /**
   * Disconnect a messaging platform.
   *
   * Runs `openclaw channels disconnect <platform>`
   */
  async disconnect(platform: string): Promise<void> {
    await this.runCommand('openclaw', ['channels', 'disconnect', platform])
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  /**
   * Execute a command, translating known error patterns into typed errors.
   */
  private async runCommand(
    cmd: string,
    args: string[],
  ): Promise<{ stdout: string; stderr: string }> {
    try {
      return await this.exec(cmd, args)
    } catch (err: unknown) {
      // ENOENT means the command binary was not found on the system
      if (isEnoentError(err)) {
        throw new DependencyMissingError('openclaw')
      }

      // ExecaError / generic Error with stderr
      const message =
        getErrorStderr(err) ??
        (err instanceof Error ? err.message : String(err))

      throw new EasyClawError(
        `Command failed: ${cmd} ${args.join(' ')} - ${message}`,
        'CHANNEL_COMMAND_FAILED',
      )
    }
  }
}

// ---------------------------------------------------------------------------
// Error inspection helpers
// ---------------------------------------------------------------------------

function isEnoentError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false
  return (err as NodeJS.ErrnoException).code === 'ENOENT'
}

function getErrorStderr(err: unknown): string | undefined {
  if (typeof err !== 'object' || err === null) return undefined
  const stderr = (err as { stderr?: unknown }).stderr
  if (typeof stderr === 'string' && stderr.length > 0) return stderr
  return undefined
}
