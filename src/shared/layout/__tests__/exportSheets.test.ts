import { describe, expect, it } from 'vitest'
import type { AppItem, FolderItem, Layout } from '../../types'
import { exportSheets } from '../exportSheets'

const app = (name: string): AppItem => ({
  kind: 'app',
  id: name,
  bundleId: name,
  name,
  raw: {}
})
const folder = (name: string, parts: number): FolderItem => ({
  kind: 'folder',
  id: name,
  name,
  pages: Array.from({ length: parts }, (_, i) => [app(`${name}${i}`)]),
  raw: {}
})
const layout: Layout = {
  dock: [folder('Docked', 1)],
  pages: [[app('a'), folder('Work', 2)], [folder('Games', 1)]],
  grid: { columns: 4, rows: 6, dockMax: 4 }
}
const names = (sheets: ReturnType<typeof exportSheets>): string[] =>
  sheets.map((s) => ('page' in s ? `page ${s.page}` : `${s.folder} ${s.part}/${s.parts}`))

describe('exportSheets', () => {
  it('is the pages asked for, and nothing else, without folders', () => {
    expect(names(exportSheets(layout, [2, 1]))).toEqual(['page 2', 'page 1'])
  })

  it('adds every page of the folders on those pages, and in the dock when it is drawn', () => {
    expect(names(exportSheets(layout, [1], { folders: true }))).toEqual([
      'page 1',
      'Docked 1/1',
      'Work 1/2',
      'Work 2/2'
    ])
    expect(names(exportSheets(layout, [2], { folders: true, dock: false }))).toEqual([
      'page 2',
      'Games 1/1'
    ])
  })
})
