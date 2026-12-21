import { describe, expect, it } from 'vitest'
import { moveItem } from '@shared/layout/edit'
import type { AppItem, Layout } from '@shared/types'
import {
  changedPages,
  describeStep,
  pageFacts,
  pendingChanges,
  placeText,
  railPages
} from '../changes'

const app = (id: string): AppItem => ({ kind: 'app', id, bundleId: `com.${id}`, name: id, raw: {} })
const layout = (...pages: string[][]): Layout => ({
  dock: [app('phone')],
  pages: pages.map((p) => p.map(app)),
  grid: { columns: 4, rows: 6, dockMax: 4 }
})
const base = layout(['a', 'b', 'c', 'd'], ['e', 'f'])

describe('describeStep', () => {
  it('names the icon that left its page, not the ones that shifted', () => {
    const next = moveItem(base, 'a', { zone: 'page', page: 1, index: 0 })!
    expect(describeStep(base, next)).toEqual({ name: 'a', where: 'Page 2 · Slot 1' })
  })

  it('on one page the icon that went furthest is the one moved', () => {
    const next = moveItem(base, 'a', { zone: 'page', page: 0, index: 3 })!
    expect(describeStep(base, next)).toEqual({ name: 'a', where: 'Page 1 · Slot 4' })
  })

  it('names a move to the dock', () => {
    const next = moveItem(base, 'b', { zone: 'dock', index: 0 })!
    expect(describeStep(base, next)).toEqual({ name: 'b', where: 'Dock · Slot 1' })
  })

  it('nothing moved: nothing to say', () => {
    expect(describeStep(base, base)).toBeNull()
  })
})

describe('pendingChanges', () => {
  it('one row per edit, oldest first', () => {
    const one = moveItem(base, 'a', { zone: 'page', page: 1, index: 0 })!
    const two = moveItem(one, 'e', { zone: 'page', page: 0, index: 0 })!
    expect(pendingChanges([base, one], two).map((c) => c.name)).toEqual(['a', 'e'])
    expect(pendingChanges([], base)).toEqual([])
  })
})

describe('rail and facts', () => {
  it('marks the pages that differ from the phone', () => {
    const next = moveItem(base, 'a', { zone: 'page', page: 1, index: 0 })!
    expect(changedPages(base, next)).toEqual([true, true])
    expect(changedPages(base, base)).toEqual([false, false])
  })

  it('draws a page as one block per item', () => {
    const pages = railPages(base, () => 'red', [false, true])
    expect(pages.map((p) => [p.id, p.squares.length, p.changed])).toEqual([
      ['p0', 4, false],
      ['p1', 2, true]
    ])
  })

  it('counts apps, folders and widgets on a page', () => {
    expect(pageFacts(base.pages[0])).toEqual({ apps: 4, folders: 0, widgets: 0 })
    expect(pageFacts(undefined)).toEqual({ apps: 0, folders: 0, widgets: 0 })
  })

  it('says where an icon is', () => {
    expect(placeText(base, { zone: 'page', page: 2, index: 4 })).toBe('Page 3 · Slot 5')
  })
})
