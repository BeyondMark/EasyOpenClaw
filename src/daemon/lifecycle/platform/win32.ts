import { execa } from 'execa'
import type { PlatformStrategy } from '../types.js'

export class Win32Strategy implements PlatformStrategy {
  readonly platform = 'win32' as const
  private hasWinget = false

  async checkPackageManager(): Promise<boolean> {
    // Try winget first, then choco
    for (const pm of ['winget', 'choco']) {
      try {
        await execa('where', [pm])
        if (pm === 'winget') this.hasWinget = true
        return true
      } catch { /* try next */ }
    }
    return false
  }

  async installPackageManager(): Promise<void> {
    // Guide user to install winget (built into modern Windows) or choco
    throw new Error('No package manager found. Please install winget (via App Installer from Microsoft Store) or Chocolatey.')
  }

  getInstallCommand(): string {
    return 'curl -fsSL https://openclaw.ai/install.sh | bash'
  }

  getUninstallSteps(): string[] {
    return ['npm uninstall -g openclaw']
  }

  getPythonCommand(): string {
    return 'python'
  }
}
