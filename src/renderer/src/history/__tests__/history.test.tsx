// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HISTORY_ENTRIES } from '../../dev/historyMocks'
import { when } from '../format'
import { HistoryScreen, type HistoryScreenProps } from '../HistoryScreen'

afterEach(cleanup)

function show(patch: Partial<HistoryScreenProps> = {}) {
  const on = {
    onBackUp: vi.fn(),
    onSave: vi.fn(),
    onImport: vi.fn(),
    onRetry: vi.fn(),
    onRestore: vi.fn(),
    onSwitch: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    onExport: vi.fn(),
    onCompare: vi.fn(),
    onDeleteDamaged: vi.fn()
  }
  render(
    <HistoryScreen
      device={{ name: 'Sam’s iPhone', deviceClass: 'iPhone' }}
      status="ready"
      entries={HISTORY_ENTRIES}
      {...on}
      {...patch}
    />
  )
  return on
}
const buttons = (name: RegExp) => screen.queryAllByRole('button', { name }) as HTMLButtonElement[]

describe('when', () => {
  const now = new Date(2026, 11, 22, 12, 0)
  it('says Today and Yesterday, and the date before that', () => {
    expect(when(new Date(2026, 11, 22, 9, 42).toISOString(), now)).toMatch(/^Today, /)
    expect(when(new Date(2026, 11, 21, 18, 10).toISOString(), now)).toMatch(/^Yesterday, /)
    expect(when(new Date(2026, 11, 12, 21, 3).toISOString(), now)).toMatch(/12/)
  })
})

describe('HistoryScreen', () => {
  it('lists saved layouts and automatic backups apart, and restores the one asked for', () => {
    const on = show()
    expect(screen.getByRole('list', { name: 'Saved layouts' }).textContent).toContain('Work')
    expect(screen.getByRole('list', { name: 'Automatic backups' }).textContent).toContain(
      'Before A–Z sort'
    )
    fireEvent.click(buttons(/^Restore /)[0]!)
    expect(on.onRestore).toHaveBeenCalled()
    fireEvent.click(buttons(/^Switch to Work/)[0]!)
    expect(on.onSwitch).toHaveBeenCalled()
  })

  it('a damaged backup can’t be restored, and is deleted only after a yes', () => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true
    }
    const damaged = {
      id: 'bad',
      udid: 'u',
      createdAt: '2026-01-01T10:00:00Z',
      damaged: true
    } as const
    const on = show({ entries: [...HISTORY_ENTRIES, damaged] })
    expect(screen.getByRole('alert').textContent).toContain('One backup is damaged')
    expect((screen.getByRole('button', { name: 'Restore' }) as HTMLButtonElement).disabled).toBe(
      true
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete Damaged Backup' }))
    expect(on.onDeleteDamaged).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(on.onDeleteDamaged).toHaveBeenCalledWith([damaged])
  })

  it('read-only keeps Restore and Switch off', () => {
    show({ readOnly: 'Changes are turned off.' })
    for (const b of [...buttons(/^Restore /), ...buttons(/^Switch to /)])
      expect(b.disabled).toBe(true)
  })

  it('has its empty, loading and error states', () => {
    show({ entries: [] })
    expect(screen.getByText('No backups yet')).toBeTruthy()
    cleanup()
    show({ status: 'loading' })
    expect(screen.getByText('Loading backups…')).toBeTruthy()
    cleanup()
    const on = show({ status: 'error' })
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(on.onRetry).toHaveBeenCalled()
  })
})
