import { DEFAULT_COLOR_GROUPS } from '@shared/layout/color'
import type { AppInfo, AppItem, Layout } from '@shared/types'
import type { ApplyPhase } from '../sheets/useApplyRun'
import type { OrganizeChoice } from '../state/store'
import { MOCK_LAYOUT } from './homeMocks'

// The made-up phone of the Home Screen states, with a category and an icon color per app, for the Organize states.
export type OrganizeScene =
  | 'color'
  | 'colors-popover'
  | 'folders-popover'
  | 'widgets-popover'
  | 'loading'
  | 'cant-apply'
  | 'read-only'
  | 'error'
  | 'no-device'

export const ORGANIZE_SCENES: { scene: OrganizeScene; label: string }[] = [
  { scene: 'color', label: 'Color sort' },
  { scene: 'colors-popover', label: 'Color pages popover' },
  { scene: 'folders-popover', label: 'Folders popover' },
  { scene: 'widgets-popover', label: 'Widgets popover' },
  { scene: 'loading', label: 'Loading' },
  { scene: 'cant-apply', label: 'Can’t be applied' },
  { scene: 'read-only', label: 'Read-only' },
  { scene: 'error', label: 'Error' },
  { scene: 'no-device', label: 'No device' }
]

const CATEGORIES = [
  'Social Networking',
  'Productivity',
  'Finance',
  'Travel',
  'Health & Fitness',
  'Utilities'
]
const HUES = [142, 330, 217, 291, 20, 96, 222, 358, 45, 208, 266, 2]

export const ORGANIZE_APPS: AppInfo[] = [...MOCK_LAYOUT.dock, ...MOCK_LAYOUT.pages.flat()]
  .filter((i): i is AppItem => i.kind === 'app')
  .map((a, i) => ({
    bundleId: a.bundleId,
    name: a.name,
    removable: true,
    size: null,
    developer: `${a.name} Inc.`,
    category: CATEGORIES[i % CATEGORIES.length]!,
    categorySource: 'appstore',
    iconColor: { h: HUES[i % HUES.length]!, s: 0.7, l: 0.5 }
  }))

// The signature reads each item's raw entry: without one, a sort would look like no change.
export const ORGANIZE_LAYOUT: Layout = {
  ...MOCK_LAYOUT,
  pages: MOCK_LAYOUT.pages.map((page) =>
    page.map((i) => (i.kind === 'app' ? { ...i, raw: { bundleIdentifier: i.bundleId } } : i))
  )
}

export const choiceFor = (scene: OrganizeScene): OrganizeChoice => ({
  by: scene === 'folders-popover' ? 'category' : scene === 'widgets-popover' ? 'name' : 'color',
  widgetMode: 'keep-pages',
  folders: scene === 'folders-popover' ? 'category' : null,
  perPage: false,
  foldersLast: false,
  highlightMoves: true,
  folderPlaces: {},
  colorGroups: DEFAULT_COLOR_GROUPS
})

// The Apply flow drawn over the Organize window, one state at a time.
export type ApplyScene =
  'closed' | 'confirm' | 'progress' | 'writing' | 'success' | 'changed' | 'disconnected'

export const APPLY_SCENES: { scene: ApplyScene; label: string }[] = [
  { scene: 'closed', label: 'Closed' },
  { scene: 'confirm', label: 'Confirm' },
  { scene: 'progress', label: 'Progress, can cancel' },
  { scene: 'writing', label: 'Progress, writing' },
  { scene: 'success', label: 'Success' },
  { scene: 'changed', label: 'Layout changed' },
  { scene: 'disconnected', label: 'Disconnected' }
]

const BACKUP = { id: 'mock-backup', createdAt: '2026-01-01T09:42:00Z' } as Extract<
  ApplyPhase,
  { name: 'done' }
>['backup']

export const APPLY_PHASES: Record<Exclude<ApplyScene, 'closed'>, ApplyPhase> = {
  confirm: { name: 'confirm' },
  progress: { name: 'running', step: 'backing-up', undo: false },
  writing: { name: 'running', step: 'writing', undo: false },
  success: { name: 'done', backup: BACKUP, undone: false },
  changed: { name: 'error', result: { ok: false, code: 'layout-changed', message: '' } },
  disconnected: {
    name: 'error',
    result: { ok: false, code: 'interrupted', message: '', backup: BACKUP }
  }
}
