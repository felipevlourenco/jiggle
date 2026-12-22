import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, _electron as electron, type Page } from '@playwright/test'
import { formatBytes } from '../../src/shared/format'
import { OS, osText } from '../../src/shared/platform'

// Runs in the page, where the DOM's getComputedStyle exists (the tests themselves have no DOM types).
declare function getComputedStyle(el: unknown): { getPropertyValue(name: string): string }

const launch = (env: Record<string, string> = {}) =>
  electron.launch({
    args: ['.'],
    colorScheme: 'dark', // dark, so a window opening in a test never flashes white
    env: {
      ...process.env,
      JIGGLE_THEME: 'dark',
      JIGGLE_LEGACY_UI: '1', // these tests drive the screens, which the Liquid Glass shell doesn't have yet (shell.spec.ts)
      // Windows stay hidden on a developer's computer. SHOW=1 to watch; CI always shows them.
      JIGGLE_HIDDEN: process.env['CI'] || process.env['SHOW'] ? '' : '1',
      JIGGLE_MOCK_DEVICE: 'none',
      JIGGLE_NO_LOOKUP: '1',
      JIGGLE_USER_DATA: mkdtempSync(join(tmpdir(), 'jiggle-e2e-')), // never the real caches
      ...env
    }
  })

// Edit mode's hint and bar leave the phone less room, and it is fitted again a frame or more later (much
// later on a slow CI runner): measuring it, or an icon on it, before that gives the old places.
const startEditing = async (win: Page) => {
  await win.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(win.getByText(/drop an app on another to make a folder/)).toBeVisible()
  await expect
    .poll(() =>
      win.evaluate(`(() => {
        const phone = document.querySelector('[data-frame]').parentElement.parentElement
        return phone.offsetHeight < phone.parentElement.clientHeight
      })()`)
    )
    .toBe(true)
}

test('app shell loads with sidebar, routes and no Node in the renderer', async () => {
  const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
  const win = await app.firstWindow()

  const sizes = await app.evaluate(({ BrowserWindow }) => {
    const b = BrowserWindow.getAllWindows()[0]!
    return { size: b.getSize(), min: b.getMinimumSize() }
  })
  expect(sizes).toEqual({ size: [1280, 800], min: [960, 640] })

  for (const label of ['Home Screen', 'Apps', 'Organize', 'History', 'Cleanup']) {
    await win.getByRole('link', { name: label }).click()
    await expect(win.getByRole('heading', { name: label })).toBeVisible()
  }

  expect(await win.evaluate('typeof require')).toBe('undefined')
  await app.close()
})

test('with no device: Connect screen, No device header, sidebar disabled', async () => {
  const app = await launch()
  const win = await app.firstWindow()
  await expect(win.getByText('No device')).toBeVisible()
  await expect(win.getByRole('heading', { name: 'Connect your iPhone' })).toBeVisible()
  await expect(win.getByText('Tap Trust and enter your passcode')).toBeVisible()
  await expect(win.getByRole('link', { name: 'Apps' })).toHaveCount(0)
  await app.close()
})

test('a trusted device opens Home Screen', async () => {
  const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
  const win = await app.firstWindow()
  await expect(win.getByRole('heading', { name: 'Home Screen' })).toBeVisible()
  await expect(win.getByTestId('device-card')).toContainText("Sam's iPhone")
  await expect(win.getByTestId('device-card')).toContainText('iOS 26.1')
  await app.close()
})

for (const [fixture, title] of [
  ['iphone-locked', "Unlock Sam's iPhone to continue"],
  ['iphone-trust-pending', 'Tap Trust on your iPhone'],
  ['iphone-trust-declined', "Jiggle wasn't trusted"]
] as const) {
  test(`Connect explains ${fixture}`, async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: fixture })
    const win = await app.firstWindow()
    await expect(win.getByRole('heading', { name: title })).toBeVisible()
    await expect(win.getByRole('button', { name: 'Try Again' })).toHaveCount(
      fixture === 'iphone-trust-declined' ? 1 : 0
    )
    await app.close()
  })
}

test('an unsupported iOS needs a click to continue in read-only mode', async () => {
  const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-ios16' })
  const win = await app.firstWindow()
  await expect(
    win.getByRole('heading', { name: "iOS 16.7 isn't supported for changes" })
  ).toBeVisible()
  await win.getByRole('button', { name: 'Continue in Read‑Only Mode' }).click()
  await expect(win.getByRole('heading', { name: 'Home Screen' })).toBeVisible()
  await app.close()
})

test('shows the mock device in the sidebar header', async () => {
  const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
  const win = await app.firstWindow()
  await expect(win.getByTestId('device-card')).toContainText("Sam's iPhone")
  await expect(win.getByTestId('device-card')).toContainText('iOS 26.1')
  await app.close()
})

test('window.jiggle exposes only the API groups and rejects bad payloads', async () => {
  const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
  const win = await app.firstWindow()
  expect(await win.evaluate('Object.keys(window.jiggle).sort()')).toEqual([
    'apply',
    'apps',
    'device',
    'export',
    'layout',
    'menu',
    'pins',
    'settings',
    'sidecar',
    'snapshots',
    'toast'
  ])
  await expect(win.evaluate('window.jiggle.layout.get(123)')).rejects.toThrow(
    /Invalid arguments for layout:get/
  )
  // the app keeps working after the rejection
  await expect(win.getByTestId('device-card')).toContainText("Sam's iPhone")
  await expect(win.getByTestId('device-card')).toContainText('iOS 26.1')
  await app.close()
})

test.describe('Home Screen preview', () => {
  // retrying assertion: React updates a beat after the click, key press or wheel event
  const pageIs = (win: Page, n: number) =>
    expect(
      win.getByRole('group', { name: 'Pages' }).locator('[aria-current="page"]')
    ).toHaveAttribute('aria-label', `Page ${n}`)

  test('shows pages, a widget placeholder, and navigates every way', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-widgets' })
    const win = await app.firstWindow()
    await expect(win.getByText(/\d+ apps · 6 pages · 2 widgets/)).toBeVisible()

    const dots = win.getByRole('group', { name: 'Pages' }).getByRole('button')
    await expect(dots).toHaveCount(6)

    // page 1 has the medium widget; the dock has icons without labels
    await expect(win.getByText('Widget', { exact: true })).toHaveCount(1)
    await expect(win.getByTestId('dock').locator('[data-kind="app"]')).toHaveCount(4)
    await pageIs(win, 1)
    await expect(win.getByRole('button', { name: 'Previous page' })).toBeDisabled()

    await win.getByRole('button', { name: 'Next page' }).click()
    await pageIs(win, 2)
    await win.keyboard.press('ControlOrMeta+ArrowRight')
    await pageIs(win, 3)
    await win.keyboard.press('ControlOrMeta+ArrowLeft')
    await pageIs(win, 2)
    await dots.nth(5).click()
    await pageIs(win, 6)
    await expect(win.getByRole('button', { name: 'Next page' })).toBeDisabled()

    await app.close()
  })

  test('a trackpad swipe turns one page, even with inertia events after it', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-widgets' })
    const win = await app.firstWindow()
    const dots = win.getByRole('group', { name: 'Pages' })
    await expect(dots).toBeVisible()

    // Dispatched from inside the page, 50 ms apart (inside the app's 120 ms pause): separate mouse.wheel() calls can
    // land more than the app's pause window apart on a busy CI runner, and the app would see two swipes.
    // Page timers fire in due-time order, so the app's pause timer can't beat the next event.
    const swipe = (...deltas: number[]): Promise<unknown> =>
      win.evaluate(`(async () => {
        for (const deltaX of ${JSON.stringify(deltas)}) {
          // looked up per event: the page's tiles are replaced when the page turns
          const el = document.elementFromPoint(640, 400)
          el.dispatchEvent(new WheelEvent('wheel', { deltaX, bubbles: true, cancelable: true }))
          await new Promise((resolve) => setTimeout(resolve, 50))
        }
      })()`)

    await swipe(80, 60) // same swipe: must not skip a page
    await pageIs(win, 2)
    await win.waitForTimeout(300) // wheel events stopped: the next swipe counts
    await pageIs(win, 2) // still page 2: the inertia events did not turn another page
    await swipe(-80)
    await pageIs(win, 1)
    await app.close()
  })

  test('the zoom slider scales the phone', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-widgets' })
    const win = await app.firstWindow()
    const width = async () => (await win.getByTestId('dock').boundingBox())!.width
    await expect(win.getByTestId('dock')).toBeVisible()
    const before = await width()
    await win.getByRole('slider').focus()
    await win.keyboard.press('ArrowLeft', { delay: 5 })
    for (let i = 0; i < 14; i++) await win.keyboard.press('ArrowLeft')
    expect(await width()).toBeLessThan(before * 0.85)
    await app.close()
  })
})

test.describe('Apps', () => {
  test('lists apps, filters by search, sorts by column, shows each app’s location', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Apps' }).click()

    const rows = win.getByRole('row')
    await expect(win.getByText(/^\d+ apps$/)).toBeVisible()
    const all = await rows.count()
    expect(all).toBeGreaterThan(50)
    // Apple apps are "Apple" without a lookup; others are Unknown while lookups are off
    await expect(win.getByRole('row', { name: /Messages/ })).toContainText('Apple')
    await expect(win.getByRole('row', { name: /Spotify/ })).toContainText('Unknown')

    // the toolbar drags the window; its controls must not be part of the drag region
    expect(
      await win
        .getByRole('searchbox', { name: 'Search apps' })

        .evaluate((el) => getComputedStyle(el).getPropertyValue('-webkit-app-region'))
    ).toBe('no-drag')
    await win.getByRole('searchbox', { name: 'Search apps' }).fill('spotify')
    await expect(rows).toHaveCount(2) // header + Spotify
    await win.getByRole('searchbox', { name: 'Search apps' }).fill('')
    await expect(rows).toHaveCount(all)

    const category = win.getByRole('columnheader', { name: /Category/ })
    await category.getByRole('button').click()
    await expect(category).toHaveAttribute('aria-sort', 'ascending')
    await category.getByRole('button').click()
    await expect(category).toHaveAttribute('aria-sort', 'descending')

    await expect(win.getByRole('row', { name: /Phone/ })).toContainText('Dock')
    await app.close()
  })
})

test.describe('App size', () => {
  test('the Size column shows sizes, sorts biggest first, and puts unknown sizes last with a dash', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Apps' }).click()
    const size = win.getByRole('columnheader', { name: /Size/ })
    await expect(size).toBeVisible()

    // the mock gives every app a size except about one in seven
    const sizes = () =>
      win
        .getByRole('row')
        .evaluateAll((rows) => rows.slice(1).map((r) => r.children[5]!.textContent!.trim()))
    const toBytes = (t: string): number | null => {
      const m = /^([\d.]+) (B|KB|MB|GB|TB)$/.exec(t)
      return m ? Number(m[1]) * 1000 ** ['B', 'KB', 'MB', 'GB', 'TB'].indexOf(m[2]!) : null
    }
    const first = await sizes()
    expect(first.some((t) => t === '–')).toBe(true)
    expect(first.some((t) => toBytes(t) !== null)).toBe(true)

    await size.getByRole('button').click()
    await expect(size).toHaveAttribute('aria-sort', 'ascending')
    const asc = (await sizes()).map(toBytes)
    const knownAsc = asc.filter((n): n is number => n !== null)
    expect(knownAsc).toEqual([...knownAsc].sort((a, b) => a - b))
    expect(asc.slice(-1)[0]).toBeNull() // unknown last

    await size.getByRole('button').click()
    await expect(size).toHaveAttribute('aria-sort', 'descending')
    const desc = (await sizes()).map(toBytes)
    const knownDesc = desc.filter((n): n is number => n !== null)
    expect(knownDesc[0]).toBe(Math.max(...knownDesc))
    // rounded to the shown precision, so only check the order loosely: never a smaller one before a bigger one
    expect(knownDesc).toEqual([...knownDesc].sort((a, b) => b - a))
    expect(desc.slice(-1)[0]).toBeNull() // still last
    await app.close()
  })
})

test.describe('Largest apps', () => {
  test('ranks by size, totals the selection without unknown sizes, and sends it to the App Library', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Apps' }).click()
    const quick = win.getByRole('button', { name: 'Largest apps' })
    await expect(quick).toHaveAttribute('aria-pressed', 'false')
    await quick.click()
    await expect(quick).toHaveAttribute('aria-pressed', 'true')
    await expect(win.getByRole('columnheader', { name: /Size/ })).toHaveAttribute(
      'aria-sort',
      'descending'
    )

    // the exact bytes behind the rounded Size column
    const { device } = JSON.parse(readFileSync('tests/fixtures/iphone-messy.json', 'utf8'))
    const listed = (await win.evaluate(
      `window.jiggle.apps.list(${JSON.stringify(device.udid)})`
    )) as { apps: { bundleId: string; size: number | null }[] }
    const bytes = new Map(listed.apps.map((a) => [a.bundleId, a.size]))
    const onPages = win.getByRole('row', { name: /Page \d/ })
    const ids: string[] = []
    for (const i of [0, 1, 2]) {
      ids.push((await onPages.nth(i).getAttribute('data-id'))!)
      await onPages.nth(i).getByRole('checkbox').check()
    }
    // the first three rows are the three biggest of the apps on a page
    const sizesOnPages: number[] = []
    for (const row of await onPages.all()) {
      const size = bytes.get((await row.getAttribute('data-id'))!)
      if (size != null) sizesOnPages.push(size)
    }
    expect(ids.map((id) => bytes.get(id))).toEqual(sizesOnPages.sort((a, b) => b - a).slice(0, 3))
    const total = formatBytes(ids.reduce((sum, id) => sum + bytes.get(id)!, 0))
    await expect(win.getByText(`3 selected · ${total}`, { exact: true })).toBeVisible()

    // an app with no size is counted, and adds nothing
    const unknown = onPages.filter({ has: win.getByRole('cell', { name: '–', exact: true }) })
    ids.push((await unknown.first().getAttribute('data-id'))!)
    await unknown.first().getByRole('checkbox').check()
    await expect(
      win.getByText(`4 selected · ${total} (1 without a size)`, { exact: true })
    ).toBeVisible()

    const count = await win.getByText(/^\d+ apps$/).innerText()
    await win.getByRole('button', { name: 'Send to App Library (4)' }).click()
    const sheet = win.getByRole('dialog', { name: 'Send 4 apps to the App Library?' })
    await sheet.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(sheet.getByText(/Done! 4 apps are in the App Library/)).toBeVisible()
    await sheet.getByRole('button', { name: 'Close' }).click()
    for (const id of ids)
      await expect(win.locator(`tr[data-id="${id}"]`)).toContainText('App Library')
    await expect(win.getByText(count, { exact: true })).toBeVisible() // they stay installed
    await expect(win.getByText(/selected ·/)).toHaveCount(0)

    await quick.click() // off again: back to A–Z
    await expect(quick).toHaveAttribute('aria-pressed', 'false')
    await expect(win.getByRole('columnheader', { name: /Name/ })).toHaveAttribute(
      'aria-sort',
      'ascending'
    )
    await app.close()
  })

  test('says so when the phone gives no sizes', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    // the mock always has sizes, so answer for it
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('apps:list')
      ipcMain.handle('apps:list', () => ({
        lookup: 'idle',
        apps: [
          {
            bundleId: 'com.example.alpha',
            name: 'Alpha',
            removable: true,
            size: null,
            iconColor: null,
            developer: null,
            category: 'Unknown',
            categorySource: 'unknown'
          }
        ]
      }))
    })
    await win.getByRole('link', { name: 'Apps' }).click()
    const warning = win.getByText(/didn’t report any app sizes/)
    await expect(warning).toHaveCount(0) // only in the Largest apps view
    await win.getByRole('button', { name: 'Largest apps' }).click()
    await expect(warning).toBeVisible()
    await win.getByRole('checkbox', { name: 'Select Alpha' }).check()
    await expect(win.getByText('1 selected · –', { exact: true })).toBeVisible()
    await app.close()
  })
})

test.describe('Home Screen search', () => {
  test('⌘F finds an app: the page turns, the match is ringed, Enter goes to the next, Esc clears', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const box = win.getByRole('searchbox', { name: 'Find an app' })
    await win.keyboard.press('ControlOrMeta+f')
    await expect(box).toBeFocused()

    // an app on a later page: the pager moves to it and it carries the ring
    await box.fill('Bank Three')
    await expect(win.getByText('1 of 1')).toBeVisible()
    await expect(win.getByTestId('page').locator('[data-found]')).toHaveCount(1)
    await expect(
      win.getByRole('group', { name: 'Pages' }).locator('[aria-current="page"]')
    ).not.toHaveAttribute('aria-label', 'Page 1')

    // several matches: Enter steps through them
    await box.fill('Bank')
    const count = Number((await win.getByText(/^1 of \d+$/).textContent())!.split(' ')[2])
    expect(count).toBeGreaterThan(1)
    await box.press('Enter')
    await expect(win.getByText(`2 of ${count}`)).toBeVisible()
    await box.press('Shift+Enter')
    await expect(win.getByText(`1 of ${count}`)).toBeVisible()

    await box.fill('zzzz')
    await expect(win.getByText('No match')).toBeVisible()
    await box.press('Escape')
    await expect(box).toHaveValue('')
    await app.close()
  })

  test('an app inside a folder opens the folder with the app ringed', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    await win.getByRole('searchbox', { name: 'Find an app' }).fill('Calculator')
    const folder = win.getByRole('dialog', { name: 'Folder Utilities' })
    await expect(folder).toBeVisible()
    await expect(folder.locator('[data-found]')).toHaveCount(1)
    await folder.getByRole('button', { name: 'Close folder' }).click()
    await expect(folder).toHaveCount(0)
    await app.close()
  })
})

