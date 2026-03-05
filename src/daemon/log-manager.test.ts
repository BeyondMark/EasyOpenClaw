import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import node_fs from 'node:fs'
import node_path from 'node:path'
import node_os from 'node:os'
import { LogManager } from './log-manager.js'

let tmpDir: string
let logManager: LogManager

beforeEach(() => {
  tmpDir = node_fs.mkdtempSync(node_path.join(node_os.tmpdir(), 'easyclaw-log-test-'))
  logManager = new LogManager(tmpDir)
})

afterEach(() => {
  node_fs.rmSync(tmpDir, { recursive: true, force: true })
})

describe('LogManager', () => {
  describe('log', () => {
    it('creates log file if not exists', () => {
      const logPath = logManager.getLogPath('gateway')
      expect(node_fs.existsSync(logPath)).toBe(false)

      logManager.log('gateway', 'info', 'hello')

      expect(node_fs.existsSync(logPath)).toBe(true)
    })

    it('appends log line with timestamp and level', () => {
      logManager.log('daemon', 'info', 'test message')

      const logPath = logManager.getLogPath('daemon')
      const content = node_fs.readFileSync(logPath, 'utf-8')
      const lines = content.trim().split('\n')
      expect(lines).toHaveLength(1)

      const line = lines[0]
      // Format: [ISO timestamp] [LEVEL] message
      expect(line).toMatch(/^\[\d{4}-\d{2}-\d{2}T.+\] \[INFO\] test message$/)
    })

    it('creates log directory if needed', () => {
      const nestedDir = node_path.join(tmpDir, 'nested', 'deep', 'logs')
      const nestedManager = new LogManager(nestedDir)

      nestedManager.log('gateway', 'warn', 'nested log')

      const logPath = nestedManager.getLogPath('gateway')
      expect(node_fs.existsSync(logPath)).toBe(true)
      const content = node_fs.readFileSync(logPath, 'utf-8')
      expect(content).toContain('[WARN] nested log')
    })

    it('writes to correct source file (gateway.log, daemon.log, repair.log)', () => {
      logManager.log('gateway', 'info', 'gw msg')
      logManager.log('daemon', 'warn', 'dm msg')
      logManager.log('repair', 'error', 'rp msg')

      const gwContent = node_fs.readFileSync(logManager.getLogPath('gateway'), 'utf-8')
      const dmContent = node_fs.readFileSync(logManager.getLogPath('daemon'), 'utf-8')
      const rpContent = node_fs.readFileSync(logManager.getLogPath('repair'), 'utf-8')

      expect(gwContent).toContain('gw msg')
      expect(dmContent).toContain('dm msg')
      expect(rpContent).toContain('rp msg')

      // Ensure no cross-contamination
      expect(gwContent).not.toContain('dm msg')
      expect(gwContent).not.toContain('rp msg')
    })
  })

  describe('getRecentLogs', () => {
    it('returns last N lines from log file', () => {
      for (let i = 1; i <= 10; i++) {
        logManager.log('gateway', 'info', `line ${i}`)
      }

      const lines = logManager.getRecentLogs('gateway', 3)
      expect(lines).toHaveLength(3)
      expect(lines[0]).toContain('line 8')
      expect(lines[1]).toContain('line 9')
      expect(lines[2]).toContain('line 10')
    })

    it('returns all lines if fewer than N', () => {
      logManager.log('gateway', 'info', 'only line')

      const lines = logManager.getRecentLogs('gateway', 50)
      expect(lines).toHaveLength(1)
      expect(lines[0]).toContain('only line')
    })

    it('returns empty array for missing log file', () => {
      const lines = logManager.getRecentLogs('gateway')
      expect(lines).toEqual([])
    })

    it('defaults to 100 lines', () => {
      for (let i = 1; i <= 150; i++) {
        logManager.log('daemon', 'info', `line ${i}`)
      }

      const lines = logManager.getRecentLogs('daemon')
      expect(lines).toHaveLength(100)
      expect(lines[0]).toContain('line 51')
      expect(lines[99]).toContain('line 150')
    })
  })

  describe('getLogPath', () => {
    it('returns correct path for each source', () => {
      expect(logManager.getLogPath('gateway')).toBe(node_path.join(tmpDir, 'gateway.log'))
      expect(logManager.getLogPath('daemon')).toBe(node_path.join(tmpDir, 'daemon.log'))
      expect(logManager.getLogPath('repair')).toBe(node_path.join(tmpDir, 'repair.log'))
    })
  })

  describe('rotateIfNeeded', () => {
    it('rotates when file exceeds maxSize', () => {
      // Use a very small maxSize to trigger rotation easily
      const smallManager = new LogManager(tmpDir, { maxSize: '100B' })
      const logPath = smallManager.getLogPath('gateway')

      // Write enough data to exceed 100 bytes
      const bigData = 'A'.repeat(200)
      node_fs.mkdirSync(tmpDir, { recursive: true })
      node_fs.writeFileSync(logPath, bigData)

      smallManager.rotateIfNeeded('gateway')

      // The original file should be gone or empty (recreated)
      // A rotated file with timestamp suffix should exist
      const files = node_fs.readdirSync(tmpDir)
      const rotatedFiles = files.filter(
        (f) => f.startsWith('gateway.log.') && !f.endsWith('.log'),
      )
      expect(rotatedFiles.length).toBe(1)

      // The rotated file should contain the old data
      const rotatedPath = node_path.join(tmpDir, rotatedFiles[0])
      const rotatedContent = node_fs.readFileSync(rotatedPath, 'utf-8')
      expect(rotatedContent).toBe(bigData)
    })

    it('does not rotate when under maxSize', () => {
      const smallManager = new LogManager(tmpDir, { maxSize: '1MB' })
      const logPath = smallManager.getLogPath('gateway')

      // Write a small amount of data
      node_fs.mkdirSync(tmpDir, { recursive: true })
      node_fs.writeFileSync(logPath, 'small data')

      smallManager.rotateIfNeeded('gateway')

      const files = node_fs.readdirSync(tmpDir)
      const rotatedFiles = files.filter(
        (f) => f.startsWith('gateway.log.') && !f.endsWith('.log'),
      )
      expect(rotatedFiles.length).toBe(0)

      // Original file should still have its content
      const content = node_fs.readFileSync(logPath, 'utf-8')
      expect(content).toBe('small data')
    })

    it('renames old file with timestamp', () => {
      const smallManager = new LogManager(tmpDir, { maxSize: '50B' })
      const logPath = smallManager.getLogPath('daemon')

      node_fs.mkdirSync(tmpDir, { recursive: true })
      node_fs.writeFileSync(logPath, 'X'.repeat(100))

      const beforeRotate = Date.now()
      smallManager.rotateIfNeeded('daemon')
      const afterRotate = Date.now()

      const files = node_fs.readdirSync(tmpDir)
      const rotatedFiles = files.filter(
        (f) => f.startsWith('daemon.log.') && !f.endsWith('.log'),
      )
      expect(rotatedFiles.length).toBe(1)

      // Extract timestamp from filename
      const match = rotatedFiles[0].match(/^daemon\.log\.(\d+)$/)
      expect(match).not.toBeNull()
      const ts = parseInt(match![1], 10)
      expect(ts).toBeGreaterThanOrEqual(beforeRotate)
      expect(ts).toBeLessThanOrEqual(afterRotate)
    })

    it('respects maxFiles limit', () => {
      const smallManager = new LogManager(tmpDir, { maxSize: '50B', maxFiles: 2 })
      const logPath = smallManager.getLogPath('repair')

      node_fs.mkdirSync(tmpDir, { recursive: true })

      // Create 3 rotated files manually with increasing timestamps
      node_fs.writeFileSync(node_path.join(tmpDir, 'repair.log.1000'), 'old1')
      node_fs.writeFileSync(node_path.join(tmpDir, 'repair.log.2000'), 'old2')
      node_fs.writeFileSync(node_path.join(tmpDir, 'repair.log.3000'), 'old3')

      // Write data exceeding maxSize to trigger rotation
      node_fs.writeFileSync(logPath, 'Y'.repeat(100))
      smallManager.rotateIfNeeded('repair')

      const files = node_fs.readdirSync(tmpDir)
      const rotatedFiles = files
        .filter((f) => f.startsWith('repair.log.') && !f.endsWith('.log'))
        .sort()

      // maxFiles=2, so only the 2 newest rotated files should remain
      expect(rotatedFiles.length).toBe(2)

      // The oldest files (1000, 2000) should be deleted; 3000 and the new one remain
      expect(rotatedFiles.some((f) => f === 'repair.log.1000')).toBe(false)
      expect(rotatedFiles.some((f) => f === 'repair.log.2000')).toBe(false)
    })
  })

  describe('clearLogs', () => {
    it('deletes the log file', () => {
      logManager.log('gateway', 'info', 'to be cleared')
      const logPath = logManager.getLogPath('gateway')
      expect(node_fs.existsSync(logPath)).toBe(true)

      logManager.clearLogs('gateway')

      expect(node_fs.existsSync(logPath)).toBe(false)
    })

    it('does nothing for missing file', () => {
      // Should not throw
      expect(() => logManager.clearLogs('gateway')).not.toThrow()
    })
  })
})
