import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, _electron as electron } from '@playwright/test'

// The Organize screen in the Liquid Glass shell (boards G4 and G5), on a recorded phone, never a real one.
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

test('a sort and its options change the preview; Apply asks first', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await win.getByRole('button', { name: 'Organize' }).click()
  const summary = win.locator('.or-summary')
  await expect(summary).toContainText('apps will move')
  await expect(win.getByRole('radio', { name: 'A–Z' })).toBeChecked()
  await expect(win.getByRole('button', { name: 'Reset' })).toBeDisabled()

  await win.getByRole('button', { name: /^Widgets/ }).click()
  await win.getByText('Sort around widgets').click()
  await expect(win.getByRole('button', { name: /^Widgets/ })).toContainText('Sort around widgets')
  await win.getByRole('button', { name: 'Reset' }).click()
  await expect(win.getByRole('button', { name: /^Widgets/ })).toContainText('Keep widget pages')

  await win.getByRole('radio', { name: 'Color' }).click()
  await win.getByRole('button', { name: /^Color pages/ }).click()
  await expect(win.getByRole('dialog', { name: 'Color pages' })).toBeVisible()
  await win.keyboard.press('Escape')

  const apply = win.getByRole('button', { name: 'Apply to iPhone' })
  await apply.click()
  const sheet = win.getByRole('dialog', { name: /^Apply this layout to Sam/ })
  await expect(sheet.getByRole('list', { name: 'What moves' })).toContainText('Slot')
  await sheet.getByRole('button', { name: 'Cancel' }).click()
  await expect(sheet).toHaveCount(0)
  await app.close()
})

test('an iOS too old to change previews the sort but keeps Apply off', async () => {
  const app = await launch('iphone-ios16')
  const win = await app.firstWindow()
  await win.getByRole('button', { name: 'Continue in Read‑Only Mode' }).click()
  await win.getByRole('button', { name: 'Organize' }).click()
  await expect(win.locator('.or-summary')).toContainText('apps')
  await expect(win.getByText('You can preview your layout, but Apply is turned off.')).toBeVisible()
  await expect(win.getByRole('button', { name: 'Apply to iPhone' })).toBeDisabled()
  await app.close()
})

test('Apply writes to the recorded phone, and Undo puts it back', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await win.getByRole('button', { name: 'Organize' }).click()
  const summary = win.locator('.or-summary')
  await expect(summary).toContainText('apps will move')
  const before = await summary.textContent()

  await win.getByRole('button', { name: 'Apply to iPhone' }).click()
  await win.getByRole('dialog').getByRole('button', { name: 'Apply to iPhone' }).click()
  const done = win.getByRole('dialog', { name: /^Your layout is on Sam/ })
  await expect(done).toContainText('saved in History & Layouts')
  await expect(summary).toContainText('Already sorted')

  await done.getByRole('button', { name: 'Undo (Restore Backup)' }).click()
  const restored = win.getByRole('dialog', { name: 'Restored. Your iPhone is back as it was.' })
  await restored.getByRole('button', { name: 'Close' }).click()
  await expect(summary).toHaveText(before!)
  await app.close()
})

test('unplugged mid-write, the sheet outlives the screen it came from', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await win.getByRole('button', { name: 'Organize' }).click()
  await expect(win.locator('.or-summary')).toContainText('apps will move')
  // The recorded phone can't be unplugged: stand in for the engine's answers.
  await app.evaluate(({ ipcMain, BrowserWindow }) => {
    ipcMain.removeHandler('apply:run')
    ipcMain.handle('apply:run', (event) => {
      ipcMain.removeHandler('device:list')
      ipcMain.handle('device:list', () => [])
      BrowserWindow.fromWebContents(event.sender)!.webContents.send('device:changed')
      const backup = { id: 'gone', createdAt: '2026-01-01T09:42:00Z' }
      return { ok: false, code: 'interrupted', message: '', backup }
    })
  })

  await win.getByRole('button', { name: 'Apply to iPhone' }).click()
  await win.getByRole('dialog').getByRole('button', { name: 'Apply to iPhone' }).click()
  await expect(win.locator('.or-summary')).toHaveCount(0) // the Connect screen took over
  const alert = win.getByRole('alertdialog', { name: /was disconnected/ })
  await expect(alert.getByRole('button', { name: 'Restore Backup' })).toBeDisabled()
  await alert.getByRole('button', { name: 'Close' }).click()
  await expect(alert).toHaveCount(0)
  await app.close()
})
