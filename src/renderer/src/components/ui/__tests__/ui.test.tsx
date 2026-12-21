// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DevGallery from '../../../dev/DevGallery'
import { Checkbox, ChipMenu, ProgressBar, SegmentedControl, Switch, TextField } from '..'

afterEach(cleanup)

// The gallery shows a whole Home Screen: it measures its box and asks about reduced motion, which jsdom lacks.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
)
vi.stubGlobal('matchMedia', (query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {}
}))

describe('shared components', () => {
  it('the /dev gallery draws light and dark side by side without throwing', () => {
    const { container } = render(<DevGallery />)
    expect(
      [...container.querySelectorAll('[data-theme]')].map((e) => e.getAttribute('data-theme'))
    ).toEqual(['light', 'dark'])
  })

  it('a switch toggles, and names itself', () => {
    const onChange = vi.fn()
    render(<Switch checked={false} label="Wi‑Fi" onChange={onChange} />)
    const sw = screen.getByRole('switch', { name: 'Wi‑Fi' })
    expect(sw.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(sw)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('a segmented control is one tab stop and the arrows pick', () => {
    const Demo = () => {
      const [v, setV] = useState('a')
      return (
        <SegmentedControl
          label="Pick"
          value={v}
          onChange={setV}
          options={['a', 'b', 'c'].map((x) => ({ value: x, label: x }))}
        />
      )
    }
    render(<Demo />)
    const [a, b] = screen.getAllByRole('radio')
    expect([a!.tabIndex, b!.tabIndex]).toEqual([0, -1])
    a!.focus()
    fireEvent.keyDown(a!, { key: 'ArrowRight' })
    expect(b!.getAttribute('aria-checked')).toBe('true')
  })

  it('a chip opens its popover, a pick closes it, and Esc closes it too', () => {
    const onChange = vi.fn()
    render(
      <ChipMenu
        name="Sort"
        value="az"
        onChange={onChange}
        options={[
          { value: 'az', label: 'A–Z' },
          { value: 'color', label: 'Color' }
        ]}
      />
    )
    const chip = screen.getByRole('button', { name: /Sort/ })
    expect(chip.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(chip)
    expect(chip.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: 'Color' }))
    expect(onChange).toHaveBeenCalledWith('color')
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(chip)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a field ties its error to itself, a checkbox can be mixed, a progress bar says its value', () => {
    render(
      <>
        <TextField label="Name" error="Taken" />
        <Checkbox indeterminate>Some</Checkbox>
        <ProgressBar label="Writing" value={0.4} />
        <ProgressBar label="Reading" />
      </>
    )
    const input = screen.getByLabelText('Name')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(input.getAttribute('aria-describedby')).toBe(screen.getByText('Taken').id)
    expect((screen.getByLabelText('Some') as HTMLInputElement).indeterminate).toBe(true)
    expect(screen.getByRole('progressbar', { name: 'Writing' }).getAttribute('aria-valuenow')).toBe(
      '40'
    )
    expect(screen.getByRole('progressbar', { name: 'Reading' }).hasAttribute('aria-valuenow')).toBe(
      false
    )
  })
})
