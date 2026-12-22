import { z } from 'zod'
import { COLOR_FAMILIES } from './layout/color'
import type {
  ApplyPlan,
  ApplyResult,
  ApplyStep,
  AppsResult,
  CategoryOverride,
  ColorOverride,
  Device,
  ExportRequest,
  ExportResult,
  Layout,
  LayoutResult,
  Pins,
  SavedLayoutResult,
  Settings,
  LayoutFileResult,
  SnapshotEntry,
  SnapshotSummary,
  UninstallResult
} from './types'

const Udid = z.string().min(1)

const Device_ = z.object({
  udid: Udid,
  name: z.string(),
  productType: z.string(),
  modelName: z.string(),
  deviceClass: z.enum(['iPhone', 'iPad']),
  osVersion: z.string(),
  connection: z.enum(['usb', 'wifi']),
  state: z.enum(['ready', 'locked', 'trust-pending', 'trust-declined', 'unsupported-os', 'error'])
})

const RawIconState_ = z.array(z.array(z.record(z.string(), z.unknown())))

const Snapshot_ = z.object({
  id: z.string(),
  udid: Udid,
  kind: z.enum(['auto-backup', 'saved-layout']),
  name: z.string().nullable(),
  reason: z.string().nullable(),
  createdAt: z.string(),
  osVersion: z.string(),
  deviceName: z.string().optional(),
  deviceClass: z.enum(['iPhone', 'iPad']).optional(),
  appCount: z.number(),
  pageCount: z.number(),
  rawState: RawIconState_
})

// Main re-checks the layout itself (see ApplyService); this only guards the shape.
const isLayout = (v: unknown): v is Layout =>
  typeof v === 'object' &&
  v !== null &&
  Array.isArray((v as Layout).dock) &&
  Array.isArray((v as Layout).pages)
const ApplyPlan_ = z.object({
  udid: Udid,
  reason: z.string().min(1),
  beforeSignature: z.string(),
  after: z.custom<Layout>(isLayout),
  removedFromHomeScreen: z.array(z.string())
}) satisfies z.ZodType<ApplyPlan>

const Pins_ = z.object({
  apps: z.array(z.string().min(1)),
  page1: z.boolean()
}) satisfies z.ZodType<Pins>

const ExportRequest_ = z.discriminatedUnion('format', [
  z.object({
    format: z.enum(['png', 'pdf']),
    udid: Udid,
    page: z.union([
      z.literal('all'),
      z.number().int().min(1),
      z.array(z.number().int().min(1)).min(1).max(100)
    ]),
    wallpaper: z.boolean(),
    names: z.boolean().optional(),
    dock: z.boolean().optional(),
    folders: z.boolean().optional(),
    scale: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional()
  }),
  z.object({ format: z.literal('csv'), udid: Udid, content: z.string().max(5_000_000) })
])

const Settings_ = z.object({
  theme: z.enum(['system', 'light', 'dark']),
  storefront: z.string().regex(/^[a-z]{2}$/),
  backupRetention: z.number().int().min(5).max(200),
  categoryLookupEnabled: z.boolean(),
  updateCheckEnabled: z.boolean(),
  backupOnConnect: z.boolean(),
  wifiEnabled: z.boolean(),
  showDock: z.boolean(),
  highlightMoves: z.boolean()
}) satisfies z.ZodType<Settings>

export const schemas = { Udid, Device: Device_, RawIconState: RawIconState_, Snapshot: Snapshot_ }

