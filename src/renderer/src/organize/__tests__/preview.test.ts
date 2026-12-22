import { describe, expect, it } from 'vitest'
import { DEFAULT_COLOR_GROUPS } from '@shared/layout/color'
import { NO_PINS } from '@shared/layout/pins'
import type { AppInfo, AppItem, Layout, LayoutItem } from '@shared/types'
import type { OrganizeChoice } from '../../state/store'
import { organizePreview } from '../preview'

// The signature reads the raw entry, so each app carries its own.
const app = (id: string): AppItem => ({
  kind: 'app',
  id,
  bundleId: id,
  name: id,
  raw: { bundleIdentifier: id }
})
const info = (id: string, category: string): AppInfo =>
  ({ bundleId: id, name: id, category, developer: null, iconColor: null }) as AppInfo
const folder: LayoutItem = {
  kind: 'folder',
  id: 'f',
  name: 'Money',
  pages: [[app('bank')]],
  raw: {}
}
const layout: Layout = {
  dock: [],
  pages: [[app('zed'), app('beta'), folder, app('alpha')]],
  grid: { columns: 4, rows: 6, dockMax: 4 }
}
const apps = [info('zed', 'Games'), info('beta', 'Finance'), info('alpha', 'Travel')]
const choice: OrganizeChoice = {
  by: 'name',
  widgetMode: 'keep-pages',
  folders: null,
  perPage: false,
  foldersLast: false,
  highlightMoves: true,
  folderPlaces: {},
  colorGroups: DEFAULT_COLOR_GROUPS
}
const run = (patch: Partial<OrganizeChoice> = {}, on = layout) =>
  organizePreview({ layout: on, apps, choice: { ...choice, ...patch }, pins: NO_PINS })
const order = (patch: Partial<OrganizeChoice>): string[] =>
  run(patch)
    .after.pages.flat()
    .map((i) => i.id)

describe('organizePreview', () => {
  it('sorts, and counts the apps that move, folders’ apps included', () => {
    const p = run()
    expect(p.after.pages.flat().map((i) => i.id)).toEqual(['alpha', 'beta', 'f', 'zed'])
    expect(p.movedApps).toBe(2) // alpha and zed swap ends; beta and the folder stay
    expect(p.totalApps).toBe(4)
    expect(p.unchanged).toBe(false)
    expect(p.issues).toEqual([])
  })

  it('says nothing will change for a layout that is already sorted', () => {
    const p = run({}, run().after)
    expect(p.unchanged).toBe(true)
    expect(p.movedApps).toBe(0)
  })

  it('puts folders before the apps by category, or after them when asked', () => {
    expect(order({ by: 'category' })).toEqual(['f', 'beta', 'zed', 'alpha'])
    expect(order({ by: 'category', foldersLast: true })).toEqual(['beta', 'zed', 'alpha', 'f'])
    expect(order({ foldersLast: true })).toEqual(['alpha', 'beta', 'f', 'zed']) // A–Z ignores it
  })

  it('notes the pages a page per category adds', () => {
    const p = run({ by: 'category', perPage: true })
    expect(p.perPage).toBe(true)
    expect(p.notes).toContain('3 pages added')
    expect(p.tooManyPages).toBe(false)
  })

  it('does not offer a page per group for A–Z', () => {
    const p = run({ perPage: true })
    expect(p.perPageAllowed).toBe(false)
    expect(p.perPage).toBe(false)
    expect(p.placeable).toBeUndefined()
  })
})
