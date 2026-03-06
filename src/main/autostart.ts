import { app } from 'electron'

export interface AutostartStatus {
  enabled: boolean
  /** Platform-specific mechanism used for autostart */
  mechanism: 'login-items' | 'registry' | 'desktop-entry' | 'unknown'
}

/** Resolve the platform-specific autostart mechanism. */
function getMechanism(): AutostartStatus['mechanism'] {
  switch (process.platform) {
    case 'darwin':
      return 'login-items'
    case 'win32':
      return 'registry'
    case 'linux':
      return 'desktop-entry'
    default:
      return 'unknown'
  }
}

/** Get the current autostart status. */
export function getAutostart(): AutostartStatus {
  const settings = app.getLoginItemSettings()
  return {
    enabled: settings.openAtLogin,
    mechanism: getMechanism(),
  }
}

/** Enable or disable autostart. */
export function setAutostart(enabled: boolean): void {
  app.setLoginItemSettings({ openAtLogin: enabled })
}
