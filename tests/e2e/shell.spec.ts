import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, _electron as electron } from '@playwright/test'
import { OS } from '../../src/shared/platform'

// The Liquid Glass shell (docs: CLAUDE.md). The screens still live in the legacy shell, which smoke.spec.ts drives.
const launch = () =>
  electron.launch({
    args: ['.'],
    colorScheme: 'dark',
    env: {
      ...process.env,
      JIGGLE_THEME: 'dark',
      JIGGLE_LEGACY_UI: '', // not even when the developer's shell has it set
      JIGGLE_HIDDEN: process.env['CI'] || process.env['SHOW'] ? '' : '1',
      JIGGLE_MOCK_DEVICE: 'none',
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
  const app = await launch()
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
