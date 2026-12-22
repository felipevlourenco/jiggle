import { movedIds } from '@shared/layout/diff'
import { locate, type Place } from '@shared/layout/edit'
import type { AppItem, FolderItem, Layout, LayoutItem } from '@shared/types'
import { SWATCH } from '../components/swatch'
import type { IconColor } from '@shared/types'
import type { RailPage } from '../components/ui'

type Movable = AppItem | FolderItem

// Every app and folder a layout holds, folders' apps included.
function movables(layout: Layout): Movable[] {
  const out: Movable[] = []
  const visit = (item: LayoutItem): void => {
    if (item.kind === 'app') out.push(item)
    else if (item.kind === 'folder') {
      out.push(item)
      item.pages.flat().forEach(visit)
    }
  }
  ;[...layout.dock, ...layout.pages.flat()].forEach(visit)
  return out
}

const sameZone = (a: Place, b: Place): boolean =>
  a.zone === b.zone &&
  (a.zone !== 'page' || (b.zone === 'page' && a.page === b.page)) &&
  (a.zone !== 'folder' || (b.zone === 'folder' && a.folderId === b.folderId))
const samePlace = (a: Place, b: Place): boolean => sameZone(a, b) && a.index === b.index

// "Page 3 · Slot 5", "Dock · Slot 2", "In Travel".
export function placeText(layout: Layout, place: Place): string {
  if (place.zone === 'dock') return `Dock · Slot ${place.index + 1}`
  if (place.zone === 'page') return `Page ${place.page + 1} · Slot ${place.index + 1}`
  const folder = movables(layout).find((m) => m.id === place.folderId)
  return `In ${folder?.name ?? 'a folder'}`
}

// The apps and folders that end up somewhere else, and where: the list an Apply sheet shows.
export function movesOf(before: Layout, after: Layout) {
  const moved = movedIds(before, after)
  return [...after.dock, ...after.pages.flat()].flatMap((item) =>
    (item.kind === 'app' || item.kind === 'folder') && moved.has(item.id)
      ? [{ item, where: placeText(after, locate(after, item.id)!) }]
      : []
  )
}

export interface Change {
  name: string
  where: string // where it ends up
}

// What one edit did, in a few words: the icon that was moved (the one that left its page or folder, else the one
// that went furthest; the rest only shifted to make room), and where it is now. Null: nothing visible changed.
export function describeStep(before: Layout, after: Layout): Change | null {
  const old = new Map(movables(before).map((m) => [m.id, m]))
  const moves: { item: Movable; from: Place | null; to: Place }[] = []
  for (const item of movables(after)) {
    const to = locate(after, item.id)
    if (!to) continue
    const from = locate(before, item.id)
    if (!from || !samePlace(from, to)) moves.push({ item, from, to })
  }
  if (moves.length === 0) {
    const renamed = movables(after).find(
      (m) => m.kind === 'folder' && old.get(m.id)?.name !== m.name
    )
    return renamed ? { name: renamed.name, where: 'Renamed' } : null
  }
  const left = moves.filter((m) => !m.from || !sameZone(m.from, m.to))
  const distance = (m: (typeof moves)[number]): number =>
    m.from && sameZone(m.from, m.to) ? Math.abs(m.from.index - m.to.index) : Infinity
  const main = (left.length ? left : moves).reduce((a, b) => (distance(b) > distance(a) ? b : a))
  const more = left.length > 1 ? left.length - 1 : 0
  return {
    name: more ? `${main.item.name} and ${more} more` : main.item.name,
    where: placeText(after, main.to)
  }
}

// One row per edit, oldest first: the draft's history from the phone's layout to what is shown now.
export function pendingChanges(history: readonly Layout[], present: Layout): Change[] {
  const steps = [...history, present]
  const out: Change[] = []
  for (let i = 1; i < steps.length; i++) {
    const change = describeStep(steps[i - 1]!, steps[i]!)
    if (change) out.push(change)
  }
  return out
}

const idsOf = (page: LayoutItem[] | undefined): string => page?.map((i) => i.id).join('\n') ?? ''

// Pages that differ from the phone's, for the rail's coral dots.
export const changedPages = (base: Layout, now: Layout): boolean[] =>
  now.pages.map((page, i) => idsOf(page) !== idsOf(base.pages[i]))

export const iconColor = (color: IconColor | null | undefined): string => {
  if (!color) return SWATCH.grey
  if (color.chosen) return SWATCH[color.chosen]
  return `hsl(${Math.round(color.h)} ${Math.round(color.s * 100)}% ${Math.round(color.l * 100)}%)`
}

// Each page as little blocks: apps in their icon's colour, folders and widgets in white.
export function railPages(
  layout: Layout,
  colorOf: (bundleId: string) => string,
  changed: boolean[] = []
): RailPage[] {
  return layout.pages.map((page, i) => ({
    id: `p${i}`,
    changed: changed[i],
    squares: page.map((item) =>
      item.kind === 'widget'
        ? { color: 'rgba(255,255,255,.55)', wide: true }
        : item.kind === 'app'
          ? { color: colorOf(item.bundleId) }
          : { color: 'rgba(255,255,255,.5)' }
    )
  }))
}

export interface PageFacts {
  apps: number
  folders: number
  widgets: number
}
export function pageFacts(items: LayoutItem[] | undefined): PageFacts {
  const facts = { apps: 0, folders: 0, widgets: 0 }
  for (const item of items ?? []) {
    if (item.kind === 'app') facts.apps++
    else if (item.kind === 'folder') {
      facts.folders++
      facts.apps += item.pages.flat().length
    } else if (item.kind === 'widget') facts.widgets++
  }
  return facts
}
