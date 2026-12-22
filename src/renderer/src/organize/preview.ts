import { sortColors } from '@shared/layout/color'
import { movedIds } from '@shared/layout/diff'
import { serialize } from '@shared/layout/serialize'
import { layoutSignature } from '@shared/layout/signature'
import {
  canSortPerPage,
  folderPages,
  MAX_PAGES,
  sortLayout,
  type SortOptions
} from '@shared/layout/sort'
import { describeIssue, validateLayout } from '@shared/layout/validate'
import type { AppInfo, AppItem, Layout, LayoutItem, Pins } from '@shared/types'
import { movesOf } from '../home/changes'
import type { OrganizeChoice } from '../state/store'

// What the Organize screen shows for a choice: pure, so it can be tested without the screen.

const plural = (n: number, what: string): string => `${n} ${what}${n === 1 ? '' : 's'}`

const appsOf = (items: LayoutItem[]): AppItem[] =>
  items.flatMap((i) => (i.kind === 'app' ? [i] : i.kind === 'folder' ? i.pages.flat() : []))

export function organizePreview({
  layout: before,
  apps,
  choice,
  pins
}: {
  layout: Layout
  apps: readonly AppInfo[]
  choice: OrganizeChoice
  pins: Pins
}) {
  const info = new Map(apps.map((a) => [a.bundleId, a]))
  const rules = { ...choice, folders: choice.folders ?? undefined }
  const perPageAllowed = canSortPerPage(rules)
  // With color, the rows are the pages: each starts on a new one.
  const perPage = perPageAllowed && (choice.by === 'color' || choice.perPage)
  const optionsFor = (by: SortOptions['by']): SortOptions => ({
    by,
    widgetMode: choice.widgetMode,
    pins,
    perPage: by === 'color' || choice.perPage,
    folders: rules.folders,
    foldersLast: by === 'category' && choice.foldersLast,
    categoryOf: (id) => info.get(id)?.category ?? 'Unknown',
    developerOf: (id) => info.get(id)?.developer ?? null,
    colorOf: (id) => info.get(id)?.iconColor ?? null,
    ...sortColors(choice.colorGroups),
    folderPlaces: choice.folderPlaces
  })

  const after = sortLayout(before, optionsFor(choice.by))
  const moved = movedIds(before, after)
  // Apps inside a moved folder move with it.
  const movedApps = appsOf(after.pages.flat().filter((i) => moved.has(i.id))).length
  const newFolders = after.pages
    .flat()
    .filter((i) => i.kind === 'folder' && i.id.startsWith('folder:')).length
  const widgetPages = after.pages.filter((p) =>
    p.some((i) => i.kind !== 'app' && i.kind !== 'folder')
  ).length
  const removed = before.pages.length - after.pages.length

  return {
    after,
    moved,
    moves: movesOf(before, after), // for the confirm sheet
    movedApps,
    pagesAdded: -removed,
    totalApps: appsOf([...before.dock, ...before.pages.flat()]).length,
    notes: [
      widgetPages > 0 && `${plural(widgetPages, 'widget page')} kept`,
      removed > 0 && `${plural(removed, 'page')} removed`,
      removed < 0 && `${plural(-removed, 'page')} added`,
      newFolders > 0 && `${plural(newFolders, 'folder')} created`
    ].filter((n): n is string => !!n),
    // The signature leaves empty pages out, so the page count is compared too.
    unchanged:
      removed === 0 && layoutSignature(serialize(before)) === layoutSignature(serialize(after)),
    perPageAllowed,
    perPage,
    // Only a page per group can add many pages. A phone that already has more than the limit isn't blocked.
    tooManyPages: perPage && after.pages.length > Math.max(MAX_PAGES, before.pages.length),
    issues: validateLayout(before, after).map(describeIssue),
    // With color pages, the person can also say where each folder goes.
    placeable:
      perPage && choice.by === 'color' ? folderPages(before, optionsFor('color')) : undefined
  }
}

export type OrganizePreview = ReturnType<typeof organizePreview>
