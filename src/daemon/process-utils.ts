import node_fs from 'node:fs'
import node_path from 'node:path'
import node_net from 'node:net'
import node_os from 'node:os'
import { execSync } from 'node:child_process'
import type { PortConflictDetail } from '../shared/types.js'

// ---------------------------------------------------------------------------
// PID file management
// ---------------------------------------------------------------------------

/** Write a PID number to the given file path, creating parent dirs if needed. */
export function writePidFile(filePath: string, pid: number): void {
  const dir = node_path.dirname(filePath)
  node_fs.mkdirSync(dir, { recursive: true })
  node_fs.writeFileSync(filePath, String(pid))
}

/** Read a PID from a file. Returns null if the file is missing or contents are invalid. */
export function readPidFile(filePath: string): number | null {
  try {
    const content = node_fs.readFileSync(filePath, 'utf-8').trim()
    if (content === '') return null
    const pid = parseInt(content, 10)
    return Number.isNaN(pid) ? null : pid
  } catch {
    return null
  }
}

/** Remove a PID file. Does nothing if the file does not exist. */
export function removePidFile(filePath: string): void {
  try {
    node_fs.unlinkSync(filePath)
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw err
    }
  }
}

// ---------------------------------------------------------------------------
// Process checks
// ---------------------------------------------------------------------------

/** Check whether a process with the given PID is alive. */
export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** Get the process name for a given PID. Returns null if the process does not exist. */
export function getProcessName(pid: number): string | null {
  try {
    const platform = node_os.platform()
    if (platform === 'linux') {
      // On Linux, read from /proc
      const commPath = `/proc/${pid}/comm`
      return node_fs.readFileSync(commPath, 'utf-8').trim() || null
    }
    // macOS and other POSIX systems: use ps
    const output = execSync(`ps -p ${pid} -o comm=`, {
      encoding: 'utf-8',
      timeout: 3_000,
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim()
    return output || null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Port checks
// ---------------------------------------------------------------------------

/** Check whether a TCP port is available (not in use) on 127.0.0.1. */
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

/** Inspect who is occupying a TCP port. Returns a PortConflictDetail. */
export async function findPortOccupier(port: number): Promise<PortConflictDetail> {
  const available = await checkPortAvailable(port)
  if (available) {
    return { port, occupiedBy: null, isOpenClawInstance: false }
  }

  // Attempt to identify the occupier via platform tools
  const occupier = getPortOccupierInfo(port)
  const processName = occupier?.processName ?? ''
  const isOpenClawInstance =
    processName.toLowerCase().includes('openclaw') ||
    processName.toLowerCase().includes('node')

  return {
    port,
    occupiedBy: occupier,
    isOpenClawInstance,
  }
}

/** Platform-specific port occupier detection. */
function getPortOccupierInfo(
  port: number,
): { pid: number; processName: string; user: string } | null {
  try {
    const platform = node_os.platform()

    if (platform === 'darwin' || platform === 'linux') {
      // lsof works on both macOS and Linux
      const output = execSync(`lsof -i :${port} -P -n -sTCP:LISTEN 2>/dev/null`, {
        encoding: 'utf-8',
        timeout: 5_000,
        stdio: ['pipe', 'pipe', 'pipe'],
      }).trim()

      const lines = output.split('\n')
      // Skip the header line
      if (lines.length < 2) return null

      const dataLine = lines[1]
      const parts = dataLine.split(/\s+/)
      // lsof output: COMMAND PID USER FD TYPE DEVICE SIZE/OFF NODE NAME
      if (parts.length < 3) return null

      const processName = parts[0]
      const pid = parseInt(parts[1], 10)
      const user = parts[2]

      if (Number.isNaN(pid)) return null

      return { pid, processName, user }
    }

    // Unsupported platform
    return null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Heartbeat
// ---------------------------------------------------------------------------

/** Write a heartbeat timestamp to the given file path. */
export function writeHeartbeat(filePath: string): void {
  const dir = node_path.dirname(filePath)
  node_fs.mkdirSync(dir, { recursive: true })
  node_fs.writeFileSync(filePath, String(Date.now()))
}

/** Check whether the heartbeat file is fresh (within maxAgeMs). */
export function isHeartbeatFresh(filePath: string, maxAgeMs: number): boolean {
  try {
    const content = node_fs.readFileSync(filePath, 'utf-8').trim()
    const timestamp = parseInt(content, 10)
    if (Number.isNaN(timestamp)) return false
    return Date.now() - timestamp < maxAgeMs
  } catch {
    return false
  }
}
