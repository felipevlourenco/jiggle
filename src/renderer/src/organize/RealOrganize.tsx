import { useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { serialize } from '@shared/layout/serialize'
import { layoutSignature } from '@shared/layout/signature'
import type { Device } from '@shared/types'
import { ApplySheet } from '../sheets/Apply'
import { useDevicePins } from '../state/devicePins'
import { useApps, useLayout } from '../state/queries'
import { useOrganizeChoice } from '../state/store'
import { OrganizeScreen } from './OrganizeScreen'

const WORDS = {
  name: { title: 'A–Z', sorted: 'A–Z' },
  category: { title: 'Category', sorted: 'by category' },
  color: { title: 'Color', sorted: 'by color' }
}

// The Organize screen on a real device: its layout, apps and pins, and the Apply sheet the app already has.
export function RealOrganize({
  device,
  readOnly,
  onConnect,
  onShowPinned
}: {
  device: Device
  readOnly: boolean
  onConnect: () => void
  onShowPinned: () => void
}) {
  const qc = useQueryClient()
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
      applySheet={(preview, before, close) => (
        <ApplySheet
          title={`Apply ${WORDS[choice.by].title} to ${device.name}?`}
          lines={[{ icon: 'move', text: `${preview.movedApps} apps will move` }, ...preview.notes]}
          doneMessage={`Done! ${device.name} is sorted ${WORDS[choice.by].sorted}.`}
          udid={device.udid}
          run={() =>
            window.jiggle.apply.run({
              udid: device.udid,
              reason: `${WORDS[choice.by].title} sort`,
              beforeSignature: layoutSignature(serialize(before)),
              after: preview.after,
              removedFromHomeScreen: []
            })
          }
          onRefresh={() => void qc.invalidateQueries({ queryKey: ['layout'] })}
          onClose={close}
        />
      )}
    />
  )
}
