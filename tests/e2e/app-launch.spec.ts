import { test, expect } from '@playwright/test'
import { launchApp, closeApp, type AppContext } from './helpers/electron-app.js'

let ctx: AppContext

test.beforeAll(async () => {
  ctx = await launchApp()
})

test.afterAll(async () => {
  await closeApp(ctx)
})

test('app launches and shows window', async () => {
  const title = await ctx.page.title()
  expect(title).toContain('EasyOpenClaw')
})

test('window has correct dimensions', async () => {
  const { width, height } = ctx.page.viewportSize() ?? {
    width: 0,
    height: 0,
  }
  expect(width).toBeGreaterThan(800)
  expect(height).toBeGreaterThan(600)
})

test('renderer loads without errors', async () => {
  // Check no JavaScript errors in console
  const errors: string[] = []
  ctx.page.on('pageerror', (err) => errors.push(err.message))
  await ctx.page.waitForTimeout(2000)
  expect(errors).toHaveLength(0)
})
