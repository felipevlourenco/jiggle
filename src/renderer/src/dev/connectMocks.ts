import type { ConnectDevice, ConnectScene, ConnectView } from '../connect/connectView'

// Typed stand-ins for the states the app can't be made to show on demand (a locked phone, a declined Trust, a dead
// engine). /dev switches between them; nothing outside /dev imports this.
const sam: ConnectDevice = {
  udid: 'mock-udid',
  name: 'Sam’s iPhone',
  productType: 'iPhone16,1',
  modelName: 'iPhone 15 Pro',
  osVersion: '18.1',
  deviceClass: 'iPhone',
  connection: 'usb'
}
const old: ConnectDevice = { ...sam, modelName: 'iPhone 11', osVersion: '16.7' }

export const CONNECT_MOCKS: { scene: ConnectScene; label: string; view: ConnectView }[] = [
  { scene: 'none', label: 'Default', view: { scene: 'none' } },
  { scene: 'connecting', label: 'Connecting', view: { scene: 'connecting', device: sam } },
  { scene: 'locked', label: 'Locked', view: { scene: 'locked', device: sam } },
  { scene: 'trust-pending', label: 'Trust pending', view: { scene: 'trust-pending', device: sam } },
  {
    scene: 'trust-declined',
    label: 'Trust declined',
    view: { scene: 'trust-declined', device: sam }
  },
  { scene: 'unsupported', label: 'Unsupported iOS', view: { scene: 'unsupported', device: old } },
  { scene: 'engine-error', label: 'Engine error', view: { scene: 'engine-error' } },
  { scene: 'error', label: "Won't open", view: { scene: 'error', device: sam } }
]