test('Device > Refresh reads the home screen from the phone again', async () => {
  const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
  const win = await app.firstWindow()
  await expect(win.getByTestId('page').first()).toBeVisible()
  // Count the layout reads from here on. Playwright has no public way to watch an IPC handler.
  await app.evaluate(({ ipcMain }) => {
    const handlers = (
      ipcMain as unknown as { _invokeHandlers: Map<string, (...a: unknown[]) => unknown> }
    )._invokeHandlers
    const read = handlers.get('layout:get')!
    const counter = globalThis as unknown as { layoutReads: number }
    counter.layoutReads = 0
    handlers.set('layout:get', (...args) => {
      counter.layoutReads++
      return read(...args)
    })
  })
  const reads = (): Promise<number> =>
    app.evaluate(() => (globalThis as unknown as { layoutReads: number }).layoutReads)
  expect(await reads()).toBe(0)

  const enabled = await app.evaluate(({ Menu }) => {
    const item = Menu.getApplicationMenu()!.getMenuItemById('refresh')!
    item.click()
    return item.enabled
  })
  expect(enabled).toBe(true)
  await expect.poll(reads).toBe(1)
  await app.close()
})

// Opens a chip of Organize's options bar, and gives its popover.
const openChip = async (win: Page, name: 'Widgets' | 'Folders' | 'Color pages') => {
  const popover = win.getByRole('dialog', { name, exact: true })
  if (!(await popover.isVisible())) {
    await win.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  }
  await expect(popover).toBeVisible()
  return popover
}
// The color pages, as the editor lists them: one string per row.
const colorRows = (win: Page): Promise<string[]> =>
  win
    .getByRole('dialog', { name: 'Color pages' })
    .locator('li[aria-label]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!.split(': ')[1]!))

test.describe('Organize', () => {
  test('previews A–Z before/after without applying, and the pager moves both frames', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Organize' }).click()

    await expect(win.getByTestId('summary')).toHaveText(/^\d+ of \d+ apps will move/)
    const before = win.getByRole('figure', { name: 'Before' })
    const after = win.getByRole('figure', { name: 'After' })
    await expect(before).toBeVisible()
    await expect(after).toBeVisible()
    // coral dots only on After; the messy fixture is not sorted, so something moves
    expect(await before.locator('[data-moved]').count()).toBe(0)
    await expect(after.locator('[data-moved]').first()).toBeVisible()

    await win
      .getByRole('radiogroup', { name: 'Sort by' })
      .getByRole('radio', { name: /Category/ })
      .click()
    await expect(
      win.getByRole('radiogroup', { name: 'Sort by' }).getByRole('radio', { name: /Category/ })
    ).toHaveAttribute('aria-checked', 'true')
    await win.getByRole('radio', { name: /Color/ }).click()
    await expect(win.getByRole('radio', { name: /Color/ })).toHaveAttribute('aria-checked', 'true')
    await expect(win.getByTestId('summary')).toHaveText(/^\d+ of \d+ apps will move/)
    await win
      .getByRole('radiogroup', { name: 'Sort by' })
      .getByRole('radio', { name: /Category/ })
      .click()
    const widgets = await openChip(win, 'Widgets')
    await widgets.getByRole('radio', { name: 'Sort around widgets' }).click()
    await expect(widgets).toBeHidden() // picking closes it
    await expect(win.getByRole('button', { name: /^Widgets/ })).toHaveText(/Sort around/)

    // the strip picks the page both previews show
    const pages = win.getByRole('tablist', { name: 'Pages after sorting' })
    await expect(pages.getByRole('tab', { name: /^Page 1\b/ })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await expect(pages.locator('[data-changed]').first()).toBeVisible()
    await pages.getByRole('tab', { name: /^Page 2\b/ }).click()
    await expect(win.getByRole('figure', { name: 'Before · page 2' })).toBeVisible()
    await expect(win.getByRole('figure', { name: 'After · page 2' })).toBeVisible()
    await win.keyboard.press('ArrowLeft') // and so do the arrow keys on it
    await expect(win.getByRole('figure', { name: 'After · page 1' })).toBeVisible()
    await expect(pages.getByRole('tab', { name: /^Page 1\b/ })).toBeFocused()

    // the dots on moved icons can be turned off
    await win.getByRole('checkbox', { name: 'Highlight moves' }).uncheck()
    await expect(after.locator('[data-moved]')).toHaveCount(0)
    await win.getByRole('checkbox', { name: 'Highlight moves' }).check()
    await expect(after.locator('[data-moved]').first()).toBeVisible()

    // the sheet asks first; cancelling writes nothing
    const reset = win.getByRole('button', { name: 'Reset', exact: true })
    expect(
      await reset.evaluate((el) => getComputedStyle(el).getPropertyValue('-webkit-app-region'))
    ).toBe('no-drag') // it sits in the toolbar, which drags the window
    await win.getByRole('button', { name: 'Apply to iPhone' }).click()
    await expect(win.getByRole('dialog', { name: /Apply Category to Sam/ })).toBeVisible()
    await win.getByRole('button', { name: 'Cancel' }).click()
    await expect(win.getByRole('dialog')).toHaveCount(0)

    // the toolbar's Reset goes back to the start
    await reset.click()
    await expect(win.getByRole('radio', { name: 'A–Z' })).toHaveAttribute('aria-checked', 'true')
    await expect(win.getByRole('button', { name: /^Widgets/ })).toHaveText(/Keep pages/)
    await expect(reset).toBeDisabled()
    await app.close()
  })

  test('the chips and their popovers work from the keyboard, and Esc closes them', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Organize' }).click()
    const chip = win.getByRole('button', { name: /^Widgets/ })
    const popover = win.getByRole('dialog', { name: 'Widgets', exact: true })
    await chip.focus()
    await win.keyboard.press('Enter')
    await expect(popover).toBeVisible()
    await expect(chip).toHaveAttribute('aria-expanded', 'true')
    await win.keyboard.press('Tab') // from the chip straight into its popover
    await expect(popover.getByRole('radio', { name: 'Keep widget pages' })).toBeFocused()
    await win.keyboard.press('Escape')
    await expect(popover).toBeHidden()
    await expect(chip).toBeFocused()
    await expect(chip).toHaveAttribute('aria-expanded', 'false')
    await win.keyboard.press('Tab')
    await expect(win.getByRole('button', { name: /^Folders/ })).toBeFocused()
    await win.keyboard.press('Tab')
    await expect(win.getByRole('checkbox', { name: 'Keep page 1' })).toBeFocused()
    await app.close()
  })

  test('Color pages: move colors and rows by dragging and by keyboard, and Reset restores them', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Organize' }).click()
    await expect(win.getByRole('button', { name: /^Color pages/ })).toHaveCount(0) // only with Color
    await win.getByRole('radio', { name: 'Color' }).click()
    const editor = await openChip(win, 'Color pages')
    const rows = () => colorRows(win)
    const dot = (color: string) =>
      editor.getByRole('button', { name: new RegExp(`^${color}, row`) })
    const row = (n: number) => editor.getByRole('listitem', { name: new RegExp(`^Row ${n}:`) })
    const start = [
      'Red',
      'Orange, Yellow',
      'Green, Teal',
      'Blue',
      'Purple, Pink',
      'White, Grey',
      'Black'
    ]
    expect(await rows()).toEqual(start)

    await row(4).dragTo(row(1)) // the blue page to the front
    await expect.poll(rows).toEqual(['Blue', ...start.slice(0, 3), ...start.slice(4)])

    await dot('blue').focus()
    await win.keyboard.press('Alt+ArrowDown') // into the next row
    await expect.poll(rows).toContain('Red, Blue')
    await expect(dot('blue')).toBeFocused()
    await win.keyboard.press('Alt+ArrowLeft') // along its row
    await expect.poll(rows).toContain('Blue, Red')
    await win.keyboard.press('Alt+Enter') // a row of its own, right below
    await expect.poll(async () => (await rows()).slice(0, 2)).toEqual(['Red', 'Blue'])

    await editor.getByRole('button', { name: 'Move row 2' }).focus()
    await win.keyboard.press('Alt+ArrowUp')
    await expect.poll(async () => (await rows()).slice(0, 2)).toEqual(['Blue', 'Red'])
    await expect(editor.getByRole('button', { name: 'Move row 1' })).toBeFocused()

    await editor.getByRole('button', { name: 'Reset' }).click()
    await expect.poll(rows).toEqual(start)
    await expect(editor.getByRole('button', { name: 'Reset' })).toBeDisabled()
    await app.close()
  })

  test('each color row starts a page; with Sort widget pages too, rows share them', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Organize' }).click()
    // categories can start pages of their own too
    await expect(win.getByRole('checkbox', { name: /per page/ })).toHaveCount(0) // not for A–Z
    await win.getByRole('radio', { name: 'Category' }).click()
    await expect(win.getByRole('checkbox', { name: 'One category per page' })).toBeEnabled()
    const widgets = await openChip(win, 'Widgets')
    await widgets.getByRole('radio', { name: 'Sort widget pages too' }).click()
    await expect(win.getByRole('checkbox', { name: 'One category per page' })).toBeDisabled()

    await win.getByRole('radio', { name: 'Color' }).click()
    await expect(win.getByRole('checkbox', { name: /per page/ })).toHaveCount(0) // the rows say it
    const editor = await openChip(win, 'Color pages')
    await expect(editor).toContainText('rows share pages')
    await win.keyboard.press('Escape')
    await (await openChip(win, 'Widgets')).getByRole('radio', { name: 'Keep widget pages' }).click()
    await expect(await openChip(win, 'Color pages')).toContainText('Each row fills its own page')
    await expect(win.getByRole('button', { name: 'Apply to iPhone' })).toBeEnabled()
    await app.close()
  })

  test('Color pages: merge colors into a row, split one off, and the choice is kept', async () => {
    const userData = mkdtempSync(join(tmpdir(), 'jiggle-e2e-rows-'))
    const env = { JIGGLE_MOCK_DEVICE: 'iphone-messy', JIGGLE_USER_DATA: userData }
    const open = async () => {
      const app = await launch(env)
      const win = await app.firstWindow()
      await win.getByRole('link', { name: 'Organize' }).click()
      await win.getByRole('radio', { name: 'Color' }).click()
      const editor = await openChip(win, 'Color pages')
      const dot = (color: string) =>
        editor.getByRole('button', { name: new RegExp(`^${color}, row`) })
      const row = (n: number) => editor.getByRole('listitem', { name: new RegExp(`^Row ${n}:`) })
      return { app, win, editor, dot, row }
    }
    // The mock phone has no real icons (every app counts as grey), so give three loose apps a color.
    // Saved before Organize first opens, so nothing changes under the test.
    const setup = await launch(env)
    await (
      await setup.firstWindow()
    ).evaluate(`(async () => {
      const [device] = await window.jiggle.device.list()
      const { layout } = await window.jiggle.layout.get(device.udid)
      const loose = layout.pages
        .filter((page) => page.every((i) => i.kind === 'app' || i.kind === 'folder'))
        .flat()
        .filter((i) => i.kind === 'app')
      for (const [n, color] of ['red', 'orange', 'green'].entries())
        await window.jiggle.apps.setColor(loose[n].bundleId, loose[n].name, color)
    })()`)
    await setup.close()

    const first = await open()
    const { row } = first
    let { app, win, dot } = first
    // The page count compared with the phone now: pages added, or minus the pages removed.
    const net = async (): Promise<number> => {
      const text = await win.getByTestId('summary').innerText()
      const count = (what: string): number =>
        Number(new RegExp(`(\\d+) pages? ${what}`).exec(text)?.[1] ?? 0)
      return count('added') - count('removed')
    }

    // red, orange and green have a page each until their rows are merged
    await expect(win.getByTestId('summary')).toContainText('apps will move')
    const before = await net()
    await dot('orange').dragTo(row(1)) // onto the red row; yellow stays
    await expect.poll(async () => (await colorRows(win))[0]).toBe('Red, Orange')
    await dot('green').dragTo(row(1))
    await expect.poll(async () => (await colorRows(win))[0]).toBe('Red, Orange, Green')
    await expect.poll(net).toBe(before - 2)

    // dropped on the left half of a color, it goes ahead of it
    await dot('green').dragTo(dot('red'), { targetPosition: { x: 3, y: 12 } })
    await expect.poll(async () => (await colorRows(win))[0]).toBe('Green, Red, Orange')
    await app.close()

    const again = await open()
    const { editor } = again
    ;({ app, win, dot } = again)
    expect((await colorRows(win))[0]).toBe('Green, Red, Orange')
    await dot('green').dragTo(editor.getByText('Drop a color here for a new page'))
    await expect.poll(async () => (await colorRows(win)).at(-1)).toBe('Green')
    expect((await colorRows(win))[0]).toBe('Red, Orange')
    await editor.getByRole('button', { name: 'Reset' }).click()
    await expect.poll(async () => (await colorRows(win))[0]).toBe('Red')
    await app.close()
  })

  test('colors arranged in 0.4.0 become the same rows', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await win.evaluate(`(() => {
      localStorage.removeItem('jiggle.colorGroups')
      localStorage.setItem('jiggle.colorOrder', JSON.stringify(
        ['blue','red','orange','yellow','green','teal','purple','pink','white','grey','black']))
      localStorage.setItem('jiggle.colorJoins', JSON.stringify(['red','orange']))
    })()`)
    await win.reload()
    await win.getByRole('link', { name: 'Organize' }).click()
    await win.getByRole('radio', { name: 'Color' }).click()
    await openChip(win, 'Color pages')
    expect((await colorRows(win)).slice(0, 2)).toEqual(['Blue, Red, Orange', 'Yellow'])
    await app.close()
  })

  test('Color pages: dots slide to their new rows, but not with reduced motion', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Organize' }).click()
    await win.getByRole('radio', { name: 'Color' }).click()
    const editor = await openChip(win, 'Color pages')
    await win.evaluate(`(() => {
      const real = Element.prototype.animate
      window.animated = 0
      Element.prototype.animate = function (frames, timing) {
        window.animated++
        return real.call(this, frames, timing)
      }
    })()`)
    const animated = (): Promise<number> => win.evaluate('window.animated')
    const blue = editor.getByRole('button', { name: /^blue, row/ })
    await blue.focus()
    await win.keyboard.press('Alt+ArrowUp')
    await expect.poll(animated).toBeGreaterThan(0)

    await win.emulateMedia({ reducedMotion: 'reduce' })
    const before = await animated()
    await win.keyboard.press('Alt+ArrowUp')
    await expect(editor.getByRole('button', { name: 'blue, row 2' })).toBeFocused()
    expect(await animated()).toBe(before)
    await app.close()
  })

  test('Color pages: send a folder to a color’s page or to the end, and the choice is kept', async () => {
    const env = {
      JIGGLE_MOCK_DEVICE: 'iphone-messy',
      JIGGLE_USER_DATA: mkdtempSync(join(tmpdir(), 'jiggle-e2e-folders-'))
    }
    const open = async () => {
      const app = await launch(env)
      const win = await app.firstWindow()
      await win.getByRole('link', { name: 'Organize' }).click()
      await win.getByRole('radio', { name: 'Color' }).click()
      const folders = await openChip(win, 'Folders')
      // The phone's own folders can be placed with the rule Off.
      await expect(folders.getByRole('radio', { name: 'Off' })).toHaveAttribute(
        'aria-checked',
        'true'
      )
      await expect(folders.getByRole('button', { name: 'Banking' })).toBeVisible()
      await folders.getByRole('radio', { name: 'Developer' }).click()
      // The mock phone has no real icons: every loose app is grey, so there is one color page.
      const place = (name: string) => folders.getByRole('group', { name, exact: true })
      const banking = (name: string) => place(name).getByRole('button', { name: 'Banking' })
      return { app, win, folders, place, banking }
    }
    const first = await open()
    const { win, folders, place } = first
    let { app, banking } = first
    const bankingTile = win
      .getByRole('figure', { name: 'After' })
      .locator('[data-testid="page"] [data-kind="folder"][title="Banking"]')
    // the pages the sort leaves (the ones it removes follow them in the strip)
    const pageTab = (n: number) =>
      win
        .getByRole('tablist', { name: 'Pages after sorting' })
        .getByRole('tab', { name: /^(?!.*removed)/ })
        .nth(n)

    await banking('First').dragTo(place('white, grey page'))
    await expect(banking('white, grey page')).toBeVisible()

    // keyboard: the folder keeps the focus, so it can be moved on at once
    await banking('white, grey page').focus()
    await win.keyboard.press('Alt+ArrowDown')
    await expect(banking('Last')).toBeFocused()
    await win.keyboard.press('Alt+ArrowUp')
    await win.keyboard.press('Alt+ArrowDown')
    await expect(banking('Last')).toBeFocused()
    await expect(folders).toBeVisible()
    await win.keyboard.press('Escape')
    await pageTab(-1).click() // the last page
    await expect(bankingTile).toHaveCount(1)
    await app.close()

    ;({ app, banking } = await open())
    await expect(banking('Last')).toBeVisible()
    await app.close()
  })

  test('read-only mode turns Apply off', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-ios16' })
    const win = await app.firstWindow()
    await win.getByRole('button', { name: /Continue/ }).click()
    await win.getByRole('link', { name: 'Organize' }).click()
    await expect(win.getByRole('button', { name: 'Apply to iPhone' })).toBeDisabled()
    await expect(win.getByText(/Apply is turned off for iOS 16/)).toBeVisible()
    await app.close()
  })
})

