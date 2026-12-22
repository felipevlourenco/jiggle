// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CopyLayoutView } from '../CopyFlow'
import { DEFAULT_EXPORT, ExportView } from '../ExportFlow'
import { nameProblem, NameSheetView } from '../NameFlow'

afterEach(cleanup)

const noop = (): void => {}
const button = (name: string): HTMLButtonElement =>
  screen.getByRole<HTMLButtonElement>('button', { name })

describe('nameProblem', () => {
  it('says nothing about an empty or free name, and words a taken one as the board does', () => {
    expect(nameProblem('', ['Work'])).toBeUndefined()
    expect(nameProblem('Travel', ['Work'])).toBeUndefined()
    expect(nameProblem(' work ', ['Work'])).toBe(
      'You already have a layout called “work”. Choose another name.'
    )
  })
})

describe('NameSheetView', () => {
  it('submits with the Enter key only when the name can be saved', () => {
    const onSubmit = vi.fn()
    const view = (canSave: boolean) => (
      <NameSheetView
        inline
        title="Save Current Layout"
        confirmLabel="Save"
        name="Work"
        canSave={canSave}
        onName={noop}
        onSubmit={onSubmit}
        onClose={noop}
      />
    )
    const { rerender } = render(view(false))
    expect(button('Save').disabled).toBe(true)
    fireEvent.submit(screen.getByLabelText('Name').closest('form')!)
    expect(onSubmit).not.toHaveBeenCalled()
    rerender(view(true))
    fireEvent.submit(screen.getByLabelText('Name').closest('form')!)
    expect(onSubmit).toHaveBeenCalledOnce()
  })
})

describe('CopyLayoutView', () => {
  const target = { udid: 'b', name: 'Sam’s iPad', model: 'iPad Air', detail: 'iPad Air · USB' }
  const view = (props: Partial<Parameters<typeof CopyLayoutView>[0]>) =>
    render(
      <CopyLayoutView
        inline
        sourceName="Sam’s iPhone"
        targets={[target]}
        state={{ name: 'loading' }}
        onPick={noop}
        onCopy={noop}
        onClose={noop}
        {...props}
      />
    )

  it('says how many apps are shared and skipped, and can copy', () => {
    view({ state: { name: 'ready', shared: 171, total: 187, added: 2, issues: [] } })
    expect(screen.getByRole('status').textContent).toBe(
      '171 of 187 apps are installed on the iPad Air. The other 16 are skipped. 2 apps only on the iPad Air go at the end. Widgets aren’t copied.'
    )
    expect(button('Copy Layout').disabled).toBe(false)
  })

  it('cannot copy while matching, with nothing shared, or with no second device', () => {
    for (const props of [
      {},
      { state: { name: 'no-shared' } as const },
      { targets: [] as (typeof target)[] }
    ]) {
      view(props)
      expect(button('Copy Layout').disabled).toBe(true)
      cleanup()
    }
  })
})

describe('ExportView', () => {
  const view = (props: Partial<Parameters<typeof ExportView>[0]>) =>
    render(
      <ExportView
        inline
        options={DEFAULT_EXPORT}
        phase={{ name: 'options' }}
        pageCount={3}
        ready
        onChange={noop}
        onExport={noop}
        onStop={noop}
        onClose={noop}
        {...props}
      />
    )

  it('offers "Current page" only when a page is on screen', () => {
    view({})
    expect(screen.queryByRole('radio', { name: 'Current page' })).toBeNull()
    cleanup()
    view({ currentPage: 2 })
    expect(screen.queryByRole('radio', { name: 'Current page' })).not.toBeNull()
  })

  it('asks for another folder when the file couldn’t be saved', () => {
    const onExport = vi.fn()
    view({
      phase: { name: 'error', message: 'Couldn’t save the file. Check you have permission.' },
      onExport
    })
    expect(screen.getByRole('alertdialog').textContent).toContain('Check you have permission.')
    fireEvent.click(button('Choose Another Folder…'))
    expect(onExport).toHaveBeenCalledOnce()
  })
})
