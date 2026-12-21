import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Device } from '@shared/types'
import { ApplySheet } from '../sheets/Apply'
import { ChangeCategorySheet } from '../sheets/ChangeCategory'
import { draftActions } from '../state/draft'
import { useApps } from '../state/queries'
import { iconColor } from './changes'
import { HomeScreen, type PushRequest } from './HomeScreen'
import { useHomeSource } from './source'

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

// The Home Screen on a real device. The sheets are the ones the app already has; they move to the new look with
// the Apply flow and the Settings window.
export function RealHome({
  device,
  readOnly,
  onExport,
  onOpenOrganize
}: {
  device: Device
  readOnly: boolean
  onExport: () => void
  onOpenOrganize: () => void
}) {
  const qc = useQueryClient()
  const source = useHomeSource(device.udid, iconColor)
  const apps = useApps(device.udid).data?.apps
  const [changing, setChanging] = useState<string>()
  const app = apps?.find((a) => a.bundleId === changing)

  return (
    <>
      <HomeScreen
        device={device}
        source={source}
        readOnly={readOnly ? { version: device.osVersion } : undefined}
        onExport={onExport}
        onOpenOrganize={onOpenOrganize}
        onChangeCategory={setChanging}
        pushSheet={(push: PushRequest, close) => (
          <ApplySheet
            title={`Apply ${plural(push.changes, 'change')} to ${device.name}?`}
            lines={[{ icon: 'move', text: plural(push.changes, 'manual change') }]}
            doneMessage={`Done! ${device.name} matches your edits.`}
            udid={device.udid}
            run={() =>
              window.jiggle.apply.run({
                udid: device.udid,
                reason: 'editing by hand',
                beforeSignature: push.beforeSignature,
                after: push.after,
                removedFromHomeScreen: []
              })
            }
            onRefresh={() => {
              draftActions.reset()
              void qc.invalidateQueries({ queryKey: ['layout'] })
            }}
            onClose={close}
          />
        )}
      />
      {app && (
        <ChangeCategorySheet
          app={app}
          known={apps?.map((a) => a.category) ?? []}
          onClose={() => setChanging(undefined)}
        />
      )}
    </>
  )
}
