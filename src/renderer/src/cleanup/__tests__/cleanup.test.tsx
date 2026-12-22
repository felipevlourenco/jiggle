// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CLEANUP_ISSUES } from '../../dev/cleanupMocks'
import { CleanupScreen, type CleanupScreenProps } from '../CleanupScreen'

afterEach(cleanup)

function show(patch: Partial<CleanupScreenProps> = {}) {
  const on = { onScan: vi.fn(), onFix: vi.fn() }
  render(
    <CleanupScreen
      device={{ name: 'Sam’s iPhone', deviceClass: 'iPhone' }}
      status="ready"
      issues={CLEANUP_ISSUES}
      {...on}
      {...patch}
    />
  )
  return on
}
const fix = () => screen.getByRole('button', { name: 'Fix Selected' }) as HTMLButtonElement

describe('CleanupScreen', () => {
  it('fixes what is ticked', () => {
    const on = show()
    fireEvent.click(screen.getAllByRole('checkbox')[0]!)
    expect(screen.getByRole('status').textContent).toBe('2 of 3 selected')
    fireEvent.click(fix())
    expect(on.onFix).toHaveBeenCalledWith(CLEANUP_ISSUES.slice(1))
  })

  it('Select None turns Fix off', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Select None' }))
    expect(fix().disabled).toBe(true)
  })

  it('read-only keeps Fix off and says why', () => {
    show({ readOnly: 'Changes are turned off.' })
    expect(fix().disabled).toBe(true)
    expect(screen.getByText('Changes are turned off.')).toBeTruthy()
  })

  it('has its tidy, scanning and failed states', () => {
    show({ issues: [] })
    expect(screen.getByText('Your home screen is tidy')).toBeTruthy()
    cleanup()
    show({ status: 'scanning' })
    expect(screen.getByRole('progressbar')).toBeTruthy()
    cleanup()
    const on = show({ status: 'error' })
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(on.onScan).toHaveBeenCalled()
  })
})
