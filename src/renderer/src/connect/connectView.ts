import type { SidecarStatus } from '@shared/ipc-contract'
import type { Device } from '@shared/types'

// What the Connect screen and the sidebar's device card show. One value for both, so they never disagree.
// Real devices and the engine's status turn into it (connectViewOf); /dev builds it by hand (dev/connectMocks.ts).
export type ConnectScene =
  | 'none' // nothing plugged in
  | 'connecting' // a device is found and being opened. No real state yet: only the gallery shows it.
  | 'locked'
  | 'trust-pending'
  | 'trust-declined'
  | 'unsupported' // iOS too old to change: read-only
  | 'error' // the device is there but won't open
  | 'engine-error' // the device engine itself is down
  | 'connected' // ready: the shell leaves Connect

export type ConnectDevice = Omit<Device, 'state'>

export interface ConnectView {
  scene: ConnectScene
  device?: ConnectDevice
  noUsbService?: boolean // Windows without Apple's driver, Linux without usbmuxd
}

export function connectViewOf(
  device: Device | undefined,
  engine: SidecarStatus,
  noUsbService = false
): ConnectView {
  if (engine === 'failed') return { scene: 'engine-error' }
  if (!device) return { scene: 'none', noUsbService: noUsbService || engine === 'no-usb-service' }
  const scene: Record<Device['state'], ConnectScene> = {
    ready: 'connected',
    locked: 'locked',
    'trust-pending': 'trust-pending',
    'trust-declined': 'trust-declined',
    'unsupported-os': 'unsupported',
    error: 'error'
  }
  const { state, ...rest } = device
  return { scene: scene[state], device: rest }
}

// The sidebar and toolbar buttons work once there is a device to work on: a ready one, or one in read-only mode that
// the person accepted.
export const isUsable = (view: ConnectView, readOnlyAccepted: boolean): boolean =>
  view.scene === 'connected' || (view.scene === 'unsupported' && readOnlyAccepted)
