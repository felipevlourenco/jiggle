// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ToolbarSlotContext } from '../../components/ToolbarSlot'
import { MOCK_APPS, mockUninstall } from '../../dev/appsMocks'
import { AppsScreen, type AppsScreenProps } from '../AppsScreen'

beforeAll(() => {
  // jsdom has no modal dialogs: opening one is setting `open`
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
})
afterEach(cleanup)

const text = (el: HTMLElement): string => el.textContent ?? ''
const device = { udid: 'u1', name: 'Sam’s iPhone', deviceClass: 'iPhone' as const }

function setup(over: Partial<AppsScreenProps> = {}) {
  const props: AppsScreenProps = {
    device,
    status: 'ready',
    rows: MOCK_APPS,
    lookup: 'idle',
    pinned: new Set(),
    onRetry: vi.fn(),
    onRetryLookup: vi.fn(),
    onExport: vi.fn(),
    onPin: vi.fn(),
    onSetCategory: vi.fn(async () => ({ ok: true as const })),
    onResetCategory: vi.fn(async () => ({ ok: true as const })),
    uninstall: mockUninstall,
    sendSheet: (list, close) => (
      <div role="dialog" aria-label="Apply">
        {list.map((r) => r.name).join(', ')}
        <button onClick={close}>Close sheet</button>
      </div>
    ),
    ...over
  }
  // the toolbar's slot, where the search box and Export go
  const slot = document.createElement('div')
  document.body.append(slot)
  render(
    <ToolbarSlotContext.Provider value={slot}>
      <AppsScreen {...props} />
    </ToolbarSlotContext.Provider>
  )
  return props
}

const nameOf = (r: HTMLElement): string => r.querySelector('.ap-ellip')?.textContent ?? ''
const names = (): string[] => screen.getAllByRole('row').slice(1).map(nameOf)
const row = (name: string): HTMLElement =>
  screen.getAllByRole('row').find((r) => nameOf(r) === name)!

describe('the table', () => {
  it('lists the apps by name, and counts them', () => {
    setup()
    expect(names()[0]).toBe('Airbnb')
    expect(names()).toHaveLength(14)
    expect(text(screen.getByRole('status'))).toContain('14 apps')
  })

  it('sorts by a column, the other way on a second click', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: /^Category/ }))
    expect(screen.getByRole('columnheader', { name: /Category/ }).getAttribute('aria-sort')).toBe(
      'ascending'
    )
    expect(names()[0]).toBe('Slack') // Business comes first of the categories
    fireEvent.click(screen.getByRole('button', { name: /^Category/ }))
    expect(names()[0]).toBe('Weather') // and Weather last
  })

  it('filters by where an app is, by category and by search, and says so in the count', () => {
    setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Folders' }))
    expect(names()).toEqual(['Calculator', 'Revolut'])
    expect(text(screen.getByRole('status'))).toContain('2 of 14 apps')
    fireEvent.click(screen.getByRole('radio', { name: 'All' }))
    fireEvent.click(screen.getByRole('button', { name: /All categories/ }))
    fireEvent.click(screen.getByRole('radio', { name: 'Travel' }))
    expect(names()).toHaveLength(2)
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search apps' }), {
      target: { value: 'nederlandse' }
    })
    expect(names()).toHaveLength(1)
  })

  it('finds an app by its bundle ID too', () => {
    setup()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'tinyspeck' } })
    expect(names()).toEqual(['Slack'])
  })

  it('says when nothing matches, and Clear Search brings the list back', () => {
    setup()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'xyz' } })
    expect(screen.getByText('No apps match ‘xyz’')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Clear Search' }))
    expect(names()).toHaveLength(14)
  })

  it('focuses the search box on ⌘F', () => {
    setup()
    fireEvent.keyDown(window, { key: 'f', metaKey: true })
    expect(document.activeElement).toBe(screen.getByRole('searchbox'))
  })
})