test.describe('History', () => {
  test('Back Up Now (button and menu) lists backups that survive a relaunch, even with no phone', async () => {
    const userData = mkdtempSync(join(tmpdir(), 'jiggle-e2e-history-'))
    let app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic', JIGGLE_USER_DATA: userData })
    let win = await app.firstWindow()

    // the Home Screen strip has the counts a backup should show
    const strip = await win.getByText(/\d+ apps · \d+ pages/).innerText()
    const [, apps, pages] = strip.match(/(\d+) apps · (\d+) pages/)!

    await win.getByRole('link', { name: 'History' }).click()
    await expect(win.getByRole('heading', { name: 'No backups yet' })).toBeVisible()

    await win.getByRole('button', { name: 'Back Up Now' }).click()
    await expect(win.getByText(`Backed up · ${apps} apps`)).toBeVisible()
    const rows = win.getByRole('listitem')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText(`${apps} apps · ${pages} pages`)
    await expect(rows.first()).toContainText('Manual backup')

    // Device > Back Up Now does the same thing
    await app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('backup')!.click())
    await expect(rows).toHaveCount(2)
    await app.close()

    // relaunch without a phone: the backups are still there to look at
    app = await launch({ JIGGLE_MOCK_DEVICE: 'none', JIGGLE_USER_DATA: userData })
    win = await app.firstWindow()
    await win.getByRole('link', { name: 'History' }).click()
    await expect(win.getByRole('listitem')).toHaveCount(2)
    await expect(win.getByRole('button', { name: 'Back Up Now' })).toBeDisabled()
    await expect(win.getByText(/No iPhone or iPad connected/)).toBeVisible()
    await app.close()
  })
})

test.describe('Edit mode (drag and drop)', () => {
  const titles = (win: Page, scope = win.getByTestId('page')) =>
    scope.locator('[data-kind]').evaluateAll((els) => els.map((e) => e.getAttribute('title')))
  const cell = (win: Page, title: string) =>
    win.getByTestId('page').locator(`[data-kind][title="${title}"]`)
  const centre = async (loc: ReturnType<typeof cell>) => {
    const b = (await loc.boundingBox())!
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }
  const dragTo = async (
    win: Page,
    from: { x: number; y: number },
    to: { x: number; y: number },
    restMs = 0 // hold still over the target this long before letting go
  ) => {
    await win.mouse.move(from.x, from.y)
    await win.mouse.down()
    await win.mouse.move(from.x + 12, from.y + 12, { steps: 3 })
    await win.mouse.move(to.x, to.y, { steps: 10 })
    if (restMs) await win.waitForTimeout(restMs)
    await win.mouse.up()
  }

  // The click right after a drop can be swallowed (dnd-kit eats the click that follows a drop), so retry it.
  // A retry can come after an earlier click did land, when this one has nothing left to hit (the button is
  // gone, or what it opened covers it): then only the check counts.
  const clickAfterDrop = (target: ReturnType<typeof cell>, check: () => Promise<void>) =>
    expect(async () => {
      await target.click({ timeout: 1000 }).catch(() => {})
      await check()
    }).toPass()

  test('drags an icon from page 2 to page 1, undoes, redoes, and pushes it to the phone', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const original = await titles(win)
    await startEditing(win)
    await expect(win.getByRole('button', { name: 'Done' })).toBeVisible()
    await win.getByRole('button', { name: 'Next page' }).click()
    const moving = (await titles(win))[0]!
    const from = await centre(cell(win, moving))

    // hold the icon at the left edge until the page turns, then drop it in slot 1
    const phone = (await win.getByTestId('page').boundingBox())!
    await win.mouse.move(from.x, from.y)
    await win.mouse.down()
    await win.mouse.move(from.x + 12, from.y + 12, { steps: 3 })
    await win.mouse.move(phone.x + 8, phone.y + 200, { steps: 10 })
    await expect(
      win.getByRole('group', { name: 'Pages' }).locator('[aria-current="page"]')
    ).toHaveAttribute('aria-label', 'Page 1', { timeout: 3000 })
    const first = await centre(win.getByTestId('page').locator('[data-kind]').first())
    await win.mouse.move(first.x, first.y, { steps: 10 })
    await win.mouse.up()
    // dnd-kit swallows clicks for a moment after a drop, so a person never clicks that fast
    await win.waitForTimeout(150)

    expect((await titles(win))[0]).toBe(moving)
    await expect(win.getByText('Editing · 1 change')).toBeVisible()
    await win.keyboard.press('ControlOrMeta+z')
    expect(await titles(win)).toEqual(original)
    await win.keyboard.press('Shift+ControlOrMeta+z')
    expect((await titles(win))[0]).toBe(moving)

    await win.getByRole('button', { name: 'Apply to iPhone' }).click()
    const sheet = win.getByRole('dialog', { name: /Apply 1 change to Sam/ })
    await sheet.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(sheet.getByText(/Done! Sam's iPhone matches your edits/)).toBeVisible()
    await sheet.getByRole('button', { name: 'Close' }).click()
    // the phone has it now, and the draft is gone
    await expect(win.getByRole('button', { name: 'Edit' })).toBeVisible()
    await expect(win.getByText(/change/)).toHaveCount(0)
    expect((await titles(win))[0]).toBe(moving)
    await app.close()
  })

  test('the icons make room while you hold one over another, and snap back if you let go elsewhere', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const original = await titles(win)
    await startEditing(win)
    const from = await centre(cell(win, original[0]!))
    const to = await centre(cell(win, original[2]!))
    await win.mouse.move(from.x, from.y)
    await win.mouse.down()
    await win.mouse.move(from.x + 12, from.y + 12, { steps: 3 })

    // passing over icons moves nothing...
    await win.mouse.move(to.x, to.y, { steps: 10 })
    // ...resting on one makes room, live: the first icon is now the third and the two between moved up
    await expect
      .poll(async () => (await titles(win)).slice(0, 3))
      .toEqual([original[1], original[2], original[0]])
    // the others have slid into place, so the dragged icon's gap is under the pointer
    await expect
      .poll(async () => Math.abs(Math.round((await centre(cell(win, original[0]!))).x - to.x)))
      .toBeLessThan(3)
    // dropping it there keeps it
    await win.mouse.up()
    await expect(win.getByText('Editing · 1 change')).toBeVisible()
    expect((await titles(win)).slice(0, 3)).toEqual([original[1], original[2], original[0]])
    await app.close()
  })

  test('⌘-click and shift-click pick icons, dragging one moves them all together, and Esc drops the picks', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const original = await titles(win)
    await startEditing(win)

    await cell(win, original[0]!).click({ modifiers: ['ControlOrMeta'] })
    await cell(win, original[1]!).click({ modifiers: ['ControlOrMeta'] })
    await expect(win.getByText('2 selected')).toBeVisible()
    await cell(win, original[1]!).click({ modifiers: ['ControlOrMeta'] }) // ⌘ again takes it off
    await expect(win.getByText('1 selected')).toBeVisible()
    await cell(win, original[3]!).click({ modifiers: ['Shift'] }) // 0 to 3
    await expect(win.getByText('4 selected')).toBeVisible()
    await win.keyboard.press('Escape')
    await expect(win.getByText(/selected/)).toHaveCount(0)

    await cell(win, original[0]!).click({ modifiers: ['ControlOrMeta'] })
    await cell(win, original[1]!).click({ modifiers: ['ControlOrMeta'] })
    await dragTo(win, await centre(cell(win, original[0]!)), await centre(cell(win, original[4]!)))
    // both left the front and landed together, in their old order, where the target was
    await expect
      .poll(async () => (await titles(win)).slice(4, 6))
      .toEqual([original[0], original[1]])
    await expect(win.getByText('Editing · 1 change')).toBeVisible()
    await expect(win.getByText(/selected/)).toHaveCount(0)
    await win.keyboard.press('ControlOrMeta+z')
    expect(await titles(win)).toEqual(original)
    await app.close()
  })

  // Space on an icon, then wait until the arrow keys count: dnd-kit has said what the drag is over, and it listens
  // for keys from a zero-delay timer, so one of ours, set later, can only fire after that.
  const pickUp = async (win: Page, title: string) => {
    await win.getByTestId('page').getByRole('button', { name: title }).focus()
    await win.keyboard.press('Space')
    await expect(win.locator('[id^="DndLiveRegion"]')).toContainText('Picked up')
    // dnd-kit finds what the icon is over a render or two later: the arrows need that
    await win.evaluate(
      'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve))))'
    )
  }

  test('a screen reader hears the moved icon by name and where it goes, not an id', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const all = await titles(win)
    const [, b, c] = all
    const heard = win.locator('[id^="DndLiveRegion"]')
    await startEditing(win)
    await pickUp(win, b!)
    await expect(heard).toHaveText(`Picked up ${b} on page 1, position 2 of ${all.length}.`)
    await win.keyboard.press('ArrowRight')
    await expect(heard).toHaveText(`Now on page 1, position 3 of ${all.length}.`)
    await win.keyboard.press('Space')
    await expect(heard).toHaveText(`Dropped ${b} on page 1, position 3 of ${all.length}.`)
    // Esc: back where it was
    await pickUp(win, c!)
    await win.keyboard.press('Escape')
    await expect(heard).toHaveText(`Put ${c} back on page 1, position 2 of ${all.length}.`)
    await app.close()
  })

  test('the dock shows no names, but a screen reader hears them, also while editing', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    const dock = win.getByTestId('dock')
    await expect(dock).toBeVisible()
    const names = (await titles(win, dock)) as string[]
    expect(await dock.ariaSnapshot()).toBe(`- text: ${names.join(' ')}`)
    const label = await dock.getByText(names[0]!, { exact: true }).boundingBox()
    expect(label!.width).toBeLessThanOrEqual(1)
    await startEditing(win)
    for (const name of names) {
      await expect(dock.getByRole('button', { name, exact: true })).toBeVisible()
    }
    await app.close()
  })

  test('moves an icon with the keyboard: Space picks it up, arrows move it, Space drops it', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    // the smallest window, where the phone is zoomed out the most: one arrow is still one cell
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(960, 640))
    await expect(win.getByTestId('page')).toBeVisible()
    const [a, b] = await titles(win)
    const front = async () => (await titles(win)).slice(0, 2)
    await startEditing(win)
    await pickUp(win, a!)
    await win.keyboard.press('ArrowRight')
    await expect.poll(front).toEqual([b, a]) // the others made room
    await win.keyboard.press('Space')
    await expect(win.getByText('Editing · 1 change')).toBeVisible()
    expect(await front()).toEqual([b, a])
    await app.close()
  })

  test('a drop that lands just as the icons make room keeps the move', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const [a, b] = await titles(win)
    await startEditing(win)
    await pickUp(win, a!)
    // Space from inside the page, the moment the other icon is drawn first: no test runner can time that from outside.
    await win.evaluate(`(() => {
      const page = document.querySelector('[data-testid="page"]')
      const seen = new MutationObserver(() => {
        if (page.querySelector('[data-kind]')?.getAttribute('title') !== ${JSON.stringify(b)}) return
        seen.disconnect()
        document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }))
      })
      seen.observe(page, { subtree: true, childList: true, attributes: true })
    })()`)
    await win.keyboard.press('ArrowRight')
    await expect(win.locator('[id^="DndLiveRegion"]')).toContainText('Dropped')
    await expect.poll(async () => (await titles(win)).slice(0, 2)).toEqual([b, a])
    await expect(win.getByText('Editing · 1 change')).toBeVisible()
    await app.close()
  })

  test('takes an app out of a folder, puts it back in, and discard drops the draft', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const original = await titles(win)
    await startEditing(win)

    // open the folder and drag its first app out, onto slot 1
    const folder = win.getByTestId('page').locator('[data-kind="folder"]').first()
    const name = (await folder.getAttribute('title'))!
    await folder.click()
    const panel = win.getByRole('dialog', { name: `Folder ${name}` })
    await expect(panel).toBeVisible()
    const inside = panel.locator('[aria-roledescription="draggable"]').first()
    const app1 = (await inside.locator('[data-kind]').getAttribute('title'))!
    const src = (await inside.boundingBox())!
    const slot1 = await centre(win.getByTestId('page').locator('[data-kind]').first())
    await dragTo(win, { x: src.x + src.width / 2, y: src.y + src.height / 2 }, slot1)
    await expect.poll(async () => (await titles(win))[0]).toBe(app1)
    await expect(win.getByText('Editing · 1 change')).toBeVisible()

    // and back into the folder
    await dragTo(win, await centre(cell(win, app1)), await centre(folder))
    await expect.poll(async () => await titles(win)).toEqual(original)
    await expect(win.getByText('Editing · 2 changes')).toBeVisible()

    await clickAfterDrop(win.getByRole('button', { name: 'Discard' }), () =>
      expect(win.getByText(/change/)).toHaveCount(0, { timeout: 1000 })
    )
    await app.close()
  })

  test('Discard can be taken back, until editing starts again', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const edit = win.getByRole('button', { name: 'Edit', exact: true })
    const rename = async (to: string): Promise<void> => {
      await win.getByTestId('page').locator('[data-kind="folder"]').first().click()
      await win.getByRole('button', { name: /^Rename folder/ }).click()
      await win.getByRole('textbox', { name: 'Folder name' }).fill(to)
      await win.keyboard.press('Enter')
      await win.getByRole('button', { name: 'Close folder' }).click()
    }
    await edit.click()
    await rename('Kept')
    const renamed = win.getByTestId('page').locator('[data-kind="folder"][title="Kept"]')
    await expect(renamed).toBeVisible()

    await win.getByRole('button', { name: 'Discard' }).click()
    await expect(renamed).toHaveCount(0)
    const offer = win.locator('div[role="status"]', { hasText: 'Edits discarded.' })
    await offer.getByRole('button', { name: 'Undo' }).click()
    await expect(renamed).toBeVisible()
    await expect(win.getByText('Editing · 1 change')).toBeVisible()
    // the edit history came back with it
    await win.getByRole('button', { name: 'Undo', exact: true }).click()
    await expect(renamed).toHaveCount(0)
    await win.getByRole('button', { name: 'Redo' }).click()

    await win.getByRole('button', { name: 'Discard' }).click()
    await expect(offer).toBeVisible()
    await edit.click() // a fresh start drops the offer
    await expect(offer).toHaveCount(0)
    await app.close()
  })

  test('renames a folder, reorders its apps, and makes a folder by dropping an app on another with ⌥', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    await startEditing(win)

    // rename: double-click the name, type, Enter
    const folder = win.getByTestId('page').locator('[data-kind="folder"]').first()
    await folder.click()
    const panel = win.getByRole('dialog', { name: 'Folder Utilities' })
    await panel.getByText('Utilities').dblclick()
    await panel.getByRole('textbox', { name: 'Folder name' }).fill('Tools')
    await win.keyboard.press('Enter')
    await expect(win.getByRole('dialog', { name: 'Folder Tools' })).toBeVisible()
    await expect(win.getByText('Editing · 1 change')).toBeVisible()

    // reorder: drag the first app onto the third, inside the open folder
    const tools = win.getByRole('dialog', { name: 'Folder Tools' })
    const names = () =>
      tools.locator('[data-kind]').evaluateAll((els) => els.map((e) => e.getAttribute('title')))
    const before = await names()
    const cellIn = (title: string) => tools.locator(`[data-kind][title="${title}"]`)
    await dragTo(win, await centre(cellIn(before[0]!)), await centre(cellIn(before[2]!)))
    await expect.poll(names).toEqual([before[1], before[2], before[0], ...before.slice(3)])
    await expect(win.getByText('Editing · 2 changes')).toBeVisible()
    await clickAfterDrop(tools.getByRole('button', { name: 'Close folder' }), () =>
      expect(tools).toHaveCount(0, { timeout: 1000 })
    )

    // make a folder: hold ⌥ while dropping the first app on the second
    const page = await titles(win)
    const [a, b] = [page[0]!, page[1]!]
    await win.keyboard.down('Alt')
    // resting before letting go, longer than the 250 ms after which the others normally make room
    await dragTo(win, await centre(cell(win, a)), await centre(cell(win, b)), 500)
    await win.keyboard.up('Alt')
    await expect(win.getByText('Editing · 3 changes')).toBeVisible()
    const made = win.getByTestId('page').locator('[data-kind="folder"][title="New Folder"]')
    await expect(made).toHaveCount(1)
    const inside = win.getByRole('dialog', { name: 'Folder New Folder' })
    await clickAfterDrop(made, () => expect(inside).toBeVisible({ timeout: 1000 }))
    expect(
      await inside
        .locator('[data-kind]')
        .evaluateAll((els) => els.map((e) => e.getAttribute('title')))
    ).toEqual([b, a])
    await app.close()
  })

  test('refuses a drop into a full folder', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    await startEditing(win)
    const folder = win.getByTestId('page').locator('[data-kind="folder"]').first()
    const mover = (await titles(win))[0]!
    await dragTo(win, await centre(cell(win, mover)), await centre(folder))
    await expect(win.getByText(/Can’t move it there/)).toBeVisible()
    expect((await titles(win))[0]).toBe(mover)
    await app.close()
  })

  test('read-only devices cannot be edited', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-ios16' })
    const win = await app.firstWindow()
    await win.getByRole('button', { name: /Continue/ }).click()
    await expect(win.getByRole('button', { name: 'Edit' })).toBeDisabled()
    await app.close()
  })
})

