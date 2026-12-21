import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { sendToAppLibrary } from '@shared/layout/appLibrary'
import { NO_PINS, toggleAppPin } from '@shared/layout/pins'
import { serialize } from '@shared/layout/serialize'
import { layoutSignature } from '@shared/layout/signature'
import type { Device, Pins } from '@shared/types'
import { ApplySheet } from '../sheets/Apply'
import { useApps, useLayout } from '../state/queries'
import { AppsScreen } from './AppsScreen'
import { rowsOf } from './appsView'
import type { Outcome } from './CategoryPopover'
import type { UninstallApi } from './UninstallFlow'

const NAMES_SHOWN = 6
const plural = (n: number): string => `${n} app${n === 1 ? '' : 's'}`

// The Apps screen on a real device: its apps, layout and pins, and the sheets the app already has.
export function RealApps({
  device,
  readOnly,
  onExport
}: {
  device: Device
  readOnly: boolean
  onExport: () => void
}) {
  const qc = useQueryClient()
  const apps = useApps(device.udid)
  const layout = useLayout(device.udid)
  // The same key the right-click menu of the old screens uses, so both see one set of pins.
  const pinsKey = ['pins', device.udid]
  const pins = useQuery({ queryKey: pinsKey, queryFn: () => window.jiggle.pins.get(device.udid) })
  const savePins = useMutation({
    mutationFn: (next: Pins) => window.jiggle.pins.set(device.udid, next),
    onMutate: (next) => qc.setQueryData(pinsKey, next)
  })

  const rows = useMemo(
    () => (apps.data && layout.data ? rowsOf(apps.data.apps, layout.data.layout) : []),
    [apps.data, layout.data]
  )
  const pinned = useMemo(() => new Set((pins.data ?? NO_PINS).apps), [pins.data])

  const uninstall = useMemo<UninstallApi>(
    () => ({
      run: async (ids) => {
        const result = await window.jiggle.apps.uninstall(device.udid, ids)
        // The phone changed, even if only some apps went.
        for (const key of ['layout', 'apps', 'snapshots'])
          void qc.invalidateQueries({ queryKey: [key] })
        return result
      },
      onProgress: (listener) => window.jiggle.apps.onUninstallProgress(listener)
    }),
    [device.udid, qc]
  )

  const eachApp = async (
    list: { bundleId: string; name: string }[],
    work: (app: { bundleId: string; name: string }) => Promise<Outcome | void>
  ): Promise<Outcome> => {
    for (const app of list) {
      const result = await work(app)
      if (result && !result.ok) return result
    }
    return { ok: true }
  }

  return (
    <AppsScreen
      device={device}
      status={
        apps.isError || layout.isError
          ? 'error'
          : apps.isPending || layout.isPending
            ? 'loading'
            : 'ready'
      }
      rows={rows}
      lookup={apps.data?.lookup ?? 'idle'}
      pinned={pinned}
      readOnly={readOnly}
      onRetry={() => {
        void apps.refetch()
        void layout.refetch()
      }}
      onRetryLookup={() => void apps.refetch()}
      onExport={onExport}
      onPin={(list, pin) => {
        const current = pins.data ?? NO_PINS
        let next = current
        for (const r of list)
          if (current.apps.includes(r.bundleId) !== pin) next = toggleAppPin(next, r.bundleId)
        savePins.mutate(next)
      }}
      onSetCategory={(list, category) =>
        eachApp(list, (a) => window.jiggle.apps.setCategory(a.bundleId, a.name, category))
      }
      onResetCategory={(list) =>
        eachApp(
          list.filter((r) => r.categorySource === 'override'),
          (a) => window.jiggle.apps.resetCategory(a.bundleId)
        )
      }
      uninstall={uninstall}
      sendSheet={(list, close) => {
        const before = layout.data!.layout
        return (
          <ApplySheet
            title={`Send ${plural(list.length)} to the App Library?`}
            lines={[
              ...list.slice(0, NAMES_SHOWN).map((r) => ({ icon: 'move' as const, text: r.name })),
              ...(list.length > NAMES_SHOWN ? [`and ${list.length - NAMES_SHOWN} more`] : []),
              'They stay installed and can be found in the App Library.'
            ]}
            doneMessage={`Done! ${list.length} app${list.length === 1 ? ' is' : 's are'} in the App Library.`}
            udid={device.udid}
            run={() =>
              window.jiggle.apply.run({
                udid: device.udid,
                reason: 'sending apps to the App Library',
                beforeSignature: layoutSignature(serialize(before)),
                after: sendToAppLibrary(before, new Set(list.map((r) => r.bundleId))),
                removedFromHomeScreen: list.map((r) => r.bundleId)
              })
            }
            onRefresh={() => void qc.invalidateQueries({ queryKey: ['layout'] })}
            onClose={close}
          />
        )
      }}
    />
  )
}
