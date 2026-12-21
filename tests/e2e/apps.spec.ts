import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, _electron as electron } from '@playwright/test'

// The Apps screen in the Liquid Glass shell (board G3), on a recorded phone. Nothing is ever uninstalled here.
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

test('the table lists the phone’s apps; a filter, a search and a sort narrow and order them', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await win.getByRole('button', { name: 'Apps' }).click()
  await expect(win.getByRole('heading', { level: 1 })).toHaveText('Apps')
  const rows = win.locator('.ap-table tbody tr')
  await expect(rows.first()).toBeVisible()
  const all = await rows.count()
  expect(all).toBeGreaterThan(20)
  await expect(win.locator('.ap-count')).toHaveText(`${all} apps`)

  await win.getByRole('radio', { name: 'Folders' }).click()
  await expect.poll(() => rows.count()).toBeLessThan(all)
  await expect(win.locator('.ap-count')).toContainText(`of ${all} apps`)
  await win.getByRole('radio', { name: 'All' }).click()
  await expect(rows).toHaveCount(all)

  await win.getByRole('searchbox', { name: 'Search apps' }).fill('whatsapp')
  await expect(rows.first()).toContainText('WhatsApp')
  await win.getByRole('searchbox', { name: 'Search apps' }).fill('zzzz')
  await expect(win.getByText('No apps match ‘zzzz’')).toBeVisible()
  await win.getByRole('button', { name: 'Clear Search' }).click()
  await expect(rows).toHaveCount(all)

  await win.getByRole('button', { name: /^Location/ }).click()
  await expect(win.getByRole('columnheader', { name: /Location/ })).toHaveAttribute(
    'aria-sort',
    'ascending'
  )
  await app.close()
})

test('a pick opens the bar; Pin, Change Category and the Uninstall alert work from it', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await win.getByRole('button', { name: 'Apps' }).click()
  const rows = win.locator('.ap-table tbody tr')
  await expect(rows.first()).toBeVisible()
  const bar = win.getByRole('toolbar', { name: 'Selected apps' })
  await expect(bar).toHaveCount(0)

  await rows.nth(0).click()
  await rows.nth(1).click({ modifiers: ['Meta'] })
  await expect(bar).toContainText('2 selected')

  await bar.getByRole('button', { name: 'Pin' }).click()
  await expect(win.getByTestId('pin-badge')).toHaveCount(2)
  await bar.getByRole('button', { name: 'Unpin' }).click()
  await expect(win.getByTestId('pin-badge')).toHaveCount(0)

  await bar.getByRole('button', { name: 'Change Category…' }).click()
  const pop = win.getByRole('dialog', { name: /Category for 2 apps/ })
  await expect(pop).toBeVisible()
  await pop.getByRole('button', { name: 'Done' }).click()
  await expect(pop).toHaveCount(0)

  await bar.getByRole('button', { name: 'Uninstall…' }).click()
  const alert = win.getByRole('alertdialog')
  await expect(alert).toContainText('Uninstall 2 apps from Sam')
  await alert.getByRole('button', { name: 'Cancel' }).click()
  await expect(alert).toHaveCount(0)
  await expect(bar).toContainText('2 selected') // nothing was uninstalled, the pick stays

  await bar.getByRole('button', { name: 'Clear selection' }).click()
  await expect(bar).toHaveCount(0)
  await app.close()
})

test('an iOS too old to change leaves the bar off', async () => {
  const app = await launch('iphone-ios16')
  const win = await app.firstWindow()
  await win.getByRole('button', { name: 'Continue in Read‑Only Mode' }).click()
  await win.getByRole('button', { name: 'Apps' }).click()
  const rows = win.locator('.ap-table tbody tr')
  await expect(rows.first()).toBeVisible()
  await rows.first().click()
  const bar = win.getByRole('toolbar', { name: 'Selected apps' })
  await expect(bar).toContainText('turned off for this iOS version')
  await expect(bar.getByRole('button', { name: 'Uninstall…' })).toBeDisabled()
  await expect(bar.getByRole('button', { name: 'Change Category…' })).toBeDisabled()
  await app.close()
})
