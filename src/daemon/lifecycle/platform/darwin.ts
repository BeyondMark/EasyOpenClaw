import { execa } from 'execa'
import type { PlatformStrategy } from '../types.js'

export class DarwinStrategy implements PlatformStrategy {
  readonly platform = 'darwin' as const

  async checkPackageManager(): Promise<boolean> {
    try {
      await execa('which', ['brew'])
      return true
    } catch {
      return false
    }
  }

  async installPackageManager(): Promise<void> {
    await execa('bash', ['-c', '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"'], {
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    })
  }

  getInstallCommand(): string {
    return 'curl -fsSL https://openclaw.ai/install.sh | bash'
  }

  getUninstallSteps(): string[] {
    return [
      'npm uninstall -g openclaw',
      'brew uninstall openclaw',
    ]
  }

  getPythonCommand(): string {
    return 'python3'
  }

  getDesktopAppInstallCmd(): string {
    return 'brew install openclaw'
  }
}
