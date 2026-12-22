import { useQueryClient } from '@tanstack/react-query'
import { applyCleanup } from '@shared/layout/cleanup'
import { serialize } from '@shared/layout/serialize'
import { layoutSignature } from '@shared/layout/signature'
import type { Device } from '@shared/types'
import { movesOf } from '../home/changes'
import type { ApplyRequest } from '../sheets/ApplyFlow'
import { useCleanup } from '../state/queries'
import { CleanupScreen } from './CleanupScreen'

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

// Cleanup on a real device. Fix opens in the shell (see ApplyFlow).
export function RealCleanup({
  device,
  readOnly,
  onApply
}: {
  device: Device
  readOnly: boolean
  onApply: (request: ApplyRequest) => void
}) {
  const qc = useQueryClient()
  const { layout, issues, checking } = useCleanup(device.udid)
  const before = layout.data?.layout

  return (
    <CleanupScreen
      device={device}
      status={
        layout.isError
          ? 'error'
          : !before || ((checking || layout.isFetching) && issues.length === 0)
            ? 'scanning'
            : 'ready'
      }
      issues={issues}
      readOnly={readOnly ? `Changes are turned off for iOS ${device.osVersion}.` : undefined}
      onScan={() => {
        // New apps are found by comparing with the backups.
        void qc.invalidateQueries({ queryKey: ['snapshots'] })
        void layout.refetch()
      }}
      onFix={(chosen) => {
        if (!before) return
        const after = applyCleanup(before, chosen)
        const gone = before.pages.length - after.pages.length
        const things = plural(chosen.length, 'thing')
        onApply({
          udid: device.udid,
          deviceName: device.name,
          kind: device.deviceClass,
          title: `Fix ${things} on ${device.name}?`,
          confirmLabel: 'Fix Selected',
          summary: [things, gone > 0 && `${plural(gone, 'page')} removed`]
            .filter(Boolean)
            .join(' · '),
          done: `${things} fixed.`,
          changedNote: `Something moved on ${device.name} since the scan. Refresh to scan again.`,
          moves: movesOf(before, after),
          run: () =>
            window.jiggle.apply.run({
              udid: device.udid,
              reason: 'cleaning up',
              beforeSignature: layoutSignature(serialize(before)),
              after,
              removedFromHomeScreen: []
            })
        })
      }}
    />
  )
}
