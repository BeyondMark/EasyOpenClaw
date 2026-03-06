import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest'
import { DAEMON_PID_PATH, SOCKET_PATH, DATA_DIR } from '../shared/constants.js'

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock('../daemon/process-utils.js', () => ({
  readPidFile: vi.fn(),
  isProcessAlive: vi.fn(),
  isHeartbeatFresh: vi.fn(),
  removePidFile: vi.fn(),
}))

vi.mock('node:child_process', () => ({
  fork: vi.fn(),
}))

vi.mock('node:fs', () => ({
  default: {
    mkdirSync: vi.fn(),
    existsSync: vi.fn(),
    unlinkSync: vi.fn(),
  },
}))

const mockConnect = vi.fn().mockResolvedValue(undefined)
const mockDisconnect = vi.fn().mockResolvedValue(undefined)

vi.mock('./daemon-client.js', () => {
  const MockIpcClient = vi.fn(function (this: Record<string, unknown>) {
    this.connect = mockConnect
    this.disconnect = mockDisconnect
  })
  return { IpcClient: MockIpcClient }
})

// ---------------------------------------------------------------------------
// Imports (after mocks)
// ---------------------------------------------------------------------------

import { DaemonLifecycle } from './daemon-lifecycle.js'
import { readPidFile, isProcessAlive, isHeartbeatFresh, removePidFile } from '../daemon/process-utils.js'
import { fork } from 'node:child_process'
import node_fs from 'node:fs'
import { IpcClient } from './daemon-client.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const mockedReadPidFile = readPidFile as Mock
const mockedIsProcessAlive = isProcessAlive as Mock
const mockedIsHeartbeatFresh = isHeartbeatFresh as Mock
const mockedRemovePidFile = removePidFile as Mock
const mockedFork = fork as unknown as Mock
const mockedExistsSync = node_fs.existsSync as Mock
const mockedMkdirSync = node_fs.mkdirSync as Mock
const mockedUnlinkSync = node_fs.unlinkSync as Mock
const MockedIpcClient = IpcClient as unknown as Mock

/** Configure mocks so that spawnDaemon succeeds (first candidate path exists). */
function setupSpawnSuccess(): void {
  mockedExistsSync.mockReturnValue(true)
  const childStub = { unref: vi.fn() }
  mockedFork.mockReturnValue(childStub)
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  setupSpawnSuccess()
})

// ======================= ensureDaemon =======================
describe('ensureDaemon', () => {
  it('1. PID 存在 + 进程活跃 + 心跳新鲜 -> 直接连接，不 spawn', async () => {
    mockedReadPidFile.mockReturnValue(1234)
    mockedIsProcessAlive.mockReturnValue(true)
    mockedIsHeartbeatFresh.mockReturnValue(true)

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    const client = await promise

    expect(mockedFork).not.toHaveBeenCalled()
    expect(client).toBeDefined()
    expect(mockConnect).toHaveBeenCalled()
  })

  it('2. PID 存在 + 进程活跃 + 心跳过期 -> kill 后重新 spawn', async () => {
    mockedReadPidFile.mockReturnValue(5678)
    mockedIsProcessAlive.mockReturnValue(true)
    mockedIsHeartbeatFresh.mockReturnValue(false)

    const killSpy = vi.spyOn(process, 'kill').mockImplementation(() => true)

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    const client = await promise

    expect(killSpy).toHaveBeenCalledWith(5678, 'SIGKILL')
    expect(mockedFork).toHaveBeenCalled()
    expect(client).toBeDefined()

    killSpy.mockRestore()
  })

  it('3. PID 不存在 -> 直接 spawn 新 daemon', async () => {
    mockedReadPidFile.mockReturnValue(null)

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    const client = await promise

    expect(mockedIsProcessAlive).not.toHaveBeenCalled()
    expect(mockedFork).toHaveBeenCalled()
    expect(client).toBeDefined()
  })

  it('4. PID 存在 + 进程已死 -> 直接 spawn 新 daemon', async () => {
    mockedReadPidFile.mockReturnValue(9999)
    mockedIsProcessAlive.mockReturnValue(false)

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    const client = await promise

    expect(mockedIsHeartbeatFresh).not.toHaveBeenCalled()
    expect(mockedFork).toHaveBeenCalled()
    expect(client).toBeDefined()
  })

  it('5. 返回的 IpcClient 可用（有 connect/disconnect 方法）', async () => {
    mockedReadPidFile.mockReturnValue(null)

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    const client = await promise

    expect(client).toHaveProperty('connect')
    expect(client).toHaveProperty('disconnect')
    expect(typeof client.connect).toBe('function')
    expect(typeof client.disconnect).toBe('function')
  })
})