describe('selecting', () => {
  it('a click picks one row, ⌘ adds one, shift picks a range', () => {
    setup()
    fireEvent.click(row('Airbnb'))
    expect(text(screen.getByRole('toolbar', { name: 'Selected apps' }))).toContain('1 selected')
    fireEvent.click(row('Duolingo'), { metaKey: true })
    expect(text(screen.getByRole('toolbar'))).toContain('2 selected')
    fireEvent.click(row('Google Maps'), { shiftKey: true })
    expect(text(screen.getByRole('toolbar'))).toContain('3 selected') // Duolingo to Google Maps
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }))
    expect(screen.queryByRole('toolbar')).toBeNull()
  })

  it('the header box picks everything in the list, and a filter leaves the rest alone', () => {
    setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Folders' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }))
    expect(text(screen.getByRole('toolbar'))).toContain('2 selected')
    fireEvent.click(screen.getByRole('radio', { name: 'All' }))
    expect(text(screen.getByRole('toolbar'))).toContain('2 selected')
  })

  it('Pin acts on the whole pick, and says Unpin when all are pinned', () => {
    const props = setup({ pinned: new Set(['notion.id']) })
    fireEvent.click(row('Notion'))
    expect(screen.getByRole('button', { name: 'Unpin' })).toBeTruthy()
    fireEvent.click(row('Slack'), { metaKey: true })
    fireEvent.click(screen.getByRole('button', { name: 'Pin' }))
    expect(props.onPin).toHaveBeenCalledWith(expect.arrayContaining([expect.anything()]), true)
  })

  it('a built-in app can not be uninstalled, and the bar says why', () => {
    setup()
    fireEvent.click(row('Calendar'))
    expect((screen.getByRole('button', { name: 'Uninstall…' }) as HTMLButtonElement).disabled).toBe(
      true
    )
    expect(text(screen.getByRole('toolbar'))).toContain('Built-in apps can’t be uninstalled.')
  })

  it('an app in the dock or the Library stays out of Send to App Library', () => {
    setup()
    fireEvent.click(row('Airbnb'))
    fireEvent.click(row('Duolingo'), { metaKey: true }) // Duolingo is in the App Library already
    expect(text(screen.getByRole('toolbar'))).toContain('Sends 1 of 2')
    fireEvent.click(screen.getByRole('button', { name: 'Send to App Library' }))
    expect(text(screen.getByRole('dialog', { name: 'Apply' }))).toContain('Airbnb')
    expect(text(screen.getByRole('dialog', { name: 'Apply' }))).not.toContain('Duolingo')
    fireEvent.click(screen.getByRole('button', { name: 'Close sheet' }))
    expect(screen.queryByRole('toolbar')).toBeNull()
  })

  it('with an iOS too old to change, the bar can only be cleared', () => {
    setup({ readOnly: true })
    fireEvent.click(row('Airbnb'))
    for (const name of ['Pin', 'Send to App Library', 'Change Category…', 'Uninstall…'])
      expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true)
    expect(text(screen.getByRole('toolbar'))).toContain('turned off for this iOS version')
  })
})

