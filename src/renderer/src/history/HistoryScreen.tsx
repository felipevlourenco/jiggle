import { useState, type ReactNode } from 'react'
import type { DamagedSnapshot, Device, SnapshotEntry, SnapshotSummary } from '@shared/types'
import { ToolbarActions } from '../components/ToolbarSlot'
import { BackUpIcon, HistoryIcon, WarnIcon } from '../components/icons'
import { Alert, Banner, Button, EmptyState, Popover, Skeleton } from '../components/ui'
import '../components/list.css'
import { day, when } from './format'

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`
const label = (e: SnapshotSummary): string => e.name ?? e.reason ?? 'Backup'

export interface HistoryScreenProps {
  device: Pick<Device, 'name' | 'deviceClass'>
  status: 'loading' | 'error' | 'ready'
  entries: SnapshotEntry[] // newest first
  kept?: number // automatic backups kept per device
  readOnly?: string // why nothing can be written to the phone
  backingUp?: boolean
  problem?: string // the last action that failed, in words
  onBackUp: () => void
  onSave: () => void
  onImport: () => void
  onRetry: () => void
  onRestore: (backup: SnapshotSummary) => void
  onSwitch: (layout: SnapshotSummary) => void
  onRename: (layout: SnapshotSummary) => void
  onDelete: (layout: SnapshotSummary) => void
  onExport: (layout: SnapshotSummary) => void
  onCompare: (entry: SnapshotSummary) => void
  onDeleteDamaged: (files: DamagedSnapshot[]) => void
}

// The rarer things to do with a row, behind one button.
function More({ name, items }: { name: string; items: [string, () => void][] }) {
  const [open, setOpen] = useState(false)
  return (
    <span className="ui-anchor ls-more">
      <Button
        small
        aria-label={`More actions for ${name}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        ⋯
      </Button>
      <Popover open={open} onClose={() => setOpen(false)} label={`More for ${name}`}>
        {items.map(([text, run]) => (
          <button
            key={text}
            type="button"
            className="ui-opt"
            onClick={() => {
              setOpen(false)
              run()
            }}
          >
            {text}
          </button>
        ))}
      </Popover>
    </span>
  )
}

