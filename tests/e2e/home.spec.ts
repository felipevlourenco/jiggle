import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, _electron as electron, type Page } from '@playwright/test'

// The Home Screen in the Liquid Glass shell (board G2), on a recorded phone.
const launch = (mock = 'iphone-basic') =>
  electron.launch({
    args: ['.'],
    colorScheme: 'dark',
    env: {
      ...process.env,
      JIGGLE_THEME: 'dark',
      JIGGLE_LEGACY_UI: '',
      JIGGLE_HIDDEN: process.env['CI'] || process.env['SHOW'] ? '' : '1',
      JIGGLE_MOCK_DEVICE: mock,
      JIGGLE_NO_LOOKUP: '1',
      JIGGLE_USER_DATA: mkdtempSync(join(tmpdir(), 'jiggle-e2e-'))
    }
  })

const centre = async (win: Page, selector: string) => {
  const box = (await win.locator(selector).first().boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
const dragTo = async (
  win: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  restMs = 400 // rest on the target: the icons make room after 250 ms
) => {
  await win.mouse.move(from.x, from.y)
  await win.mouse.down()
  await win.mouse.move(from.x + 12, from.y + 12, { steps: 3 })
  await win.mouse.move(to.x, to.y, { steps: 10 })
  await win.waitForTimeout(restMs)
  await win.mouse.up()
  await win.waitForTimeout(100) // dnd-kit swallows any click for 50 ms after a drop
}

test('the rail lists the pages, and an icon shows its details in the inspector', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await expect(win.getByRole('heading', { level: 1 })).toHaveText('Home Screen')
  await expect(win.locator('.gs-sub')).toContainText("Sam's iPhone")
  const rail = win.getByRole('navigation', { name: 'Pages' })
  await expect(rail.getByRole('button')).toHaveCount(6)
  await expect(rail.getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page')
  await expect(win.getByText('Select an app to see its details.')).toBeVisible()

  await win.getByRole('button', { name: 'Clock', exact: true }).click()
  const inspector = win.getByRole('complementary', { name: 'Details' })
  await expect(inspector.getByText('Clock', { exact: true }).first()).toBeVisible()
  await expect(inspector.getByText('Page 1 · Slot 3')).toBeVisible()
  await expect(inspector.getByRole('switch', { name: 'Pin to this slot' })).toHaveAttribute(
    'aria-checked',
    'false'
  )

  await rail.getByRole('button', { name: 'Page 3' }).click()
  await expect(rail.getByRole('button', { name: 'Page 3' })).toHaveAttribute('aria-current', 'page')
  await app.close()
})

test('a drag in Edit mode lands in the pending list and on Push; Undo and Discard take it back', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  const toolbar = win.locator('.gs-toolbar')
  const inspector = win.getByRole('complementary', { name: 'Details' })
  await expect(toolbar.getByRole('button', { name: 'Push to iPhone' })).toHaveCount(0)

  await toolbar.getByRole('button', { name: 'Edit' }).click()
  await expect(toolbar.getByRole('button', { name: 'Done' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(inspector.getByText('Pending changes · 0')).toBeVisible()

  await dragTo(win, await centre(win, '[title="Clock"]'), await centre(win, '[title="Messages"]'))
  await expect(inspector.getByText('Pending changes · 1')).toBeVisible()
  await expect(toolbar.getByRole('button', { name: /Push to iPhone/ })).toContainText('1')
  await expect(inspector.getByRole('listitem').first()).toContainText('Clock')

  await toolbar.getByRole('button', { name: 'Undo' }).click()
  await expect(toolbar.getByRole('button', { name: /Push to iPhone/ })).toHaveCount(0)

  await toolbar.getByRole('button', { name: 'Redo' }).count() // redo is ⌘⇧Z only, as in the design
  await win.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+Shift+z')
  await expect(inspector.getByText('Pending changes · 1')).toBeVisible()

  await inspector.getByRole('button', { name: 'Discard all changes' }).click()
  await expect(inspector.getByText(/Pending changes/)).toHaveCount(0)
  await expect(toolbar.getByRole('button', { name: 'Edit' })).toBeVisible()
  await app.close()
})

test('Push asks on the Apply sheet, writes to the recorded phone, and ends the draft', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  const toolbar = win.locator('.gs-toolbar')
  await toolbar.getByRole('button', { name: 'Edit' }).click()
  await dragTo(win, await centre(win, '[title="Clock"]'), await centre(win, '[title="Messages"]'))

  await toolbar.getByRole('button', { name: /Push to iPhone/ }).click()
  const sheet = win.getByRole('dialog', { name: /^Apply this layout to Sam/ })
  await expect(sheet.getByRole('list', { name: 'What moves' })).toContainText('Clock')
  await sheet.getByRole('button', { name: 'Apply to iPhone' }).click()

  const done = win.getByRole('dialog', { name: /^Your layout is on Sam/ })
  await expect(done).toContainText('1 manual change applied.')
  await done.getByRole('button', { name: 'Close' }).click()
  await expect(toolbar.getByRole('button', { name: /Push to iPhone/ })).toHaveCount(0)
  await app.close()
})

test('an iOS too old to change keeps Edit off and says why', async () => {
  const app = await launch('iphone-ios16')
  const win = await app.firstWindow()
  await win.getByRole('button', { name: 'Continue in Read‑Only Mode' }).click()
  await expect(win.getByRole('heading', { level: 1 })).toHaveText('Home Screen')
  await expect(win.getByText('can be read but not changed')).toBeVisible()
  await expect(win.locator('.gs-toolbar').getByRole('button', { name: 'Edit' })).toBeDisabled()
  await app.close()
})

test('⌘F and typing turn to the page with the app and mark it', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await expect(win.locator('[title="Clock"]')).toBeVisible()
  const box = win.getByRole('searchbox', { name: 'Find an app' })

  await win.keyboard.press(process.platform === 'darwin' ? 'Meta+f' : 'Control+f')
  await expect(box).toBeFocused()
  await box.fill('Slack')
  const rail = win.getByRole('navigation', { name: 'Pages' })
  await expect(rail.getByRole('button', { name: 'Page 3' })).toHaveAttribute('aria-current', 'page')
  await expect(win.locator('[data-found]')).toHaveCount(1)

  await box.press('Escape')
  await expect(box).toHaveValue('')
  await expect(win.locator('[data-found]')).toHaveCount(0)
  await app.close()
})
