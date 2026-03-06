import { test, expect } from '@playwright/test'
import { launchApp, closeApp, type AppContext } from './helpers/electron-app.js'

let ctx: AppContext

test.beforeAll(async () => {
  ctx = await launchApp()
})

test.afterAll(async () => {
  await closeApp(ctx)
})

test.describe('Sidebar Navigation', () => {
  test('sidebar is visible', async () => {
    const sidebar = ctx.page.locator('nav.sidebar')
    await expect(sidebar).toBeVisible()
  })

  test('sidebar shows brand title', async () => {
    const brandTitle = ctx.page.locator('.sidebar-brand-title')
    await expect(brandTitle).toBeVisible()
    await expect(brandTitle).toHaveText('EasyOpenClaw')
  })

  test('navigates to Dashboard', async () => {
    // Click Dashboard link (matches both zh-CN and en-US)
    const dashboardLink = ctx.page.locator('nav.sidebar .sidebar-link', {
      hasText: /Dashboard|总览/,
    })
    await dashboardLink.click()

    // Verify the topbar title reflects Dashboard
    const topbarTitle = ctx.page.locator('.app-topbar-title')
    await expect(topbarTitle).toHaveText(/Dashboard|总览/)

    // Verify the link is active
    await expect(dashboardLink).toHaveClass(/active/)
  })

  test('navigates to LLM Config (AI Models)', async () => {
    const aiModelsLink = ctx.page.locator('nav.sidebar .sidebar-link', {
      hasText: /AI Models|AI 模型/,
    })
    await aiModelsLink.click()

    const topbarTitle = ctx.page.locator('.app-topbar-title')
    await expect(topbarTitle).toHaveText(/AI Models|AI 模型/)
    await expect(aiModelsLink).toHaveClass(/active/)
  })

  test('navigates to Channels Config', async () => {
    const channelsLink = ctx.page.locator('nav.sidebar .sidebar-link', {
      hasText: /Channels|渠道/,
    })
    await channelsLink.click()

    const topbarTitle = ctx.page.locator('.app-topbar-title')
    await expect(topbarTitle).toHaveText(/Channels|渠道/)
    await expect(channelsLink).toHaveClass(/active/)
  })

  test('navigates to Gateway Config', async () => {
    const gatewayLink = ctx.page.locator('nav.sidebar .sidebar-link', {
      hasText: /Gateway|网关/,
    })
    await gatewayLink.click()

    const topbarTitle = ctx.page.locator('.app-topbar-title')
    await expect(topbarTitle).toHaveText(/Gateway|网关/)
    await expect(gatewayLink).toHaveClass(/active/)
  })

  test('navigates to Skills Config', async () => {
    const skillsLink = ctx.page.locator('nav.sidebar .sidebar-link', {
      hasText: /Skills|技能/,
    })
    await skillsLink.click()

    const topbarTitle = ctx.page.locator('.app-topbar-title')
    await expect(topbarTitle).toHaveText(/Skills|技能/)
    await expect(skillsLink).toHaveClass(/active/)
  })

  test('navigates to Advanced Config', async () => {
    const advancedLink = ctx.page.locator('nav.sidebar .sidebar-link', {
      hasText: /Advanced|高级/,
    })
    await advancedLink.click()

    const topbarTitle = ctx.page.locator('.app-topbar-title')
    await expect(topbarTitle).toHaveText(/Advanced|高级/)
    await expect(advancedLink).toHaveClass(/active/)
  })

  test('navigates to Logs', async () => {
    const logsLink = ctx.page.locator('nav.sidebar .sidebar-link', {
      hasText: /Logs|日志/,
    })
    await logsLink.click()

    const topbarTitle = ctx.page.locator('.app-topbar-title')
    await expect(topbarTitle).toHaveText(/Logs|日志/)
    await expect(logsLink).toHaveClass(/active/)
  })

  test('navigates to Settings', async () => {
    const settingsLink = ctx.page.locator('nav.sidebar .sidebar-link', {
      hasText: /Settings|设置/,
    })
    await settingsLink.click()

    const topbarTitle = ctx.page.locator('.app-topbar-title')
    await expect(topbarTitle).toHaveText(/Settings|设置/)
    await expect(settingsLink).toHaveClass(/active/)
  })

  test('OpenClaw Config group header is visible', async () => {
    const groupHeader = ctx.page.locator('nav.sidebar .sidebar-group', {
      hasText: /OpenClaw Config|OpenClaw 配置/,
    })
    await expect(groupHeader).toBeVisible()
  })

  test('gateway status indicator is visible in sidebar footer', async () => {
    const footer = ctx.page.locator('.sidebar-footer')
    await expect(footer).toBeVisible()

    // Footer should contain the gateway status text
    const footerText = await footer.textContent()
    expect(footerText).toBeTruthy()

    // Check status dot exists
    const statusDot = footer.locator('.sidebar-status-dot')
    await expect(statusDot).toBeVisible()
  })

  test('navigating away from Dashboard deactivates it', async () => {
    // First go to Dashboard
    const dashboardLink = ctx.page.locator('nav.sidebar .sidebar-link', {
      hasText: /Dashboard|总览/,
    })
    await dashboardLink.click()
    await expect(dashboardLink).toHaveClass(/active/)

    // Then navigate to Logs
    const logsLink = ctx.page.locator('nav.sidebar .sidebar-link', {
      hasText: /Logs|日志/,
    })
    await logsLink.click()

    // Dashboard link should no longer be active
    await expect(dashboardLink).not.toHaveClass(/active/)
    await expect(logsLink).toHaveClass(/active/)
  })
})
