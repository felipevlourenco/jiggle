import { useMemo } from 'react'
import { serialize } from '@shared/layout/serialize'
import { layoutSignature } from '@shared/layout/signature'
import type { Device } from '@shared/types'
import type { ApplyRequest } from '../sheets/ApplyFlow'
import { useDevicePins } from '../state/devicePins'
import { useApps, useLayout } from '../state/queries'
import { useOrganizeChoice } from '../state/store'
import { OrganizeScreen } from './OrganizeScreen'

// What the backup is named after.
const REASONS = { name: 'A–Z', category: 'Category', color: 'Color' }

// The Organize screen on a real device: its layout, apps and pins. Apply opens in the shell (see ApplyFlow).
export function RealOrganize({
  device,
  readOnly,
  onConnect,
  onShowPinned,
  onApply
}: {
  device: Device
  readOnly: boolean
  onConnect: () => void
  onShowPinned: () => void
  onApply: (request: ApplyRequest) => void
}) {
  const layout = useLayout(device.udid)
  const apps = useApps(device.udid)
  const [choice, setChoice] = useOrganizeChoice()
  const { pins, save } = useDevicePins(device.udid)
  const list = useMemo(() => apps.data?.apps ?? [], [apps.data])

  // A–Z needs only names, which the layout has.
  const needsAppInfo =
    choice.by !== 'name' || choice.folders === 'category' || choice.folders === 'developer'

  return (
    <OrganizeScreen
      device={device}
      status={
        layout.isError
          ? 'error'
          : !layout.data || (needsAppInfo && apps.isPending)
            ? 'loading'
            : 'ready'
      }
      layout={layout.data?.layout}
      apps={list}
      lookup={apps.data?.lookup ?? 'idle'}
      choice={choice}
      onChoice={setChoice}
      pins={pins}
      onKeepPage1={(page1) => save({ ...pins, page1 })}
      readOnly={readOnly}
      onRetry={() => void layout.refetch()}
      onConnect={onConnect}
      onShowPinned={onShowPinned}
      onApply={(preview, before) => {
        const apps = `${preview.movedApps} ${preview.movedApps === 1 ? 'app' : 'apps'}`
        const pages = Math.abs(preview.pagesAdded)
        const pageWords = `${pages} ${pages === 1 ? 'page was' : 'pages were'} ${preview.pagesAdded > 0 ? 'added' : 'removed'}`
        onApply({
          udid: device.udid,
          deviceName: device.name,
          kind: device.deviceClass,
          summary: [`${apps} of ${preview.totalApps} will move`, ...preview.notes].join(' · '),
          done: `${apps} moved${pages ? ` and ${pageWords}` : ''}.`,
          moves: preview.moves,
          run: () =>
            window.jiggle.apply.run({
              udid: device.udid,
              reason: `${REASONS[choice.by]} sort`,
              beforeSignature: layoutSignature(serialize(before)),
              after: preview.after,
              removedFromHomeScreen: []
            })
        })
      }}
    />
  )
}