test.describe('Apply and restore', () => {
  const firstIcon = async (win: Page): Promise<string | null> =>
    win.getByTestId('page').locator('[data-kind="app"]').first().getAttribute('title')

  test('applies A–Z once even on a double click, backs up first, and restores', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const original = await firstIcon(win)

    await win.getByRole('link', { name: 'Organize' }).click()
    await win.getByRole('button', { name: 'Apply to iPhone' }).click()
    const sheet = win.getByRole('dialog', { name: /Apply A–Z to Sam/ })
    await expect(sheet).toContainText('Your current layout will be backed up first')
    await sheet.getByRole('button', { name: 'Apply', exact: true }).dblclick()
    await expect(sheet.getByText(/Done! Sam's iPhone is sorted A–Z/)).toBeVisible()
    await sheet.getByRole('button', { name: 'Close' }).click()

    // the phone now shows the sorted layout
    await win.getByRole('link', { name: 'Home Screen' }).click()
    await expect.poll(() => firstIcon(win)).not.toBe(original)

    // one backup, named for what it undoes
    await win.getByRole('link', { name: 'History' }).click()
    const rows = win.getByRole('listitem')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText('Before A–Z sort')

    // restore it
    await rows.first().getByRole('button', { name: 'Restore' }).click()
    const restore = win.getByRole('dialog', { name: /Restore “Before A–Z sort”/ })
    await restore.getByRole('button', { name: 'Restore', exact: true }).click()
    await expect(restore.getByText(/Restored/)).toBeVisible()
    await restore.getByRole('button', { name: 'Close' }).click()
    await expect(rows).toHaveCount(2) // the undo took a backup of its own
    await win.getByRole('link', { name: 'Home Screen' }).click()
    await expect.poll(() => firstIcon(win)).toBe(original)
    await app.close()
  })

  test('after an apply a toast offers Undo, which puts the layout back', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const original = await firstIcon(win)

    await win.getByRole('link', { name: 'Organize' }).click()
    await win.getByRole('button', { name: 'Apply to iPhone' }).click()
    const sheet = win.getByRole('dialog', { name: /Apply A–Z to Sam/ })
    await sheet.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(sheet.getByText(/Done!/)).toBeVisible()
    await sheet.getByRole('button', { name: 'Close' }).click()

    const toast = win.locator('div[role="status"]', { hasText: 'Applied.' })
    await expect(toast).toBeVisible()
    await toast.getByRole('button', { name: 'Undo' }).click()
    const undone = win.getByRole('dialog', { name: 'Undo the last change' })
    await expect(undone.getByText('Restored. Your iPhone is back as it was.')).toBeVisible()
    await undone.getByRole('button', { name: 'Close' }).click()
    await expect(toast).toHaveCount(0) // an undo isn't offered back
    await win.getByRole('link', { name: 'Home Screen' }).click()
    await expect.poll(() => firstIcon(win)).toBe(original)
    await app.close()
  })

  test('Undo from the toast shows the write as it happens, and a failure can be tried again', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const original = await firstIcon(win)
    await win.getByRole('link', { name: 'Organize' }).click()
    await win.getByRole('button', { name: 'Apply to iPhone' }).click()
    const sheet = win.getByRole('dialog', { name: /Apply A–Z to Sam/ })
    await sheet.getByRole('button', { name: 'Apply', exact: true }).click()
    await sheet.getByRole('button', { name: 'Close' }).click()

    // The first restore takes a while and fails; the next one is the real thing.
    await app.evaluate(({ ipcMain }) => {
      type Handler = (...args: unknown[]) => unknown
      const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, Handler> })
        ._invokeHandlers
      const real = handlers.get('apply:restore')!
      let calls = 0
      ipcMain.removeHandler('apply:restore')
      ipcMain.handle('apply:restore', async (...args) => {
        if (calls++ > 0) return real(...args)
        await new Promise((r) => setTimeout(r, 1500))
        return {
          ok: false,
          code: 'write-failed',
          message: 'Connection lost.',
          backup: { id: 'unused' }
        }
      })
    })
    await win.getByRole('button', { name: 'Undo' }).click()
    const undoing = win.getByRole('dialog', { name: 'Undo the last change' })
    await expect(undoing).toContainText('Keep your iPhone connected and unlocked.')
    await win.keyboard.press('Escape') // a sheet that is writing stays
    await expect(undoing).toBeVisible()
    await expect(undoing.getByRole('alert')).toHaveText('Connection lost.')
    // not the backup of the state being undone
    await expect(undoing.getByRole('button', { name: 'Restore Backup' })).toHaveCount(0)
    await undoing.getByRole('button', { name: 'Try Again' }).click()
    await expect(undoing.getByText('Restored. Your iPhone is back as it was.')).toBeVisible()
    await undoing.getByRole('button', { name: 'Close' }).click()
    await win.getByRole('link', { name: 'Home Screen' }).click()
    await expect.poll(() => firstIcon(win)).toBe(original)
    await app.close()
  })

  test('a failure message is an alert that stays until dismissed', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]!.webContents.send(
        'toast:error',
        'Couldn’t back up: no space'
      )
    )
    const alert = win.getByRole('alert').filter({ hasText: 'Couldn’t back up' })
    await expect(alert).toBeVisible()
    await win.waitForTimeout(4000) // longer than an ordinary message lasts
    await expect(alert).toBeVisible()
    await alert.getByRole('button', { name: 'Dismiss' }).click()
    await expect(alert).toHaveCount(0)
    await app.close()
  })

  test('Apply is off when the sort would change nothing', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Organize' }).click()
    const apply = win.getByRole('button', { name: 'Apply to iPhone' })
    await apply.click()
    const sheet = win.getByRole('dialog', { name: /Apply A–Z to Sam/ })
    await sheet.getByRole('button', { name: 'Apply', exact: true }).click()
    await sheet.getByRole('button', { name: 'Close' }).click()
    await expect(win.getByTestId('summary')).toHaveText('Already sorted · nothing will change')
    await expect(apply).toBeDisabled()
    await win.getByRole('radio', { name: 'Category' }).click()
    await expect(apply).toBeEnabled()
    await app.close()
  })

  test('History says how many automatic backups are really kept', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'History' }).click()
    await win.getByRole('button', { name: 'Back Up Now' }).first().click()
    await expect(win.getByText('Jiggle keeps the last 50 automatic backups')).toBeVisible()
    await win.evaluate('window.jiggle.settings.set({ backupRetention: 10 })')
    await expect(win.getByText('Jiggle keeps the last 10 automatic backups')).toBeVisible()
    await app.close()
  })

  test('an empty home screen points to History, not to a sort that can’t fill it', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('layout:get')
      ipcMain.handle('layout:get', () => ({
        layout: { grid: { columns: 4, rows: 6, dockMax: 4 }, dock: [], pages: [] }
      }))
    })
    // what the app does when the phone changes: read it again
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]!.webContents.send('device:changed')
    )
    await expect(win.getByText('This home screen is empty')).toBeVisible()
    await expect(win.getByRole('button', { name: 'Open Organize' })).toHaveCount(0)
    await win.getByRole('button', { name: 'Open History' }).click()
    await expect(win.getByRole('heading', { level: 1, name: 'History' })).toBeVisible()
    await app.close()
  })

  test('a newer change replaces the Undo offer, so Undo only ever undoes the last one', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Organize' }).click()
    await win.getByRole('button', { name: 'Apply to iPhone' }).click()
    const sheet = win.getByRole('dialog', { name: /Apply A–Z to Sam/ })
    await sheet.getByRole('button', { name: 'Apply', exact: true }).click()
    await sheet.getByRole('button', { name: 'Close' }).click()
    const undo = win.getByRole('button', { name: 'Undo' })
    await expect(undo).toBeVisible()
    // a second change (a restore from History)
    await win.getByRole('link', { name: 'History' }).click()
    await win.getByRole('listitem').first().getByRole('button', { name: 'Restore' }).click()
    const restore = win.getByRole('dialog', { name: /Restore/ })
    await restore.getByRole('button', { name: 'Restore', exact: true }).click()
    await expect(restore.getByText(/Restored/)).toBeVisible()
    await restore.getByRole('button', { name: 'Close' }).click()
    // the toast now offers to undo the restore, not the sort: one offer at a time
    await expect(win.getByRole('button', { name: 'Undo' })).toHaveCount(1)
    await app.close()
  })

  test('read-only devices cannot restore', async () => {
    const userData = mkdtempSync(join(tmpdir(), 'jiggle-e2e-ro-'))
    let app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic', JIGGLE_USER_DATA: userData })
    let win = await app.firstWindow()
    await win.getByRole('link', { name: 'History' }).click()
    await win.getByRole('button', { name: 'Back Up Now' }).click()
    await expect(win.getByRole('listitem')).toHaveCount(1)
    await expect(win.getByRole('button', { name: 'Restore' })).toBeEnabled()
    await app.close()

    // no phone at all: the backup is there, Restore is off
    app = await launch({ JIGGLE_MOCK_DEVICE: 'none', JIGGLE_USER_DATA: userData })
    win = await app.firstWindow()
    await win.getByRole('link', { name: 'History' }).click()
    await expect(win.getByRole('button', { name: 'Restore' })).toBeDisabled()
    await app.close()
  })
})

test.describe('Hardening', () => {
  test('a page request to any host but the App Store lookup is blocked', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    const outcome = (url: string) =>
      win.evaluate(async (u) => {
        try {
          await fetch(u, { mode: 'no-cors' })
          return 'sent'
        } catch {
          return 'blocked'
        }
      }, url)
    expect(await outcome('https://example.com/')).toBe('blocked')
    expect(await outcome('http://itunes.apple.com.evil.test/')).toBe('blocked')
    await app.close()
  })

  test('the engine banner appears when the engine stops, and goes when it is back', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const send = (status: string) =>
      app.evaluate(
        ({ BrowserWindow }, s) =>
          BrowserWindow.getAllWindows()[0]!.webContents.send('sidecar:status', s),
        status
      )
    await send('restarting')
    await expect(
      win.getByRole('status').filter({ hasText: 'The device engine stopped' })
    ).toBeVisible()
    await send('failed')
    await expect(win.getByRole('alert').filter({ hasText: 'won’t start' })).toBeVisible()
    await send('ready')
    await expect(win.getByText('The device engine')).toHaveCount(0)
    await app.close()
  })

  test('read-only mode shows its banner and turns Apply off', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-ios16' })
    const win = await app.firstWindow()
    await win.getByRole('button', { name: /Continue/ }).click()
    await expect(win.getByText('Apply is turned off for iOS 16.7')).toBeVisible()
    await win.getByRole('link', { name: 'Organize' }).click()
    await expect(win.getByRole('button', { name: 'Apply to iPhone' })).toBeDisabled()
    await app.close()
  })

  test('Settings (⌘,): appearance applies at once and the choices survive a relaunch', async () => {
    const userData = mkdtempSync(join(tmpdir(), 'jiggle-e2e-settings-'))
    const open = async () => {
      const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic', JIGGLE_USER_DATA: userData })
      await app.firstWindow() // the main window, so Settings is the second
      const opened = app.waitForEvent('window')
      await app.evaluate(({ Menu }) =>
        Menu.getApplicationMenu()!.getMenuItemById('settings')!.click()
      )
      const settings = await opened
      return { app, settings }
    }

    let { app, settings } = await open()
    await expect(settings.getByRole('tab', { name: 'General', selected: true })).toBeVisible()
    // Wi‑Fi goes through Finder's sync, so only a Mac offers it
    await expect(settings.getByRole('tab', { name: 'Connection' })).toHaveCount(
      OS === 'mac' ? 1 : 0
    )
    await settings.getByRole('radio', { name: 'Dark' }).click()
    await settings.getByLabel('Automatic backups to keep').selectOption('10')
    // (Playwright emulates the page as light, so ask Electron what the app is using)
    await expect.poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('dark')
    expect(await app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors)).toBe(true)

    // a bad region isn't saved: it stays in the field with the rule, and is gone after the relaunch
    await settings.getByRole('tab', { name: 'Categories' }).click()
    const region = settings.getByLabel('App Store region')
    const saved = await region.inputValue()
    await region.fill('x1')
    await region.blur()
    await expect(region).toHaveValue('x1')
    await expect(settings.getByRole('alert')).toContainText(`Jiggle still uses “${saved}”`)

    await settings.getByRole('tab', { name: 'Privacy' }).click()
    // saved by the main process, so the box flips a moment after the click
    await settings.getByLabel('Look up app categories online').click()
    await expect(settings.getByLabel('Look up app categories online')).not.toBeChecked()
    await app.close()
    ;({ app, settings } = await open())
    await expect(settings.getByRole('radio', { name: 'Dark' })).toBeChecked()
    await expect(settings.getByLabel('Automatic backups to keep')).toHaveValue('10')
    await settings.getByRole('tab', { name: 'Categories' }).click()
    await expect(settings.getByLabel('App Store region')).toHaveValue(saved)
    await settings.getByRole('tab', { name: 'Privacy' }).click()
    await expect(settings.getByLabel('Look up app categories online')).not.toBeChecked()
    await settings.getByRole('button', { name: 'Clear Cached Data…' }).click()
    await settings.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(settings.getByText('Cleared.')).toBeVisible()
    await app.close()
  })
})

test.describe('Pinning', () => {
  test('pin from the right-click menu, badges on Home and Apps, kept after a relaunch', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jiggle-e2e-'))
    const env = { JIGGLE_MOCK_DEVICE: 'iphone-messy', JIGGLE_USER_DATA: dir }
    let app = await launch(env)
    let win = await app.firstWindow()
    const page = win.getByTestId('page').first()
    await expect(page.locator('[data-kind="app"]').first()).toBeVisible()
    await expect(win.getByTestId('pin-badge')).toHaveCount(0)
    await page.locator('[data-kind="app"]').first().click({ button: 'right' })
    await win.getByRole('menuitem', { name: /^Pin / }).click()
    await expect(win.getByTestId('pin-badge')).toHaveCount(1)
    await win.getByRole('link', { name: 'Apps' }).click()
    await expect(win.getByTestId('pin-badge')).toHaveCount(1)

    // Keep page 1: fewer apps move than without it.
    await win.getByRole('link', { name: 'Organize' }).click()
    const summary = win.getByTestId('summary')
    await expect(summary).toHaveText(/^\d+ of \d+ apps will move/)
    const moves = async () => Number((await summary.innerText()).match(/^(\d+) of/)![1])
    const free = await moves()
    await win.getByRole('checkbox', { name: 'Keep page 1' }).click()
    await expect.poll(moves).toBeLessThan(free)
    // The switch flips before the pins are on disk: closing right away can lose them (seen on Windows CI).
    const savedPins = (): string =>
      readdirSync(join(dir, 'devices'))
        .map((udid) => join(dir, 'devices', udid, 'pins.json'))
        .filter((file) => existsSync(file))
        .map((file) => readFileSync(file, 'utf8'))
        .join('')
    await expect.poll(savedPins).toContain('"page1": true')
    await app.close()

    app = await launch(env)
    win = await app.firstWindow()
    await win.getByRole('link', { name: 'Organize' }).click()
    await expect(win.getByRole('checkbox', { name: 'Keep page 1' })).toBeChecked()
    await win.getByRole('link', { name: 'Home Screen' }).click()
    await expect(win.getByTestId('pin-badge')).toHaveCount(1)
    await win
      .getByTestId('page')
      .first()
      .locator('[data-kind="app"]')
      .first()
      .click({ button: 'right' })
    await win.getByRole('menuitem', { name: /^Unpin / }).click()
    await expect(win.getByTestId('pin-badge')).toHaveCount(0)
    await app.close()
  })
})

