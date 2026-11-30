import { app, Menu, type MenuItemConstructorOptions } from 'electron'

export function buildMenu(handlers: {
  backUpNow: () => void
  restoreLast: () => void
  openSettings: () => void
  checkForUpdates: () => void
  refresh: () => void
  saveLayout: () => void
  exportLayout: () => void
  copyLayout: () => void
  find: () => void
}): void {
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'Jiggle',
      submenu: [
        { role: 'about' },
        // Dev builds have no release feed to ask.
        { label: 'Check for Updates…', enabled: app.isPackaged, click: handlers.checkForUpdates },
        { type: 'separator' },
        {
          id: 'settings',
          label: 'Settings…',
          accelerator: 'CmdOrCtrl+,',
          click: handlers.openSettings
        },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'File',
      submenu: [
        {
          id: 'save-layout',
          label: 'Save Layout…',
          accelerator: 'CmdOrCtrl+S',
          click: handlers.saveLayout
        },
        {
          id: 'export',
          label: 'Export…',
          accelerator: 'CmdOrCtrl+E',
          click: handlers.exportLayout
        },
        {
          id: 'copy-layout',
          label: 'Copy Layout to Another Device…',
          click: handlers.copyLayout
        }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        // For text fields. On the home screen the window takes ⌘Z and ⇧⌘Z itself, for the edits.
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        // A Mac only runs ⌘X, ⌘C and ⌘V in text fields when the menu has these.
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
        { type: 'separator' },
        { id: 'find', label: 'Find', accelerator: 'CmdOrCtrl+F', click: handlers.find }
      ]
    },
    {
      label: 'Device',
      submenu: [
        { id: 'refresh', label: 'Refresh', accelerator: 'CmdOrCtrl+R', click: handlers.refresh },
        { id: 'backup', label: 'Back Up Now', click: handlers.backUpNow },
        { id: 'restore-last', label: 'Restore Last Backup…', click: handlers.restoreLast }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'resetZoom' },
        ...(app.isPackaged
          ? []
          : ([{ type: 'separator' }, { role: 'toggleDevTools' }] as MenuItemConstructorOptions[]))
      ]
    },
    { role: 'windowMenu' }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
