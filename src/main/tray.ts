import { Tray, Menu, nativeImage, app, BrowserWindow } from 'electron'
import type { GatewayStatus } from '../shared/types.js'
import { getAutostart, setAutostart } from './autostart.js'

/** Human-readable labels for each Gateway status, shown in tray tooltip and context menu */
const STATE_LABELS: Record<GatewayStatus, string> = {
  stopped: 'Gateway: Stopped',
  starting: 'Gateway: Starting...',
  running: 'Gateway: Running',
  unhealthy: 'Gateway: Unhealthy',
  stopping: 'Gateway: Stopping...',
  crashed: 'Gateway: Crashed',
  repairing: 'Gateway: AI Repairing...',
  failed: 'Gateway: Failed',
}

/** Hex color for the tray icon dot per Gateway status */
const STATE_HEX_COLORS: Record<GatewayStatus, string> = {
  stopped: '#888888',
  starting: '#4A90D9',
  running: '#4CAF50',
  unhealthy: '#FFC107',
  stopping: '#4A90D9',
  crashed: '#F44336',
  repairing: '#4A90D9',
  failed: '#F44336',
}

/**
 * Create a 16x16 RGBA bitmap with a filled circle of the given hex color,
 * then wrap it in an Electron NativeImage.
 *
 * This avoids external asset files and works reliably across platforms.
 */
function createCircleIcon(hexColor: string): Electron.NativeImage {
  const size = 16
  const r = parseInt(hexColor.slice(1, 3), 16)
  const g = parseInt(hexColor.slice(3, 5), 16)
  const b = parseInt(hexColor.slice(5, 7), 16)
  const a = 255

  const centerX = size / 2
  const centerY = size / 2
  const radius = size / 2 - 1

  // 4 bytes per pixel (RGBA)
  const buffer = Buffer.alloc(size * size * 4)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - centerX + 0.5
      const dy = y - centerY + 0.5
      const dist = Math.sqrt(dx * dx + dy * dy)
      const offset = (y * size + x) * 4

      if (dist <= radius) {
        buffer[offset] = r
        buffer[offset + 1] = g
        buffer[offset + 2] = b
        buffer[offset + 3] = a
      } else {
        // Transparent pixel
        buffer[offset] = 0
        buffer[offset + 1] = 0
        buffer[offset + 2] = 0
        buffer[offset + 3] = 0
      }
    }
  }

  return nativeImage.createFromBuffer(buffer, { width: size, height: size })
}

/**
 * Manages the system tray icon, tooltip, and context menu for EasyOpenClaw.
 *
 * The tray icon color reflects the current Gateway status. The context menu
 * provides quick access to window management, Gateway start/stop/restart,
 * autostart toggle, and quit.
 */
export class TrayManager {
  private tray: Tray | null = null
  private currentStatus: GatewayStatus = 'stopped'
  private readonly getWindow: () => BrowserWindow | null
  private readonly onGatewayAction: (action: 'start' | 'stop' | 'restart') => void

  constructor(
    getWindow: () => BrowserWindow | null,
    onGatewayAction: (action: 'start' | 'stop' | 'restart') => void,
  ) {
    this.getWindow = getWindow
    this.onGatewayAction = onGatewayAction
  }

  /** Create and display the system tray icon. */
  create(): void {
    const icon = createCircleIcon(STATE_HEX_COLORS[this.currentStatus])
    this.tray = new Tray(icon)
    this.tray.setToolTip('EasyOpenClaw')
    this.rebuildMenu()

    this.tray.on('click', () => {
      this.showWindow()
    })
  }

  /** Update the tray icon and menu to reflect a new Gateway status. */
  updateStatus(status: GatewayStatus): void {
    this.currentStatus = status
    if (!this.tray) return

    this.tray.setImage(createCircleIcon(STATE_HEX_COLORS[status]))
    this.tray.setToolTip(`EasyOpenClaw - ${STATE_LABELS[status]}`)
    this.rebuildMenu()
  }

  /** Destroy the tray icon and release resources. */
  destroy(): void {
    if (this.tray) {
      this.tray.destroy()
      this.tray = null
    }
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private showWindow(): void {
    const win = this.getWindow()
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }

  private rebuildMenu(): void {
    if (!this.tray) return

    const isRunning = this.currentStatus === 'running'
    const isStopped = this.currentStatus === 'stopped' || this.currentStatus === 'failed'

    const contextMenu = Menu.buildFromTemplate([
      { label: STATE_LABELS[this.currentStatus], enabled: false },
      { type: 'separator' },
      {
        label: 'Open Window',
        click: () => {
          this.showWindow()
        },
      },
      { type: 'separator' },
      {
        label: 'Start Gateway',
        enabled: isStopped,
        click: () => this.onGatewayAction('start'),
      },
      {
        label: 'Stop Gateway',
        enabled: isRunning,
        click: () => this.onGatewayAction('stop'),
      },
      {
        label: 'Restart Gateway',
        enabled: isRunning,
        click: () => this.onGatewayAction('restart'),
      },
      { type: 'separator' },
      {
        label: 'Start at Login',
        type: 'checkbox' as const,
        checked: getAutostart().enabled,
        click: (menuItem: Electron.MenuItem) => {
          setAutostart(menuItem.checked)
        },
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          app.quit()
        },
      },
    ])

    this.tray.setContextMenu(contextMenu)
  }
}
