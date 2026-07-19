import { test, expect } from './helpers.js'

test.use({ viewport: { width: 390, height: 844 } })

test('mobile: sidebar is off-canvas until the drawer toggle opens it', async ({ authedPage: page }) => {
  const rail = page.locator('.rail')
  // Off-canvas: translated fully out of the viewport.
  await expect(rail).not.toBeInViewport()
  await page.locator('.drawer-toggle').click()
  await expect(rail).toBeInViewport()
  await expect(page.locator('.side')).toBeInViewport()
})
