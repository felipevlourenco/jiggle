import { useSyncExternalStore } from 'react'
import { COLOR_FAMILIES, savedColorGroups, type ColorGroups } from '@shared/layout/color'
import type { FolderRule } from '@shared/layout/folders'
import type { FolderPlace, SortOptions } from '@shared/layout/sort'

// What the Organize screen has chosen. Lives outside the screen so it survives switching tabs.
// ponytail: a hand-rolled store for one object; move to a library when pins and folders (M16–M17) add more.
export interface OrganizeChoice {
  by: SortOptions['by']
  widgetMode: SortOptions['widgetMode']
  folders: FolderRule | null // one folder per category, developer or first letter; null: no folders
  colorGroups: ColorGroups // with by: 'color'; each row starts on a new page; kept across launches
  perPage: boolean // with by: 'category': each category starts on a new page
  foldersLast: boolean // with by: 'category': folder pages after the apps instead of before
  highlightMoves: boolean // a dot on each icon that moves, in the After preview
  folderPlaces: Readonly<Record<string, FolderPlace>> // by folder name; kept too
}

const GROUPS_KEY = 'jiggle.colorGroups'
// What 0.4.0 and earlier saved: read once, to carry the person's colors over.
const OLD_ORDER_KEY = 'jiggle.colorOrder'
const OLD_JOINS_KEY = 'jiggle.colorJoins'
const PLACES_KEY = 'jiggle.folderPlaces'

// A saved value; null if there is none, it can't be read, or there is no storage.
function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as unknown
  } catch {
    return null
  }
}

// The saved folder places that still make sense; none if there are none, or no storage.
function savedPlaces(): Record<string, FolderPlace> {
  try {
    const saved = JSON.parse(localStorage.getItem(PLACES_KEY) ?? '{}') as object | null
    return Object.fromEntries(
      Object.entries(saved ?? {}).filter(
        (e): e is [string, FolderPlace] => e[1] === 'last' || COLOR_FAMILIES.includes(e[1])
      )
    )
  } catch {
    return {}
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // not saved: it lasts until the app closes
  }
}

// What the toolbar's Reset goes back to. Color pages and folder places are saved, and reset on their own;
// page 1 is a pin.
export const SORT_DEFAULTS = {
  by: 'name',
  widgetMode: 'keep-pages',
  folders: null,
  perPage: false,
  foldersLast: false
} as const satisfies Partial<OrganizeChoice>

let choice: OrganizeChoice = {
  ...SORT_DEFAULTS,
  highlightMoves: true,
  folderPlaces: savedPlaces(),
  colorGroups: savedColorGroups(read(GROUPS_KEY), read(OLD_ORDER_KEY), read(OLD_JOINS_KEY))
}
const listeners = new Set<() => void>()

export function useOrganizeChoice(): [OrganizeChoice, (patch: Partial<OrganizeChoice>) => void] {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => choice
  )
  return [
    current,
    (patch) => {
      choice = { ...choice, ...patch }
      if (patch.colorGroups) save(GROUPS_KEY, patch.colorGroups)
      if (patch.folderPlaces) save(PLACES_KEY, patch.folderPlaces)
      listeners.forEach((l) => l())
    }
  ]
}