// ======================= spawnDaemon (间接测试) =======================
describe('spawnDaemon (通过 ensureDaemon 间接测试)', () => {
  beforeEach(() => {
    mockedReadPidFile.mockReturnValue(null) // 触发 spawn 路径
  })

  it('6. 创建 DATA_DIR 目录', async () => {
    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    await promise

    expect(mockedMkdirSync).toHaveBeenCalledWith(DATA_DIR, { recursive: true })
  })

  it('7. 查找 daemon 入口文件 -- 第一个候选路径存在', async () => {
    mockedExistsSync.mockReturnValueOnce(true)

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    await promise

    // existsSync 只调用一次就找到了
    expect(mockedExistsSync).toHaveBeenCalledTimes(1)
    expect(mockedFork).toHaveBeenCalled()
  })

  it('8. 查找 daemon 入口文件 -- 第一个不存在，第二个存在', async () => {
    mockedExistsSync.mockReturnValueOnce(false).mockReturnValueOnce(true)

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    await promise

    expect(mockedExistsSync).toHaveBeenCalledTimes(2)
    expect(mockedFork).toHaveBeenCalled()
  })

  it('9. 所有候选路径都不存在时抛错', async () => {
    mockedExistsSync.mockReturnValue(false)

    const lc = new DaemonLifecycle()
    // spawnDaemon 在 setTimeout 之前同步抛出，不需要推进 timer
    await expect(lc.ensureDaemon()).rejects.toThrow('Daemon entry not found')
  })

  it('10. fork 时传入 ELECTRON_RUN_AS_NODE=1', async () => {
    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    await promise

    expect(mockedFork).toHaveBeenCalledWith(
      expect.any(String),
      [],
      expect.objectContaining({
        detached: true,
        stdio: 'ignore',
        env: expect.objectContaining({ ELECTRON_RUN_AS_NODE: '1' }),
      }),
    )
  })

  it('11. fork 的子进程被 unref', async () => {
    const unrefSpy = vi.fn()
    mockedFork.mockReturnValue({ unref: unrefSpy })

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    await promise

    expect(unrefSpy).toHaveBeenCalled()
  })
})

// ======================= killStaleDaemon (间接测试) =======================
describe('killStaleDaemon (通过 ensureDaemon 间接测试)', () => {
  beforeEach(() => {
    mockedReadPidFile.mockReturnValue(4242)
    mockedIsProcessAlive.mockReturnValue(true)
    mockedIsHeartbeatFresh.mockReturnValue(false)
  })

  it('12. 发送 SIGKILL 到指定 PID', async () => {
    const killSpy = vi.spyOn(process, 'kill').mockImplementation(() => true)

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    await promise

    expect(killSpy).toHaveBeenCalledWith(4242, 'SIGKILL')
    killSpy.mockRestore()
  })

  it('13. 删除 PID 文件', async () => {
    vi.spyOn(process, 'kill').mockImplementation(() => true)

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    await promise

    expect(mockedRemovePidFile).toHaveBeenCalledWith(DAEMON_PID_PATH)

    vi.restoreAllMocks()
    // 重新 setup，因为 restoreAllMocks 会还原 existsSync 等
    setupSpawnSuccess()
  })

  it('14. 清理 stale socket 文件', async () => {
    vi.spyOn(process, 'kill').mockImplementation(() => true)

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    await promise

    expect(mockedUnlinkSync).toHaveBeenCalledWith(SOCKET_PATH)

    vi.restoreAllMocks()
    setupSpawnSuccess()
  })

  it('15. 进程已死时 kill 不抛错（catch 异常）', async () => {
    vi.spyOn(process, 'kill').mockImplementation(() => {
      throw new Error('ESRCH')
    })

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()

    // 不应抛错，kill 的异常被 catch
    await expect(promise).resolves.toBeDefined()

    vi.restoreAllMocks()
    setupSpawnSuccess()
  })
})

// ======================= connectToDaemon =======================
describe('connectToDaemon (通过 ensureDaemon 间接测试)', () => {
  it('16. 已有 client 时直接返回，不重复创建', async () => {
    mockedReadPidFile.mockReturnValue(null)

    const lc = new DaemonLifecycle()

    // 第一次 ensureDaemon -- 创建 client
    const promise1 = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    const client1 = await promise1

    // 第二次 ensureDaemon -- 应复用 client
    mockedReadPidFile.mockReturnValue(1000)
    mockedIsProcessAlive.mockReturnValue(true)
    mockedIsHeartbeatFresh.mockReturnValue(true)

    const promise2 = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    const client2 = await promise2

    expect(client1).toBe(client2)
    // IpcClient 构造函数只被调用一次
    expect(MockedIpcClient).toHaveBeenCalledTimes(1)
  })

  it('17. 创建 IpcClient 使用 SOCKET_PATH', async () => {
    mockedReadPidFile.mockReturnValue(null)

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    await promise

    expect(MockedIpcClient).toHaveBeenCalledWith(SOCKET_PATH)
  })
})

// ======================= disconnect =======================
describe('disconnect', () => {
  it('18. 断开连接并清空 client', async () => {
    mockedReadPidFile.mockReturnValue(null)

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    await promise

    expect(lc.getClient()).not.toBeNull()

    await lc.disconnect()

    expect(mockDisconnect).toHaveBeenCalled()
    expect(lc.getClient()).toBeNull()
  })

  it('19. client 为 null 时不抛错', async () => {
    const lc = new DaemonLifecycle()
    expect(lc.getClient()).toBeNull()
    await expect(lc.disconnect()).resolves.toBeUndefined()
    expect(mockDisconnect).not.toHaveBeenCalled()
  })
})

// ======================= getClient =======================
describe('getClient', () => {
  it('20. 未连接时返回 null', () => {
    const lc = new DaemonLifecycle()
    expect(lc.getClient()).toBeNull()
  })

  it('21. 连接后返回 IpcClient 实例', async () => {
    mockedReadPidFile.mockReturnValue(null)

    const lc = new DaemonLifecycle()
    const promise = lc.ensureDaemon()
    await vi.runAllTimersAsync()
    const client = await promise

    expect(lc.getClient()).toBe(client)
  })
})
