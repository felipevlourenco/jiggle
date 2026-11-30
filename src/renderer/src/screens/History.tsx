import { useCallback, useState } from 'react'
import type { LayoutFileResult, SnapshotEntry, SnapshotSummary } from '@shared/types'
import { BackUpIcon, HistoryIcon, WarnIcon } from '../components/icons'
import { SnapshotThumb } from '../components/LayoutThumb'
import { Banner } from '../components/Banner'
import { ToolbarActions } from '../components/ToolbarSlot'
import { ApplySheet } from '../sheets/Apply'
import { CompareSheet } from '../sheets/Compare'
import { DeleteLayoutSheet, RenameLayoutSheet, savedNames } from '../sheets/SaveLayout'
import { useBackUp, useSettings, useSnapshots } from '../state/queries'
import s from './history.module.css'
import { LoadingState } from '../components/LoadingState'
import { StateMessage } from '../components/StateMessage'
import { Menu } from '../components/Menu'

const time = (d: Date): string => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
const when = (iso: string, today: boolean): string => {
  const d = new Date(iso)
  return today
    ? time(d)
    : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time(d)}`
}
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`
const day = (iso: string): string =>
  new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' })
const isSaved = (e: SnapshotEntry): e is SnapshotSummary => !e.damaged && e.kind === 'saved-layout'
const isToday = (iso: string): boolean => new Date(iso).toDateString() === new Date().toDateString()

function Row({
  entry,
  today,
  from,
  onRestore,
  restoreWhy,
  onCompare
}: {
  entry: SnapshotEntry
  today: boolean
  from?: string // whose backup, when the list holds several devices'
  onRestore?: () => void // undefined: no phone to restore to
  restoreWhy?: string // the id of the text that says why not
  onCompare?: () => void // undefined: nothing to compare with, so no button
}) {
  const whose = from ? `${from} · ` : ''
  if (entry.damaged) {
    return (
      <li className={`${s.row} ${s.damaged}`}>
        <span className={`${s.badge} ${s.badgeBad}`} aria-hidden="true">
          <WarnIcon size={15} />
        </span>
        <div className={s.grow}>
          <strong>Damaged backup</strong>
          <div className={s.meta}>
            {whose}
            {when(entry.createdAt, today)} · This backup file is damaged and can’t be restored.
          </div>
        </div>
      </li>
    )
  }
  return (
    <li className={s.row}>
      <span className={s.badge} aria-hidden="true">
        <HistoryIcon size={15} />
      </span>
      <div className={s.grow}>
        <strong>{entry.name ?? entry.reason ?? 'Backup'}</strong>
        <div className={s.meta}>
          {whose}
          {when(entry.createdAt, today)} · {plural(entry.appCount, 'app')} ·{' '}
          {plural(entry.pageCount, 'page')}
        </div>
      </div>
      {onCompare && (
        <button
          className="btn"
          aria-label={`Compare ${entry.name ?? entry.reason ?? 'backup'}`}
          onClick={onCompare}
        >
          Compare
        </button>
      )}
      <button
        className="btn"
        disabled={!onRestore}
        aria-describedby={onRestore ? undefined : restoreWhy}
        onClick={onRestore}
      >
        Restore
      </button>
    </li>
  )
}

// A saved layout: a small page 1, its name and what you can do with it.
function SavedCard({
  layout,
  from,
  onSwitch,
  switchWhy,
  onRename,
  onExport,
  onCompare,
  onDelete
}: {
  layout: SnapshotSummary
  from?: string
  onSwitch?: () => void // undefined: no phone to switch
  switchWhy?: string
  onRename: () => void
  onExport: () => void
  onCompare?: () => void // undefined: nothing to compare with
  onDelete: () => void
}) {
  const name = layout.name ?? 'Layout'
  const [menuAt, setMenuAt] = useState<{ x: number; y: number }>()
  const closeMenu = useCallback(() => setMenuAt(undefined), [])
  return (
    <li className={`${s.card} card`}>
      <SnapshotThumb snapshot={layout} />
      <div className={s.cardBody}>
        <strong className="headline">{name}</strong>
        <div className={s.meta}>
          {from ? `${from} · ` : ''}
          {plural(layout.appCount, 'app')} · saved {day(layout.createdAt)}
        </div>
        <div className={s.actions}>
          <button
            className="btn btn-primary btn-sm"
            aria-label={`Switch to ${name}`}
            disabled={!onSwitch}
            aria-describedby={onSwitch ? undefined : switchWhy}
            onClick={onSwitch}
          >
            Switch
          </button>
          {onCompare && (
            <button className="btn btn-sm" aria-label={`Compare ${name}`} onClick={onCompare}>
              Compare
            </button>
          )}
          <button
            className="btn btn-sm"
            aria-label={`More actions for ${name}`}
            aria-haspopup="menu"
            aria-expanded={!!menuAt}
            onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect()
              setMenuAt(menuAt ? undefined : { x: box.left, y: box.bottom + 4 })
            }}
          >
            ⋯
          </button>
          {menuAt && (
            <Menu at={menuAt} onClose={closeMenu}>
              <button role="menuitem" onClick={onRename}>
                Rename…
              </button>
              <button role="menuitem" onClick={onExport}>
                Export…
              </button>
              <hr />
              <button role="menuitem" data-danger onClick={onDelete}>
                Delete…
              </button>
            </Menu>
          )}
        </div>
      </div>
    </li>
  )
}

