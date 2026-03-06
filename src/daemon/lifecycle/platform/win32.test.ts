import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Win32Strategy } from './win32.js'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
const mockExeca = vi.mocked(execa)

describe('Win32Strategy', () => {
  let strategy: Win32Strategy

  beforeEach(() => {
    strategy = new Win32Strategy()
    vi.clearAllMocks()
  })

  it('has platform win32', () => {
    expect(strategy.platform).toBe('win32')
  })

  it('checkPackageManager returns true when winget exists', async () => {
    mockExeca.mockResolvedValueOnce({ stdout: 'C:\\winget.exe' } as any)
    expect(await strategy.checkPackageManager()).toBe(true)
  })

  it('checkPackageManager returns false when no package manager found', async () => {
    mockExeca.mockRejectedValue(new Error('not found'))
    expect(await strategy.checkPackageManager()).toBe(false)
  })

  it('installPackageManager throws', async () => {
    await expect(strategy.installPackageManager()).rejects.toThrow('No package manager found')
  })

  it('getInstallCommand returns official script', () => {
    expect(strategy.getInstallCommand()).toContain('openclaw.ai/install.sh')
  })

  it('getUninstallSteps includes npm', () => {
    const steps = strategy.getUninstallSteps()
    expect(steps.some(s => s.includes('npm'))).toBe(true)
  })

  it('getPythonCommand returns python', () => {
    expect(strategy.getPythonCommand()).toBe('python')
  })
})
