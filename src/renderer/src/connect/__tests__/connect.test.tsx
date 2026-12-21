// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Device } from '@shared/types'
import { CONNECT_MOCKS } from '../../dev/connectMocks'
import { ShellView } from '../../shell/GlassShell'
import { ConnectScreen } from '../ConnectScreen'
import { connectViewOf, isUsable } from '../connectView'

afterEach(cleanup)

const phone: Device = {
  udid: 'u1',
  name: 'Sam’s iPhone',
  productType: 'iPhone16,1',
  modelName: 'iPhone 15 Pro',
  deviceClass: 'iPhone',
  osVersion: '18.1',
  connection: 'usb',
  state: 'ready'
}

describe('connectViewOf', () => {
  it('turns each device state into a scene', () => {
    const scene = (state: Device['state']) => connectViewOf({ ...phone, state }, 'ready').scene
    expect(scene('ready')).toBe('connected')
    expect(scene('locked')).toBe('locked')
    expect(scene('trust-pending')).toBe('trust-pending')
    expect(scene('trust-declined')).toBe('trust-declined')
    expect(scene('unsupported-os')).toBe('unsupported')
    expect(scene('error')).toBe('error')
  })

  it('no device is "none"; a failed engine beats everything', () => {
    expect(connectViewOf(undefined, 'ready').scene).toBe('none')
    expect(connectViewOf(phone, 'failed').scene).toBe('engine-error')
    expect(connectViewOf(undefined, 'no-usb-service').noUsbService).toBe(true)
  })

  it('only a ready device, or a read-only one the person accepted, is usable', () => {
    const view = (state: Device['state']) => connectViewOf({ ...phone, state }, 'ready')
    expect(isUsable(view('ready'), false)).toBe(true)
    expect(isUsable(view('unsupported-os'), false)).toBe(false)
    expect(isUsable(view('unsupported-os'), true)).toBe(true)
    expect(isUsable(view('locked'), true)).toBe(false)
  })
})

describe('Connect screen', () => {
  const noop = () => {}
  const show = (scene: string, extra = {}) =>
    render(
      <ConnectScreen
        view={CONNECT_MOCKS.find((m) => m.scene === scene)!.view}
        onCheckAgain={noop}
        onContinueReadOnly={noop}
        {...extra}
      />
    )

  it('every scene says something and has no empty heading', () => {
    for (const m of CONNECT_MOCKS) {
      const { container, unmount } = render(
        <ConnectScreen view={m.view} onCheckAgain={noop} onContinueReadOnly={noop} />
      )
      expect(container.querySelector('h2')!.textContent, m.scene).not.toBe('')
      unmount()
    }
  })

  it('locked: step 2 is the current one', () => {
    show('locked')
    expect(screen.getByRole('heading').textContent).toBe('Unlock Sam’s iPhone to continue')
    const current = screen.getAllByRole('listitem').filter((li) => li.getAttribute('aria-current'))
    expect(current.map((li) => li.textContent)).toEqual(['2Now: Unlock your iPhone'])
  })

  it('trust declined: the last step failed, and Try Again checks again', () => {
    const onCheckAgain = vi.fn()
    show('trust-declined', { onCheckAgain })
    expect(screen.getByText(/Failed:/).parentElement!.textContent).toContain('Tap Trust')
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(onCheckAgain).toHaveBeenCalled()
  })

  it('checking turns the button off', () => {
    show('none', { checking: true })
    expect(screen.getByRole('button', { name: 'Checking…' })).toHaveProperty('disabled', true)
  })

  it('unsupported iOS names the version and offers read-only mode', () => {
    const onContinueReadOnly = vi.fn()
    show('unsupported', { onContinueReadOnly })
    expect(screen.getByText(/iOS 16\.7/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Continue in Read‑Only Mode' }))
    expect(onContinueReadOnly).toHaveBeenCalled()
  })

  it('a button with nothing behind it is not drawn', () => {
    show('engine-error')
    expect(screen.queryByRole('button')).toBeNull()
    cleanup()
    show('engine-error', { onRestartEngine: noop, onShowLog: noop })
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Restart Engine',
      'Show Log'
    ])
    cleanup()
    show('none')
    expect(screen.queryByText('Use Wi‑Fi instead…')).toBeNull()
  })
})

describe('shell without a device', () => {
  const view = (scene: string) => CONNECT_MOCKS.find((m) => m.scene === scene)!.view
  const shell = (scene: string, accepted = false) =>
    render(
      <ShellView
        view={view(scene)}
        readOnlyAccepted={accepted}
        onCheckAgain={() => {}}
        onContinueReadOnly={() => {}}
      />
    )
  const navButtons = () =>
    screen.getByRole('navigation', { name: 'Sections' }).querySelectorAll('button')

  it('turns every section item off but leaves Settings on', () => {
    shell('none')
    expect([...navButtons()].every((b) => b.disabled)).toBe(true)
    expect(screen.getByRole('button', { name: /Settings/ })).toHaveProperty('disabled', false)
    expect(screen.getByText('No device')).toBeTruthy()
  })

  it('read-only mode stays off until the person accepts it, then the sidebar turns on', () => {
    const { unmount } = shell('unsupported')
    expect([...navButtons()].every((b) => b.disabled)).toBe(true)
    unmount()
    shell('unsupported', true)
    expect([...navButtons()].every((b) => !b.disabled)).toBe(true)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Home Screen')
  })
})
