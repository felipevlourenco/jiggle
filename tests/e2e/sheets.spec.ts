import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'

// The Export, Copy Layout and Save Layout sheets (boards G8 to G10) over the Liquid Glass shell.
const temp = (): string => mkdtempSync(join(tmpdir(), 'jiggle-e2e-'))
const launch = (env: Record<string, string> = {}) =>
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
      JIGGLE_USER_DATA: temp(),
      ...env
    }
  })

const menu = (app: ElectronApplication, id: string) =>
  app.evaluate(({ Menu }, item) => Menu.getApplicationMenu()!.getMenuItemById(item)!.click(), id)

// A PNG says its width in bytes 16 to 19.
const width = (path: string): number => readFileSync(path).readUInt32BE(16)

test('Save Layout: from the menu, over the current screen; a taken name is refused', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await expect(win.getByTestId('page').first()).toBeVisible()
  await menu(app, 'save-layout')
  const sheet = win.getByRole('dialog', { name: 'Save Current Layout' })
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled()
  await sheet.getByLabel('Name').fill('Work')
  await expect(sheet).toContainText(/Saves \d+ pages and \d+ apps\./)
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(sheet).toHaveCount(0)

  await expect(win.getByRole('status').filter({ hasText: 'Saved “Work”' })).toBeVisible()
  await win.getByRole('button', { name: 'View' }).click()
  await expect(win.getByRole('list', { name: 'Saved layouts' })).toContainText('Work')

  await menu(app, 'save-layout')
  await sheet.getByLabel('Name').fill('work')
  await expect(sheet).toContainText('You already have a layout called “work”')
  await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled()
  await app.close()
})

test('Copy Layout: the second device gets this arrangement, through the Apply sheets', async () => {
  const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic,ipad-basic' })
  const win = await app.firstWindow()
  await win.getByRole('button', { name: 'Copy Layout…' }).click()
  const sheet = win.getByRole('dialog', { name: 'Copy Layout' })
  await expect(sheet.getByRole('radio')).toHaveCount(1)
  await expect(sheet).toContainText(/\d+ of \d+ apps (is|are) installed on the iPad/)
  await sheet.getByRole('button', { name: 'Copy Layout' }).click()

  const confirm = win.getByRole('dialog', { name: /^Copy .* layout to .*\?$/ })
  await confirm.getByRole('button', { name: 'Copy Layout' }).click()
  const done = win.getByRole('dialog', { name: /^Your layout is on / })
  await done.getByRole('button', { name: 'Close' }).click()
  await expect(done).toHaveCount(0)
  await app.close()
})

test('Copy Layout: with one device there is nothing to copy to', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await win.getByRole('button', { name: 'Copy Layout…' }).click()
  const sheet = win.getByRole('dialog', { name: 'Copy Layout' })
  await expect(sheet).toContainText('Connect a second device')
  await expect(sheet.getByRole('button', { name: 'Copy Layout' })).toBeDisabled()
  await app.close()
})

test('Export: pictures at the chosen resolution, folder pages, a PDF and a CSV', async () => {
  test.setTimeout(120_000)
  const dir = temp()
  const app = await launch({ JIGGLE_EXPORT_DIR: dir })
  const win = await app.firstWindow()
  const sheet = win.getByRole('dialog', { name: 'Export' })
  const open = async () => {
    await win.getByRole('button', { name: 'Export…' }).click()
    await expect(sheet).toBeVisible()
  }
  const run = async () => {
    await sheet.getByRole('button', { name: 'Export…' }).click()
    await expect(sheet).toHaveCount(0, { timeout: 60_000 })
  }

  // One page at 1×: the chosen file, 402 points wide.
  await open()
  await sheet.getByRole('radio', { name: 'Current page' }).click()
  await sheet.getByRole('radio', { name: '1×' }).click()
  await run()
  await expect(win.getByRole('status').filter({ hasText: 'Saved “' })).toBeVisible()
  const single = readdirSync(dir).find((f) => f.endsWith('Home Screen.png'))!
  expect(width(join(dir, single))).toBe(402)

  // The sheet starts over at 2×.
  await open()
  await sheet.getByRole('radio', { name: 'Current page' }).click()
  await run()
  expect(width(join(dir, single))).toBe(804)

  // Folder contents: more pictures than pages.
  await open()
  await sheet.getByRole('radio', { name: 'Current page' }).click()
  await sheet.getByLabel(/Show folder contents/).check()
  await sheet.getByLabel('Show app names').uncheck()
  await run()
  expect(readdirSync(dir).filter((f) => f.endsWith('.png')).length).toBeGreaterThan(1)

  await open()
  await sheet.getByRole('radio', { name: 'PDF' }).click()
  await run()
  expect(readdirSync(dir).some((f) => f.endsWith('.pdf'))).toBe(true)

  await open()
  await sheet.getByRole('radio', { name: 'CSV' }).click()
  await sheet.getByRole('radio', { name: 'Semicolon' }).click()
  await run()
  const csv = readdirSync(dir).find((f) => f.endsWith('.csv'))!
  expect(readFileSync(join(dir, csv), 'utf8')).toContain('Name;Category;Developer;Location')
  await app.close()
})

test('Export: a folder that can’t be written to asks for another one', async () => {
  const notAFolder = join(temp(), 'file')
  writeFileSync(notAFolder, '')
  const app = await launch({ JIGGLE_EXPORT_DIR: notAFolder })
  const win = await app.firstWindow()
  await win.getByRole('button', { name: 'Export…' }).click()
  await win.getByRole('dialog', { name: 'Export' }).getByRole('button', { name: 'Export…' }).click()
  const alert = win.getByRole('alertdialog', { name: 'Couldn’t save the file' })
  await expect(alert.getByRole('button', { name: 'Choose Another Folder…' })).toBeVisible()
  await alert.getByRole('button', { name: 'Cancel' }).click()
  await expect(alert).toHaveCount(0)
  await app.close()
})