test.describe('Auto-folders', () => {
  test('the Folders rule is off by default; each rule makes folders you can open', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Organize' }).click()
    const chip = win.getByRole('button', { name: /^Folders/ })
    await expect(chip).toHaveText(/Off/)
    await expect(win.getByTestId('summary')).not.toContainText('created')
    const pick = async (rule: string): Promise<void> => {
      await (await openChip(win, 'Folders')).getByRole('radio', { name: rule }).click()
      await expect(chip).toHaveText(new RegExp(rule))
    }

    // Without a lookup the mock phone only knows Apple's apps: the category and developer rules both make "Apple".
    for (const rule of ['Category', 'Developer', 'First letter']) {
      await pick(rule)
      await expect(win.getByTestId('summary')).toContainText(/\d+ folders? created/)
    }

    const after = win.getByRole('figure', { name: 'After' })
    await pick('Developer')
    await after
      .getByRole('button', { name: /^Open folder Apple/ })
      .first()
      .click()
    const dialog = after.getByRole('dialog', { name: /^Folder Apple/ })
    await expect(dialog.locator('[data-kind="app"]').first()).toBeVisible()
    await dialog.getByRole('button', { name: 'Close folder' }).click()
    await expect(dialog).toHaveCount(0)

    await pick('Off')
    await expect(win.getByTestId('summary')).not.toContainText('created')
    await app.close()
  })
})

test.describe('Send to App Library', () => {
  test('picks three apps, lists them in the sheet, applies, and the Location changes', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Apps' }).click()
    const send = win.getByRole('button', { name: /^Send to App Library/ })
    await expect(send).toHaveCount(0) // nothing picked, no selection bar

    // a dock app can be picked, but can't be sent to the App Library
    const dockRow = win.getByRole('row', { name: /Dock/ }).first()
    await dockRow.getByRole('checkbox').check()
    await expect(send).toBeDisabled()
    await expect(send).toHaveAccessibleDescription(
      'Apps in the dock or the App Library can’t be sent there.'
    )
    await dockRow.getByRole('checkbox').uncheck()

    const onPages = win.getByRole('row', { name: /Page \d/ })
    const names: string[] = []
    for (const i of [0, 1, 2]) {
      const row = onPages.nth(i)
      names.push(((await row.getByRole('checkbox').getAttribute('aria-label')) ?? '').slice(7))
      // ⌘-click picks; the third uses its checkbox
      if (i < 2)
        await row
          .getByRole('cell')
          .nth(1)
          .click({ modifiers: ['ControlOrMeta'] })
      else await row.getByRole('checkbox').click()
    }
    await expect(send).toHaveText('Send to App Library (3)')
    await send.click()
    const sheet = win.getByRole('dialog', { name: 'Send 3 apps to the App Library?' })
    for (const name of names) await expect(sheet).toContainText(name)
    await sheet.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(sheet.getByText(/Done! 3 apps are in the App Library/)).toBeVisible()
    await sheet.getByRole('button', { name: 'Close' }).click()

    for (const name of names) {
      const row = win.getByRole('row').filter({ has: win.getByLabel(`Select ${name}`) })
      await expect(row).toContainText('App Library')
    }
    await expect(send).toHaveCount(0) // the selection is cleared
    await app.close()
  })
})

test.describe('Saved layouts', () => {
  // An app or a folder: after a Color sort, page 1 of this phone holds only its folders.
  const firstIcon = async (win: Page): Promise<string | null> =>
    win.getByTestId('page').locator('[data-kind]').first().getAttribute('title')
  const clickMenu = (app: Awaited<ReturnType<typeof launch>>, id: string) =>
    app.evaluate(
      ({ Menu }, itemId) => Menu.getApplicationMenu()!.getMenuItemById(itemId)!.click(),
      id
    )

  test('saves from File > Save Layout…, refuses a duplicate name, and switches back after a sort', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const original = await firstIcon(win)

    await clickMenu(app, 'save-layout')
    const sheet = win.getByRole('dialog', { name: 'Save Current Layout' })
    await expect(sheet).toContainText(/Sam's iPhone · \d+ apps · \d+ pages/)
    const save = sheet.getByRole('button', { name: 'Save', exact: true })
    await expect(save).toBeDisabled() // no name yet, and no error either
    await expect(sheet.getByRole('alert')).toHaveCount(0)
    await sheet.getByLabel('Layout name').fill('Work')
    await save.click()
    await expect(sheet).toHaveCount(0)
    await expect(win.getByText('Saved layout “Work”')).toBeVisible()

    // History lists it as a saved layout, not as a backup
    await win.getByRole('link', { name: 'History' }).click()
    await expect(win.getByRole('heading', { name: 'Saved layouts' })).toBeVisible()
    await expect(win.getByRole('button', { name: 'Switch to Work' })).toBeEnabled()
    await expect(win.getByText('Before switching to Work')).toHaveCount(0)

    // the same name again: the error shows as you type and Save stays off
    await win.getByRole('button', { name: 'Save Current Layout…' }).click()
    const again = win.getByRole('dialog', { name: 'Save Current Layout' })
    await again.getByLabel('Layout name').fill('work')
    await expect(again.getByRole('alert')).toHaveText('A layout named “work” already exists.')
    await expect(again.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
    await again.getByRole('button', { name: 'Cancel' }).click()
    await expect(again).toHaveCount(0)

    // sort by color, then switch back to Work
    await win.getByRole('link', { name: 'Organize' }).click()
    await win.getByRole('radio', { name: /Color/ }).click()
    await win.getByRole('button', { name: 'Apply to iPhone' }).click()
    const apply = win.getByRole('dialog', { name: /Apply Color to Sam/ })
    await apply.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(apply.getByText(/Done!/)).toBeVisible()
    await apply.getByRole('button', { name: 'Close' }).click()
    await win.getByRole('link', { name: 'Home Screen' }).click()
    await expect.poll(() => firstIcon(win)).not.toBe(original)

    await win.getByRole('link', { name: 'History' }).click()
    await win.getByRole('button', { name: 'Switch to Work' }).click()
    const sw = win.getByRole('dialog', { name: 'Switch to “Work”?' })
    await expect(sw).toContainText('Your current layout will be backed up first')
    await sw.getByRole('button', { name: 'Switch', exact: true }).click()
    await expect(sw.getByText(/Done! Sam's iPhone now shows “Work”/)).toBeVisible()
    await sw.getByRole('button', { name: 'Close' }).click()
    await expect(win.getByText('Before switching to Work')).toBeVisible()
    await win.getByRole('link', { name: 'Home Screen' }).click()
    await expect.poll(() => firstIcon(win)).toBe(original)
    await app.close()
  })

  test('renames and deletes a saved layout, and both stick after a relaunch', async () => {
    const env = {
      JIGGLE_MOCK_DEVICE: 'iphone-messy',
      JIGGLE_USER_DATA: mkdtempSync(join(tmpdir(), 'jiggle-e2e-'))
    }
    let app = await launch(env)
    let win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible() // the page is listening
    await clickMenu(app, 'save-layout')
    const sheet = win.getByRole('dialog', { name: 'Save Current Layout' })
    await sheet.getByLabel('Layout name').fill('Work')
    await sheet.getByLabel('Layout name').press('Enter') // Enter saves, like the button
    await expect(sheet).toHaveCount(0)
    await win.getByRole('link', { name: 'History' }).click()

    await cardAction(win, 'Work', 'Rename…')
    const rename = win.getByRole('dialog', { name: 'Rename Layout' })
    await expect(rename.getByLabel('Layout name')).toHaveValue('Work')
    await expect(rename.getByRole('button', { name: 'Rename', exact: true })).toBeDisabled() // unchanged
    await rename.getByLabel('Layout name').fill('Office')
    await rename.getByRole('button', { name: 'Rename', exact: true }).click()
    await expect(win.getByRole('button', { name: 'Switch to Office' })).toBeVisible()
    await expect(win.getByRole('button', { name: 'Switch to Work' })).toHaveCount(0)
    await app.close()

    app = await launch(env)
    win = await app.firstWindow()
    await win.getByRole('link', { name: 'History' }).click()
    await expect(win.getByRole('button', { name: 'Switch to Office' })).toBeVisible()

    // delete asks first: Cancel keeps it
    await cardAction(win, 'Office', 'Delete…')
    const confirm = win.getByRole('dialog', { name: 'Delete “Office”?' })
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await expect(win.getByRole('button', { name: 'Switch to Office' })).toBeVisible()
    await cardAction(win, 'Office', 'Delete…')
    await win
      .getByRole('dialog', { name: 'Delete “Office”?' })
      .getByRole('button', { name: 'Delete', exact: true })
      .click()
    await expect(win.getByRole('button', { name: 'Switch to Office' })).toHaveCount(0)
    await app.close()

    app = await launch(env)
    win = await app.firstWindow()
    await win.getByRole('link', { name: 'History' }).click()
    await expect(win.getByRole('heading', { name: 'No backups yet' })).toBeVisible()
    await expect(win.getByRole('button', { name: /^Switch to/ })).toHaveCount(0)
    await app.close()
  })

  test('exports a saved layout to a .jiggle file, and importing it brings it back; a bad file is refused', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jiggle-layout-e2e-'))
    const bad = join(dir, 'bad.jiggle')
    writeFileSync(bad, '{"format":"jiggle-layout","version":99}')
    const env = {
      JIGGLE_MOCK_DEVICE: 'iphone-messy',
      JIGGLE_USER_DATA: mkdtempSync(join(tmpdir(), 'jiggle-e2e-')),
      JIGGLE_EXPORT_DIR: dir,
      JIGGLE_IMPORT_FILE: join(dir, 'Work.jiggle')
    }
    let app = await launch(env)
    let win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    await clickMenu(app, 'save-layout')
    const sheet = win.getByRole('dialog', { name: 'Save Current Layout' })
    await sheet.getByLabel('Layout name').fill('Work')
    await sheet.getByLabel('Layout name').press('Enter')
    await expect(sheet).toHaveCount(0)
    await win.getByRole('link', { name: 'History' }).click()

    await cardAction(win, 'Work', 'Export…')
    await expect(win.getByText('Exported Work.jiggle')).toBeVisible()
    expect(readdirSync(dir)).toContain('Work.jiggle')

    await cardAction(win, 'Work', 'Delete…')
    await win
      .getByRole('dialog', { name: 'Delete “Work”?' })
      .getByRole('button', { name: 'Delete', exact: true })
      .click()
    await expect(win.getByRole('button', { name: 'Switch to Work' })).toHaveCount(0)

    await win.getByRole('button', { name: 'Import Layout…' }).click()
    await expect(win.getByRole('button', { name: 'Switch to Work' })).toBeVisible()
    await app.close()

    app = await launch({ ...env, JIGGLE_IMPORT_FILE: bad })
    win = await app.firstWindow()
    await win.getByRole('link', { name: 'History' }).click()
    await win.getByRole('button', { name: 'Import Layout…' }).click()
    await expect(win.getByRole('alert')).toContainText('newer Jiggle')
    await app.close()
  })

  test('with “Back up when a device connects” on, a phone gets one backup on connect, and none when nothing changed', async () => {
    const userData = mkdtempSync(join(tmpdir(), 'jiggle-e2e-'))
    writeFileSync(join(userData, 'settings.json'), '{"backupOnConnect":true}')
    const env = { JIGGLE_MOCK_DEVICE: 'iphone-messy', JIGGLE_USER_DATA: userData }
    for (let launches = 0; launches < 2; launches++) {
      const app = await launch(env)
      const win = await app.firstWindow()
      await win.getByRole('link', { name: 'History' }).click()
      await expect(win.getByText('Phone connected')).toHaveCount(1) // the second launch changed nothing
      await app.close()
    }
  })

  test('Compare lists what changed since a saved layout: nothing at first, then the moved apps after a sort', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    await clickMenu(app, 'save-layout')
    const sheet = win.getByRole('dialog', { name: 'Save Current Layout' })
    await sheet.getByLabel('Layout name').fill('Work')
    await sheet.getByLabel('Layout name').press('Enter')
    await expect(sheet).toHaveCount(0)
    await win.getByRole('link', { name: 'History' }).click()

    await win.getByRole('button', { name: 'Compare Work' }).click()
    const compare = win.getByRole('dialog', { name: 'Compare “Work”' })
    await expect(compare).toContainText('What changed from “Work” to your phone now')
    await expect(compare).toContainText('No differences')
    await compare.getByRole('button', { name: 'Close' }).click()
    await expect(compare).toHaveCount(0)

    await win.getByRole('link', { name: 'Organize' }).click()
    await win.getByRole('radio', { name: /Color/ }).click()
    await win.getByRole('button', { name: 'Apply to iPhone' }).click()
    const apply = win.getByRole('dialog', { name: /Apply Color to Sam/ })
    await apply.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(apply.getByText(/Done!/)).toBeVisible()
    await apply.getByRole('button', { name: 'Close' }).click()

    await win.getByRole('link', { name: 'History' }).click()
    await win.getByRole('button', { name: 'Compare Work' }).click()
    await expect(compare).toContainText(/\d+ apps? moved/)
    await expect(compare).not.toContainText('No differences')
    await app.close()
  })

  test('File > Save Layout… with no phone says so instead of opening a sheet', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'none' })
    const win = await app.firstWindow()
    await expect(win.getByRole('heading', { name: 'Connect your iPhone' })).toBeVisible() // the page is listening
    await clickMenu(app, 'save-layout')
    await expect(
      win.getByText('Connect an unlocked iPhone or iPad to save its layout.')
    ).toBeVisible()
    await expect(win.getByRole('dialog')).toHaveCount(0)
    await app.close()
  })
})

