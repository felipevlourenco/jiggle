import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, _electron as electron } from '@playwright/test'

// The Settings window (board G11) and what its Preview switches change in the Liquid Glass shell.
test('Settings: the preview switches change the main window at once', async () => {
  const app = await electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      JIGGLE_LEGACY_UI: '',
      JIGGLE_HIDDEN: process.env['CI'] || process.env['SHOW'] ? '' : '1',
      JIGGLE_MOCK_DEVICE: 'iphone-basic',
      JIGGLE_NO_LOOKUP: '1',
      JIGGLE_USER_DATA: mkdtempSync(join(tmpdir(), 'jiggle-e2e-'))
    }
  })
  const win = await app.firstWindow()
  await expect(win.getByTestId('dock')).toBeVisible()

  // from the sidebar; the menu's way in is covered in smoke.spec.ts
  const opened = app.waitForEvent('window')
  await win.getByRole('button', { name: 'Settings…' }).click()
  const settings = await opened
  await settings.getByRole('switch', { name: 'Show the dock' }).click()
  await expect(win.getByTestId('dock')).toBeHidden()

  await settings.getByRole('switch', { name: 'Highlight moves' }).click()
  await win.getByRole('button', { name: 'Organize' }).click()
  const highlight = win.getByRole('switch', { name: 'Highlight moves' })
  await expect(highlight).not.toBeChecked()
  // and the other way round: it is one setting
  await highlight.click()
  await expect(settings.getByRole('switch', { name: 'Highlight moves' })).toBeChecked()
  await app.close()
})
