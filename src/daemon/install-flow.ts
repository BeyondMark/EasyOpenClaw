import { DEFAULT_INSTANCE } from '../shared/constants.js'
import type { IpcResponse } from '../shared/ipc-protocol.js'
import type { EnvironmentCheck, InstallProgress } from '../shared/types.js'

interface InstallCheckDeps {
  checkEnvironment(): Promise<EnvironmentCheck>
  loadProgress(): InstallProgress | null
  detectExistingInstall(): Promise<{ found: boolean; configPath?: string }>
  syncBundledSkillsForInstance?(
    instanceName?: string,
  ): Promise<{ copied: string[]; skipped: string[]; targetPath: string }>
}

interface InstallRunDeps {
  checkEnvironment(): Promise<EnvironmentCheck>
  syncBundledSkillsForInstance(
    instanceName?: string,
  ): Promise<{ copied: string[]; skipped: string[]; targetPath: string }>
  saveProgress(progress: InstallProgress): void
}

export async function handleInstallCheck(installer: InstallCheckDeps): Promise<IpcResponse> {
  try {
    const [env, existing] = await Promise.all([
      installer.checkEnvironment(),
      installer.detectExistingInstall(),
    ])
    const progress = installer.loadProgress()

    if (existing.found && existing.configPath) {
      env.openclaw.configPath = existing.configPath
    }

    // Existing users may skip install:run, so perform missing-only sync here.
    if (env.openclaw.exists && installer.syncBundledSkillsForInstance) {
      await installer.syncBundledSkillsForInstance(DEFAULT_INSTANCE)
    }

    return {
      ok: true,
      data: {
        ...env,
        progress,
      },
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      code: 'INSTALL_CHECK_FAILED',
    }
  }
}

export async function handleInstallRun(
  installer: InstallRunDeps,
  now: number = Date.now(),
): Promise<IpcResponse> {
  try {
    const env = await installer.checkEnvironment()
    if (!env.openclaw.exists) {
      return {
        ok: false,
        error: 'OpenClaw CLI not found. Please install OpenClaw before running setup.',
        code: 'DEPENDENCY_MISSING',
      }
    }

    const skills = await installer.syncBundledSkillsForInstance(DEFAULT_INSTANCE)
    installer.saveProgress({
      currentStep: 1,
      completedSteps: [0, 1],
      startedAt: now,
      lastUpdatedAt: now,
      data: { skills },
    })

    return {
      ok: true,
      data: { skills },
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      code: 'INSTALL_FAILED',
    }
  }
}