test.describe('iPad', () => {
  test('shows a landscape frame with the 6-column grid, says iPad, and sorts into pages of up to 30', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'ipad-widgets' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('device-card')).toContainText("Sam's iPad")
    await expect(win.getByTestId('device-card')).toContainText(
      'iPad Air 11-inch (M2) · iPadOS 26.1'
    )
    await expect(win.locator('[data-frame="iPad"]')).toBeVisible()
    await expect(win.locator('[data-frame="iPhone"]')).toHaveCount(0)
    await expect(win.getByTestId('page')).toHaveAttribute('style', /repeat\(6, 1fr\)/)
    await expect(win.getByTestId('dock').locator('[data-kind]')).toHaveCount(4)

    await win.getByRole('link', { name: 'Organize' }).click()
    await expect(win.locator('[data-frame="iPad"]')).toHaveCount(2) // Before and After
    await win.getByRole('button', { name: 'Apply to iPad' }).click()
    const sheet = win.getByRole('dialog', { name: /Apply A–Z to Sam's iPad/ })
    await sheet.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(sheet.getByText(/Done! Sam's iPad is sorted A–Z/)).toBeVisible()
    await sheet.getByRole('button', { name: 'Close' }).click()

    await win.getByRole('link', { name: 'Home Screen' }).click()
    await expect(win.getByTestId('page')).toHaveCount(1) // Organize showed two
    const sizes: number[] = []
    for (let i = 0; i < 4; i++) {
      await expect(
        win.getByRole('group', { name: 'Pages' }).locator('[aria-current="page"]')
      ).toHaveAttribute('aria-label', `Page ${i + 1}`)
      sizes.push(await win.getByTestId('page').locator('> *').count())
      if (i < 3) await win.getByRole('button', { name: 'Next page' }).click()
    }
    expect(sizes.every((n) => n <= 30)).toBe(true)
    await app.close()
  })

  test('with an iPhone and an iPad connected, the sidebar switches between them', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic,ipad-basic' })
    const win = await app.firstWindow()
    const card = win.getByTestId('device-card')
    await expect(card).toContainText('iPhone 16 Pro')
    await expect(win.locator('[data-frame="iPhone"]')).toBeVisible()

    await card.click()
    const items = win.getByRole('menuitemradio')
    await expect(items).toHaveCount(2)
    await expect(items.first()).toHaveAttribute('aria-checked', 'true')
    await items.filter({ hasText: 'iPad' }).click()
    await expect(win.getByRole('menu')).toHaveCount(0)
    await expect(card).toContainText('iPad Air 11-inch (M2)')
    await expect(win.locator('[data-frame="iPad"]')).toBeVisible()
    await expect(win.getByTestId('page')).toHaveAttribute('style', /repeat\(6, 1fr\)/)

    // each device has its own apps: the iPad has the same apps as the iPhone here, its own pages
    await win.getByRole('link', { name: 'History' }).click()
    await expect(win.getByRole('heading', { name: 'No backups yet' })).toBeVisible()
    await card.click()
    await win.getByRole('menuitemradio').filter({ hasText: 'iPhone' }).click()
    await expect(card).toContainText('iPhone 16 Pro')
    await win.getByRole('link', { name: 'Home Screen' }).click()
    await expect(win.locator('[data-frame="iPhone"]')).toBeVisible()
    await app.close()
  })
})

test.describe('Export', () => {
  const exportDir = () => mkdtempSync(join(tmpdir(), 'jiggle-export-e2e-'))
  const sheetOf = (win: Page) => win.getByRole('dialog', { name: 'Export' })
  const menuExport = (app: Awaited<ReturnType<typeof launch>>) =>
    app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('export')!.click())

  test('⌘E → PNG, all pages: one picture per page, the size of the screen, and Show in Finder', async () => {
    test.slow() // a picture per page takes a while on a runner with no graphics card
    const dir = exportDir()
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-widgets', JIGGLE_EXPORT_DIR: dir })
    // the main process logs why an export failed: keep that in the test output
    app.process().stdout?.on('data', (line) => process.stdout.write(line))
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const pageCount = await win.getByRole('group', { name: 'Pages' }).getByRole('button').count()

    await menuExport(app)
    const sheet = sheetOf(win)
    await expect(sheet.getByRole('radio', { name: 'Image (PNG)' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    await expect(sheet.getByLabel('Pages')).toHaveValue('all')
    const started = Date.now()
    await sheet.getByRole('button', { name: 'Export…' }).click()
    await expect(sheet).toHaveCount(0, { timeout: 45_000 })
    console.log(`PNG export of ${pageCount} pages: ${Date.now() - started} ms`)
    await expect(win.getByText(/^Exported to .* – page 1\.png/)).toBeVisible()

    const files = readdirSync(dir).sort()
    expect(files).toHaveLength(pageCount)
    for (const file of files) {
      const png = readFileSync(join(dir, file))
      expect(png.subarray(1, 4).toString()).toBe('PNG')
      // IHDR: width and height, the iPhone's 402 × 874 screen at the display's scale
      const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)]
      expect(w / h).toBeCloseTo(402 / 874, 2)
      expect(w).toBeGreaterThanOrEqual(402)
    }

    // Show in Finder (or the system's own wording) reveals the first file (stubbed: the test can't look)
    await app.evaluate(({ shell }) => {
      const seen: string[] = []
      ;(globalThis as unknown as { revealed: string[] }).revealed = seen
      shell.showItemInFolder = (p: string) => void seen.push(p)
    })
    await win.getByRole('button', { name: osText().reveal }).click()
    await expect
      .poll(() => app.evaluate(() => (globalThis as unknown as { revealed: string[] }).revealed))
      .toEqual([join(dir, files[0]!)])
    await app.close()
  })

  test('PDF with no wallpaper: one PDF page per home screen page', async () => {
    const dir = exportDir()
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-widgets', JIGGLE_EXPORT_DIR: dir })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    const pageCount = await win.getByRole('group', { name: 'Pages' }).getByRole('button').count()

    await win.getByRole('button', { name: 'Export' }).click() // the Home Screen toolbar
    const sheet = sheetOf(win)
    await sheet.getByRole('radio', { name: 'PDF' }).click()
    await sheet.getByLabel('Include wallpaper').uncheck()
    await sheet.getByRole('button', { name: 'Export…' }).click()
    await expect(sheet).toHaveCount(0)
    await expect(win.getByText(/^Exported to .*\.pdf/)).toBeVisible()

    const [file] = readdirSync(dir)
    expect(file).toBe("Sam's iPhone – Home Screen.pdf")
    const pdf = readFileSync(join(dir, file!)).toString('latin1')
    expect(pdf.startsWith('%PDF')).toBe(true)
    expect(pdf.match(/\/Type\s*\/Page\b(?!s)/g)).toHaveLength(pageCount)
    await app.close()
  })

  test('CSV: one row per app and the five columns, matching the Apps table', async () => {
    const dir = exportDir()
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic', JIGGLE_EXPORT_DIR: dir })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Apps' }).click()
    const count = Number((await win.getByText(/^\d+ apps$/).innerText()).split(' ')[0])

    await win.getByRole('button', { name: 'Export' }).click()
    const sheet = sheetOf(win)
    await sheet.getByRole('radio', { name: 'App List (CSV)' }).click()
    await expect(sheet.getByRole('checkbox')).toHaveCount(5)
    await sheet.getByRole('button', { name: 'Export…' }).click()
    await expect(sheet).toHaveCount(0)

    const text = readFileSync(join(dir, "Sam's iPhone – Apps.csv"), 'utf8')
    expect(text.startsWith('﻿')).toBe(true)
    const lines = text.slice(1).trimEnd().split('\r\n')
    expect(lines[0]).toBe('Name,Bundle ID,Category,Developer,Location')
    expect(lines).toHaveLength(count + 1)

    // leaving a column out leaves it out, and with none left there is nothing to export
    await win.getByRole('button', { name: 'Export' }).click()
    await sheet.getByRole('radio', { name: 'App List (CSV)' }).click()
    for (const name of ['Name', 'Bundle ID', 'Category', 'Developer', 'Location']) {
      await sheet.getByRole('checkbox', { name }).uncheck()
    }
    await expect(sheet.getByRole('button', { name: 'Export…' })).toBeDisabled()
    await app.close()
  })

  test('cancelling the save dialog writes nothing and shows no error', async () => {
    const dir = exportDir()
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic', JIGGLE_EXPORT_DIR: 'cancel' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    await win.getByRole('button', { name: 'Export' }).click()
    const sheet = sheetOf(win)
    await sheet.getByRole('button', { name: 'Export…' }).click()
    await expect(sheet.getByRole('button', { name: 'Export…' })).toBeEnabled() // back from "busy"
    await expect(sheet.getByRole('alert')).toHaveCount(0)
    await expect(win.getByText(/^Exported to/)).toHaveCount(0)
    expect(readdirSync(dir)).toEqual([])
    await app.close()
  })
})

test.describe('Category overrides', () => {
  test('Change Category… shows with a dot, is listed and reset in Settings, and survives a relaunch', async () => {
    const userData = mkdtempSync(join(tmpdir(), 'jiggle-e2e-overrides-'))
    const open = async () => {
      const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic', JIGGLE_USER_DATA: userData })
      const win = await app.firstWindow()
      await win.getByRole('link', { name: 'Apps' }).click()
      return { app, win }
    }
    let { app, win } = await open()
    const row = win.getByRole('row').filter({ hasText: 'Unknown' }).first()
    const name = ((await row.getByRole('checkbox').getAttribute('aria-label')) ?? '').slice(7)
    const mine = win.getByRole('row').filter({ has: win.getByLabel(`Select ${name}`) })

    await mine.click({ button: 'right' })
    await win.getByRole('menuitem', { name: 'Change Category…' }).click()
    const sheet = win.getByRole('dialog', { name: /Change category of/ })
    await expect(sheet.getByRole('button', { name: 'Save' })).toBeDisabled()
    await sheet.getByLabel('Category').fill('Finance')
    await sheet.getByRole('button', { name: 'Save' }).click()
    await expect(sheet).toHaveCount(0)
    await expect(mine).toContainText('Finance')
    await expect(mine.getByTestId('override-dot')).toBeVisible()

    // Settings > Categories lists it, and Reset brings the App Store's answer back
    const opened = app.waitForEvent('window')
    await app.evaluate(({ Menu }) =>
      Menu.getApplicationMenu()!.getMenuItemById('settings')!.click()
    )
    const settings = await opened
    await settings.getByRole('tab', { name: 'Categories' }).click()
    await expect(settings.getByRole('listitem').filter({ hasText: name })).toContainText('Finance')
    await settings.getByRole('button', { name: `Reset ${name}` }).click()
    await expect(settings.getByText(/No changes yet/)).toBeVisible()
    await expect(mine).toContainText('Unknown')
    await expect(mine.getByTestId('override-dot')).toHaveCount(0)

    // set it again from the row's sheet (with Reset there), then relaunch
    await mine.click({ button: 'right' })
    await win.getByRole('menuitem', { name: 'Change Category…' }).click()
    await win.getByRole('combobox', { name: 'Category' }).fill('Finance')
    await win.getByRole('button', { name: 'Save' }).click()
    await expect(mine).toContainText('Finance')
    await app.close()
    ;({ app, win } = await open())
    await expect(
      win.getByRole('row').filter({ has: win.getByLabel(`Select ${name}`) })
    ).toContainText('Finance')
    await expect(win.getByTestId('override-dot')).toHaveCount(1)

    // the sheet's own Reset
    await win
      .getByRole('row')
      .filter({ has: win.getByLabel(`Select ${name}`) })
      .click({ button: 'right' })
    await win.getByRole('menuitem', { name: 'Change Category…' }).click()
    await win.getByRole('button', { name: 'Reset to App Store' }).click()
    await expect(win.getByTestId('override-dot')).toHaveCount(0)
    await app.close()
  })
})

test.describe('Color overrides', () => {
  test('Change Color… is used by the Color sort, listed in Settings, and kept after Clear Cache and a relaunch', async () => {
    const userData = mkdtempSync(join(tmpdir(), 'jiggle-e2e-colors-'))
    const env = { JIGGLE_MOCK_DEVICE: 'iphone-basic', JIGGLE_USER_DATA: userData }
    let app = await launch(env)
    let win = await app.firstWindow()
    await win.getByRole('link', { name: 'Apps' }).click()
    const mine = () => win.getByRole('row').filter({ has: win.getByLabel('Select Spotify') })
    const openSheet = async () => {
      await mine().click({ button: 'right' })
      await win.getByRole('menuitem', { name: 'Change Color…' }).click()
      return win.getByRole('dialog', { name: 'Change color of Spotify' })
    }

    let sheet = await openSheet()
    await expect(sheet).toContainText(/Spotify · now \w+/)
    await expect(sheet.getByRole('button', { name: 'Use Jiggle’s color' })).toHaveCount(0)
    // pick a color it doesn't already have
    const other = sheet.getByRole('group', { name: 'Color' }).locator('[aria-pressed="false"]')
    const chosen = (await other.last().innerText()).trim().toLowerCase()
    await other.last().click()
    await expect(sheet).toHaveCount(0)
    sheet = await openSheet()
    await expect(sheet).toContainText(`now ${chosen} (set by you`)
    await sheet.getByRole('button', { name: 'Cancel' }).click()

    const opened = app.waitForEvent('window')
    await app.evaluate(({ Menu }) =>
      Menu.getApplicationMenu()!.getMenuItemById('settings')!.click()
    )
    const settings = await opened
    await settings.getByRole('tab', { name: 'Privacy' }).click()
    await settings.getByRole('button', { name: 'Clear Cached Data…' }).click()
    await settings.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(settings.getByText('Cleared.')).toBeVisible()
    await settings.getByRole('tab', { name: 'Categories' }).click()
    await expect(settings.getByRole('listitem').filter({ hasText: 'Spotify' })).toContainText(
      `${chosen} color`
    )
    await app.close()

    app = await launch(env)
    win = await app.firstWindow()
    await win.getByRole('link', { name: 'Apps' }).click()
    sheet = await openSheet()
    await expect(sheet).toContainText(`now ${chosen} (set by you`)
    await sheet.getByRole('button', { name: 'Use Jiggle’s color' }).click()
    await expect(sheet).toHaveCount(0)
    sheet = await openSheet()
    await expect(sheet).not.toContainText('set by you')
    await sheet.getByRole('button', { name: 'Cancel' }).click()

    // the same menu works on an icon in the Organize preview
    await win.getByRole('link', { name: 'Organize' }).click()
    await win
      .getByRole('figure', { name: 'After' })
      .locator('[data-kind="app"]')
      .first()
      .click({ button: 'right' })
    await expect(win.getByRole('menuitem', { name: 'Change Color…' })).toBeVisible()
    await app.close()
  })
})

// Rename, Export and Delete of a saved layout.
async function cardAction(win: Page, layout: string, action: string): Promise<void> {
  await win.getByRole('button', { name: `More actions for ${layout}` }).click()
  await win.getByRole('menuitem', { name: action }).click()
}

test.describe('Cleanup', () => {
  test('lists 2 empty pages and 3 one-app folders, fixes what is ticked, and the badge and list clear', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    const win = await app.firstWindow()
    const link = win.getByRole('link', { name: /Cleanup/ })
    await expect(link.locator('.nav-badge')).toHaveText('5')

    await link.click()
    await expect(win.getByRole('heading', { name: '5 things to tidy up' })).toBeVisible()
    const boxes = win.getByRole('listitem').getByRole('checkbox')
    await expect(boxes).toHaveCount(5)
    await expect(win.getByRole('checkbox', { name: /is empty/ })).toHaveCount(2)
    await expect(win.getByRole('checkbox', { name: /has only 1 app/ })).toHaveCount(3)
    await expect(win.getByText('Move the app out and remove the folder')).toHaveCount(3)
    for (let i = 0; i < 5; i++) await expect(boxes.nth(i)).toBeChecked()

    // leave one folder alone: 4 things get fixed, 1 stays
    await win.getByRole('checkbox', { name: /Folder “Games”/ }).uncheck()
    await win.getByRole('button', { name: 'Apply to iPhone' }).click()
    const sheet = win.getByRole('dialog', { name: /Apply 4 fixes/ })
    await expect(sheet).toContainText('Move 2 apps out of one-app folders')
    await expect(sheet).toContainText('Remove 2 empty pages')
    await sheet.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(sheet.getByText(/Done! Sam's iPhone is tidy/)).toBeVisible()
    await sheet.getByRole('button', { name: 'Close' }).click()

    await expect(win.getByRole('heading', { name: '1 thing to tidy up' })).toBeVisible()
    await expect(link.locator('.nav-badge')).toHaveText('1')
    await expect(win.getByRole('button', { name: 'Apply to iPhone' })).toBeDisabled() // it is still unticked
    await win.getByRole('checkbox', { name: /Folder “Games”/ }).check()
    await win.getByRole('button', { name: 'Apply to iPhone' }).click()
    const again = win.getByRole('dialog', { name: /Apply 1 fix/ })
    await again.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(again.getByText(/Done!/)).toBeVisible()
    await again.getByRole('button', { name: 'Close' }).click()
    await expect(win.getByRole('heading', { name: 'Your home screen is tidy.' })).toBeVisible()
    await expect(link.locator('.nav-badge')).toHaveCount(0)
    await expect(win.getByRole('button', { name: 'Apply to iPhone' })).toHaveCount(0)
    await app.close()
  })

  test('files a new app into its category’s folder, even after the backup taken on connect', async () => {
    const userData = mkdtempSync(join(tmpdir(), 'jiggle-e2e-'))
    const { device, rawState } = JSON.parse(
      readFileSync('tests/fixtures/iphone-messy.json', 'utf8')
    )
    // An older backup from before two apps arrived. One has a folder waiting, the other has none.
    const arrived = ['com.example.bankone', 'com.example.cinema']
    const id = '01ARZ3NDEKTSV4RRFFQ69G5FAV'
    const dir = join(userData, 'devices', device.udid, 'snapshots')
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      join(dir, `${id}.json`),
      JSON.stringify({
        id,
        udid: device.udid,
        kind: 'auto-backup',
        name: null,
        reason: 'Manual backup',
        createdAt: '2026-01-01T00:00:00.000Z',
        osVersion: device.osVersion,
        deviceClass: 'iPhone',
        appCount: 0,
        pageCount: 0,
        rawState: rawState.map((page: { bundleIdentifier?: string }[]) =>
          page.filter((item) => !arrived.includes(item.bundleIdentifier ?? ''))
        )
      })
    )
    writeFileSync(join(userData, 'settings.json'), '{"backupOnConnect":true}')
    writeFileSync(
      join(userData, 'overrides.json'),
      JSON.stringify({
        'com.example.bankone': { name: 'Bank One', category: 'banking' },
        'com.example.cinema': { name: 'Cinema', category: 'Entertainment' }
      })
    )

    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy', JIGGLE_USER_DATA: userData })
    const win = await app.firstWindow()
    // The connect backup holds both new apps: the case that must not hide them.
    await win.getByRole('link', { name: 'History' }).click()
    await expect(win.getByText('Phone connected')).toBeVisible()

    await win.getByRole('link', { name: /Cleanup/ }).click()
    const mine = win.getByRole('checkbox', { name: /^New app:/ })
    await expect(mine).toHaveCount(1) // the other has no folder to go to
    await expect(win.getByText('Move into the folder “Banking”')).toBeVisible()
    // Banking is about to get a second app, so it is no longer a one-app folder.
    await expect(win.getByRole('checkbox', { name: /has only 1 app/ })).toHaveCount(2)

    for (const box of await win.getByRole('checkbox').all()) await box.uncheck()
    await mine.check()
    await win.getByRole('button', { name: 'Apply to iPhone' }).click()
    const sheet = win.getByRole('dialog', { name: /Apply 1 fix/ })
    await expect(sheet).toContainText('Move 1 new app into folders')
    await sheet.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(sheet.getByText(/Done!/)).toBeVisible()
    await sheet.getByRole('button', { name: 'Close' }).click()

    // Filed, and Banking now has two apps: only the other four things are left.
    await expect(win.getByRole('heading', { name: '4 things to tidy up' })).toBeVisible()
    await expect(mine).toHaveCount(0)
    await app.close()
  })

  test('a tidy phone shows the tidy state and no badge', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: /Cleanup/ }).click()
    await expect(win.getByRole('heading', { name: 'Your home screen is tidy.' })).toBeVisible()
    await expect(win.locator('.nav-badge')).toHaveCount(0)
    await app.close()
  })
})

