import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'

// Application menu items in the Liquid Glass shell, on a recorded phone.
const launch = () =>
  electron.launch({
    args: ['.'],
    colorScheme: 'dark',
    env: {
      ...process.env,
      JIGGLE_THEME: 'dark',
      JIGGLE_LEGACY_UI: '',
      JIGGLE_HIDDEN: process.env['CI'] || process.env['SHOW'] ? '' : '1',
      JIGGLE_MOCK_DEVICE: 'iphone-basic',
      JIGGLE_NO_LOOKUP: '1',
      JIGGLE_USER_DATA: mkdtempSync(join(tmpdir(), 'jiggle-e2e-'))
    }
  })

const menu = (app: ElectronApplication, id: string) =>
  app.evaluate(({ Menu }, item) => Menu.getApplicationMenu()!.getMenuItemById(item)!.click(), id)

test('Restore Last Backup asks, then restores through the Apply sheets', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await expect(win.getByTestId('page').first()).toBeVisible()
  await win.locator('.gs-bk').getByRole('button', { name: 'Back Up Now' }).click()
  await expect(win.locator('.gs-bk-title')).toContainText('Backed up · Today')

  await menu(app, 'restore-last')
  const sheet = win.getByRole('dialog', { name: /^Restore “.*” to Sam.*\?$/ })
  await expect(sheet).toContainText('Backup from')
  await menu(app, 'restore-last') // a second one, while the first is open
  await expect(win.getByRole('dialog')).toHaveCount(1)
  await sheet.getByRole('button', { name: 'Restore', exact: true }).click()
  const done = win.getByRole('dialog', { name: /^Your layout is on Sam/ })
  await done.getByRole('button', { name: 'Close' }).click()
  await expect(win.getByRole('dialog')).toHaveCount(0)
  await app.close()
})

test('Find puts the cursor in the screen’s search box, with what is there selected', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await win.getByRole('button', { name: 'Apps', exact: true }).click()
  const box = win.getByRole('searchbox', { name: 'Search apps' })
  await box.fill('map')
  await box.blur()
  await menu(app, 'find')
  await expect(box).toBeFocused()
  await win.keyboard.type('mail') // replaces the selected text
  await expect(box).toHaveValue('mail')
  await app.close()
})
