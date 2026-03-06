import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('electron', () => ({
  app: {
    getLoginItemSettings: vi.fn(),
    setLoginItemSettings: vi.fn(),
  },
}))

import { app } from 'electron'
import { getAutostart, setAutostart } from './autostart.js'

const mockedGetLoginItemSettings = vi.mocked(app.getLoginItemSettings)
const mockedSetLoginItemSettings = vi.mocked(app.setLoginItemSettings)

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('getAutostart', () => {
  it('should return enabled: true when openAtLogin is true', () => {
    mockedGetLoginItemSettings.mockReturnValue({
      openAtLogin: true,
      openAsHidden: false,
      wasOpenedAtLogin: false,
      wasOpenedAsHidden: false,
      restoreState: false,
      executableWillLaunchAtLogin: false,
      launchItems: [],
      status: 'enabled',
    })

    const status = getAutostart()
    expect(status.enabled).toBe(true)
  })

  it('should return enabled: false when openAtLogin is false', () => {
    mockedGetLoginItemSettings.mockReturnValue({
      openAtLogin: false,
      openAsHidden: false,
      wasOpenedAtLogin: false,
      wasOpenedAsHidden: false,
      restoreState: false,
      executableWillLaunchAtLogin: false,
      launchItems: [],
      status: 'not-registered',
    })

    const status = getAutostart()
    expect(status.enabled).toBe(false)
  })

  it('should return mechanism "login-items" on darwin', () => {
    const originalPlatform = process.platform
    Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true })

    mockedGetLoginItemSettings.mockReturnValue({
      openAtLogin: false,
      openAsHidden: false,
      wasOpenedAtLogin: false,
      wasOpenedAsHidden: false,
      restoreState: false,
      executableWillLaunchAtLogin: false,
      launchItems: [],
      status: 'not-registered',
    })

    expect(getAutostart().mechanism).toBe('login-items')

    Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true })
  })

  it('should return mechanism "registry" on win32', () => {
    const originalPlatform = process.platform
    Object.defineProperty(process, 'platform', { value: 'win32', configurable: true })

    mockedGetLoginItemSettings.mockReturnValue({
      openAtLogin: false,
      openAsHidden: false,
      wasOpenedAtLogin: false,
      wasOpenedAsHidden: false,
      restoreState: false,
      executableWillLaunchAtLogin: false,
      launchItems: [],
      status: 'not-registered',
    })

    expect(getAutostart().mechanism).toBe('registry')

    Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true })
  })

  it('should return mechanism "desktop-entry" on linux', () => {
    const originalPlatform = process.platform
    Object.defineProperty(process, 'platform', { value: 'linux', configurable: true })

    mockedGetLoginItemSettings.mockReturnValue({
      openAtLogin: false,
      openAsHidden: false,
      wasOpenedAtLogin: false,
      wasOpenedAsHidden: false,
      restoreState: false,
      executableWillLaunchAtLogin: false,
      launchItems: [],
      status: 'not-registered',
    })

    expect(getAutostart().mechanism).toBe('desktop-entry')

    Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true })
  })

  it('should return mechanism "unknown" on unsupported platform', () => {
    const originalPlatform = process.platform
    Object.defineProperty(process, 'platform', { value: 'freebsd', configurable: true })

    mockedGetLoginItemSettings.mockReturnValue({
      openAtLogin: false,
      openAsHidden: false,
      wasOpenedAtLogin: false,
      wasOpenedAsHidden: false,
      restoreState: false,
      executableWillLaunchAtLogin: false,
      launchItems: [],
      status: 'not-registered',
    })

    expect(getAutostart().mechanism).toBe('unknown')

    Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true })
  })
})

describe('setAutostart', () => {
  it('should call setLoginItemSettings with openAtLogin: true', () => {
    setAutostart(true)
    expect(mockedSetLoginItemSettings).toHaveBeenCalledWith({ openAtLogin: true })
  })

  it('should call setLoginItemSettings with openAtLogin: false', () => {
    setAutostart(false)
    expect(mockedSetLoginItemSettings).toHaveBeenCalledWith({ openAtLogin: false })
  })
})
