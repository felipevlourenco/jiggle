import type { BrowserWindow } from 'electron'
import { createExportWindow, loadRenderer } from '../windows'
import type { DrawJob, PageRenderer } from './ExportService'

const READY_TIMEOUT_MS = 20_000

// Draws the export route (ExportPrint.tsx) in an invisible window and takes it as a picture or a PDF.
// The window is reused for every page of one export and closed with `close()`.
export class ElectronPageRenderer implements PageRenderer {
  private win: BrowserWindow | undefined

  async png(job: DrawJob & { sheet: number }) {
    const win = await this.show(job, job.sheet)
    const r = (await win.webContents.executeJavaScript(
      `(() => { const r = document.querySelector('[data-export-page]').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, scale: window.devicePixelRatio } })()`
    )) as { x: number; y: number; width: number; height: number; scale: number }
    // Through the debugger, not capturePage: capturePage only sees the visible window, which a small display
    // (a CI runner) crops, while this draws the whole rectangle whatever the window's size.
    const dbg = win.webContents.debugger
    if (!dbg.isAttached()) dbg.attach('1.3')
    const shot = (await dbg.sendCommand('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      // The clip's scale is on top of the screen's own, so an asked-for one is divided by it.
      clip: {
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
        scale: job.scale ? job.scale / r.scale : r.scale
      }
    })) as { data: string }
    return Buffer.from(shot.data, 'base64')
  }

  async pdf(job: DrawJob) {
    const win = await this.show(job)
    // The route sets @page to one screen, so every home screen page is one PDF page.
    return win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })
  }

  close(): void {
    if (this.win && !this.win.isDestroyed()) this.win.destroy()
    this.win = undefined
  }

  private async show(job: DrawJob, sheet?: number): Promise<BrowserWindow> {
    if (!this.win || this.win.isDestroyed()) this.win = createExportWindow()
    const params = new URLSearchParams({
      udid: job.udid,
      pages: job.pages.join(','),
      wallpaper: job.wallpaper ? '1' : '0',
      names: job.names === false ? '0' : '1',
      dock: job.dock === false ? '0' : '1',
      folders: job.folders ? '1' : '0',
      ...(sheet === undefined ? {} : { sheet: String(sheet) })
    })
    await loadRenderer(this.win, `/export-print?${params}`)
    const deadline = Date.now() + READY_TIMEOUT_MS
    for (;;) {
      const state = (await this.win.webContents.executeJavaScript(
        'document.body.dataset.exportReady ?? ""'
      )) as string
      if (state === '1') return this.win
      if (state) throw new Error(`The page could not be drawn: ${state}`)
      if (Date.now() > deadline) throw new Error('Timed out drawing the page.')
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }
}