test.describe('Uninstall apps', () => {
  const rowOf = (win: Page, name: string) =>
    win.getByRole('row').filter({ has: win.getByLabel(`Select ${name}`, { exact: true }) })

  test('names the apps, cancel keeps them, confirming removes them from the table and the phone', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Apps' }).click()
    const uninstall = win.getByRole('button', { name: 'Uninstall…' })
    await expect(uninstall).toHaveCount(0) // it comes with a selection

    // two user apps (not com.apple.*): the ones whose developer is not Apple and that are on a page
    const rows = win.getByRole('row').filter({ hasText: 'Unknown' })
    const names: string[] = []
    for (const i of [0, 1]) {
      const box = rows.nth(i).getByRole('checkbox')
      names.push(((await box.getAttribute('aria-label')) ?? '').slice(7))
      await box.check()
    }
    const total = Number((await win.getByText(/^\d+ apps$/).innerText()).split(' ')[0])
    await uninstall.click()
    const alert = win.getByRole('dialog', { name: /Uninstall 2 apps from Sam's iPhone\?/ })
    for (const n of names) await expect(alert).toContainText(n)
    await expect(alert).toContainText(' will be deleted with their data')
    await expect(alert).toContainText('restoring it can’t reinstall apps')

    await alert.getByRole('button', { name: 'Cancel' }).click()
    await expect(alert).toHaveCount(0)
    for (const n of names) await expect(rowOf(win, n)).toHaveCount(1)

    await uninstall.click()
    await alert.getByRole('button', { name: 'Uninstall', exact: true }).click()
    await expect(alert.getByText('Done! 2 apps uninstalled.')).toBeVisible()
    await alert.getByRole('button', { name: 'Close' }).click()
    for (const n of names) await expect(rowOf(win, n)).toHaveCount(0)
    await expect(win.getByText(`${total - 2} apps`, { exact: true })).toBeVisible()
    await expect(uninstall).toHaveCount(0) // the selection is cleared

    // the backup taken first is in History, named for it
    await win.getByRole('link', { name: 'History' }).click()
    await expect(win.getByText('Before uninstalling 2 apps')).toBeVisible()
    await app.close()
  })

  test('a built-in app can’t be removed: the action is off, and says why', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const win = await app.firstWindow()
    await win.getByRole('link', { name: 'Apps' }).click()
    await win.getByRole('row').filter({ hasText: 'Apple' }).first().getByRole('checkbox').check()
    await expect(win.getByRole('button', { name: 'Uninstall…' })).toBeDisabled()
    await expect(win.getByText('Built-in apps can’t be uninstalled.')).toBeVisible()
    await app.close()
  })
})

test.describe('Wi‑Fi', () => {
  test.skip(OS !== 'mac', 'Settings > Connection is only offered on a Mac')

  const openSettings = async (app: Awaited<ReturnType<typeof launch>>) => {
    const opened = app.waitForEvent('window')
    await app.evaluate(({ Menu }) =>
      Menu.getApplicationMenu()!.getMenuItemById('settings')!.click()
    )
    return opened
  }

  test('a phone over Wi‑Fi shows the Wi‑Fi badge; Settings > Connection turns Wi‑Fi on, says what it found, and keeps the choice', async () => {
    const env = {
      JIGGLE_MOCK_DEVICE: 'iphone-wifi',
      JIGGLE_USER_DATA: mkdtempSync(join(tmpdir(), 'jiggle-e2e-wifi-'))
    }
    let app = await launch(env)
    const win = await app.firstWindow()
    await expect(win.getByTestId('device-card')).toContainText('Wi‑Fi')
    await expect(win.getByTestId('device-card')).not.toContainText('USB')

    let settings = await openSettings(app)
    await settings.getByRole('tab', { name: 'Connection' }).click()
    const toggle = settings.getByLabel('Find devices on the same network')
    await expect(toggle).not.toBeChecked()
    await expect(settings.getByRole('region', { name: 'Devices' })).toHaveCount(0)
    await expect(
      settings.getByText('Show this iPhone when on Wi‑Fi', { exact: false })
    ).toBeVisible()
    await toggle.click()
    await expect(toggle).toBeChecked()
    const found = settings.getByRole('list', { name: 'Devices found' })
    await expect(found).toContainText("Sam's iPhone")
    await expect(found).toContainText('Paired · Wi‑Fi')
    await app.close()

    app = await launch(env)
    await app.firstWindow()
    settings = await openSettings(app)
    await settings.getByRole('tab', { name: 'Connection' }).click()
    await expect(settings.getByLabel('Find devices on the same network')).toBeChecked()
    await app.close()
  })

  test('with Wi‑Fi on and nothing found, Settings says so and Connect mentions the network', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'none' })
    const win = await app.firstWindow()
    await expect(win.getByText(/with a cable\./)).toBeVisible()
    const settings = await openSettings(app)
    await settings.getByRole('tab', { name: 'Connection' }).click()
    await settings.getByLabel('Find devices on the same network').click()
    await expect(settings.getByText('No devices found')).toBeVisible()
    await expect(win.getByText(/same Wi‑Fi network/)).toBeVisible()
    await app.close()
  })
})

test.describe('Copy Layout', () => {
  const menu = (app: Awaited<ReturnType<typeof launch>>, id: string) =>
    app.evaluate(
      ({ Menu }, itemId) => Menu.getApplicationMenu()!.getMenuItemById(itemId)!.click(),
      id
    )

  test('copies the iPhone’s arrangement onto the iPad: preview, summary, apply, backup', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-messy,ipad-widgets' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    await win.getByTestId('device-card').click()
    await win.getByRole('menuitemradio').filter({ hasText: 'iPad' }).click()
    await expect(win.locator('[data-frame="iPad"]')).toBeVisible()
    const iPadFirst = await win
      .getByTestId('page')
      .locator('[data-kind="app"]')
      .first()
      .getAttribute('title')

    await menu(app, 'copy-layout')
    const sheet = win.getByRole('dialog', { name: "Copy Layout to Sam's iPad" })
    await expect(sheet.getByLabel('Copy from')).toHaveValue(/^device:/)
    await expect(sheet.getByRole('option', { name: "Sam's iPhone (connected)" })).toHaveCount(1)
    // both mock devices have the same apps: the two lines that would count none are left out
    await expect(sheet.getByTestId('copy-summary').getByRole('listitem')).toHaveText([
      /^\d+ shared apps keep the iPhone order$/
    ])
    // a phone on the left and an iPad on the right
    await expect(sheet.locator('[data-frame="iPhone"]')).toBeVisible()
    await expect(sheet.locator('[data-frame="iPad"]')).toBeVisible()

    await sheet.getByRole('button', { name: 'Continue' }).click()
    const apply = win.getByRole('dialog', {
      name: /^Copy Sam's iPhone \(connected\) to Sam's iPad\?/
    })
    await apply.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(apply.getByText(/Done! Sam's iPad follows/)).toBeVisible()
    await apply.getByRole('button', { name: 'Close' }).click()
    await expect(sheet).toHaveCount(0)

    // the iPad now starts with the iPhone's first page; the widget page is still the first one (keep-pages)
    await expect(win.getByTestId('page').locator('[data-kind="widget"]').first()).toBeVisible()
    await win.getByRole('link', { name: 'History' }).click()
    await expect(win.getByText('Before copying a layout')).toBeVisible()
    expect(iPadFirst).toBeTruthy()
    await app.close()
  })

  test('a layout saved on another device works as the source, and a lone device has nothing to copy from', async () => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic,ipad-basic' })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    await menu(app, 'save-layout') // save "Work" on the iPhone (the active device)
    await win
      .getByRole('dialog', { name: 'Save Current Layout' })
      .getByLabel('Layout name')
      .fill('Work')
    await win
      .getByRole('dialog', { name: 'Save Current Layout' })
      .getByLabel('Layout name')
      .press('Enter')
    await expect(win.getByText('Saved layout “Work”')).toBeVisible()

    await win.getByTestId('device-card').click()
    await win.getByRole('menuitemradio').filter({ hasText: 'iPad' }).click()
    await menu(app, 'copy-layout')
    const sheet = win.getByRole('dialog', { name: "Copy Layout to Sam's iPad" })
    await sheet.getByLabel('Copy from').selectOption({ label: "Sam's iPhone · Work" })
    await expect(sheet.getByTestId('copy-summary')).toContainText('keep the iPhone order')
    await sheet.getByRole('button', { name: 'Cancel' }).click()
    await expect(sheet).toHaveCount(0)
    await app.close()

    const lone = await launch({ JIGGLE_MOCK_DEVICE: 'iphone-basic' })
    const w = await lone.firstWindow()
    await expect(w.getByTestId('page')).toBeVisible()
    await menu(lone, 'copy-layout')
    const empty = w.getByRole('dialog', { name: /^Copy Layout to/ })
    await expect(empty).toContainText('Connect another device or save a layout on it first.')
    await expect(empty.getByRole('button', { name: 'Continue' })).toBeDisabled()
    await lone.close()
  })
})

test.describe('reach and keyboard', () => {
  const open = async (fixture = 'iphone-basic') => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: fixture })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    return { app, win }
  }
  const menuItem = (app: Awaited<ReturnType<typeof launch>>, id: string) =>
    app.evaluate(({ Menu }, id) => Menu.getApplicationMenu()!.getMenuItemById(id)!.click(), id)

  test('a folder opens by click or keyboard, and Esc gives the focus back', async () => {
    const { app, win } = await open()
    const folder = win
      .getByTestId('page')
      .getByRole('button', { name: /^Open folder/ })
      .first()
    const panel = win.getByRole('dialog', { name: /^Folder / })
    await folder.click()
    await expect(panel).toBeVisible()
    await win.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await folder.focus()
    await win.keyboard.press('Enter')
    await expect(win.getByRole('button', { name: 'Close folder' })).toBeFocused()
    await win.keyboard.press('Escape')
    await expect(folder).toBeFocused()
    await app.close()
  })

  test('in Edit mode a folder can be opened and renamed with the keyboard, in a small window', async () => {
    const { app, win } = await open()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(960, 640))
    await startEditing(win)
    const cell = win.getByTestId('page').locator('[aria-roledescription]', {
      has: win.locator('[data-kind="folder"]')
    })
    await cell.first().focus()
    await win.keyboard.press('Enter')
    const rename = win.getByRole('button', { name: /^Rename folder/ })
    await rename.focus()
    await win.keyboard.press('Enter')
    await win.keyboard.press('Escape') // ends the renaming only
    await expect(rename).toBeFocused()
    await win.keyboard.press('Enter')
    await win.getByRole('textbox', { name: 'Folder name' }).fill('Typed')
    await win.keyboard.press('Enter')
    await expect(win.getByRole('button', { name: 'Rename folder Typed' })).toBeFocused()
    await win.keyboard.press('Escape')
    await expect(win.getByRole('dialog', { name: 'Folder Typed' })).toHaveCount(0)
    await expect(cell.first()).toBeFocused()
    // the edit actions are all inside the smallest window
    for (const name of ['Apply to iPhone', 'Discard'])
      await expect(win.getByRole('button', { name })).toBeInViewport({ ratio: 1 })

    // and Push moves the focus to each step's heading
    await win.getByRole('button', { name: 'Apply to iPhone' }).click()
    const sheet = win.getByRole('dialog', { name: /^Apply 1 change/ })
    await sheet.getByRole('button', { name: 'Apply' }).click()
    await expect(sheet.getByRole('heading', { name: /^Done!/ })).toBeFocused()
    await app.close()
  })

  test('⌘← in the search box leaves the page alone, and Edit > Find reaches it', async () => {
    const { app, win } = await open()
    const current = win.getByRole('group', { name: 'Pages' }).locator('[aria-current="page"]')
    await win.getByRole('button', { name: 'Next page' }).click()
    await expect(current).toHaveAttribute('aria-label', 'Page 2')
    await menuItem(app, 'find')
    const box = win.getByRole('searchbox', { name: 'Find an app' })
    await expect(box).toBeFocused()
    await box.press('ControlOrMeta+ArrowLeft')
    await expect(current).toHaveAttribute('aria-label', 'Page 2')
    const disabled = await app.evaluate(({ Menu }) =>
      Menu.getApplicationMenu()!
        .items.flatMap((i) => i.submenu?.items ?? [])
        .filter((i) => ['Select All', 'Find', 'Toggle Sidebar', 'Jiggle Help'].includes(i.label))
        .map((i) => [i.label, i.enabled])
    )
    expect(disabled).toEqual([
      ['Select All', true],
      ['Find', true]
    ])
    await app.close()
  })

  test('the app menu stays in the window and works with the keyboard', async () => {
    const { app, win } = await open()
    await win.getByRole('link', { name: 'Apps' }).click()
    const more = win.getByRole('button', { name: /^Actions for/ }).first()
    await more.focus()
    await win.keyboard.press('Enter')
    const menu = win.getByRole('menu')
    await expect(menu.getByRole('menuitem').first()).toBeFocused()
    await win.keyboard.press('ArrowDown')
    await expect(menu.getByRole('menuitem', { name: 'Change Category…' })).toBeFocused()
    await win.keyboard.press('End')
    await expect(menu.getByRole('menuitem', { name: 'Change Color…' })).toBeFocused()
    await win.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(more).toBeFocused()

    // opened in the bottom right corner, it turns the other way
    await win
      .locator('tbody tr')
      .first()
      .dispatchEvent('contextmenu', {
        clientX: (await win.evaluate('innerWidth')) as number,
        clientY: (await win.evaluate('innerHeight')) as number
      })
    await expect(menu).toBeInViewport({ ratio: 1 })
    await app.close()
  })

  test('Restore Last Backup in the menu asks in the window and shows the restore', async () => {
    const { app, win } = await open()
    await win.evaluate('window.jiggle.snapshots.list().then(() => 0)')
    await win.getByRole('link', { name: 'History' }).click()
    await win.getByRole('button', { name: 'Back Up Now' }).click()
    await expect(win.getByText(/^Backed up/)).toBeVisible()
    await menuItem(app, 'restore-last')
    const sheet = win.getByRole('dialog', { name: /^Restore “.*” to Sam's iPhone\?$/ })
    await expect(sheet.getByText(/^Backup from/)).toBeVisible()
    await sheet.getByRole('button', { name: 'Restore' }).click()
    await expect(sheet.getByRole('heading', { name: /^Done!/ })).toBeFocused()
    await app.close()
  })
})

