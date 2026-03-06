import { describe, it, expect, vi, beforeEach } from 'vitest'
import { LinuxStrategy } from './linux.js'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
const mockExeca = vi.mocked(execa)

describe('LinuxStrategy', () => {
  let strategy: LinuxStrategy

  beforeEach(() => {
    strategy = new LinuxStrategy()
    vi.clearAllMocks()
  })

  it('has platform linux', () => {
    expect(strategy.platform).toBe('linux')
  })

  it('checkPackageManager returns true when apt exists', async () => {
    mockExeca.mockResolvedValueOnce({ stdout: '/usr/bin/apt' } as any)
    expect(await strategy.checkPackageManager()).toBe(true)
  })

  it('checkPackageManager returns false when no package manager found', async () => {
    mockExeca.mockRejectedValue(new Error('not found'))
    expect(await strategy.checkPackageManager()).toBe(false)
  })

  it('installPackageManager throws', async () => {
    await expect(strategy.installPackageManager()).rejects.toThrow('No supported package manager')
  })

  it('getInstallCommand returns official script', () => {
    expect(strategy.getInstallCommand()).toContain('openclaw.ai/install.sh')
  })

  it('getUninstallSteps includes npm', () => {
    const steps = strategy.getUninstallSteps()
    expect(steps.some(s => s.includes('npm'))).toBe(true)
  })

  it('getPythonCommand returns python3', () => {
    expect(strategy.getPythonCommand()).toBe('python3')
  })
})
