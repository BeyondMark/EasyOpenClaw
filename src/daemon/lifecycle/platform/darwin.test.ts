import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DarwinStrategy } from './darwin.js'

// Mock execa
vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
const mockExeca = vi.mocked(execa)

describe('DarwinStrategy', () => {
  let strategy: DarwinStrategy

  beforeEach(() => {
    strategy = new DarwinStrategy()
    vi.clearAllMocks()
  })

  it('has platform darwin', () => {
    expect(strategy.platform).toBe('darwin')
  })

  it('checkPackageManager returns true when brew exists', async () => {
    mockExeca.mockResolvedValueOnce({ stdout: '/opt/homebrew/bin/brew' } as any)
    expect(await strategy.checkPackageManager()).toBe(true)
  })

  it('checkPackageManager returns false when brew missing', async () => {
    mockExeca.mockRejectedValueOnce(new Error('not found'))
    expect(await strategy.checkPackageManager()).toBe(false)
  })

  it('getInstallCommand returns official script', () => {
    expect(strategy.getInstallCommand()).toContain('openclaw.ai/install.sh')
  })

  it('getDesktopAppInstallCmd returns brew install', () => {
    expect(strategy.getDesktopAppInstallCmd()).toBe('brew install openclaw')
  })

  it('getPythonCommand returns python3', () => {
    expect(strategy.getPythonCommand()).toBe('python3')
  })

  it('getUninstallSteps includes npm and brew', () => {
    const steps = strategy.getUninstallSteps()
    expect(steps.some(s => s.includes('npm'))).toBe(true)
    expect(steps.some(s => s.includes('brew'))).toBe(true)
  })
})
