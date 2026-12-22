import { useEffect, useState } from 'react'
import { appRows, appsToCsv, type CsvColumn } from '@shared/csv'
import type { Device, ExportRequest, ExportResult } from '@shared/types'
import { Alert } from '../components/ui/Alert'
import { Button } from '../components/ui/Button'
import { Checkbox } from '../components/ui/Checkbox'
import { ProgressBar } from '../components/ui/ProgressBar'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Sheet } from '../components/ui/Sheet'
import { ArrowRight } from '../components/icons'
import { announce } from '../components/Toast'
import { useApps, useLayout } from '../state/queries'
import './applyFlow.css'
import './flows.css'

export interface ExportOptions {
  format: 'png' | 'pdf' | 'csv'
  which: 'all' | 'current' | 'selected'
  selected: number[] // pages, 1-based
  names: boolean
  dock: boolean
  folders: boolean
  scale: 1 | 2 | 3
  columns: CsvColumn[]
  separator: ',' | ';' | '\t'
}

// In the board's order, which is also the file's.
const COLUMNS: { id: CsvColumn; label: string }[] = [
  { id: 'name', label: 'Name' },
  { id: 'category', label: 'Category' },
  { id: 'developer', label: 'Developer' },
  { id: 'location', label: 'Page and slot' },
  { id: 'bundleId', label: 'Bundle ID' }
]

export const DEFAULT_EXPORT: ExportOptions = {
  format: 'png',
  which: 'all',
  selected: [],
  names: true,
  dock: true,
  folders: false,
  scale: 2,
  columns: ['name', 'category', 'developer', 'location'],
  separator: ','
}

export type ExportPhase =
  | { name: 'options' }
  | { name: 'rendering'; done?: number; total?: number }
  | { name: 'error'; message: string }

export interface ExportViewProps {
  options: ExportOptions
  phase: ExportPhase
  pageCount: number
  currentPage?: number // 1-based; only when a page is on screen behind the sheet
  ready: boolean
  inline?: boolean // for /dev
  onChange: (patch: Partial<ExportOptions>) => void
  onExport: () => void
  onStop: () => void // while rendering
  onClose: () => void
}

const toggle = <T,>(list: T[], item: T): T[] =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item]

