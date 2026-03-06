import { describe, it, expect, beforeEach, vi } from 'vitest'
import node_net from 'node:net'
import { EventEmitter } from 'node:events'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
import { checkPortAvailable, spawnGateway } from './gateway-spawner.js'

const mockExeca = vi.mocked(execa)

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a fake subprocess object returned by execa.
 * The fake is a Promise that resolves to a result, combined with
 * stream/kill/pid properties that spawnGateway relies on.
 */
function createFakeSubprocess(opts: {
  pid?: number
  exitCode?: number
  signal?: string | null
  stderrData?: string[]
} = {}) {
  const { pid = 12345, exitCode = 0, signal = null, stderrData = [] } = opts

  const result = { exitCode, signal, stderr: '' }

  // Build a controllable promise that represents the subprocess lifetime.
  let resolvePromise!: (value: typeof result) => void
  const promise = new Promise<typeof result>((resolve) => {
    resolvePromise = resolve
  })

  // stderr as a readable-like EventEmitter
  const stderrStream = new EventEmitter()

  // Build the subprocess mock -- execa returns a PromiseLike with extra props.
  const subprocess = Object.assign(promise, {
    pid,
    stdin: null,
    stdout: null,
    stderr: stderrStream,
    kill: vi.fn().mockImplementation(() => {
      // Simulate immediate exit on kill.
      resolvePromise(result)
      return true
    }),
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
  })

  return {
    subprocess,
    resolvePromise,
    stderrStream,
    stderrData,
    emit() {
      // Push stderrData chunks through the stream after creation.
      for (const chunk of stderrData) {
        stderrStream.emit('data', Buffer.from(chunk))
      }
    },
    exit() {
      resolvePromise(result)
    },
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks()
})

describe('checkPortAvailable', () => {
  it('returns true for a free port', async () => {
    // Bind to port 0 to get a random free port, then release it.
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

  it('returns false for an occupied port', async () => {
    const server = node_net.createServer()
    const occupiedPort = await new Promise<number>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as node_net.AddressInfo
        resolve(addr.port)
      })
    })

    try {
      const available = await checkPortAvailable(occupiedPort)
      expect(available).toBe(false)
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()))
      })
    }
  })
})

describe('spawnGateway', () => {
  it('returns pid from the spawned process', async () => {
    const fake = createFakeSubprocess({ pid: 42 })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockExeca.mockReturnValue(fake.subprocess as any)

    const result = await spawnGateway({ port: 18789, dataDir: '/tmp/test' })

    expect(result.pid).toBe(42)
  })

  it('passes correct arguments to execa', async () => {
    const fake = createFakeSubprocess()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockExeca.mockReturnValue(fake.subprocess as any)

    await spawnGateway({ port: 19000, dataDir: '/opt/data', env: { FOO: 'bar' } })

    expect(mockExeca).toHaveBeenCalledWith(
      'openclaw',
      ['start', '--port', '19000'],
      expect.objectContaining({
        cwd: '/opt/data',
        reject: false,
      }),
    )

    // Verify env includes the custom key
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const callArgs = mockExeca.mock.calls[0] as any[]
    const options = callArgs[2]
    expect(options.env).toHaveProperty('FOO', 'bar')
  })

  it('collects stderr chunks', async () => {
    const fake = createFakeSubprocess({ stderrData: ['warn: something\n', 'error: bad\n'] })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockExeca.mockReturnValue(fake.subprocess as any)

    const result = await spawnGateway({ port: 18789, dataDir: '/tmp/test' })

    // Emit stderr data after spawn
    fake.emit()

    expect(result.stderrChunks).toEqual(['warn: something\n', 'error: bad\n'])
  })

  it('kill() sends SIGTERM first', async () => {
    const fake = createFakeSubprocess()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockExeca.mockReturnValue(fake.subprocess as any)

    const result = await spawnGateway({ port: 18789, dataDir: '/tmp/test' })
    await result.kill()

    expect(fake.subprocess.kill).toHaveBeenCalledWith('SIGTERM')
  })

  it('onExit calls back with exit code and signal', async () => {
    const fake = createFakeSubprocess({ exitCode: 1, signal: 'SIGTERM' })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockExeca.mockReturnValue(fake.subprocess as any)

    const result = await spawnGateway({ port: 18789, dataDir: '/tmp/test' })

    const exitPromise = new Promise<{ code: number | null; signal: string | null }>((resolve) => {
      result.onExit((code, signal) => {
        resolve({ code, signal })
      })
    })

    // Trigger process exit
    fake.exit()

    const exitResult = await exitPromise
    expect(exitResult.code).toBe(1)
    expect(exitResult.signal).toBe('SIGTERM')
  })

  it('throws when subprocess fails to spawn (pid is undefined)', async () => {
    const fake = createFakeSubprocess({ pid: undefined as unknown as number })
    // Override pid to be undefined (simulating spawn failure)
    Object.defineProperty(fake.subprocess, 'pid', { value: undefined })
    // Resolve the promise so await subprocess completes
    fake.exit()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockExeca.mockReturnValue(fake.subprocess as any)

    await expect(
      spawnGateway({ port: 18789, dataDir: '/tmp/test' }),
    ).rejects.toThrow('Failed to spawn openclaw process')
  })

  it('provides an initially empty stderrChunks array', async () => {
    const fake = createFakeSubprocess()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockExeca.mockReturnValue(fake.subprocess as any)

    const result = await spawnGateway({ port: 18789, dataDir: '/tmp/test' })

    expect(result.stderrChunks).toEqual([])
  })
})
