import { APP_LIBRARY, appLocations } from '@shared/layout/locations'
import type { AppInfo, Layout } from '@shared/types'

// What the Apps table shows and how: pure, so the screen and its tests share it.
export interface AppRow extends AppInfo {
  location: string // "Page 2", "Folder 'Money' · Page 2", "Dock" or "App Library"
}
export type Scope = 'all' | 'home' | 'folders' | 'library'
export type SortKey = 'name' | 'category' | 'developer' | 'location' | 'bundleId' | 'size'
export interface Sort {
  key: SortKey
  desc: boolean
}
export const DEFAULT_SORT: Sort = { key: 'name', desc: false }

export const SCOPES: { value: Scope; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'home', label: 'Home Screen' },
  { value: 'folders', label: 'Folders' },
  { value: 'library', label: 'App Library' }
]

export function rowsOf(apps: readonly AppInfo[], layout: Layout): AppRow[] {
  const where = appLocations(layout)
  return apps.map((a) => ({ ...a, location: where.get(a.bundleId)?.location ?? APP_LIBRARY }))
}

export const scopeOf = (row: Pick<AppRow, 'location'>): Exclude<Scope, 'all'> =>
  row.location === APP_LIBRARY ? 'library' : row.location.startsWith('Folder') ? 'folders' : 'home'

// "Folder 'Money' · Page 2" reads better with the quotes the design uses.
export const showLocation = (location: string): string => location.replace(/'([^']*)'/g, '“$1”')

// Apps in the dock or the App Library can't be sent to the App Library; the rest can.
export const canLeave = (row: Pick<AppRow, 'location'>): boolean =>
  row.location !== 'Dock' && row.location !== APP_LIBRARY

export const categoriesOf = (rows: readonly AppRow[]): string[] =>
  [...new Set(rows.map((r) => r.category))].sort((a, b) => a.localeCompare(b))

export function filterRows(
  rows: readonly AppRow[],
  { scope, category, query }: { scope: Scope; category: string | null; query: string }
): AppRow[] {
  const q = query.trim().toLowerCase()
  return rows.filter(
    (r) =>
      (scope === 'all' || scopeOf(r) === scope) &&
      (category === null || r.category === category) &&
      (!q ||
        r.name.toLowerCase().includes(q) ||
        (r.developer ?? '').toLowerCase().includes(q) ||
        r.bundleId.toLowerCase().includes(q))
  )
}

const text = (row: AppRow, key: Exclude<SortKey, 'size'>): string =>
  key === 'developer' ? (row.developer ?? 'Unknown') : row[key]

export function sortRows(rows: readonly AppRow[], { key, desc }: Sort): AppRow[] {
  const dir = desc ? -1 : 1
  return [...rows].sort((a, b) => {
    if (key === 'size') {
      // an app with no size known goes last, whichever way the column is sorted
      if (a.size == null || b.size == null)
        return (a.size == null ? 1 : 0) - (b.size == null ? 1 : 0) || a.name.localeCompare(b.name)
      return dir * (a.size - b.size) || a.name.localeCompare(b.name)
    }
    // numeric: "Page 2" sorts before "Page 10"
    return (
      dir * text(a, key).localeCompare(text(b, key), undefined, { numeric: true }) ||
      a.name.localeCompare(b.name)
    )
  })
}
