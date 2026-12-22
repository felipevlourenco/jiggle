import { useState } from 'react'
import type { Device, LayoutFileResult, SnapshotSummary } from '@shared/types'
import type { ApplyRequest } from '../sheets/ApplyFlow'
import { CompareSheet } from '../sheets/Compare'
import {
  DeleteLayoutSheet,
  RenameLayoutSheet,
  SaveLayoutSheet,
  savedNames
} from '../sheets/SaveLayout'
import { useBackUp, useSettings, useSnapshots } from '../state/queries'
import { day, when } from './format'
import { HistoryScreen } from './HistoryScreen'

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

// History on a real device. Restore and Switch open in the shell (see ApplyFlow); naming, deleting and comparing
// still use the old sheets until the Save Layout board moves them to the new look.
export function RealHistory({
  device,
  readOnly,
  onApply
}: {
  device: Device
  readOnly: boolean
  onApply: (request: ApplyRequest) => void
}) {
  const snapshots = useSnapshots(device.udid)
  const kept = useSettings().data?.backupRetention
  const backUp = useBackUp()
  const [saving, setSaving] = useState(false)
  const [renaming, setRenaming] = useState<SnapshotSummary>()
  const [deleting, setDeleting] = useState<SnapshotSummary>()
  const [comparing, setComparing] = useState<SnapshotSummary>()
  const [problem, setProblem] = useState<string>()
  // A closed dialog is not an error; success is toasted by main.
  const file = (run: () => Promise<LayoutFileResult>): void =>
    void run().then((r) => setProblem(!r.ok && !r.canceled ? r.message : undefined))

  const change = (
    entry: SnapshotSummary,
    what: Pick<ApplyRequest, 'title' | 'confirmLabel' | 'summary' | 'done' | 'run'>
  ): void =>
    onApply({
      udid: device.udid,
      deviceName: device.name,
      kind: device.deviceClass,
      moves: [],
      changedNote: `Something moved on ${device.name} meanwhile. Refresh and try again.`,
      ...what
    })
  const size = (e: SnapshotSummary): string =>
    `${plural(e.appCount, 'app')} on ${plural(e.pageCount, 'page')}`

  return (
    <>
      <HistoryScreen
        device={device}
        status={snapshots.isError ? 'error' : snapshots.isPending ? 'loading' : 'ready'}
        entries={snapshots.data ?? []}
        kept={kept}
        readOnly={
          readOnly
            ? `Changes are turned off for iOS ${device.osVersion}. You can still back up and look.`
            : undefined
        }
        backingUp={backUp.isPending}
        problem={problem}
        onBackUp={() => backUp.mutate(device.udid)}
        onSave={() => setSaving(true)}
        onImport={() => file(() => window.jiggle.snapshots.importLayout(device.udid))}
        onRetry={() => void snapshots.refetch()}
        onRestore={(e) =>
          change(e, {
            title: `Restore ${when(e.createdAt)} to ${device.name}?`,
            confirmLabel: 'Restore',
            summary: `${e.reason ?? 'Backup'} · ${size(e)}`,
            done: `It is as it was on ${when(e.createdAt)}.`,
            run: () => window.jiggle.apply.restore(e.udid, e.id)
          })
        }
        onSwitch={(e) =>
          change(e, {
            title: `Switch ${device.name} to “${e.name}”?`,
            confirmLabel: 'Switch',
            summary: `${size(e)}, as saved ${day(e.createdAt)}. Apps installed since are added at the end.`,
            done: `It now shows “${e.name}”.`,
            run: () => window.jiggle.apply.switchTo(e.udid, e.id)
          })
        }
        onRename={setRenaming}
        onDelete={setDeleting}
        onExport={(e) => file(() => window.jiggle.snapshots.exportLayout(e.udid, e.id))}
        onCompare={setComparing}
        onDeleteDamaged={(files) =>
          void Promise.all(
            files.map((f) => window.jiggle.snapshots.deleteDamaged(f.udid, f.id))
          ).then(
            () => setProblem(undefined),
            () => setProblem('Couldn’t delete the damaged backup.')
          )
        }
      />
      {saving && <SaveLayoutSheet device={device} onClose={() => setSaving(false)} />}
      {renaming && (
        <RenameLayoutSheet
          layout={renaming}
          taken={savedNames(snapshots.data, renaming.id)}
          onClose={() => setRenaming(undefined)}
        />
      )}
      {deleting && <DeleteLayoutSheet layout={deleting} onClose={() => setDeleting(undefined)} />}
      {comparing && (
        <CompareSheet
          name={comparing.name ?? comparing.reason ?? 'backup'}
          loadBefore={() => window.jiggle.snapshots.layout(comparing.udid, comparing.id)}
          against={{
            label: 'your phone now',
            load: async () => (await window.jiggle.layout.get(device.udid)).layout
          }}
          onClose={() => setComparing(undefined)}
        />
      )}
    </>
  )
}