test.describe('shared controls', () => {
  const open = async (fixture = 'iphone-basic') => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: fixture })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    return { app, win }
  }

  test('arrow keys move through a radio group; in a popover they don’t choose yet', async () => {
    const { app, win } = await open()
    await win.getByRole('link', { name: 'Organize' }).click()
    const sort = win.getByRole('radiogroup', { name: 'Sort by' })
    await sort.getByRole('radio', { name: 'A–Z' }).focus()
    await win.keyboard.press('ArrowRight')
    const category = sort.getByRole('radio', { name: 'Category' })
    await expect(category).toBeFocused()
    await expect(category).toHaveAttribute('aria-checked', 'true')
    await expect(sort.locator('[tabindex="0"]')).toHaveCount(1)
    await win.keyboard.press('End')
    await expect(sort.getByRole('radio', { name: 'Color' })).toBeFocused()
    await win.keyboard.press('ArrowRight') // round to the first
    await expect(sort.getByRole('radio', { name: 'A–Z' })).toBeFocused()

    await win.getByRole('button', { name: /^Widgets/ }).click()
    const widgets = win.getByRole('radiogroup', { name: 'Widgets' })
    const chosen = widgets.getByRole('radio', { checked: true })
    const before = await chosen.textContent()
    await chosen.focus()
    await win.keyboard.press('ArrowDown')
    await expect(widgets.locator(':focus')).not.toHaveText(before!)
    await expect(chosen).toHaveText(before!)
    const next = await widgets.locator(':focus').textContent()
    await win.keyboard.press('Enter')
    await expect(widgets).toBeHidden()
    await expect(win.getByRole('button', { name: /^Widgets/ })).toBeVisible()
    await win.getByRole('button', { name: /^Widgets/ }).click()
    await expect(chosen).toHaveText(next!)
    await app.close()
  })

  test('Settings tabs take the arrow keys and name their panel', async () => {
    const { app } = await open()
    const [settings] = await Promise.all([
      app.waitForEvent('window'),
      app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('settings')!.click())
    ])
    await settings.getByRole('tab', { name: 'General' }).focus()
    await settings.keyboard.press('ArrowRight')
    const second = settings.getByRole('tab', { name: 'Categories' })
    await expect(second).toBeFocused()
    await expect(second).toHaveAttribute('aria-selected', 'true')
    await expect(settings.getByRole('tabpanel', { name: 'Categories' })).toBeVisible()
    await app.close()
  })

  test('the device menu takes the arrow keys and gives the focus back', async () => {
    const { app, win } = await open('iphone-basic,ipad-basic')
    const card = win.getByTestId('device-card')
    await card.focus()
    await win.keyboard.press('Enter')
    const items = win.getByRole('menuitemradio')
    await expect(items.first()).toBeFocused()
    await win.keyboard.press('ArrowDown')
    await expect(items.nth(1)).toBeFocused()
    await win.keyboard.press('Escape')
    await expect(win.getByRole('menu')).toHaveCount(0)
    await expect(card).toBeFocused()
    // the card also closes what it opened, and a click elsewhere does too
    await card.click()
    await card.click()
    await expect(win.getByRole('menu')).toHaveCount(0)
    await card.click()
    await win.getByRole('heading', { name: 'Home Screen' }).click()
    await expect(win.getByRole('menu')).toHaveCount(0)
    await app.close()
  })

  test('while it writes, a dialog offers no Cancel, and an Undo starts on its heading', async () => {
    const { app, win } = await open()
    await win.getByRole('link', { name: 'Organize' }).click()
    await win.getByRole('button', { name: 'Apply to iPhone' }).click()
    const sheet = win.getByRole('dialog', { name: /^Apply A–Z/ })
    await sheet.getByRole('button', { name: 'Apply' }).click()
    await sheet.getByRole('button', { name: 'Close' }).click()
    // from here the restore never ends
    await app.evaluate(({ ipcMain }) => {
      const handlers = (
        ipcMain as unknown as { _invokeHandlers: Map<string, (...a: unknown[]) => unknown> }
      )._invokeHandlers
      handlers.set('apply:restore', () => new Promise(() => {}))
    })
    await win.getByRole('status').getByRole('button', { name: 'Undo' }).click()
    const undo = win.getByRole('dialog', { name: 'Undo the last change' })
    await expect(undo.getByRole('heading', { name: 'Restoring your backup…' })).toBeFocused()
    await expect(undo.getByText('This can’t be cancelled.')).toBeVisible()
    await expect(undo.getByRole('button')).toHaveCount(0)
    await win.keyboard.press('Escape')
    await expect(undo).toBeVisible()
    await app.close()
  })
})

test.describe('screen quality', () => {
  const open = async (env: Record<string, string> = { JIGGLE_MOCK_DEVICE: 'iphone-basic' }) => {
    const app = await launch(env)
    const win = await app.firstWindow()
    return { app, win }
  }

  test('Apps rows select like in Finder, and the bar says what a search hides', async () => {
    const { app, win } = await open()
    await win.getByRole('link', { name: 'Apps' }).click()
    const rows = win.locator('tbody tr')
    const selected = win.locator('tbody tr[aria-selected="true"]')
    const cell = (n: number) => rows.nth(n).getByRole('cell').nth(2)
    await cell(1).click()
    await expect(selected).toHaveCount(1)
    await cell(3).click() // a plain click picks this one alone
    await expect(selected).toHaveCount(1)
    await cell(6).click({ modifiers: ['Shift'] })
    await expect(selected).toHaveCount(4)
    await cell(4).click({ modifiers: ['ControlOrMeta'] })
    await expect(selected).toHaveCount(3)
    await rows
      .nth(8)
      .getByRole('checkbox')
      .click({ modifiers: ['Shift'] }) // from the ⌘-clicked row
    await expect(selected).toHaveCount(6) // rows 3 to 8

    await win.getByRole('searchbox', { name: 'Search apps' }).fill('zzzz')
    await expect(win.getByTestId('summary')).toContainText('6 hidden by search')
    await win.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(win.getByTestId('summary')).toHaveCount(0)
    await win.getByRole('button', { name: 'Clear Search' }).click()

    const all = win.getByRole('checkbox', { name: 'Select all' })
    await all.check()
    await expect(selected).toHaveCount(await rows.count())
    await rows.first().getByRole('checkbox').uncheck()
    await expect(all).toBeChecked({ indeterminate: true })
    await all.click()
    await all.click()
    await expect(selected).toHaveCount(0)
    await app.close()
  })

  test('a Cleanup row ticks as a whole, shows which thing it means, and Select all works', async () => {
    const { app, win } = await open({ JIGGLE_MOCK_DEVICE: 'iphone-messy' })
    await win.getByRole('link', { name: /Cleanup/ }).click()
    const item = win.getByRole('listitem').filter({ hasText: 'Folder “Games”' })
    await item.getByText(/has only 1 app/).click()
    await expect(item.getByRole('checkbox')).not.toBeChecked()
    await expect(item.locator('[data-found]')).toHaveCount(1)
    await expect(win.getByTestId('summary')).toHaveText('4 of 5 fixes selected')
    const all = win.getByRole('checkbox', { name: 'Select all' })
    await expect(all).toBeChecked({ indeterminate: true })
    await all.click()
    await expect(win.getByTestId('summary')).toHaveText('5 of 5 fixes selected')
    await all.click()
    const apply = win.getByRole('button', { name: 'Apply to iPhone' })
    await expect(apply).toBeDisabled()
    await expect(apply).toHaveAccessibleDescription('Tick at least one to apply.')
    await app.close()
  })

  test('with no phone, History says whose each backup is, and why its buttons are off', async () => {
    const userData = mkdtempSync(join(tmpdir(), 'jiggle-e2e-'))
    const { rawState } = JSON.parse(readFileSync('tests/fixtures/iphone-basic.json', 'utf8'))
    const write = (udid: string, n: number, extra: Record<string, string>) => {
      const dir = join(userData, 'devices', udid, 'snapshots')
      mkdirSync(dir, { recursive: true })
      const id = `01ARZ3NDEKTSV4RRFFQ69G5FA${n}`
      writeFileSync(
        join(dir, `${id}.json`),
        JSON.stringify({
          id,
          udid,
          kind: 'auto-backup',
          name: null,
          reason: 'Manual backup',
          createdAt: `2026-01-0${n}T10:00:00.000Z`,
          osVersion: '26.1',
          deviceClass: 'iPhone',
          appCount: 3,
          pageCount: 1,
          rawState,
          ...extra
        })
      )
    }
    write('AAAA-1111', 1, { deviceName: 'Work phone' })
    write('BBBB-2222', 2, {}) // from before Jiggle kept the name
    const { app, win } = await open({ JIGGLE_MOCK_DEVICE: 'none', JIGGLE_USER_DATA: userData })
    await win.getByRole('link', { name: 'History' }).click()
    await expect(win.getByRole('listitem').filter({ hasText: 'Work phone ·' })).toHaveCount(1)
    await expect(win.getByRole('listitem').filter({ hasText: 'iPhone …2222 ·' })).toHaveCount(1)
    for (const name of ['Back Up Now', 'Import Layout…', 'Restore'])
      await expect(win.getByRole('button', { name }).first()).toHaveAccessibleDescription(
        /No iPhone or iPad connected/
      )
    // one backup of each: nothing to compare either with
    await expect(win.getByRole('button', { name: /^Compare/ })).toHaveCount(0)
    await app.close()
  })

  test('a saved layout keeps its rarer actions in a menu, Delete last', async () => {
    const { app, win } = await open()
    await expect(win.getByTestId('page')).toBeVisible()
    await win.evaluate(
      'window.jiggle.device.list().then((d) => window.jiggle.snapshots.saveLayout(d[0].udid, "Trip"))'
    )
    await win.getByRole('link', { name: 'History' }).click()
    const more = win.getByRole('button', { name: 'More actions for Trip' })
    await more.click()
    await expect(win.getByRole('menuitem')).toHaveText(['Rename…', 'Export…', 'Delete…'])
    await win.keyboard.press('Escape')
    await expect(more).toBeFocused()
    await more.click()
    await more.click() // the same button closes it
    await expect(win.getByRole('menu')).toHaveCount(0)
    await app.close()
  })

  test('Settings keeps a bad region with the rule beside it, and says when saving fails', async () => {
    const { app } = await open()
    const [settings] = await Promise.all([
      app.waitForEvent('window'),
      app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.getMenuItemById('settings')!.click())
    ])
    await settings.getByRole('tab', { name: 'Categories' }).click()
    const region = settings.getByLabel('App Store region')
    await region.fill('x1')
    await region.blur()
    await expect(region).toHaveValue('x1')
    await expect(settings.getByRole('alert')).toContainText('Enter two letters')
    await region.fill('br')
    await expect(settings.getByRole('alert')).toHaveCount(0)

    await settings.getByRole('tab', { name: 'General' }).click()
    // the help under the backup switch sits below its label
    const label = (await settings.getByText('Back up when a device connects').boundingBox())!
    const help = (await settings.getByText(/^Only if its layout changed/).boundingBox())!
    expect(help.y).toBeGreaterThanOrEqual(label.y + label.height)

    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('settings:set')
      ipcMain.handle('settings:set', () => {
        throw new Error('disk full')
      })
    })
    await settings.getByText('Back up when a device connects').click()
    await expect(settings.getByRole('alert')).toContainText('Jiggle couldn’t save your settings.')
    await settings.getByRole('tab', { name: 'Privacy' }).click()
    await expect(settings.getByRole('alert')).toHaveCount(0)
    await app.close()
  })

  test('a message stays clear of the bottom bar, and waits while it is pointed at', async () => {
    const { app, win } = await open()
    await expect(win.getByTestId('page')).toBeVisible()
    await win.getByRole('link', { name: 'Organize' }).click()
    await expect(win.getByRole('button', { name: 'Apply to iPhone' })).toBeVisible()
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]!.webContents.send('toast', 'A short message')
    )
    const message = win.getByText('A short message')
    await expect(message).toBeVisible()
    const toast = (await message.boundingBox())!
    const bar = (await win.locator('[data-bottom-bar]').boundingBox())!
    expect(toast.y + toast.height).toBeLessThanOrEqual(bar.y)
    await message.hover()
    await win.waitForTimeout(4500) // longer than it stays by itself
    await expect(message).toBeVisible()
    await win.mouse.move(2, 2)
    await expect(message).toHaveCount(0, { timeout: 4000 })
    await app.close()
  })

  test('Organize says in words why one category per page is off', async () => {
    const { app, win } = await open()
    await win.getByRole('link', { name: 'Organize' }).click()
    await win.getByRole('radio', { name: 'Category' }).click()
    await win.getByRole('button', { name: /^Folders/ }).click()
    await win
      .getByRole('radiogroup', { name: 'Folders' })
      .getByRole('radio', { name: 'Category' })
      .click()
    const chip = win.getByRole('checkbox', { name: 'One category per page' })
    await expect(chip).toBeDisabled()
    await expect(chip).toHaveAccessibleDescription(
      'One category per page isn’t available with category folders.'
    )
    await app.close()
  })
})

test.describe('polish and motion', () => {
  const open = async (fixture = 'iphone-basic') => {
    const app = await launch({ JIGGLE_MOCK_DEVICE: fixture })
    const win = await app.firstWindow()
    await expect(win.getByTestId('page')).toBeVisible()
    return { app, win }
  }
  const animations = (win: Page, selector: string) =>
    win.evaluate(`document.querySelector('${selector}').getAnimations().length`)

  test('in the Apply dialog each change has an icon and a note has none', async () => {
    const { app, win } = await open('iphone-messy')
    await win.getByRole('link', { name: 'Apps' }).click()
    await win
      .getByRole('row', { name: /Page \d/ })
      .first()
      .getByRole('checkbox')
      .check()
    await win.getByRole('button', { name: /^Send to App Library/ }).click()
    const lines = win.getByRole('dialog', { name: /^Send 1 app/ }).getByRole('listitem')
    await expect(lines).toHaveCount(2)
    await expect(lines.first().locator('svg')).toHaveCount(1)
    await expect(lines.last()).toContainText('They stay installed')
    await expect(lines.last().locator('svg')).toHaveCount(0)
    await app.close()
  })

  test('while editing, the hint is by the phone, and Fit undoes a zoom', async () => {
    const { app, win } = await open()
    const hint = win.getByText(/drop an app on another to make a folder/)
    await expect(hint).toHaveCount(0)
    await startEditing(win)
    const zoom = win.getByRole('slider', { name: 'Zoom' })
    const fitted = await zoom.inputValue()
    const fit = win.getByRole('button', { name: 'Fit' })
    await expect(fit).toHaveCount(0)
    await zoom.fill('100')
    await fit.click()
    await expect(zoom).toHaveValue(fitted)
    await expect(fit).toHaveCount(0)
    await app.close()
  })

  test('Organize shows the pages a sort removes, and fits a narrow window', async () => {
    const { app, win } = await open('iphone-messy')
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(960, 640))
    await win.getByRole('link', { name: 'Organize' }).click()
    const removed = win.getByRole('tab', { name: /, removed$/ })
    await expect(removed.first()).toBeVisible()
    await removed.last().click()
    await expect(win.getByText('Page removed')).toBeVisible()

    // the longest values the options can show, and the bar is still one line
    await win.getByRole('radio', { name: 'Color' }).click()
    for (const [chip, choice] of [
      ['Widgets', 'Sort widget pages too'],
      ['Folders', 'Developer']
    ] as const) {
      await win.getByRole('button', { name: new RegExp(`^${chip}`) }).click()
      await win.getByRole('radiogroup', { name: chip }).getByRole('radio', { name: choice }).click()
      await win.keyboard.press('Escape')
    }
    // Linux draws text wider than a Mac does: it has to fit with a wide font too
    await win.evaluate(
      `document.documentElement.style.setProperty('--font', 'Verdana, "DejaVu Sans", sans-serif')`
    )
    const pages = win.getByRole('button', { name: /^Color pages/ })
    await expect(pages.getByText('Pages', { exact: true })).toBeVisible()
    await expect(win.getByRole('checkbox', { name: 'Highlight moves' })).toBeVisible()
    const bar = await pages.evaluate(
      (el) =>
        (el as unknown as { parentElement: { offsetHeight: number } }).parentElement.offsetHeight
    )
    expect(bar).toBeLessThanOrEqual(44)
    await app.close()
  })

  test('the dragged copy stays under the pointer when the phone is zoomed out', async () => {
    const { app, win } = await open()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(960, 640))
    // the window has its new size before Edit mode takes its share of it
    await expect.poll(() => win.evaluate('innerHeight')).toBeLessThanOrEqual(640)
    await startEditing(win)
    const icons = win.getByTestId('page').locator('[data-kind="app"] > :first-child')
    const centre = async (loc: ReturnType<Page['locator']>) => {
      const box = (await loc.boundingBox())!
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    }
    const from = await centre(icons.nth(0))
    const to = await centre(icons.nth(5))
    await win.mouse.move(from.x, from.y)
    await win.mouse.down()
    await win.mouse.move(to.x, to.y, { steps: 10 })
    const copy = win.locator('[class*="dragLayer"] [data-kind] > :first-child')
    await expect.poll(async () => Math.abs((await centre(copy)).x - to.x)).toBeLessThan(4)
    await win.mouse.up()
    await app.close()
  })

  test('menus grow in for the pointer, and are just there for the keyboard', async () => {
    const { app, win } = await open()
    await win.getByRole('link', { name: 'Apps' }).click()
    const more = win.getByRole('button', { name: /^Actions for/ }).first()
    await more.click()
    expect(await animations(win, '[role=menu]')).toBe(1)
    await win.keyboard.press('Escape')
    await win.getByRole('searchbox').focus()
    await win.keyboard.press('Shift+Tab') // the keyboard has been used: focus is shown from here
    await more.focus()
    await win.keyboard.press('Enter')
    await expect(win.getByRole('menu')).toBeVisible()
    expect(await animations(win, '[role=menu]')).toBe(0)
    await app.close()
  })

  test('a message leaves in its own time, and can’t be used on the way out', async () => {
    const { app, win } = await open()
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]!.webContents.send('toast', 'Going soon')
    )
    await expect(win.getByText('Going soon')).toBeVisible()
    await win.evaluate(`new Promise((done) => {
      new MutationObserver((_, seen) => {
        const leaving = document.querySelector('[data-leaving]')
        if (!leaving) return
        seen.disconnect()
        window.left = { inert: leaving.inert, hidden: leaving.getAttribute('aria-hidden') }
        done()
      }).observe(document.body, { subtree: true, attributes: true })
    })`)
    expect(await win.evaluate('window.left')).toEqual({ inert: true, hidden: 'true' })
    await expect(win.getByText('Going soon')).toHaveCount(0)
    await app.close()
  })
})
