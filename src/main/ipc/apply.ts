import type { Broadcast } from '@shared/ipc-contract'
import type { DeviceBridge } from '../services/bridge/DeviceBridge'
import type { ApplyService } from '../services/ApplyService'
import type { SnapshotService } from '../services/SnapshotService'
import { handle, type IpcLike } from './handle'

export function registerApplyIpc(ipc: IpcLike, apply: ApplyService): void {
  handle(ipc, 'apply:run', (plan) => apply.apply(plan))
  handle(ipc, 'apply:switch', (udid, snapshotId) => apply.switchTo(udid, snapshotId))
  handle(ipc, 'apply:restore', (udid, snapshotId) => apply.restore(udid, snapshotId))
  handle(ipc, 'apply:cancel', (udid) => apply.cancel(udid))
}

interface MenuDeps {
  bridge: DeviceBridge
  snapshots: SnapshotService
  broadcast: Broadcast
}

// Device > Restore Last Backup…: the newest backup of the first ready device. Nothing is written here:
// the window confirms and restores, so the steps and the "keep connected" warning are on screen.
export async function restoreLastBackup({ bridge, snapshots, broadcast }: MenuDeps): Promise<void> {
  const device = (await bridge.listDevices()).find((d) => d.state === 'ready')
  if (!device)
    return void broadcast('toast', 'Connect an unlocked iPhone or iPad to restore a backup.')
  const last = await snapshots.latest(device.udid)
  if (!last) return void broadcast('toast', 'There are no backups to restore yet.')
  broadcast('menu:restore', {
    udid: device.udid,
    snapshotId: last.id,
    deviceName: device.name,
    label: last.name ?? last.reason ?? 'backup',
    when: new Date(last.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
  })
}
