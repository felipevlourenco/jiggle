import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, _electron as electron } from '@playwright/test'

// The Organize screen in the Liquid Glass shell (board G4), on a recorded phone. Nothing is ever applied here.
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
  await expect(win.getByRole('heading', { name: /^Apply Color to Sam/ })).toBeVisible()
  await win.getByRole('button', { name: 'Cancel' }).click()
  await expect(win.getByRole('heading', { name: /^Apply Color to Sam/ })).toHaveCount(0)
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