// Export (board G8): options, rendering, or the file that couldn't be saved.
export function ExportView(p: ExportViewProps) {
  const { options: o, phase, onChange } = p
  const icon = (
    <span className="af-tile">
      <ArrowRight size={22} />
    </span>
  )

  if (phase.name === 'error')
    return (
      <Alert
        inline={p.inline}
        tone="error"
        title="Couldn’t save the file"
        onClose={p.onClose}
        actions={
          <>
            <Button onClick={p.onClose}>Cancel</Button>
            <Button variant="primary" onClick={p.onExport}>
              Choose Another Folder…
            </Button>
          </>
        }
      >
        {phase.message.replace('Couldn’t save the file. ', '')}
      </Alert>
    )

  if (phase.name === 'rendering') {
    const { done, total } = phase
    const known = done !== undefined && !!total
    return (
      <Sheet
        key="rendering" // its own dialog: this one Esc can't close
        inline={p.inline}
        locked
        width={480}
        title="Exporting…"
        subtitle={
          known ? `Rendering page ${Math.min(done + 1, total)} of ${total}` : 'Preparing the file'
        }
        icon={icon}
        actions={<Button onClick={p.onStop}>Cancel</Button>}
      >
        {/* A PDF is drawn in one go, so there is no page to count. */}
        <ProgressBar label="Exporting" value={known && done > 0 ? done / total : undefined} />
      </Sheet>
    )
  }

  const picture = o.format !== 'csv'
  return (
    <Sheet
      key="options"
      inline={p.inline}
      width={560}
      title="Export"
      subtitle="Save your layout as a picture, a PDF or a table."
      icon={icon}
      onClose={p.onClose}
      actions={
        <>
          <Button onClick={p.onClose}>Cancel</Button>
          <Button variant="primary" disabled={!p.ready} onClick={p.onExport}>
            Export…
          </Button>
        </>
      }
    >
      <div className="sf-seg">
        <SegmentedControl
          label="Format"
          value={o.format}
          onChange={(format) => onChange({ format })}
          options={[
            { value: 'png', label: 'Image' },
            { value: 'pdf', label: 'PDF' },
            { value: 'csv', label: 'CSV' }
          ]}
        />
      </div>
      {picture ? (
        <>
          <p className="sf-label">Pages</p>
          <div className="sf-seg">
            <SegmentedControl
              label="Pages"
              value={o.which}
              onChange={(which) => onChange({ which })}
              options={[
                { value: 'all' as const, label: 'All pages' },
                ...(p.currentPage ? [{ value: 'current' as const, label: 'Current page' }] : []),
                { value: 'selected' as const, label: 'Selected' }
              ]}
            />
          </div>
          {o.which === 'selected' && (
            <div className="sf-pages" role="group" aria-label="Pages to export">
              {Array.from({ length: p.pageCount }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-label={`Page ${n}`}
                  aria-pressed={o.selected.includes(n)}
                  onClick={() => onChange({ selected: toggle(o.selected, n) })}
                >
                  {n}
                </button>
              ))}
            </div>
          )}
          <div className="sf-checks">
            <Checkbox checked={o.names} onChange={() => onChange({ names: !o.names })}>
              Show app names
            </Checkbox>
            <Checkbox checked={o.dock} onChange={() => onChange({ dock: !o.dock })}>
              Include the dock
            </Checkbox>
            <Checkbox checked={o.folders} onChange={() => onChange({ folders: !o.folders })}>
              <span>
                Show folder contents
                <span className="sf-note">Adds each folder as a separate page.</span>
              </span>
            </Checkbox>
          </div>
          {o.format === 'png' && (
            <>
              <p className="sf-label">Resolution</p>
              <div className="sf-seg">
                <SegmentedControl
                  label="Resolution"
                  value={String(o.scale)}
                  onChange={(v) => onChange({ scale: Number(v) as ExportOptions['scale'] })}
                  options={['1', '2', '3'].map((v) => ({ value: v, label: `${v}×` }))}
                />
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <p className="sf-label">Columns</p>
          <div className="sf-checks" role="group" aria-label="Columns">
            {COLUMNS.map((c) => (
              <Checkbox
                key={c.id}
                checked={o.columns.includes(c.id)}
                onChange={() => onChange({ columns: toggle(o.columns, c.id) })}
              >
                {c.label}
              </Checkbox>
            ))}
          </div>
          <p className="sf-label">Separator</p>
          <div className="sf-seg">
            <SegmentedControl
              label="Separator"
              value={o.separator}
              onChange={(separator) => onChange({ separator })}
              options={[
                { value: ',', label: 'Comma' },
                { value: ';', label: 'Semicolon' },
                { value: '\t', label: 'Tab' }
              ]}
            />
          </div>
          <p className="sf-help">Semicolon works best with Excel in Dutch and Portuguese.</p>
        </>
      )}
    </Sheet>
  )
}

const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path

// The sheet on a real device. "Export…" opens the system's save dialog.
export function ExportFlow({
  device,
  currentPage,
  onClose
}: {
  device: Device
  currentPage?: number
  onClose: () => void
}) {
  const layout = useLayout(device.udid).data?.layout
  const apps = useApps(device.udid).data
  const [options, setOptions] = useState(DEFAULT_EXPORT)
  const [phase, setPhase] = useState<ExportPhase>({ name: 'options' })
  useEffect(
    () =>
      window.jiggle.export.onProgress((progress) =>
        setPhase((now) => (now.name === 'rendering' ? { ...now, ...progress } : now))
      ),
    []
  )

  const o = options
  const pageCount = layout?.pages.length ?? 0
  const page =
    o.which === 'all'
      ? ('all' as const)
      : o.which === 'current'
        ? currentPage
        : [...o.selected].sort((a, b) => a - b)
  const ready =
    o.format === 'csv'
      ? !!apps && !!layout && o.columns.length > 0
      : pageCount > 0 && page !== undefined && !(Array.isArray(page) && page.length === 0)

  const request = (): ExportRequest | undefined => {
    const { udid } = device
    if (o.format !== 'csv') {
      if (page === undefined) return undefined
      const { names, dock, folders, scale } = o
      return {
        format: o.format,
        udid,
        page,
        wallpaper: true,
        names,
        dock,
        folders,
        ...(o.format === 'png' ? { scale } : {})
      }
    }
    if (!apps || !layout) return undefined
    const columns = COLUMNS.map((c) => c.id).filter((c) => o.columns.includes(c))
    const content = appsToCsv(appRows(apps.apps, layout), columns, o.separator)
    return { format: 'csv', udid, content }
  }

  const run = async (): Promise<void> => {
    const req = request()
    if (!req) return
    setPhase({ name: 'rendering' })
    let result: ExportResult
    try {
      result = await window.jiggle.export.run(req)
    } catch (err) {
      result = { ok: false, canceled: false, message: (err as Error).message }
    }
    if (result.ok) {
      const [first = '', ...more] = result.paths
      const rest = more.length > 0 ? ` and ${more.length} more` : ''
      announce({ message: `Saved “${fileName(first)}”${rest}`, reveal: first })
      return onClose()
    }
    // A closed dialog or a pressed Cancel is not an error.
    setPhase(result.canceled ? { name: 'options' } : { name: 'error', message: result.message })
  }

  return (
    <ExportView
      options={o}
      phase={phase}
      pageCount={pageCount}
      currentPage={currentPage}
      ready={ready}
      onChange={(patch) => setOptions((now) => ({ ...now, ...patch }))}
      onExport={() => void run()}
      onStop={() => void window.jiggle.export.cancel()}
      onClose={onClose}
    />
  )
}
