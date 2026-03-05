import { describe, it, expect, vi } from 'vitest'
import type { EnvironmentCheck, InstallProgress } from '../shared/types.js'
import { handleInstallCheck, handleInstallRun } from './install-flow.js'

function createEnv(openclawExists: boolean): EnvironmentCheck {
  return {
    node: { exists: true, version: '22.5.0', meetsMinimum: true },
    pnpm: { exists: true, version: '10.0.0' },
    openclaw: openclawExists ? { exists: true, version: '1.2.3' } : { exists: false },
  }
}

describe('install-flow', () => {
  it('handleInstallCheck returns environment with progress and detected configPath', async () => {
    const progress: InstallProgress = {
      currentStep: 1,
      completedSteps: [0],
      startedAt: 1000,
      lastUpdatedAt: 2000,
    }

    const installer = {
      checkEnvironment: vi.fn(async () => createEnv(true)),
      loadProgress: vi.fn(() => progress),
      detectExistingInstall: vi.fn(async () => ({
        found: true as const,
        configPath: '/tmp/openclaw/config.json5',
      })),
      syncBundledSkillsForInstance: vi.fn(async () => ({
        copied: ['peekaboo'],
        skipped: [],
        targetPath: '/tmp/skills',
      })),
    }

    const response = await handleInstallCheck(installer)

    expect(response.ok).toBe(true)
    if (!response.ok) return

    const data = response.data as EnvironmentCheck & { progress: InstallProgress | null }
    expect(data.openclaw.configPath).toBe('/tmp/openclaw/config.json5')
    expect(data.progress).toEqual(progress)
    expect(installer.syncBundledSkillsForInstance).toHaveBeenCalledWith('default')
  })

  it('handleInstallRun returns dependency error when OpenClaw is missing', async () => {
    const installer = {
      checkEnvironment: vi.fn(async () => createEnv(false)),
      syncBundledSkillsForInstance: vi.fn(),
      saveProgress: vi.fn(),
    }

    const response = await handleInstallRun(installer, 1234)

    expect(response.ok).toBe(false)
    if (response.ok) return
    expect(response.code).toBe('DEPENDENCY_MISSING')
    expect(installer.syncBundledSkillsForInstance).not.toHaveBeenCalled()
    expect(installer.saveProgress).not.toHaveBeenCalled()
  })

  it('handleInstallRun syncs bundled skills and persists install progress', async () => {
    const installer = {
      checkEnvironment: vi.fn(async () => createEnv(true)),
      syncBundledSkillsForInstance: vi.fn(async () => ({
        copied: ['peekaboo'],
        skipped: ['web-search'],
        targetPath: '/tmp/skills',
      })),
      saveProgress: vi.fn(),
    }

    const response = await handleInstallRun(installer, 5678)

    expect(response.ok).toBe(true)
    if (!response.ok) return
    expect(response.data).toEqual({
      skills: {
        copied: ['peekaboo'],
        skipped: ['web-search'],
        targetPath: '/tmp/skills',
      },
    })
    expect(installer.syncBundledSkillsForInstance).toHaveBeenCalledOnce()
    expect(installer.saveProgress).toHaveBeenCalledWith({
      currentStep: 1,
      completedSteps: [0, 1],
      startedAt: 5678,
      lastUpdatedAt: 5678,
      data: {
        skills: {
          copied: ['peekaboo'],
          skipped: ['web-search'],
          targetPath: '/tmp/skills',
        },
      },
    })
  })
})
