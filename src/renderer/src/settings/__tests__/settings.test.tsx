// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings } from '@shared/types'
import { SettingsWindow } from '../SettingsWindow'

const SETTINGS: Settings = {
  theme: 'system',
  storefront: 'nl',
  backupRetention: 50,
  categoryLookupEnabled: true,
  updateCheckEnabled: true,
  backupOnConnect: false,
  wifiEnabled: false,
  showDock: true,
  highlightMoves: true
}

const api = {
  settings: {
    get: vi.fn(async () => SETTINGS),
    set: vi.fn(async (patch: Partial<Settings>) => ({ ...SETTINGS, ...patch })),
    clearCache: vi.fn(async () => {}),
    onChanged: () => () => {}
  },
  apps: {
    overrides: vi.fn(async () => [{ bundleId: 'a', name: 'Revolut', category: 'Finance' }]),
    colorOverrides: vi.fn(async () => [{ bundleId: 'b', name: 'Spotify', color: 'green' }]),
    resetCategory: vi.fn(async () => {}),
    setColor: vi.fn(async () => {}),
    onChanged: () => () => {}
  },
  device: { list: vi.fn(async () => []), onChanged: () => () => {} }
}

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(window, { jiggle: api })
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
})
afterEach(cleanup)

const show = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <SettingsWindow />
    </QueryClientProvider>
  )
const tab = async (name: string) => fireEvent.click(await screen.findByRole('tab', { name }))

describe('the Settings window', () => {
  it('a failed save says so, and Try Again sends the same change', async () => {
    api.settings.set.mockRejectedValueOnce(new Error('disk full'))
    show()
    const dock = await screen.findByRole('switch', { name: 'Show the dock' })
    fireEvent.click(dock)
    expect((await screen.findByRole('alert')).textContent).toContain('couldn’t save your settings')
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(api.settings.set).toHaveBeenLastCalledWith({ showDock: false })
  })

  it('has no switch that would skip the backup before a change', async () => {
    show()
    await screen.findByText('Jiggle backs up before every change.')
    expect(screen.queryByRole('switch', { name: /before every change/i })).toBeNull()
  })

  it('Reset All Changes asks first, then resets each one', async () => {
    show()
    await tab('Categories')
    fireEvent.click(await screen.findByRole('button', { name: 'Reset All Changes' }))
    expect(api.apps.resetCategory).not.toHaveBeenCalled()
    const alert = screen.getByRole('alertdialog', { name: 'Reset all your changes?' })
    fireEvent.click(within(alert).getByRole('button', { name: 'Reset All' }))
    await vi.waitFor(() => expect(api.apps.setColor).toHaveBeenCalledWith('b', 'Spotify', null))
    expect(api.apps.resetCategory).toHaveBeenCalledWith('a')
  })

  it('no changes yet', async () => {
    api.apps.overrides.mockResolvedValueOnce([])
    api.apps.colorOverrides.mockResolvedValueOnce([])
    show()
    await tab('Categories')
    expect(await screen.findByText('No changes yet.')).toBeTruthy()
  })

  it('clearing the cache asks first', async () => {
    show()
    await tab('Privacy')
    fireEvent.click(await screen.findByRole('button', { name: 'Clear Cached Data…' }))
    expect(api.settings.clearCache).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(await screen.findByText('Cleared.')).toBeTruthy()
  })
})
