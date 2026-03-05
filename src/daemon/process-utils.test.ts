import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import node_fs from 'node:fs'
import node_path from 'node:path'
import node_os from 'node:os'
import node_net from 'node:net'
import {
  writePidFile,
  readPidFile,
  removePidFile,
  isProcessAlive,
  getProcessName,
  checkPortAvailable,
  findPortOccupier,
  writeHeartbeat,
  isHeartbeatFresh,
} from './process-utils.js'

let tmpDir: string

beforeEach(() => {
  tmpDir = node_fs.mkdtempSync(node_path.join(node_os.tmpdir(), 'easyclaw-test-'))
})

afterEach(() => {
  node_fs.rmSync(tmpDir, { recursive: true, force: true })
})

describe('PID file management', () => {
  it('writePidFile creates file with PID number', () => {
    const filePath = node_path.join(tmpDir, 'test.pid')
    writePidFile(filePath, 12345)
    const content = node_fs.readFileSync(filePath, 'utf-8')
    expect(content).toBe('12345')
  })

  it('writePidFile creates parent directories if needed', () => {
    const filePath = node_path.join(tmpDir, 'nested', 'deep', 'test.pid')
    writePidFile(filePath, 99)
    const content = node_fs.readFileSync(filePath, 'utf-8')
    expect(content).toBe('99')
  })

  it('readPidFile returns PID from file', () => {
    const filePath = node_path.join(tmpDir, 'test.pid')
    node_fs.writeFileSync(filePath, '42')
    expect(readPidFile(filePath)).toBe(42)
  })

  it('readPidFile returns null for missing file', () => {
    const filePath = node_path.join(tmpDir, 'nonexistent.pid')
    expect(readPidFile(filePath)).toBeNull()
  })

  it('readPidFile returns null for invalid content', () => {
    const filePath = node_path.join(tmpDir, 'bad.pid')
    node_fs.writeFileSync(filePath, 'not-a-number')
    expect(readPidFile(filePath)).toBeNull()
  })

  it('readPidFile returns null for empty file', () => {
    const filePath = node_path.join(tmpDir, 'empty.pid')
    node_fs.writeFileSync(filePath, '')
    expect(readPidFile(filePath)).toBeNull()
  })

  it('removePidFile deletes the file', () => {
    const filePath = node_path.join(tmpDir, 'test.pid')
    node_fs.writeFileSync(filePath, '123')
    removePidFile(filePath)
    expect(node_fs.existsSync(filePath)).toBe(false)
  })

  it('removePidFile does nothing for missing file', () => {
    const filePath = node_path.join(tmpDir, 'nonexistent.pid')
    expect(() => removePidFile(filePath)).not.toThrow()
  })
})

describe('Process checks', () => {
  it('isProcessAlive returns true for current process', () => {
    expect(isProcessAlive(process.pid)).toBe(true)
  })

  it('isProcessAlive returns false for non-existent PID', () => {
    // Use a very high PID that is extremely unlikely to exist
    expect(isProcessAlive(4_000_000)).toBe(false)
  })

  it('getProcessName returns name for current process', () => {
    const name = getProcessName(process.pid)
    expect(name).not.toBeNull()
    expect(typeof name).toBe('string')
    expect(name!.length).toBeGreaterThan(0)
  })

  it('getProcessName returns null for non-existent PID', () => {
    expect(getProcessName(4_000_000)).toBeNull()
  })
})

describe('Port checks', () => {
  let server: node_net.Server
  let occupiedPort: number

  beforeEach(async () => {
    // Create a server on a random available port
    server = node_net.createServer()
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as node_net.AddressInfo
        occupiedPort = addr.port
        resolve()
      })
    })
  })

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()))
    })
  })

  it('checkPortAvailable returns true for unused port', async () => {
    // Find a free port by binding and immediately closing
    const tempServer = node_net.createServer()
    const freePort = await new Promise<number>((resolve) => {
      tempServer.listen(0, '127.0.0.1', () => {
        const addr = tempServer.address() as node_net.AddressInfo
        resolve(addr.port)
      })
    })
    await new Promise<void>((resolve, reject) => {
      tempServer.close((err) => (err ? reject(err) : resolve()))
    })
    const available = await checkPortAvailable(freePort)
    expect(available).toBe(true)
  })

  it('checkPortAvailable returns false for used port', async () => {
    const available = await checkPortAvailable(occupiedPort)
    expect(available).toBe(false)
  })

  it('findPortOccupier returns details for used port', async () => {
    const detail = await findPortOccupier(occupiedPort)
    expect(detail.port).toBe(occupiedPort)
    // The occupier should be detected on most systems; on CI it might be null
    // but the structure must always be correct
    expect(detail).toHaveProperty('isOpenClawInstance')
    if (detail.occupiedBy !== null) {
      expect(detail.occupiedBy).toHaveProperty('pid')
      expect(detail.occupiedBy).toHaveProperty('processName')
      expect(detail.occupiedBy).toHaveProperty('user')
    }
  })

  it('findPortOccupier returns null occupiedBy for unused port', async () => {
    // Find a free port
    const tempServer = node_net.createServer()
    const freePort = await new Promise<number>((resolve) => {
      tempServer.listen(0, '127.0.0.1', () => {
        const addr = tempServer.address() as node_net.AddressInfo
        resolve(addr.port)
      })
    })
    await new Promise<void>((resolve, reject) => {
      tempServer.close((err) => (err ? reject(err) : resolve()))
    })
    const detail = await findPortOccupier(freePort)
    expect(detail.port).toBe(freePort)
    expect(detail.occupiedBy).toBeNull()
    expect(detail.isOpenClawInstance).toBe(false)
  })
})

describe('Heartbeat', () => {
  it('writeHeartbeat creates heartbeat file with timestamp', () => {
    const filePath = node_path.join(tmpDir, 'heartbeat')
    const before = Date.now()
    writeHeartbeat(filePath)
    const after = Date.now()
    const content = node_fs.readFileSync(filePath, 'utf-8')
    const timestamp = parseInt(content, 10)
    expect(timestamp).toBeGreaterThanOrEqual(before)
    expect(timestamp).toBeLessThanOrEqual(after)
  })

  it('isHeartbeatFresh returns true for recent heartbeat', () => {
    const filePath = node_path.join(tmpDir, 'heartbeat')
    node_fs.writeFileSync(filePath, String(Date.now()))
    expect(isHeartbeatFresh(filePath, 5_000)).toBe(true)
  })

  it('isHeartbeatFresh returns false for stale heartbeat', () => {
    const filePath = node_path.join(tmpDir, 'heartbeat')
    // Write a timestamp 10 seconds in the past
    node_fs.writeFileSync(filePath, String(Date.now() - 10_000))
    expect(isHeartbeatFresh(filePath, 5_000)).toBe(false)
  })

  it('isHeartbeatFresh returns false for missing file', () => {
    const filePath = node_path.join(tmpDir, 'nonexistent-heartbeat')
    expect(isHeartbeatFresh(filePath, 5_000)).toBe(false)
  })

  it('isHeartbeatFresh returns false for invalid content', () => {
    const filePath = node_path.join(tmpDir, 'heartbeat')
    node_fs.writeFileSync(filePath, 'garbage')
    expect(isHeartbeatFresh(filePath, 5_000)).toBe(false)
  })
})