// One entry per request channel (`domain:action`): its argument tuple and its result.
// Main validates `args` on every call; `result` only types the renderer.
export const channels = {
  'device:list': { args: z.tuple([]), result: z.array(Device_) },
  'device:refresh': { args: z.tuple([Udid]), result: z.void() },
  'layout:get': { args: z.tuple([Udid]), result: z.custom<LayoutResult>() },
  'apps:list': { args: z.tuple([Udid]), result: z.custom<AppsResult>() },
  // Categories the person set by hand. Setting or resetting one makes the window refetch the apps.
  'apps:overrides': { args: z.tuple([]), result: z.custom<CategoryOverride[]>() },
  'apps:set-category': {
    args: z.tuple([z.string().min(1), z.string().min(1).max(100), z.string()]),
    result: z.custom<{ ok: true } | { ok: false; message: string }>()
  },
  // Backs the layout up, then deletes the apps one by one (`uninstall:progress`). Refuses a non-removable app.
  'apps:uninstall': {
    args: z.tuple([Udid, z.array(z.string().min(1)).min(1).max(300)]),
    result: z.custom<UninstallResult>()
  },
  'apps:reset-category': { args: z.tuple([z.string().min(1)]), result: z.void() },
  // Colors the person set by hand, for the Color sort. null puts Jiggle's own reading back.
  'apps:color-overrides': { args: z.tuple([]), result: z.custom<ColorOverride[]>() },
  'apps:set-color': {
    args: z.tuple([
      z.string().min(1),
      z.string().min(1).max(100),
      z.enum(COLOR_FAMILIES).nullable()
    ]),
    result: z.void()
  },
  // No udid: every device's snapshots, so History still works with nothing plugged in.
  'snapshots:list': { args: z.tuple([Udid.optional()]), result: z.custom<SnapshotEntry[]>() },
  'snapshots:backup': { args: z.tuple([Udid]), result: z.custom<SnapshotSummary>() },
  // Which of the apps on the phone now are new since an earlier backup (for Cleanup).
  'snapshots:new-apps': {
    args: z.tuple([Udid, z.array(z.string()).max(5000)]),
    result: z.array(z.string())
  },
  // Both always resolve: a refusal or failure is an `ok: false` result, not a thrown error.
  // Saved layouts. Save reads the phone as it is now. Rename and delete never need a phone.
  // A saved layout as a Layout (grid of the device it came from), e.g. as the source of a Copy Layout.
  'snapshots:layout': { args: z.tuple([Udid, z.string().min(1)]), result: z.custom<Layout>() },
  'snapshots:save-layout': {
    args: z.tuple([Udid, z.string()]),
    result: z.custom<SavedLayoutResult>()
  },
  'snapshots:rename-layout': {
    args: z.tuple([Udid, z.string().min(1), z.string()]),
    result: z.custom<SavedLayoutResult>()
  },
  'snapshots:delete-layout': {
    args: z.tuple([Udid, z.string().min(1)]),
    result: z.custom<SavedLayoutResult>()
  },
  // Removes a backup file that can't be read. Refuses one that can.
  'snapshots:delete-damaged': { args: z.tuple([Udid, z.string().min(1)]), result: z.void() },
  // A saved layout to a .jiggle file (asks where), and a .jiggle file (asks which) into this device's saved layouts.
  'snapshots:export-layout': {
    args: z.tuple([Udid, z.string().min(1)]),
    result: z.custom<LayoutFileResult>()
  },
  'snapshots:import-layout': { args: z.tuple([Udid]), result: z.custom<LayoutFileResult>() },
  // Asks where to save (the macOS save dialog), then writes. Always resolves.
  'export:run': { args: z.tuple([ExportRequest_]), result: z.custom<ExportResult>() },
  // Stops the export that is running: what it has written so far is removed.
  'export:cancel': { args: z.tuple([]), result: z.void() },
  // "Show in Finder": only for a file this export just wrote.
  'export:reveal': { args: z.tuple([z.string().min(1)]), result: z.void() },
  'settings:get': { args: z.tuple([]), result: z.custom<Settings>() },
  'settings:set': { args: z.tuple([Settings_.partial()]), result: z.custom<Settings>() },
  // The Settings window, as ⌘, opens it.
  'settings:open': { args: z.tuple([]), result: z.void() },
  // Forget the category and icon caches (they are re-fetched when needed).
  'settings:clear-cache': { args: z.tuple([]), result: z.void() },
  'sidecar:get': {
    args: z.tuple([]),
    result: z.custom<SidecarStatus>()
  },
  'pins:get': { args: z.tuple([Udid]), result: z.custom<Pins>() },
  'pins:set': { args: z.tuple([Udid, Pins_]), result: z.custom<Pins>() },
  'apply:run': { args: z.tuple([ApplyPlan_]), result: z.custom<ApplyResult>() },
  // A saved layout, fitted to the apps the phone has now (see reflow).
  'apply:switch': { args: z.tuple([Udid, z.string().min(1)]), result: z.custom<ApplyResult>() },
  'apply:restore': { args: z.tuple([Udid, z.string().min(1)]), result: z.custom<ApplyResult>() },
  // Stops the running change if it has not started writing; its own result then says 'cancelled'.
  'apply:cancel': { args: z.tuple([Udid]), result: z.void() }
} as const

export type ChannelName = keyof typeof channels
export type ChannelArgs<C extends ChannelName> = z.infer<(typeof channels)[C]['args']>
export type ChannelResult<C extends ChannelName> = z.infer<(typeof channels)[C]['result']>

// 'no-usb-service': the engine runs, but the system service it reaches phones through doesn't answer.
const SidecarStatus = z.enum(['starting', 'ready', 'restarting', 'failed', 'no-usb-service'])
export type SidecarStatus = z.infer<typeof SidecarStatus>

