import { _electron as electron } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'

export interface AppContext {
  electronApp: ElectronApplication
  page: Page
}

/**
 * Launch the Electron app for E2E testing.
 * Assumes `pnpm build` has been run first.
 */
export async function launchApp(): Promise<AppContext> {
  const electronApp = await electron.launch({
    args: ['.'], // Launch from project root, electron-builder output
    env: {
      ...process.env,
      NODE_ENV: 'test',
      // Skip daemon spawn in test mode
      EASYCLAW_E2E_TEST: '1',
    },
  })

  // Wait for first BrowserWindow
  const page = await electronApp.firstWindow()

  // Wait for React to mount
  await page
    .waitForSelector('[data-testid="app-root"]', { timeout: 10_000 })
    .catch(() => {
      // Fallback: wait for any content
      return page.waitForLoadState('domcontentloaded')
    })

  return { electronApp, page }
}

export async function closeApp(ctx: AppContext): Promise<void> {
  await ctx.electronApp.close()
}