// History & Layouts (board G6): saved layouts, then the automatic backups.
export function HistoryScreen(p: HistoryScreenProps) {
  const [deleting, setDeleting] = useState<DamagedSnapshot[]>()
  const readable = p.entries.filter((e): e is SnapshotSummary => !e.damaged)
  const damaged = p.entries.filter((e): e is DamagedSnapshot => e.damaged)
  const saved = readable.filter((e) => e.kind === 'saved-layout')
  const backups = p.entries.filter((e) => e.damaged || e.kind === 'auto-backup')
  const why = p.readOnly ? 'why-readonly' : undefined

  const backUp = (
    <Button variant="primary" disabled={p.backingUp} onClick={p.onBackUp}>
      <BackUpIcon size={15} />
      {p.backingUp ? 'Backing up…' : 'Back Up Now'}
    </Button>
  )
  const save = <Button onClick={p.onSave}>Save Current Layout…</Button>

  let body: ReactNode
  if (p.status === 'loading') {
    body = (
      <div className="ls-scroll">
        <p className="ls-gh" role="status">
          Loading backups…
        </p>
        {Array.from({ length: 6 }, (_, i) => (
          <div className="ls-li" key={i}>
            <Skeleton width={36} height={36} radius={10} />
            <span className="ls-text" style={{ gap: 6 }}>
              <Skeleton width={140} />
              <Skeleton width={220} height={10} />
            </span>
            <Skeleton width={70} height={28} radius={14} />
          </div>
        ))}
      </div>
    )
  } else if (p.status === 'error') {
    body = (
      <EmptyState
        tone="error"
        icon={<WarnIcon size={40} />}
        title="Couldn’t read your backups"
        actions={
          <Button variant="primary" onClick={p.onRetry}>
            Try Again
          </Button>
        }
      >
        If trying again doesn’t help, quit Jiggle and open it again.
      </EmptyState>
    )
  } else if (p.entries.length === 0) {
    body = (
      <EmptyState
        icon={<HistoryIcon size={40} />}
        title="No backups yet"
        actions={
          <>
            {backUp}
            {save}
          </>
        }
      >
        Jiggle backs up your layout before every change. You can also back it up now or save a named
        layout.
      </EmptyState>
    )
  } else {
    body = (
      <div className="ls-scroll">
        {p.readOnly && (
          <div className="ls-banner">
            <Banner tone="warning">
              <span id="why-readonly">{p.readOnly}</span>
            </Banner>
          </div>
        )}
        {damaged.length > 0 && (
          <div className="ls-banner">
            <Banner
              tone="error"
              action={
                <Button small onClick={() => setDeleting(damaged)}>
                  {damaged.length === 1 ? 'Delete Damaged Backup' : 'Delete Damaged Backups'}
                </Button>
              }
            >
              {damaged.length === 1
                ? 'One backup is damaged and can’t be restored.'
                : `${damaged.length} backups are damaged and can’t be restored.`}{' '}
              The others are fine.
            </Banner>
          </div>
        )}
        {saved.length > 0 && (
          <>
            <h3 className="ls-gh">Saved layouts</h3>
            <ul aria-label="Saved layouts">
              {saved.map((l) => (
                <li className="ls-li" key={l.id}>
                  <span className="ls-ti" aria-hidden="true">
                    <HistoryIcon size={18} />
                  </span>
                  <span className="ls-text">
                    <span className="ls-t1">{label(l)}</span>
                    <span className="ls-t2">
                      {plural(l.pageCount, 'page')} · saved {day(l.createdAt)}
                    </span>
                  </span>
                  <Button
                    small
                    aria-label={`Switch to ${label(l)}`}
                    aria-describedby={why}
                    disabled={!!p.readOnly}
                    onClick={() => p.onSwitch(l)}
                  >
                    Switch
                  </Button>
                  <Button small aria-label={`Rename ${label(l)}`} onClick={() => p.onRename(l)}>
                    Rename
                  </Button>
                  <Button
                    small
                    className="ls-dtx"
                    aria-label={`Delete ${label(l)}`}
                    onClick={() => p.onDelete(l)}
                  >
                    Delete
                  </Button>
                  <More
                    name={label(l)}
                    items={[
                      ['Compare', () => p.onCompare(l)],
                      ['Export…', () => p.onExport(l)]
                    ]}
                  />
                </li>
              ))}
            </ul>
          </>
        )}
        <h3 className="ls-gh">Automatic backups</h3>
        {backups.length === 0 && <p className="ls-gh">None yet.</p>}
        <ul aria-label="Automatic backups">
          {backups.map((e) =>
            e.damaged ? (
              <li className="ls-li" key={e.id}>
                <span className="ls-ti ls-bad" aria-hidden="true">
                  <WarnIcon size={18} />
                </span>
                <span className="ls-text">
                  <span className="ls-t1">{when(e.createdAt)}</span>
                  <span className="ls-t2 ls-bad">
                    Couldn’t read this backup. The file is damaged.
                  </span>
                </span>
                <Button small disabled>
                  Restore
                </Button>
              </li>
            ) : (
              <li className="ls-li" key={e.id}>
                <span className="ls-ti" aria-hidden="true">
                  <BackUpIcon size={18} />
                </span>
                <span className="ls-text">
                  <span className="ls-t1">{when(e.createdAt)}</span>
                  <span className="ls-t2">
                    {label(e)} · {plural(e.appCount, 'app')} · {plural(e.pageCount, 'page')}
                  </span>
                </span>
                <Button
                  small
                  aria-label={`Restore ${when(e.createdAt)}`}
                  aria-describedby={why}
                  disabled={!!p.readOnly}
                  onClick={() => p.onRestore(e)}
                >
                  Restore
                </Button>
                <More name={when(e.createdAt)} items={[['Compare', () => p.onCompare(e)]]} />
              </li>
            )
          )}
        </ul>
        {p.kept !== undefined && (
          <p className="ls-gh">Jiggle keeps the last {p.kept} backups for each device.</p>
        )}
      </div>
    )
  }

  return (
    <div className="ls">
      <ToolbarActions>
        <span className="gs-sub">{p.device.name}</span>
        <div className="ls-actions">
          <Button onGlass onClick={p.onImport}>
            Import Layout…
          </Button>
          <Button onGlass onClick={p.onSave}>
            Save Current Layout…
          </Button>
          {backUp}
        </div>
      </ToolbarActions>
      {p.problem && (
        <div className="ls-banner">
          <Banner tone="error">{p.problem}</Banner>
        </div>
      )}
      {body}
      {deleting && (
        <Alert
          tone="warning"
          title={
            deleting.length === 1 ? 'Delete the damaged backup?' : 'Delete the damaged backups?'
          }
          onClose={() => setDeleting(undefined)}
          actions={
            <>
              <Button onClick={() => setDeleting(undefined)}>Cancel</Button>
              <Button
                variant="destructive"
                onClick={() => {
                  p.onDeleteDamaged(deleting)
                  setDeleting(undefined)
                }}
              >
                Delete
              </Button>
            </>
          }
        >
          Jiggle can’t read {deleting.length === 1 ? 'this file' : 'these files'}. Deleting can’t be
          undone.
        </Alert>
      )}
    </div>
  )
}
