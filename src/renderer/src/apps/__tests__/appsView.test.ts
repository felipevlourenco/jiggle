import { describe, expect, it } from 'vitest'
import type { AppInfo, Layout } from '@shared/types'
import {
  canLeave,
  categoriesOf,
  filterRows,
  rowsOf,
  scopeOf,
  showLocation,
  sortRows
} from '../appsView'

const app = (bundleId: string, name: string, extra: Partial<AppInfo> = {}): AppInfo =>
  ({
    bundleId,
    name,
    removable: true,
    size: null,
    iconColor: null,
    developer: null,
    category: 'Utilities',
    categorySource: 'appstore',
    ...extra
  }) as AppInfo
const a = (id: string, name: string): never => ({ kind: 'app', id, bundleId: id, name }) as never
const layout = {
  dock: [a('dock.app', 'Dock App')],
  pages: [
    [
      a('p1.app', 'Page One App'),
      { kind: 'folder', id: 'f', name: 'Money', pages: [[a('in.folder', 'Folded')]] }
    ],
    [a('p10.app', 'Page Two App')]
  ]
} as unknown as Layout

const apps = [
  app('dock.app', 'Dock App'),
  app('p1.app', 'Page One App', { category: 'Travel', developer: 'Airbnb, Inc.', size: 5 }),
  app('in.folder', 'Folded', { category: 'Finance', size: 20 }),
  app('p10.app', 'Page Two App', { size: 10 }),
  app('lib.app', 'In Library', { category: 'Travel' })
]
const rows = rowsOf(apps, layout)

describe('rowsOf', () => {
  it('says where each app sits, and the Library for the ones the layout lacks', () => {
    expect(rows.map((r) => r.location)).toEqual([
      'Dock',
      'Page 1',
      "Folder 'Money' · Page 1",
      'Page 2',
      'App Library'
    ])
  })
  it('puts an app in a scope, and the dock and Library can not leave', () => {
    expect(rows.map(scopeOf)).toEqual(['home', 'home', 'folders', 'home', 'library'])
    expect(rows.map(canLeave)).toEqual([false, true, true, true, false])
  })
  it('curls the quotes of a folder name', () => {
    expect(showLocation("Folder 'Money' · Page 2")).toBe('Folder “Money” · Page 2')
  })
})

describe('filterRows', () => {
  const none = { scope: 'all' as const, category: null, query: '' }
  it('filters by scope, category and search together', () => {
    expect(filterRows(rows, { ...none, scope: 'folders' }).map((r) => r.name)).toEqual(['Folded'])
    expect(filterRows(rows, { ...none, category: 'Travel' })).toHaveLength(2)
    expect(filterRows(rows, { ...none, category: 'Travel', scope: 'library' })).toHaveLength(1)
  })
  it('searches the name, the developer and the bundle ID', () => {
    expect(filterRows(rows, { ...none, query: 'airbnb' }).map((r) => r.name)).toEqual([
      'Page One App'
    ])
    expect(filterRows(rows, { ...none, query: 'LIB.APP' }).map((r) => r.name)).toEqual([
      'In Library'
    ])
    expect(filterRows(rows, { ...none, query: 'xyz' })).toEqual([])
  })
  it('lists the categories once, in order', () => {
    expect(categoriesOf(rows)).toEqual(['Finance', 'Travel', 'Utilities'])
  })
})

describe('sortRows', () => {
  it('sorts by a text column, either way, with the name as tie-break', () => {
    expect(sortRows(rows, { key: 'category', desc: false }).map((r) => r.name)).toEqual([
      'Folded',
      'In Library',
      'Page One App',
      'Dock App',
      'Page Two App'
    ])
    expect(sortRows(rows, { key: 'name', desc: true })[0]!.name).toBe('Page Two App')
  })
  it('sorts Page 2 before Page 10, and keeps an unknown size last either way', () => {
    const many = rowsOf([app('x', 'X'), app('y', 'Y')], {
      dock: [],
      pages: [...Array(9).fill([]), [a('x', 'X')], [a('y', 'Y')]]
    } as unknown as Layout)
    expect(sortRows(many, { key: 'location', desc: false }).map((r) => r.location)).toEqual([
      'Page 10',
      'Page 11'
    ])
    expect(sortRows(rows, { key: 'size', desc: true }).map((r) => r.size)).toEqual([
      20,
      10,
      5,
      null,
      null
    ])
    expect(sortRows(rows, { key: 'size', desc: false }).map((r) => r.size)).toEqual([
      5,
      10,
      20,
      null,
      null
    ])
  })
})
