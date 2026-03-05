import node_fs from 'node:fs'
import node_path from 'node:path'
import type { LogRotation } from '../shared/types.js'

type LogSource = 'gateway' | 'daemon' | 'repair'
type LogLevel = 'info' | 'warn' | 'error'

const DEFAULT_OPTIONS: LogRotation = {
  maxSize: '50MB',
  maxFiles: 5,
  compress: false,
}

/**
 * Parse a human-readable size string (e.g. '50MB') into bytes.
 * Returns 50 MB as the default for unrecognized formats.
 */
function parseSizeToBytes(size: string): number {
  const match = size.match(/^(\d+)(B|KB|MB|GB)$/i)
  if (!match) return 50 * 1024 * 1024
  const num = parseInt(match[1], 10)
  const unit = match[2].toUpperCase()
  const multipliers: Record<string, number> = {
    B: 1,
    KB: 1024,
    MB: 1024 ** 2,
    GB: 1024 ** 3,
  }
  return num * (multipliers[unit] ?? 1024 ** 2)
}

/**
 * File-based log manager with rotation support.
 * Writes structured log lines to per-source files and handles
 * size-based rotation with configurable file limits.
 */
export class LogManager {
  private readonly logDir: string
  private readonly options: LogRotation

  constructor(logDir: string, options?: Partial<LogRotation>) {
    this.logDir = logDir
    this.options = { ...DEFAULT_OPTIONS, ...options }
    node_fs.mkdirSync(this.logDir, { recursive: true })
  }

  /**
   * Append a structured log line to the source's log file.
   * Format: `[ISO timestamp] [LEVEL] message`
   */
  log(source: LogSource, level: LogLevel, message: string): void {
    const logPath = this.getLogPath(source)
    const timestamp = new Date().toISOString()
    const line = `[${timestamp}] [${level.toUpperCase()}] ${message}\n`

    node_fs.mkdirSync(this.logDir, { recursive: true })
    node_fs.appendFileSync(logPath, line)

    this.rotateIfNeeded(source)
  }

  /**
   * Return the last N lines from the source's log file.
   * Returns an empty array if the file does not exist.
   */
  getRecentLogs(source: LogSource, lines: number = 100): string[] {
    const logPath = this.getLogPath(source)

    try {
      const content = node_fs.readFileSync(logPath, 'utf-8')
      const allLines = content.split('\n').filter((l) => l.length > 0)
      return allLines.slice(-lines)
    } catch {
      return []
    }
  }

  /** Return the absolute file path for a given log source. */
  getLogPath(source: LogSource): string {
    return node_path.join(this.logDir, `${source}.log`)
  }

  /**
   * Rotate the log file if it exceeds the configured maxSize.
   * The current file is renamed with a timestamp suffix and
   * the oldest rotated files are pruned to respect maxFiles.
   */
  rotateIfNeeded(source: LogSource): void {
    const logPath = this.getLogPath(source)

    let stat: node_fs.Stats
    try {
      stat = node_fs.statSync(logPath)
    } catch {
      return
    }

    const maxBytes = parseSizeToBytes(this.options.maxSize)
    if (stat.size <= maxBytes) return

    // Rename current log to timestamped file
    const rotatedName = `${source}.log.${Date.now()}`
    const rotatedPath = node_path.join(this.logDir, rotatedName)
    node_fs.renameSync(logPath, rotatedPath)

    // Prune oldest rotated files beyond maxFiles limit
    this.pruneRotatedFiles(source)
  }

  /** Delete the source's log file. Does nothing if the file does not exist. */
  clearLogs(source: LogSource): void {
    const logPath = this.getLogPath(source)
    try {
      node_fs.unlinkSync(logPath)
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err
      }
    }
  }

  /**
   * Remove the oldest rotated files for a source when the count
   * exceeds the configured maxFiles.
   */
  private pruneRotatedFiles(source: LogSource): void {
    const prefix = `${source}.log.`
    const files = node_fs.readdirSync(this.logDir)
    const rotated = files
      .filter((f) => f.startsWith(prefix) && f !== `${source}.log`)
      .sort((a, b) => {
        const tsA = parseInt(a.slice(prefix.length), 10)
        const tsB = parseInt(b.slice(prefix.length), 10)
        return tsA - tsB
      })

    while (rotated.length > this.options.maxFiles) {
      const oldest = rotated.shift()!
      node_fs.unlinkSync(node_path.join(this.logDir, oldest))
    }
  }
}
