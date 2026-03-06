import { execa } from 'execa'
import type { PlatformStrategy } from '../types.js'

type LinuxPkgManager = 'apt' | 'dnf' | 'pacman'

export class LinuxStrategy implements PlatformStrategy {
  readonly platform = 'linux' as const
  private detectedPkgManager: LinuxPkgManager | null = null

  async checkPackageManager(): Promise<boolean> {
    for (const pm of ['apt', 'dnf', 'pacman'] as const) {
      try {
        await execa('which', [pm])
        this.detectedPkgManager = pm
        return true
      } catch { /* try next */ }
    }
    return false
  }

  async installPackageManager(): Promise<void> {
    // Linux systems always have a package manager pre-installed.
    // If none detected, throw an error.
    throw new Error('No supported package manager found (apt, dnf, pacman)')
  }

  getInstallCommand(): string {
    return 'curl -fsSL https://openclaw.ai/install.sh | bash'
  }

  getUninstallSteps(): string[] {
    return ['npm uninstall -g openclaw']
  }

  getPythonCommand(): string {
    return 'python3'
  }

  getPythonInstallHint(): string {
    switch (this.detectedPkgManager) {
      case 'apt': return 'sudo apt install python3'
      case 'dnf': return 'sudo dnf install python3'
      case 'pacman': return 'sudo pacman -S python'
      default: return 'Install Python 3.10+ from https://python.org'
    }
  }
}
