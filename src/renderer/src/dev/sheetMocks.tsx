import { CopyLayoutView, type CopyState, type CopyTarget } from '../sheets/CopyFlow'
import { DEFAULT_EXPORT, ExportView, type ExportPhase } from '../sheets/ExportFlow'
import { nameProblem, NameSheetView } from '../sheets/NameFlow'
import { Toast, ToastButton } from '../components/ui'

// Every state of the Export, Copy Layout and Save Layout sheets (boards G8 to G10).
export const SHEET_SCENES = [
  { scene: 'closed', label: 'Closed' },
  { scene: 'export', label: 'Export · image' },
  { scene: 'export-csv', label: 'Export · CSV' },
  { scene: 'export-rendering', label: 'Export · rendering' },
  { scene: 'export-saved', label: 'Export · saved' },
  { scene: 'export-failed', label: 'Export · couldn’t save' },
  { scene: 'copy', label: 'Copy · default' },
  { scene: 'copy-none', label: 'Copy · no second device' },
  { scene: 'copy-matching', label: 'Copy · matching' },
  { scene: 'copy-no-shared', label: 'Copy · no shared apps' },
  { scene: 'save', label: 'Save · empty' },
  { scene: 'save-named', label: 'Save · name entered' },
  { scene: 'save-saving', label: 'Save · saving' },
  { scene: 'save-taken', label: 'Save · name taken' },
  { scene: 'save-saved', label: 'Save · saved' }
] as const

export type SheetScene = (typeof SHEET_SCENES)[number]['scene']

const noop = (): void => {}

const TARGETS: CopyTarget[] = [
  {
    udid: 'ipad',
    name: 'Sam’s iPad Air',
    model: 'iPad Air',
    detail: 'iPad Air · iPadOS 18.1 · USB'
  },
  {
    udid: 'old',
    name: 'Maria’s iPhone',
    model: 'iPhone 13',
    detail: 'iPhone 13 · iOS 17.6 · Wi‑Fi'
  }
]

function MockExport({ format, phase }: { format: 'png' | 'csv'; phase: ExportPhase }) {
  return (
    <ExportView
      inline
      options={{ ...DEFAULT_EXPORT, format }}
      phase={phase}
      pageCount={9}
      currentPage={1}
      ready
      onChange={noop}
      onExport={noop}
      onStop={noop}
      onClose={noop}
    />
  )
}

function MockCopy({ state, targets = TARGETS }: { state: CopyState; targets?: CopyTarget[] }) {
  return (
    <CopyLayoutView
      inline
      sourceName="Sam’s iPhone"
      targets={targets}
      state={state}
      onPick={noop}
      onCopy={noop}
      onClose={noop}
    />
  )
}

function MockName({ name, busy }: { name: string; busy?: boolean }) {
  const error = busy ? undefined : nameProblem(name, ['Work'])
  return (
    <NameSheetView
      inline
      title="Save Current Layout"
      confirmLabel="Save"
      name={name}
      help={name ? 'Saves 9 pages and 187 apps.' : 'Use something short, like “Work” or “Weekend”.'}
      error={error}
      busy={busy}
      canSave={!!name && !error && !busy}
      onName={noop}
      onSubmit={noop}
      onClose={noop}
    />
  )
}

function Saved({ text, action }: { text: string; action: string }) {
  return (
    <div style={{ position: 'absolute', bottom: 26, left: 0, right: 0, textAlign: 'center' }}>
      <Toast action={<ToastButton>{action}</ToastButton>}>{text}</Toast>
    </div>
  )
}

export function MockSheet({ scene }: { scene: Exclude<SheetScene, 'closed'> }) {
  switch (scene) {
    case 'export':
      return <MockExport format="png" phase={{ name: 'options' }} />
    case 'export-csv':
      return <MockExport format="csv" phase={{ name: 'options' }} />
    case 'export-rendering':
      return <MockExport format="png" phase={{ name: 'rendering', done: 2, total: 9 }} />
    case 'export-saved':
      return <Saved text="Saved “Sam’s iPhone – Home Screen.pdf”" action="Show in Finder" />
    case 'export-failed':
      return (
        <MockExport
          format="png"
          phase={{
            name: 'error',
            message: 'Couldn’t save the file. Check you have permission to write to this folder.'
          }}
        />
      )
    case 'copy':
      return <MockCopy state={{ name: 'ready', shared: 171, total: 187, added: 0, issues: [] }} />
    case 'copy-none':
      return <MockCopy targets={[]} state={{ name: 'loading' }} />
    case 'copy-matching':
      return <MockCopy targets={TARGETS.slice(0, 1)} state={{ name: 'loading' }} />
    case 'copy-no-shared':
      return <MockCopy targets={TARGETS.slice(0, 1)} state={{ name: 'no-shared' }} />
    case 'save':
      return <MockName name="" />
    case 'save-named':
      return <MockName name="Travel" />
    case 'save-saving':
      return <MockName name="Travel" busy />
    case 'save-taken':
      return <MockName name="Work" />
    case 'save-saved':
      return <Saved text="Saved “Travel” to History & Layouts" action="View" />
  }
}
