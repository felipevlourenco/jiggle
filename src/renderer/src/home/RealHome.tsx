import { useState } from 'react'
import type { Device } from '@shared/types'
import type { ApplyRequest } from '../sheets/ApplyFlow'
import { ChangeCategorySheet } from '../sheets/ChangeCategory'
import { draftActions } from '../state/draft'
import { useApps } from '../state/queries'
import { iconColor, movesOf } from './changes'
import { HomeScreen, type PushRequest } from './HomeScreen'
import { signatureOf, useHomeSource } from './source'

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

// The Home Screen on a real device. Push opens in the shell (see ApplyFlow); Change Category still uses the old
// sheet until the Settings window moves it to the new look.
export function RealHome({
  device,
  readOnly,
  onExport,
  onPage,
  onOpenOrganize,
  onApply
}: {
  device: Device
  readOnly: boolean
  onExport: () => void
  onPage: (page: number) => void
  onOpenOrganize: () => void
  onApply: (request: ApplyRequest) => void
}) {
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
        onPage={onPage}
        onOpenOrganize={onOpenOrganize}
        onChangeCategory={setChanging}
        onPush={(push: PushRequest) => {
          const changes = plural(push.changes, 'manual change')
          onApply({
            udid: device.udid,
            deviceName: device.name,
            kind: device.deviceClass,
            summary: changes,
            done: `${changes} applied.`,
            changedNote: `Something moved on ${device.name} while you were editing. Refreshing loads its layout and discards your edits.`,
            moves: movesOf(push.before, push.after),
            run: () =>
              window.jiggle.apply.run({
                udid: device.udid,
                reason: 'editing by hand',
                beforeSignature: signatureOf(push.before),
                after: push.after,
                removedFromHomeScreen: []
              }),
            onRefresh: draftActions.reset
          })
        }}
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
