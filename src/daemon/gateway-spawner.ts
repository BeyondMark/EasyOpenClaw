import { execa } from 'execa'
import node_net from 'node:net'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SpawnGatewayOptions {
  port: number
  dataDir: string
  env?: Record<string, string>
}

export interface SpawnResult {
  pid: number
  kill: () => Promise<void>
  stderrChunks: string[]
  onExit: (cb: (code: number | null, signal: string | null) => void) => void
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Timeout before escalating from SIGTERM to SIGKILL (ms). */
const KILL_ESCALATION_TIMEOUT = 5_000

// ---------------------------------------------------------------------------
// Port availability check
// ---------------------------------------------------------------------------

/**
 * Check whether a TCP port is available by attempting to listen on it.
 * Returns `true` when the port is free, `false` when already in use.
 */
export async function checkPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = node_net.createServer()
    server.once('error', () => {
      resolve(false)
    })
    server.listen(port, '127.0.0.1', () => {
      server.close(() => {
        resolve(true)
      })
    })
  })
}

// ---------------------------------------------------------------------------
// Gateway process spawner
// ---------------------------------------------------------------------------

/**
 * Spawn an OpenClaw gateway process via `openclaw start --port <PORT>`.
 *
 * - Collects stderr output into `stderrChunks` for failure diagnosis.
 * - `kill()` sends SIGTERM first, then escalates to SIGKILL after 5 s.
 * - `onExit()` registers a callback for when the child process exits.
 */
export async function spawnGateway(options: SpawnGatewayOptions): Promise<SpawnResult> {
  const { port, dataDir, env } = options

  const subprocess = execa('openclaw', ['start', '--port', String(port)], {
    cwd: dataDir,
    env: { ...process.env, ...env },
    // Keep streams available for collection; do not inherit parent stdio.
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    // Do not reject the promise on non-zero exit -- we handle exits ourselves.
    reject: false,
  })

  const pid = subprocess.pid
  if (pid === undefined) {
    // The process failed to spawn at all (e.g. binary not found).
    // Wait for the rejection so execa populates the error.
    const result = await subprocess
    throw new Error(`Failed to spawn openclaw process: ${result.stderr ?? 'unknown error'}`)
  }

  const stderrChunks: string[] = []

  // Collect stderr chunks as they arrive.
  if (subprocess.stderr) {
    subprocess.stderr.on('data', (chunk: Buffer) => {
      stderrChunks.push(chunk.toString())
    })
  }

  // Graceful kill: SIGTERM -> wait 5s -> SIGKILL
  const kill = async (): Promise<void> => {
    // First attempt: graceful termination.
    subprocess.kill('SIGTERM')

    const exited = await Promise.race([
      subprocess.then(() => true as const),
      new Promise<false>((resolve) => setTimeout(() => resolve(false), KILL_ESCALATION_TIMEOUT)),
    ])

    if (!exited) {
      // Process did not exit in time -- force kill.
      subprocess.kill('SIGKILL')
      await subprocess.catch(() => {
        // Swallow -- we only care that the process is gone.
      })
    }
  }

  // Exit callback registration.
  const onExit = (cb: (code: number | null, signal: string | null) => void): void => {
    subprocess.then(
      (result) => {
        cb(result.exitCode ?? null, result.signal ?? null)
      },
      () => {
        // On rejection (shouldn't happen with reject: false, but be safe).
        cb(null, null)
      },
    )
  }

  return { pid, stderrChunks, kill, onExit }
}
