import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, _electron as electron } from '@playwright/test'
import { OS } from '../../src/shared/platform'

// The Liquid Glass shell (docs: CLAUDE.md). The screens still live in the legacy shell, which smoke.spec.ts drives.
const launch = (mock = 'none') =>
  electron.launch({
    args: ['.'],
    colorScheme: 'dark',
    env: {
      ...process.env,
      JIGGLE_THEME: 'dark',
      JIGGLE_LEGACY_UI: '', // not even when the developer's shell has it set
      JIGGLE_HIDDEN: process.env['CI'] || process.env['SHOW'] ? '' : '1',
      JIGGLE_MOCK_DEVICE: mock,
      JIGGLE_NO_LOOKUP: '1',
      JIGGLE_USER_DATA: mkdtempSync(join(tmpdir(), 'jiggle-e2e-'))
    }
  })

// Page code as text: the tests themselves have no DOM types.
const style = (selector: string, property: string) =>
  `getComputedStyle(document.querySelector('${selector}')).getPropertyValue('${property}')`
const box = (selector: string) => `(() => {
  const r = document.querySelector('${selector}').getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height, right: innerWidth - r.right, bottom: innerHeight - r.bottom }
})()`

test('the shell is a glass sidebar and toolbar around one solid card', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await expect(win.locator('.glass-shell')).toBeVisible()
  // Set by the main process once it knows whether the native layer is there.
  await expect(win.locator('html')).toHaveAttribute('data-glass', /^(on|off)$/)

  // The native layer is the background: nothing above it paints one.
  for (const selector of ['html', 'body', '#root', '.gs-side', '.gs-toolbar'])
    expect(await win.evaluate(style(selector, 'background-color')), selector).toBe(
      'rgba(0, 0, 0, 0)'
    )
  // The card is solid, and no blur sits on any of them.
  expect(await win.evaluate(style('.gs-card', 'background-color'))).not.toBe('rgba(0, 0, 0, 0)')
  for (const selector of ['.gs-side', '.gs-toolbar', '.gs-card'])
    expect(await win.evaluate(style(selector, 'backdrop-filter')), selector).toBe('none')

  const side = (await win.evaluate(box('.gs-side'))) as { w: number }
  const bar = (await win.evaluate(box('.gs-toolbar'))) as { x: number; h: number }
  const card = (await win.evaluate(box('.gs-card'))) as {
    x: number
    y: number
    right: number
    bottom: number
  }
  expect(side.w).toBe(236)
  expect(bar).toMatchObject({ x: 236, h: 56 })
  expect(card).toMatchObject({ x: 236, y: 56, right: 10, bottom: 10 })
  await app.close()
})

test('the sidebar head and the toolbar drag the window, every control is no-drag', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await expect(win.locator('.glass-shell')).toBeVisible()
  expect(await win.evaluate(style('.gs-side-head', '-webkit-app-region'))).toBe('drag')
  expect(await win.evaluate(style('.gs-toolbar', '-webkit-app-region'))).toBe('drag')
  const regions = (await win.evaluate(`[...document.querySelectorAll('.gs-side button')]
    .map((b) => getComputedStyle(b).getPropertyValue('-webkit-app-region'))`)) as string[]
  expect(regions.length).toBeGreaterThan(0)
  expect(regions.every((r) => r === 'no-drag')).toBe(true)

  // The traffic lights stay at their default place: 78 × 28 at left 20, top 22. Nothing to click in there.
  if (OS === 'mac') {
    const inside =
      await win.evaluate(`[...document.querySelectorAll('button, a, input')].filter((el) => {
      const r = el.getBoundingClientRect()
      return r.right > 20 && r.left < 98 && r.bottom > 22 && r.top < 50
    }).length`)
    expect(inside).toBe(0)
  }
  await app.close()
})

test('the sidebar groups Browse, Change and Keep; a page item shows its placeholder, a sheet item does not', async () => {
  const app = await launch('iphone-basic')
  const win = await app.firstWindow()
  await expect(win.locator('.gs-h')).toHaveText(['Browse', 'Change', 'Keep'])
  await expect(win.getByRole('heading', { level: 1 })).toHaveText('Home Screen')

  await win.getByRole('button', { name: 'Cleanup' }).click()
  await expect(win.getByRole('heading', { level: 1 })).toHaveText('Cleanup')
  await expect(win.locator('[aria-current="page"]')).toHaveText('Cleanup')

  // Copy Layout… and Export… open sheets, so the page stays.
  await win.getByRole('button', { name: 'Copy Layout…' }).click()
  await expect(win.getByRole('heading', { level: 1 })).toHaveText('Cleanup')
  expect(await win.evaluate('typeof require')).toBe('undefined')
  await app.close()
})

test('with no device, Connect fills the card and the sidebar is off except Settings', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await expect(win.getByRole('heading', { name: 'Connect your iPhone' })).toBeVisible()
  await expect(win.getByRole('heading', { level: 1 })).toHaveText('Jiggle')
  await expect(win.getByText('Not connected')).toBeVisible()
  await expect(win.locator('.gs-nav button')).toHaveCount(7)
  for (const button of await win.locator('.gs-nav button').all())
    await expect(button).toBeDisabled()
  await expect(win.getByRole('button', { name: /Settings/ })).toBeEnabled()
  await expect(win.getByRole('button', { name: 'Check Again' })).toBeEnabled()
  await app.close()
})

test('an iOS too old to change waits for read-only mode, then opens the sidebar', async () => {
  const app = await launch('iphone-ios16')
  const win = await app.firstWindow()
  await expect(win.getByText(/isn.t supported|is connected/).first()).toBeVisible()
  await expect(win.getByRole('button', { name: 'Home Screen' })).toBeDisabled()
  await win.getByRole('button', { name: 'Continue in Read‑Only Mode' }).click()
  await expect(win.getByRole('button', { name: 'Home Screen' })).toBeEnabled()
  await expect(win.getByRole('heading', { level: 1 })).toHaveText('Home Screen')
  await app.close()
})
