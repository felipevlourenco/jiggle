import { join } from 'node:path'
import { app, BrowserWindow, shell } from 'electron'
import log from 'electron-log/main'
import { OS } from '@shared/platform'

// End-to-end tests on a developer's computer (ignored in packaged builds): windows are never shown, so they don't
// jump in front, and real typing or clicks can't land in them.
export const hiddenWindows = !app.isPackaged && !!process.env['JIGGLE_HIDDEN']

// The native glass layer needs macOS 26. The package looks for its binary the moment it loads and throws where there
// is none, so it is only imported on a Mac that has it. Older Macs keep the system blur, other systems a plain window.
const GLASS = OS === 'mac' && Number(process.getSystemVersion().split('.')[0]) >= 26
const glassModule = GLASS ? import('electron-liquid-glass') : undefined

let mainWindow: BrowserWindow | undefined

// A Mac draws its traffic lights over the page, at their default place (the page keeps that corner free).
// Glass needs a transparent window and no vibrancy: the two fight. Elsewhere a window keeps the system's own frame.
const macChrome = OS === 'mac' && {
  titleBarStyle: 'hiddenInset' as const,
  ...(GLASS
    ? { transparent: true }
    : { vibrancy: 'sidebar' as const, backgroundColor: '#00000000' })
}

// Puts the glass layer behind the page, then tells the page whether it is there (`html[data-glass]`, see shell.css).
// Marked again on every load, so a reload in dev keeps it.
async function attachGlass(win: BrowserWindow): Promise<void> {
  let on = false
  try {
    const glass = (await glassModule)?.default
    // cornerRadius is the window shape (board G12). Variants are private macOS APIs ("not for prod"): left alone.
    on = !!glass && glass.addView(win.getNativeWindowHandle(), { cornerRadius: 26 }) >= 0
  } catch (error) {
    log.warn('Liquid glass is not available', error)
  }
  // A transparent window with no glass behind it would show the desktop.
  if (GLASS && !on) win.setVibrancy('sidebar')
  const mark = () =>
    win.webContents.executeJavaScript(
      `document.documentElement.dataset.glass = '${on ? 'on' : 'off'}'`
    )
  win.webContents.on('dom-ready', () => void mark())
  await mark()
}

// For what only the main window can show: brings it forward, or opens it first if it was closed.
export function withMainWindow(run: () => void): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (!hiddenWindows) mainWindow.show()
    return run()
  }
  // ponytail: assumes the page is listening once loaded; `run` reads the phone and its backups first.
  createMainWindow().webContents.once('did-finish-load', run)
}

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    show: false,
    ...macChrome,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: !hiddenWindows // a hidden window must keep drawing and running its timers
    }
  })

  win.once('ready-to-show', () => {
    if (!hiddenWindows) win.show()
  })
  if (GLASS) win.setWindowButtonVisibility(true) // the glass package's README asks for it
  win.webContents.once('did-finish-load', () => void attachGlass(win)) // every system: the page needs to know

  // Never open new windows or navigate away; external links go to the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())

  // JIGGLE_ROUTE=/dev (dev only, ignored in packaged builds) opens that route instead of the app.
  loadRenderer(win, app.isPackaged ? undefined : process.env['JIGGLE_ROUTE'])
  mainWindow = win
  return win
}

// JIGGLE_LEGACY_UI=1 (dev and tests, ignored in packaged builds) shows the shell from before Liquid Glass, with every
// screen, until the new shell has them. The page reads it from `?legacy`; the hash router leaves the query alone.
const legacyUi = !app.isPackaged && !!process.env['JIGGLE_LEGACY_UI']

// The same page for every window; `route` picks the screen ("/settings").
export function loadRenderer(win: BrowserWindow, route?: string): Promise<void> {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) return win.loadURL(`${devUrl}${legacyUi ? '?legacy' : ''}${route ? `#${route}` : ''}`)
  return win.loadFile(join(__dirname, '../renderer/index.html'), {
    ...(legacyUi && { search: 'legacy' }),
    ...(route && { hash: route })
  })
}

// An invisible window that draws the export pages (see ExportService). Same preload as every window.
export function createExportWindow(): BrowserWindow {
  const win = new BrowserWindow({
    show: false,
    width: 1400, // larger than the biggest page, which is captured by its rectangle
    height: 1000,
    enableLargerThanScreen: true, // a small display (a CI runner) must not crop the page
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  })
  win.removeMenu() // Windows and Linux draw a menu bar in every window; no effect on a Mac
  return win
}

let settingsWindow: BrowserWindow | undefined

// One Settings window: ⌘, again just brings it forward.
export function openSettingsWindow(): void {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (!hiddenWindows) {
      settingsWindow.show()
      settingsWindow.focus()
    }
    return
  }
  settingsWindow = new BrowserWindow({
    show: !hiddenWindows,
    width: 680,
    height: 520,
    useContentSize: true, // the same room for the page where the system draws its own title bar
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    title: 'Settings',
    ...macChrome,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: !hiddenWindows
    }
  })
  settingsWindow.removeMenu() // the fixed height leaves no room for a menu bar
  settingsWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  settingsWindow.webContents.on('will-navigate', (e) => e.preventDefault())
  const win = settingsWindow
  win.webContents.once('did-finish-load', () => void attachGlass(win))
  loadRenderer(win, '/settings')
}