export function History({
  udid,
  deviceName,
  canBackUp,
  canRestore,
  onSaveLayout
}: {
  udid: string | undefined
  deviceName?: string
  canBackUp: boolean // a phone we can read
  canRestore: boolean // a phone we may write to (not read-only)
  onSaveLayout: () => void // opens the Save Layout sheet
}) {
  const { data, isPending, isError, refetch } = useSnapshots(udid)
  const backUp = useBackUp()
  const kept = useSettings().data?.backupRetention
  const [restoring, setRestoring] = useState<SnapshotSummary>()
  const [switching, setSwitching] = useState<SnapshotSummary>()
  const [renaming, setRenaming] = useState<SnapshotSummary>()
  const [deleting, setDeleting] = useState<SnapshotSummary>()
  const [comparing, setComparing] = useState<SnapshotSummary>()
  const [fileError, setFileError] = useState<string>()
  // A closed dialog is not an error; success is toasted by main.
  const fileAction = (run: () => Promise<LayoutFileResult>) =>
    void run().then((r) => setFileError(!r.ok && !r.canceled ? r.message : undefined))
  const noPhone = !canBackUp || !udid
  const button = (large: boolean) => (
    <button
      className={large ? 'btn btn-primary btn-lg' : 'tbtn'}
      disabled={noPhone || backUp.isPending}
      aria-describedby={noPhone ? 'history-reason' : undefined}
      onClick={() => udid && backUp.mutate(udid)}
    >
      {!large && <BackUpIcon size={15} />}
      {backUp.isPending ? 'Backing up…' : 'Back Up Now'}
    </button>
  )

  if (isError) {
    return (
      <StateMessage
        error
        title="Couldn’t read your backups"
        actions={
          <button className="btn btn-primary btn-lg" onClick={() => void refetch()}>
            Try Again
          </button>
        }
      >
        Jiggle couldn’t load the list of backups. If trying again doesn’t help, quit Jiggle and open
        it again.
      </StateMessage>
    )
  }
  if (isPending) {
    return <LoadingState fill>Loading backups…</LoadingState>
  }
  const saveButton = (
    <button
      className="tbtn"
      disabled={noPhone}
      aria-describedby={noPhone ? 'history-reason' : undefined}
      onClick={onSaveLayout}
    >
      Save Current Layout…
    </button>
  )
  const importButton = (
    <button
      className="tbtn"
      disabled={!udid}
      aria-describedby={udid ? undefined : 'history-reason'}
      onClick={() => udid && fileAction(() => window.jiggle.snapshots.importLayout(udid))}
    >
      Import Layout…
    </button>
  )
  const fileBanner = fileError && <Banner severity="error">{fileError}</Banner>
  if (data.length === 0) {
    return (
      <>
        <ToolbarActions>
          {saveButton}
          {importButton}
        </ToolbarActions>
        {fileBanner}
        <StateMessage title="No backups yet" actions={button(true)}>
          {noPhone ? (
            <span id="history-reason">
              Connect and unlock your iPhone or iPad to make the first one.
            </span>
          ) : (
            'Jiggle backs up automatically before every change.'
          )}
        </StateMessage>
      </>
    )
  }

  // With no phone connected the list holds every device's backups, so each says whose it is. Files from
  // before Jiggle kept the name get the kind of device and the end of its id.
  const names = new Map<string, string>()
  const readable = data.filter((e): e is SnapshotSummary => !e.damaged)
  for (const e of readable) if (e.deviceName && !names.has(e.udid)) names.set(e.udid, e.deviceName)
  for (const e of readable)
    if (!names.has(e.udid)) names.set(e.udid, `${e.deviceClass ?? 'iPhone'} …${e.udid.slice(-4)}`)
  const from = (e: SnapshotEntry): string | undefined =>
    udid ? undefined : (names.get(e.udid) ?? `Device …${e.udid.slice(-4)}`)
  const restoreWhy = canBackUp ? 'read-only-reason' : 'history-reason'

  // Compare with the phone as it is now; with no phone, with the newest other copy of the same device.
  const againstFor = (e: SnapshotSummary) => {
    if (canBackUp && udid === e.udid) {
      return {
        label: 'your phone now',
        load: async () => (await window.jiggle.layout.get(e.udid)).layout
      }
    }
    const other = data.find(
      (x): x is SnapshotSummary => !x.damaged && x.udid === e.udid && x.id !== e.id
    )
    if (!other) return undefined
    return {
      label: `“${other.name ?? other.reason ?? 'backup'}” (${day(other.createdAt)})`,
      load: () => window.jiggle.snapshots.layout(other.udid, other.id)
    }
  }
  const compareFor = (e: SnapshotSummary) => (againstFor(e) ? () => setComparing(e) : undefined)

  const saved = data.filter(isSaved)
  const backups = data.filter((e) => !isSaved(e))
  const today = backups.filter((e) => isToday(e.createdAt))
  const earlier = backups.filter((e) => !isToday(e.createdAt))
  const group = (title: string, entries: SnapshotEntry[], isTodayGroup: boolean) =>
    entries.length > 0 && (
      <section className={`${s.group} card`}>
        <h3 className={s.heading}>{title}</h3>
        <ul className={s.list}>
          {entries.map((e) => (
            <Row
              key={e.id}
              entry={e}
              today={isTodayGroup}
              from={from(e)}
              restoreWhy={restoreWhy}
              onRestore={canRestore && !e.damaged ? () => setRestoring(e) : undefined}
              onCompare={e.damaged ? undefined : compareFor(e)}
            />
          ))}
        </ul>
      </section>
    )

  return (
    <div className={s.root}>
      <ToolbarActions>
        {button(false)}
        {saveButton}
        {importButton}
      </ToolbarActions>
      {fileBanner}
      {!canBackUp && (
        <Banner id="history-reason">
          No iPhone or iPad connected. You can look at your backups, not change anything.
        </Banner>
      )}
      {saved.length > 0 && (
        <>
          <h2 className="headline">Saved layouts</h2>
          <ul className={s.cards}>
            {saved.map((l) => (
              <SavedCard
                key={l.id}
                layout={l}
                from={from(l)}
                switchWhy={restoreWhy}
                onSwitch={canRestore ? () => setSwitching(l) : undefined}
                onRename={() => setRenaming(l)}
                onCompare={compareFor(l)}
                onExport={() =>
                  fileAction(() => window.jiggle.snapshots.exportLayout(l.udid, l.id))
                }
                onDelete={() => setDeleting(l)}
              />
            ))}
          </ul>
        </>
      )}
      <h2 className="headline">Automatic backups</h2>
      {backups.length === 0 && <p className={s.footer}>None yet.</p>}
      {group('Today', today, true)}
      {group('Earlier', earlier, false)}
      {kept !== undefined && (
        <p className={s.footer}>Jiggle keeps the last {kept} automatic backups for each device.</p>
      )}
      {switching && (
        <ApplySheet
          title={`Switch to “${switching.name}”?`}
          lines={[
            {
              icon: 'move',
              text: `${plural(switching.appCount, 'app')} on ${plural(switching.pageCount, 'page')}, as saved ${day(switching.createdAt)}`
            },
            'Apps installed since are added at the end.'
          ]}
          confirmLabel="Switch"
          doneMessage={`Done! ${deviceName ?? 'Your device'} now shows “${switching.name}”.`}
          udid={switching.udid}
          run={() => window.jiggle.apply.switchTo(switching.udid, switching.id)}
          onClose={() => setSwitching(undefined)}
        />
      )}
      {renaming && (
        <RenameLayoutSheet
          layout={renaming}
          taken={savedNames(data, renaming.id)}
          onClose={() => setRenaming(undefined)}
        />
      )}
      {comparing && againstFor(comparing) && (
        <CompareSheet
          name={comparing.name ?? comparing.reason ?? 'backup'}
          loadBefore={() => window.jiggle.snapshots.layout(comparing.udid, comparing.id)}
          against={againstFor(comparing)!}
          onClose={() => setComparing(undefined)}
        />
      )}
      {deleting && <DeleteLayoutSheet layout={deleting} onClose={() => setDeleting(undefined)} />}
      {restoring && (
        <ApplySheet
          title={`Restore “${restoring.name ?? restoring.reason ?? 'backup'}”?`}
          lines={[
            {
              icon: 'move',
              text: `Back to ${when(restoring.createdAt, isToday(restoring.createdAt))}: ${plural(restoring.appCount, 'app')} on ${plural(restoring.pageCount, 'page')}`
            }
          ]}
          confirmLabel="Restore"
          doneMessage={`Restored. ${deviceName ?? 'Your device'} is back as it was.`}
          udid={restoring.udid}
          run={() => window.jiggle.apply.restore(restoring.udid, restoring.id)}
          onClose={() => setRestoring(undefined)}
        />
      )}
    </div>
  )
}
