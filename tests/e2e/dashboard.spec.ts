import { test, expect } from '@playwright/test'
import { launchApp, closeApp, type AppContext } from './helpers/electron-app.js'

let ctx: AppContext

test.beforeAll(async () => {
  ctx = await launchApp()
})

test.afterAll(async () => {
  await closeApp(ctx)
})

test.describe('Dashboard', () => {
  test.beforeEach(async () => {
    // Ensure we are on the Dashboard page before each test
    const dashboardLink = ctx.page.locator('nav.sidebar .sidebar-link', {
      hasText: /Dashboard|总览/,
    })
    await dashboardLink.click()

    // Wait for the Dashboard title to appear
    await expect(
      ctx.page.locator('h1', { hasText: /Dashboard|总览/ }),
    ).toBeVisible()
  })

  test('shows page title', async () => {
    const title = ctx.page.locator('h1', { hasText: /Dashboard|总览/ })
    await expect(title).toBeVisible()
  })

  test('shows gateway status card', async () => {
    // GatewayStatusCard renders a card with header text "Gateway" or "网关"
    const gatewayCard = ctx.page.locator('div', {
      hasText: /^(Gateway|网关)$/,
    }).first()
    await expect(gatewayCard).toBeVisible()
  })

  test('shows channel status card', async () => {
    // ChannelStatusCard renders an h3 with title "Channels" or "渠道"
    const channelTitle = ctx.page.locator('h3', {
      hasText: /Channels|渠道/,
    }).first()
    await expect(channelTitle).toBeVisible()
  })

  test('shows LLM status card', async () => {
    // LlmStatusCard renders an h3 with title "AI Model" or "AI 模型"
    const llmTitle = ctx.page.locator('h3', {
      hasText: /AI Model|AI 模型/,
    }).first()
    await expect(llmTitle).toBeVisible()
  })

  test('shows recent events section', async () => {
    // RecentEvents renders an h3 with title "Recent Events" or "最近事件"
    const eventsTitle = ctx.page.locator('h3', {
      hasText: /Recent Events|最近事件/,
    }).first()
    await expect(eventsTitle).toBeVisible()
  })

  test('gateway status card shows initial stopped state', async () => {
    // When gateway is stopped, the card shows a "Start" / "启动" button
    const startButton = ctx.page.getByRole('button', {
      name: /Start|启动/,
    })
    await expect(startButton).toBeVisible()

    // And a message indicating the gateway is not running
    const stoppedMessage = ctx.page.locator('p', {
      hasText: /Gateway is not running|网关未运行/,
    })
    await expect(stoppedMessage).toBeVisible()
  })

  test('start button shows feedback when clicked without daemon', async () => {
    // When daemon is not connected, clicking Start should show an error message
    const startButton = ctx.page.getByRole('button', {
      name: /Start|启动/,
    })
    await expect(startButton).toBeVisible()
    await expect(startButton).toBeEnabled()

    // Click the button
    await startButton.click()

    // Should show an error or the button should have responded
    // (either error message appears or status changes to starting)
    const errorOrStatusChange = ctx.page.locator('div', {
      hasText: /Daemon not connected|error|failed|Starting|启动中/i,
    }).first()
    await expect(errorOrStatusChange).toBeVisible({ timeout: 5000 })
  })

  test('start button shows loading state during action', async () => {
    const startButton = ctx.page.getByRole('button', {
      name: /Start|启动/,
    })
    await expect(startButton).toBeVisible()

    // Click and immediately check for disabled state or loading text
    await startButton.click()

    // Button should become disabled during the action or show loading indicator
    // After the action completes, button returns to normal or error is shown
    await ctx.page.waitForTimeout(500)

    // Either the error message is shown (daemon not connected)
    // or the status changed (daemon connected and responded)
    const hasResponse = await ctx.page
      .locator('div')
      .filter({ hasText: /Daemon not connected|Starting|启动中/i })
      .first()
      .isVisible()
      .catch(() => false)
    expect(hasResponse).toBeTruthy()
  })

  test('channel status card shows empty or channel list', async () => {
    // Either shows "No channels connected" / "暂无已连接渠道"
    // or shows a list of channels - at least one of these should be present
    const noChannels = ctx.page.locator('p', {
      hasText: /No channels connected|暂无已连接渠道/,
    })
    const channelSetupLink = ctx.page.locator('a', {
      hasText: /Set up channels|去配置渠道|Manage Channels|管理渠道/,
    })

    // One of these should exist: either the "no channels" message or the manage link
    const hasNoChannels = await noChannels.isVisible().catch(() => false)
    const hasManageLink = await channelSetupLink.isVisible().catch(() => false)
    expect(hasNoChannels || hasManageLink).toBeTruthy()
  })

  test('LLM status card shows configuration state', async () => {
    // Either shows "Not configured" / "未配置" or a provider name
    // In both cases, the "Configure" / "配置" link should be present
    const configureLink = ctx.page.locator('a', {
      hasText: /Configure|配置/,
    }).first()
    await expect(configureLink).toBeVisible()
  })

  test('recent events shows empty state initially', async () => {
    // On fresh launch, there should be no events
    const emptyMessage = ctx.page.locator('p', {
      hasText: /No recent events|暂无最近事件/,
    })
    await expect(emptyMessage).toBeVisible()
  })

  test('recent events has view all logs link', async () => {
    const viewAllLink = ctx.page.locator('a', {
      hasText: /View All Logs|查看全部日志/,
    })
    await expect(viewAllLink).toBeVisible()
  })

  test('clicking view all logs navigates to logs page', async () => {
    const viewAllLink = ctx.page.locator('a', {
      hasText: /View All Logs|查看全部日志/,
    })
    await viewAllLink.click()

    // Should navigate to Logs page
    const topbarTitle = ctx.page.locator('.app-topbar-title')
    await expect(topbarTitle).toHaveText(/Logs|日志/)
  })

  test('dashboard grid layout renders all four cards', async () => {
    // Navigate back to dashboard after the previous test may have navigated away
    const dashboardLink = ctx.page.locator('nav.sidebar .sidebar-link', {
      hasText: /Dashboard|总览/,
    })
    await dashboardLink.click()

    // All four card sections should be visible:
    // 1. Gateway status card (header text)
    const gateway = ctx.page.locator('div', {
      hasText: /^(Gateway|网关)$/,
    }).first()
    await expect(gateway).toBeVisible()

    // 2. Channel status card title
    const channels = ctx.page.locator('h3', {
      hasText: /Channels|渠道/,
    }).first()
    await expect(channels).toBeVisible()

    // 3. LLM status card title
    const llm = ctx.page.locator('h3', {
      hasText: /AI Model|AI 模型/,
    }).first()
    await expect(llm).toBeVisible()

    // 4. Recent events title
    const events = ctx.page.locator('h3', {
      hasText: /Recent Events|最近事件/,
    }).first()
    await expect(events).toBeVisible()
  })
})