describe('the Uninstall alert', () => {
  it('names the apps, waits for a yes, then reports and clears the pick', async () => {
    const run = vi.fn(async (ids: string[]) => ({ ok: true as const, removed: ids.length }))
    setup({ uninstall: { run, onProgress: () => () => {} } })
    fireEvent.click(row('Strava'))
    fireEvent.click(row('Airbnb'), { metaKey: true })
    fireEvent.click(screen.getByRole('button', { name: 'Uninstall…' }))
    const alert = screen.getByRole('alertdialog')
    expect(text(alert)).toContain('Uninstall 2 apps from Sam’s iPhone?')
    expect(text(alert)).toContain('Airbnb and Strava will be deleted with their data')
    expect(run).not.toHaveBeenCalled()
    fireEvent.click(within(alert).getByRole('button', { name: 'Uninstall' }))
    await screen.findByText('Done! 2 apps uninstalled.')
    expect(run).toHaveBeenCalledWith(['com.airbnb.app', 'com.strava.stravaride'])
    // The result is a new dialog: its text is there a moment before it opens, and only then is it a button.
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('toolbar')).toBeNull()
  })

  it('Cancel keeps the pick and deletes nothing', () => {
    const run = vi.fn()
    setup({ uninstall: { run, onProgress: () => () => {} } })
    fireEvent.click(row('Strava'))
    fireEvent.click(screen.getByRole('button', { name: 'Uninstall…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(run).not.toHaveBeenCalled()
    expect(text(screen.getByRole('toolbar'))).toContain('1 selected')
  })

  it('says what went wrong when the phone refuses', async () => {
    setup({
      uninstall: {
        run: async () => ({ ok: false as const, removed: 1, message: 'The phone is locked.' }),
        onProgress: () => () => {}
      }
    })
    fireEvent.click(row('Strava'))
    fireEvent.click(row('Airbnb'), { metaKey: true })
    fireEvent.click(screen.getByRole('button', { name: 'Uninstall…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Uninstall' }))
    expect(text(await screen.findByRole('alert'))).toContain(
      'The phone is locked. 1 app had been removed.'
    )
  })
})

describe('Change Category', () => {
  it('shows the current one checked and applies a choice to the whole pick', async () => {
    const props = setup()
    fireEvent.click(row('Revolut'))
    fireEvent.click(screen.getByRole('button', { name: 'Change Category…' }))
    const pop = screen.getByRole('dialog', { name: 'Category for Revolut' })
    expect(within(pop).getByRole('radio', { name: 'Finance' }).getAttribute('aria-checked')).toBe(
      'true'
    )
    expect(text(pop)).toContain('App Store category: Finance')
    fireEvent.click(within(pop).getByRole('radio', { name: 'Travel' }))
    await waitFor(() =>
      expect(props.onSetCategory).toHaveBeenCalledWith(
        [expect.objectContaining({ name: 'Revolut' })],
        'Travel'
      )
    )
    fireEvent.click(within(pop).getByRole('button', { name: 'Done' }))
    expect(screen.queryByRole('dialog', { name: /Category for/ })).toBeNull()
  })

  it('offers a reset only for an app whose category the person changed', () => {
    const rows = MOCK_APPS.map((r) =>
      r.name === 'Slack' ? { ...r, categorySource: 'override' as const } : r
    )
    setup({ rows })
    fireEvent.click(row('Airbnb'))
    fireEvent.click(screen.getByRole('button', { name: 'Change Category…' }))
    expect(screen.queryByRole('button', { name: 'Reset to App Store category' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    fireEvent.click(row('Slack'))
    fireEvent.click(screen.getByRole('button', { name: 'Change Category…' }))
    expect(screen.getByRole('button', { name: 'Reset to App Store category' })).toBeTruthy()
  })

  it('shows a refusal in the popover', async () => {
    setup({ onSetCategory: async () => ({ ok: false as const, message: 'Could not save.' }) })
    fireEvent.click(row('Revolut'))
    fireEvent.click(screen.getByRole('button', { name: 'Change Category…' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Travel' }))
    expect(text(await screen.findByRole('alert'))).toContain('Could not save.')
  })
})

describe('the states that are not the table', () => {
  it('while it loads, shows placeholders and turns the controls off', () => {
    setup({ status: 'loading', rows: [] })
    expect(screen.queryByRole('checkbox', { name: /Select Airbnb/ })).toBeNull()
    expect((screen.getByRole('searchbox') as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('radio', { name: 'Folders' }) as HTMLButtonElement).disabled).toBe(
      true
    )
  })

  it('when the phone will not say, offers Try Again', () => {
    const props = setup({ status: 'error', rows: [] })
    expect(text(screen.getByRole('alert'))).toContain('Couldn’t read the app list')
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(props.onRetry).toHaveBeenCalled()
  })

  it('offline, the categories are a warning with Try Again; the table stays', () => {
    const props = setup({ lookup: 'offline' })
    expect(screen.getByText(/You’re offline/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(props.onRetryLookup).toHaveBeenCalled()
    expect(names()).toHaveLength(14)
  })

  it('says it is looking up categories while it does', () => {
    setup({ lookup: 'running' })
    expect(screen.getByText('Looking up categories…')).toBeTruthy()
  })

  it('has its own message when the phone has no apps', () => {
    setup({ rows: [] })
    expect(screen.getByText('No apps to show')).toBeTruthy()
  })
})
