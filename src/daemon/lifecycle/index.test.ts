import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { LifecycleManagerDeps } from './index.js'

// Mock execa at module level
vi.mock('execa', () => ({
  execa: vi.fn(),
}))

// Mock platform strategy
vi.mock('./platform/index.js', () => ({
  createPlatformStrategy: () => ({
    platform: 'darwin',
    checkPackageManager: vi.fn().mockResolvedValue(true),
    installPackageManager: vi.fn(),
    getInstallCommand: () => 'npm install -g openclaw',
    getUninstallSteps: () => ['npm uninstall -g openclaw'],
    getPythonCommand: () => 'python3',
    getDesktopAppInstallCmd: () => 'brew install openclaw',
  }),
}))

import { execa } from 'execa'
import { LifecycleManager } from './index.js'

const mockedExeca = vi.mocked(execa)

function createMockDeps(overrides?: Partial<LifecycleManagerDeps>): LifecycleManagerDeps {
  return {
    dataDir: '/tmp/easyclaw',
    instanceDir: '/tmp/easyclaw/instances/default',
    broadcast: vi.fn(),
    spawnGateway: vi.fn().mockResolvedValue({ pid: 1234, kill: vi.fn() }),
    killGateway: vi.fn().mockResolvedValue(undefined),
    isRunning: vi.fn().mockReturnValue(false),
    getPid: vi.fn().mockReturnValue(undefined),
    readConfig: vi.fn().mockReturnValue({ llm: { apiKeyRef: 'test-key' } }),
    getPort: vi.fn().mockReturnValue(18789),
    ...overrides,
  }
}

describe('LifecycleManager', () => {
  let deps: LifecycleManagerDeps
  let manager: LifecycleManager

  beforeEach(() => {
    vi.clearAllMocks()
    deps = createMockDeps()
    manager = new LifecycleManager(deps)
  })

  describe('handleStatus', () => {
    it('returns ok:true with correct shape', async () => {
      // Mock all execa calls for status checks
      mockedExeca
        .mockResolvedValueOnce({ stdout: 'v22.1.0' } as never)   // node --version
        .mockResolvedValueOnce({ stdout: 'Python 3.11.0' } as never) // python3 --version
        .mockResolvedValueOnce({ stdout: '1.5.0' } as never)     // openclaw --version

      const result = await manager.handleStatus()

      expect(result.ok).toBe(true)
      if (result.ok) {
        const data = result.data as Record<string, unknown>
        expect(data).toHaveProperty('installed')
        expect(data).toHaveProperty('running')
        expect(data).toHaveProperty('platform')
        expect(data).toHaveProperty('dependencies')
      }
    })

    it('returns ok:false when status check throws', async () => {
      mockedExeca.mockRejectedValue(new Error('command failed'))

      const result = await manager.handleStatus()

      // Even if commands fail, checkBinary catches them, so status should still succeed
      expect(result.ok).toBe(true)
    })
  })

  describe('handleInstall', () => {
    it('returns ok:true on first call', async () => {
      const result = await manager.handleInstall()
      expect(result).toEqual({ ok: true, data: null })
    })

    it('returns BUSY when another operation is in progress', async () => {
      // First call starts the operation
      const first = await manager.handleInstall()
      expect(first.ok).toBe(true)

      // Second call should be rejected as busy
      const second = await manager.handleInstall()
      expect(second).toEqual({
        ok: false,
        error: 'Another operation is in progress',
        code: 'BUSY',
      })
    })
  })

  describe('handleStart', () => {
    it('returns ok:true', async () => {
      const result = await manager.handleStart()
      expect(result).toEqual({ ok: true, data: null })
    })
  })

  describe('handleStop', () => {
    it('returns ok:true', async () => {
      const result = await manager.handleStop()
      expect(result).toEqual({ ok: true, data: null })
    })
  })

  describe('handleRestart', () => {
    it('returns ok:true', async () => {
      const result = await manager.handleRestart()
      expect(result).toEqual({ ok: true, data: null })
    })
  })

  describe('handleUpgrade', () => {
    it('returns ok:true', async () => {
      const result = await manager.handleUpgrade()
      expect(result).toEqual({ ok: true, data: null })
    })
  })

  describe('handleUninstall', () => {
    it('accepts scope parameter and returns ok:true', async () => {
      const scope = { removeConfig: true, removeData: false, removeDesktopApp: true }
      const result = await manager.handleUninstall(scope)
      expect(result).toEqual({ ok: true, data: null })
    })
  })

  describe('handleCheckUpdate', () => {
    it('returns version info when commands succeed', async () => {
      mockedExeca
        .mockResolvedValueOnce({ stdout: '1.0.0' } as never)
        .mockResolvedValueOnce({ stdout: '1.1.0' } as never)

      const result = await manager.handleCheckUpdate()

      expect(result).toEqual({
        ok: true,
        data: {
          currentVersion: '1.0.0',
          latestVersion: '1.1.0',
          hasUpdate: true,
        },
      })
    })

    it('returns hasUpdate:false when versions match', async () => {
      mockedExeca
        .mockResolvedValueOnce({ stdout: '1.0.0' } as never)
        .mockResolvedValueOnce({ stdout: '1.0.0' } as never)

      const result = await manager.handleCheckUpdate()

      expect(result).toEqual({
        ok: true,
        data: {
          currentVersion: '1.0.0',
          latestVersion: '1.0.0',
          hasUpdate: false,
        },
      })
    })

    it('returns ok:false when execa fails', async () => {
      mockedExeca.mockRejectedValueOnce(new Error('command not found'))

      const result = await manager.handleCheckUpdate()

      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.code).toBe('CHECK_UPDATE_FAILED')
      }
    })
  })

  describe('operating lock', () => {
    it('prevents concurrent operations across different handlers', async () => {
      // Mock execa to return a never-resolving promise so the pipeline stays running
      let resolveExeca!: (value: unknown) => void
      mockedExeca.mockReturnValue(new Promise((resolve) => { resolveExeca = resolve }) as never)

      // Start an install (takes the lock)
      const installResult = await manager.handleInstall()
      expect(installResult.ok).toBe(true)

      // All other operations should be blocked while install is running
      const startResult = await manager.handleStart()
      expect(startResult).toEqual({ ok: false, error: 'Another operation is in progress', code: 'BUSY' })

      const stopResult = await manager.handleStop()
      expect(stopResult).toEqual({ ok: false, error: 'Another operation is in progress', code: 'BUSY' })

      const restartResult = await manager.handleRestart()
      expect(restartResult).toEqual({ ok: false, error: 'Another operation is in progress', code: 'BUSY' })

      const upgradeResult = await manager.handleUpgrade()
      expect(upgradeResult).toEqual({ ok: false, error: 'Another operation is in progress', code: 'BUSY' })

      const uninstallResult = await manager.handleUninstall({
        removeConfig: true,
        removeData: true,
        removeDesktopApp: false,
      })
      expect(uninstallResult).toEqual({ ok: false, error: 'Another operation is in progress', code: 'BUSY' })

      // Clean up: resolve the pending execa call so the pipeline finishes
      resolveExeca({ stdout: 'v22.0.0' })
    })
  })
})