// Main → renderer events and their payloads. `device:changed` and `apps:changed` carry none: the renderer refetches.
export const events = {
  'device:changed': z.undefined(),
  'apps:changed': z.undefined(),
  'snapshots:changed': z.undefined(),
  // File > Save Layout…: the window opens its Save Layout sheet.
  'menu:save-layout': z.undefined(),
  // File > Export…
  'menu:export': z.undefined(),
  // File > Copy Layout to Another Device…
  'menu:copy-layout': z.undefined(),
  // Edit > Find: the window's search box.
  'menu:find': z.undefined(),
  // Device > Restore Last Backup…: the window asks, then shows the restore as it runs.
  'menu:restore': z.object({
    udid: z.string(),
    snapshotId: z.string(),
    deviceName: z.string(),
    label: z.string(),
    when: z.string()
  }),
  'uninstall:progress': z.object({ done: z.number(), total: z.number(), name: z.string() }),
  'export:progress': z.object({ done: z.number(), total: z.number() }),
  'settings:changed': z.custom<Settings>(),
  'apply:progress': z.enum(['checking', 'backing-up', 'writing', 'verifying']),
  // A short message to show the person, e.g. "Backed up · 187 apps".
  toast: z.string(),
  // Something failed: shown as an error until the person dismisses it.
  'toast:error': z.string(),
  'sidecar:status': SidecarStatus
} as const

export type EventName = keyof typeof events
export type EventPayload<E extends EventName> = z.infer<(typeof events)[E]>
export type Broadcast = <E extends EventName>(event: E, payload: EventPayload<E>) => void

// What preload exposes as `window.jiggle`.
export interface JiggleApi {
  device: {
    list(): Promise<Device[]>
    // Re-check one device now (the "Try Again" button).
    refresh(udid: string): Promise<void>
    onChanged(listener: () => void): () => void
  }
  layout: {
    get(udid: string): Promise<LayoutResult>
  }
  apps: {
    list(udid: string): Promise<AppsResult>
    overrides(): Promise<CategoryOverride[]>
    setCategory(
      bundleId: string,
      name: string,
      category: string
    ): Promise<{ ok: true } | { ok: false; message: string }>
    resetCategory(bundleId: string): Promise<void>
    colorOverrides(): Promise<ColorOverride[]>
    setColor(bundleId: string, name: string, color: ColorOverride['color'] | null): Promise<void>
    uninstall(udid: string, bundleIds: string[]): Promise<UninstallResult>
    onUninstallProgress(
      listener: (progress: { done: number; total: number; name: string }) => void
    ): () => void
    // Categories arrived from the App Store: refetch.
    onChanged(listener: () => void): () => void
  }
  apply: {
    run(plan: ApplyPlan): Promise<ApplyResult>
    restore(udid: string, snapshotId: string): Promise<ApplyResult>
    switchTo(udid: string, snapshotId: string): Promise<ApplyResult>
    cancel(udid: string): Promise<void>
    onProgress(listener: (step: ApplyStep) => void): () => void
  }
  snapshots: {
    list(udid?: string): Promise<SnapshotEntry[]>
    backup(udid: string): Promise<SnapshotSummary>
    newApps(udid: string, bundleIds: string[]): Promise<string[]>
    saveLayout(udid: string, name: string): Promise<SavedLayoutResult>
    renameLayout(udid: string, id: string, name: string): Promise<SavedLayoutResult>
    deleteLayout(udid: string, id: string): Promise<SavedLayoutResult>
    deleteDamaged(udid: string, id: string): Promise<void>
    exportLayout(udid: string, id: string): Promise<LayoutFileResult>
    importLayout(udid: string): Promise<LayoutFileResult>
    onChanged(listener: () => void): () => void
    // File > Save Layout…
    onSaveRequested(listener: () => void): () => void
    // File > Copy Layout to Another Device…
    onCopyRequested(listener: () => void): () => void
    layout(udid: string, id: string): Promise<Layout>
  }
  menu: {
    onFind(listener: () => void): () => void
    onRestore(listener: (backup: EventPayload<'menu:restore'>) => void): () => void
  }
  toast: {
    onShow(listener: (message: string) => void): () => void
    onError(listener: (message: string) => void): () => void
  }
  pins: {
    get(udid: string): Promise<Pins>
    set(udid: string, pins: Pins): Promise<Pins>
  }
  export: {
    run(request: ExportRequest): Promise<ExportResult>
    reveal(path: string): Promise<void>
    onProgress(listener: (progress: { done: number; total: number }) => void): () => void
    // File > Export…
    onRequested(listener: () => void): () => void
    cancel(): Promise<void>
  }
  settings: {
    get(): Promise<Settings>
    set(patch: Partial<Settings>): Promise<Settings>
    clearCache(): Promise<void>
    open(): Promise<void>
    onChanged(listener: (settings: Settings) => void): () => void
  }
  sidecar: {
    status(): Promise<SidecarStatus>
    onStatus(listener: (status: SidecarStatus) => void): () => void
  }
}
