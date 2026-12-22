import { useId, useState } from 'react'
import { checkLayoutName, NAME_MAX } from '@shared/layout/names'
import { summarize } from '@shared/layout/summarize'
import type { Device, SavedLayoutResult, SnapshotSummary } from '@shared/types'
import { Button } from '../components/ui/Button'
import { Sheet } from '../components/ui/Sheet'
import { TextField } from '../components/ui/TextField'
import { HistoryIcon } from '../components/icons'
import { announce } from '../components/Toast'
import { useLayout, useSnapshots } from '../state/queries'
import { savedNames } from './SaveLayout'
import './applyFlow.css'
import './flows.css'

export interface NameSheetViewProps {
  title: string
  confirmLabel: string
  name: string
  help?: string
  error?: string
  busy?: boolean
  canSave: boolean
  inline?: boolean // for /dev
  onName: (name: string) => void
  onSubmit: () => void
  onClose: () => void
}

// Save Layout (board G10), and the same question when a saved layout is renamed.
export function NameSheetView(p: NameSheetViewProps) {
  const form = useId()
  return (
    <Sheet
      title={p.title}
      subtitle="Name it so you can switch back to it any time."
      icon={
        <span className="af-tile">
          <HistoryIcon size={22} />
        </span>
      }
      width={480}
      inline={p.inline}
      locked={p.busy}
      onClose={p.onClose}
      actions={
        <>
          <Button disabled={p.busy} onClick={p.onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form={form} disabled={!p.canSave}>
            {p.confirmLabel}
          </Button>
        </>
      }
    >
      <form
        id={form}
        onSubmit={(e) => {
          e.preventDefault()
          if (p.canSave) p.onSubmit()
        }}
      >
        <TextField
          label="Name"
          placeholder="Layout name"
          maxLength={NAME_MAX}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={p.name}
          disabled={p.busy}
          help={p.help}
          error={p.error}
          onChange={(e) => p.onName(e.target.value)}
        />
        {p.busy && (
          <p className="sf-busy" role="status">
            <span className="spin" aria-hidden="true" /> Saving…
          </p>
        )}
      </form>
    </Sheet>
  )
}

// What the field says about a name. Empty only disables the button: it isn't an error yet.
export function nameProblem(name: string, taken: readonly string[]): string | undefined {
  const clean = name.trim()
  const problem = clean ? checkLayoutName(clean, taken) : null
  if (!problem) return undefined
  return checkLayoutName(clean, [])
    ? problem
    : `You already have a layout called “${clean}”. Choose another name.`
}

function NameFlow({
  title,
  confirmLabel,
  initial = '',
  taken,
  help,
  submit,
  onClose
}: {
  title: string
  confirmLabel: string
  initial?: string
  taken: string[]
  help: (name: string) => string | undefined
  submit: (name: string) => Promise<SavedLayoutResult>
  onClose: () => void
}) {
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string>()
  const clean = name.trim()
  // While saving, the list may already hold the name being saved: that isn't "taken".
  const problem = busy ? undefined : nameProblem(name, taken)

  const save = async (): Promise<void> => {
    setBusy(true)
    let result: SavedLayoutResult
    try {
      result = await submit(clean)
    } catch (err) {
      result = { ok: false, message: (err as Error).message }
    }
    if (result.ok) return onClose()
    setBusy(false)
    setFailure(result.message)
  }

  return (
    <NameSheetView
      title={title}
      confirmLabel={confirmLabel}
      name={name}
      help={help(clean)}
      error={problem ?? failure}
      busy={busy}
      canSave={clean !== '' && clean !== initial && !problem && !busy}
      onName={(next) => {
        setName(next)
        setFailure(undefined)
      }}
      onSubmit={() => void save()}
      onClose={onClose}
    />
  )
}

// Save Current Layout: the phone's home screen, as the app last read it, under a name.
export function SaveLayoutFlow({
  device,
  onView,
  onClose
}: {
  device: Device
  onView: () => void // the toast's way to History & Layouts
  onClose: () => void
}) {
  const layout = useLayout(device.udid).data?.layout
  const saved = useSnapshots(device.udid).data
  const stats = layout && summarize(layout)
  return (
    <NameFlow
      title="Save Current Layout"
      confirmLabel="Save"
      taken={savedNames(saved)}
      help={(name) =>
        !name
          ? 'Use something short, like “Work” or “Weekend”.'
          : stats && `Saves ${stats.pages} pages and ${stats.apps} apps.`
      }
      submit={async (name) => {
        const result = await window.jiggle.snapshots.saveLayout(device.udid, name)
        if (result.ok)
          announce({
            message: `Saved “${name}” to History & Layouts`,
            action: { label: 'View', run: onView }
          })
        return result
      }}
      onClose={onClose}
    />
  )
}

export function RenameFlow({
  layout,
  taken,
  onClose
}: {
  layout: SnapshotSummary
  taken: string[]
  onClose: () => void
}) {
  return (
    <NameFlow
      title="Rename Layout"
      confirmLabel="Rename"
      initial={layout.name ?? ''}
      taken={taken}
      help={() => undefined}
      submit={(name) => window.jiggle.snapshots.renameLayout(layout.udid, layout.id, name)}
      onClose={onClose}
    />
  )
}
