// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SnapshotSummary } from '@shared/types'
import { ApplyFlowView, type ApplyFlowViewProps } from '../ApplyFlow'
import type { ApplyPhase } from '../useApplyRun'

afterEach(cleanup)

const backup = { id: 'b' } as SnapshotSummary

// `inline`: jsdom has no showModal.
function show(phase: ApplyPhase, patch: Partial<ApplyFlowViewProps> = {}) {
  const on = {
    onClose: vi.fn(),
    onApply: vi.fn(),
    onCancel: vi.fn(),
    onUndo: vi.fn(),
    onRetry: vi.fn(),
    onRefresh: vi.fn()
  }
  const view = render(
    <ApplyFlowView
      inline
      udid="u"
      deviceName="Sam’s iPhone"
      kind="iPhone"
      summary="2 of 9 apps will move"
      done="2 apps moved."
      moves={[]}
      connected
      phase={phase}
      {...on}
      {...patch}
    />
  )
  return { ...view, ...on }
}

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
const running = (step: 'checking' | 'backing-up' | 'writing' | 'verifying'): ApplyPhase => ({
  name: 'running',
  step,
  undo: false
})
const failed = (code: 'layout-changed' | 'interrupted'): ApplyPhase => ({
  name: 'error',
  result: { ok: false, code, message: '', backup: code === 'interrupted' ? backup : undefined }
})

describe('ApplyFlowView', () => {
  it('confirm asks, and Apply starts', () => {
    const t = show({ name: 'confirm' })
    fireEvent.click(button('Apply to iPhone'))
    expect(t.onApply).toHaveBeenCalled()
  })

  it.each(['checking', 'backing-up'] as const)('can be cancelled while %s', (step) => {
    const t = show(running(step))
    fireEvent.click(button('Cancel'))
    expect(t.onCancel).toHaveBeenCalled()
  })

  it.each(['writing', 'verifying'] as const)('cannot be cancelled while %s', (step) => {
    show(running(step))
    expect(button('Cancel').disabled).toBe(true)
    expect(screen.getByText('Cancel isn’t available while writing.')).toBeTruthy()
  })

  it('success offers the backup back', () => {
    const t = show({ name: 'done', backup, undone: false })
    fireEvent.click(button('Undo (Restore Backup)'))
    expect(t.onUndo).toHaveBeenCalledWith(backup)
  })

  it('a changed layout offers a new preview, not a write', () => {
    const t = show(failed('layout-changed'))
    fireEvent.click(button('Refresh Preview'))
    expect(t.onRefresh).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Restore Backup' })).toBeNull()
  })

  it('unplugged mid-write, Restore Backup waits for the phone to come back', () => {
    const t = show(failed('interrupted'), { connected: false })
    expect(screen.getByRole('alertdialog').textContent).toContain('Sam’s iPhone was disconnected')
    expect(button('Restore Backup').disabled).toBe(true)
    cleanup()
    const back = show(failed('interrupted'))
    fireEvent.click(button('Restore Backup'))
    expect(back.onUndo).toHaveBeenCalledWith(backup)
    expect(t.onUndo).not.toHaveBeenCalled()
  })
})
