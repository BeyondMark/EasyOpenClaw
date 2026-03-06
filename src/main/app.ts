import { app, BrowserWindow, Menu } from 'electron'
import node_path from 'node:path'
import { DaemonLifecycle } from './daemon-lifecycle.js'
import { registerIpcHandlers, setupEventForwarding } from './ipc/handlers.js'

const daemonLifecycle = new DaemonLifecycle()
let mainWindow: BrowserWindow | null = null
const isDev = !app.isPackaged

if (process.platform === 'linux') {
  // Keep Electron usable in headless/VM Linux where GPU init may fail.
  app.disableHardwareAcceleration()
  app.commandLine.appendSwitch('disable-gpu')
  app.commandLine.appendSwitch('disable-gpu-compositing')
  app.commandLine.appendSwitch('in-process-gpu')
  app.commandLine.appendSwitch(
    'disable-features',
    [
      'VaapiVideoDecoder',
      'VaapiVideoEncoder',
      'UseChromeOSDirectVideoDecoder',
      'AcceleratedVideoDecodeLinuxGL',
    ].join(','),
  )
  if (isDev) {
    app.commandLine.appendSwitch('disable-logging')
    app.commandLine.appendSwitch('log-level', '3')
  }
}

// Single instance lock
const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
  app.quit()
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
})

const createWindow = (): void => {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    autoHideMenuBar: true,
    webPreferences: {
      preload: node_path.join(import.meta.dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  // Disable Electron's default app menu to avoid the framework menu bar in UI.
  mainWindow.removeMenu()

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    mainWindow.loadFile(node_path.join(import.meta.dirname, '../index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null)

  // Register IPC handlers before creating window
  registerIpcHandlers(() => daemonLifecycle.getClient())

  // Start daemon and connect
  try {
    const client = await daemonLifecycle.ensureDaemon()

    // Create window
    createWindow()

    // Forward daemon events to renderer
    if (mainWindow) {
      setupEventForwarding(client, (channel, data) => {
        mainWindow?.webContents.send(channel, data)
      })
    }
  } catch (err) {
    console.error('Failed to connect to daemon:', err)
    createWindow() // Still show window even if daemon fails
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    daemonLifecycle.disconnect().catch(() => {})
    app.quit()
  }
})

app.on('before-quit', () => {
  daemonLifecycle.disconnect().catch(() => {})
})
