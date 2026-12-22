import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, _electron as electron } from '@playwright/test'

// History & Layouts (board G6) and Cleanup (board G7) in the Liquid Glass shell, on a recorded phone.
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

test('a backup and a saved layout appear in History, and Restore goes through the sheets', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await win.getByRole('button', { name: 'History & Layouts' }).click()
  await win.locator('.gs-toolbar').getByRole('button', { name: 'Back Up Now' }).click()
  const backups = win.getByRole('list', { name: 'Automatic backups' })
  await expect(backups.getByRole('listitem').first()).toContainText('Today')
  await expect(win.locator('.gs-bk-title')).toContainText('Backed up · Today')

  await win.locator('.gs-toolbar').getByRole('button', { name: 'Save Current Layout…' }).click()
  await win.getByRole('textbox').fill('Work')
  await win.getByRole('textbox').press('Enter')
  const saved = win.getByRole('list', { name: 'Saved layouts' })
  await expect(saved).toContainText('Work')

  await backups
    .getByRole('button', { name: /^Restore / })
    .first()
    .click()
  const sheet = win.getByRole('dialog', { name: /^Restore Today/ })
  await sheet.getByRole('button', { name: 'Restore', exact: true }).click()
  const done = win.getByRole('dialog', { name: /^Your layout is on Sam/ })
  await done.getByRole('button', { name: 'Close' }).click()
  await expect(done).toHaveCount(0)
  await app.close()
})

test('Cleanup lists what is untidy, fixes what is ticked, and ends tidy', async () => {
  const app = await launch('iphone-messy')
  const win = await app.firstWindow()
  await win.getByRole('button', { name: 'Cleanup' }).click()
  const findings = win.getByRole('list', { name: 'Findings' })
  await expect(findings.getByRole('checkbox').first()).toBeChecked()

  await win.getByRole('button', { name: 'Fix Selected' }).click()
  const sheet = win.getByRole('dialog', { name: /^Fix \d+ things on Sam/ })
  await sheet.getByRole('button', { name: 'Fix Selected' }).click()
  const done = win.getByRole('dialog', { name: /^Your layout is on Sam/ })
  await done.getByRole('button', { name: 'Close' }).click()
  await expect(win.getByText('Your home screen is tidy')).toBeVisible()
  await app.close()
})
