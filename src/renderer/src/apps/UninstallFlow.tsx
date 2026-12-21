import { useEffect, useState } from 'react'
import type { UninstallResult } from '@shared/types'
import { Alert, Button, ProgressBar, Sheet } from '../components/ui'
import { listNames } from '../sheets/Uninstall'

const plural = (n: number): string => `${n} app${n === 1 ? '' : 's'}`

// What the flow needs from the phone: the real one calls the IPC; /dev makes it up.
export interface UninstallApi {
  run(bundleIds: string[]): Promise<UninstallResult>
  onProgress(listener: (p: { done: number; name: string }) => void): () => void
}

type Phase =
  | { name: 'confirm' }
  | { name: 'running'; done: number; current: string }
  | { name: 'done'; removed: number }
  | { name: 'error'; message: string; removed: number }

// The destructive alert, then the progress and the result in a sheet. Deleting apps can't be undone by a backup,
// so the alert says so and names them.
export function UninstallFlow({
  deviceName,
  deviceClass,
  apps,
  api,
  onClose
}: {
  deviceName: string
  deviceClass: string
  apps: { bundleId: string; name: string }[]
  api: UninstallApi
  onClose: (changed: boolean) => void // changed: some apps are gone, so the selection is stale
}) {
  const [phase, setPhase] = useState<Phase>({ name: 'confirm' })
  const changed =
    (phase.name === 'done' && phase.removed > 0) || (phase.name === 'error' && phase.removed > 0)
  useEffect(
    () =>
      api.onProgress(({ done, name }) =>
        setPhase((p) => (p.name === 'running' ? { name: 'running', done, current: name } : p))
      ),
    [api]
  )

  const go = async (): Promise<void> => {
    setPhase({ name: 'running', done: 0, current: apps[0]?.name ?? '' })
    let result: UninstallResult
    try {
      result = await api.run(apps.map((a) => a.bundleId))
    } catch (err) {
      result = { ok: false, removed: 0, message: (err as Error).message }
    }
    setPhase(
      result.ok
        ? { name: 'done', removed: result.removed }
        : { name: 'error', message: result.message, removed: result.removed }
    )
  }

  const title = `Uninstall ${plural(apps.length)} from ${deviceName}?`
  if (phase.name === 'confirm')
    return (
      <Alert
        tone="error"
        title={title}
        onClose={() => onClose(false)}
        actions={
          <>
            <Button onClick={() => onClose(false)}>Cancel</Button>
            <Button variant="destructive" onClick={() => void go()}>
              Uninstall
            </Button>
          </>
        }
      >
        {listNames(apps.map((a) => a.name))} will be deleted with{' '}
        {apps.length === 1 ? 'its' : 'their'} data. Your layout is backed up, but restoring it can’t
        reinstall apps.
      </Alert>
    )
  if (phase.name === 'running')
    return (
      <Sheet
        key="running"
        width={440}
        locked // Esc must not close it while apps are being deleted
        title="Uninstalling…"
        subtitle={`Keep your ${deviceClass} connected and unlocked.`}
      >
        <ProgressBar label="Progress" value={phase.done / apps.length} />
        <p role="status" className="ap-note">
          {phase.current} ({Math.min(phase.done + 1, apps.length)} of {apps.length}). This can’t be
          cancelled.
        </p>
      </Sheet>
    )
  return (
    <Sheet
      key={phase.name}
      width={440}
      title={
        phase.name === 'done'
          ? `Done! ${plural(phase.removed)} uninstalled.`
          : 'Couldn’t uninstall everything'
      }
      onClose={() => onClose(changed)}
      actions={<Button onClick={() => onClose(changed)}>Close</Button>}
    >
      {phase.name === 'error' && (
        <p role="alert" className="ap-note">
          {phase.message}
          {phase.removed > 0 ? ` ${plural(phase.removed)} had been removed.` : ''}
        </p>
      )}
    </Sheet>
  )
}
