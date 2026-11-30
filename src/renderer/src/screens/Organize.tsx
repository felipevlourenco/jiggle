import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { sortColors } from '@shared/layout/color'
import { movedIds } from '@shared/layout/diff'
import type { FolderRule } from '@shared/layout/folders'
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
import type { AppItem, Device, LayoutItem } from '@shared/types'
import { ApplyBar } from '../components/ApplyBar'
import { Banner } from '../components/Banner'
import { BeforeAfterPreview } from '../components/BeforeAfterPreview'
import { ColorClusters, ColorPagesEditor } from '../components/ColorPagesEditor'
import { FolderPlaces } from '../components/FolderPlaces'
import { ResetIcon } from '../components/icons'
import { ChoiceList, OptionChip, ToggleChip } from '../components/OptionChip'
import { PageStrip } from '../components/PageStrip'
import { SORTS, SortSegmented } from '../components/SortSegmented'
import { ToolbarActions } from '../components/ToolbarSlot'
import { ApplySheet } from '../sheets/Apply'
import { usePins } from '../state/pins'
import { useApps, useLayout } from '../state/queries'
import { SORT_DEFAULTS, useOrganizeChoice } from '../state/store'
import s from './organize.module.css'
import { LoadingState } from '../components/LoadingState'
import { StateMessage } from '../components/StateMessage'

// `short` is what the chip shows; `label`, the choice in its popover.
const WIDGET_MODES: { value: SortOptions['widgetMode']; label: string; short: string }[] = [
  { value: 'keep-pages', label: 'Keep widget pages', short: 'Keep pages' },
  { value: 'sort-around', label: 'Sort around widgets', short: 'Sort around' },
  { value: 'fill', label: 'Sort widget pages too', short: 'Sort pages too' }
]

const FOLDER_RULES: { value: FolderRule | null; label: string }[] = [
  { value: null, label: 'Off' },
  { value: 'category', label: 'Category' },
  { value: 'developer', label: 'Developer' },
  { value: 'letter', label: 'First letter' }
]

const plural = (n: number, what: string): string => `${n} ${what}${n === 1 ? '' : 's'}`

const appsOf = (items: LayoutItem[]): AppItem[] =>
  items.flatMap((i) => (i.kind === 'app' ? [i] : i.kind === 'folder' ? i.pages.flat() : []))

export function Organize({ device }: { device: Device }) {
  const layout = useLayout(device.udid)
  const apps = useApps(device.udid)
  const [choice, setChoice] = useOrganizeChoice()
  const { pins, setPage1 } = usePins()
  const qc = useQueryClient()
  const [applying, setApplying] = useState(false)
  const [page, setPage] = useState(0) // the page in the previews

  const categories = useMemo(
    () => new Map(apps.data?.apps.map((a) => [a.bundleId, a.category])),
    [apps.data]
  )
  const developers = useMemo(
    () => new Map(apps.data?.apps.map((a) => [a.bundleId, a.developer])),
    [apps.data]
  )
  const colors = useMemo(
    () => new Map(apps.data?.apps.map((a) => [a.bundleId, a.iconColor])),
    [apps.data]
  )
  const before = layout.data?.layout
  const preview = useMemo(() => {
    if (!before) return null
    const categoryOf = (id: string): string => categories.get(id) ?? 'Unknown'
    const optionsFor = (by: SortOptions['by']): SortOptions => ({
      by,
      widgetMode: choice.widgetMode,
      pins,
      // With color, the rows are the pages: each starts on a new one.
      perPage: by === 'color' || choice.perPage,
      folders: choice.folders ?? undefined,
      categoryOf,
      developerOf: (id) => developers.get(id) ?? null,
      colorOf: (id) => colors.get(id) ?? null,
      ...sortColors(choice.colorGroups),
      folderPlaces: choice.folderPlaces
    })
    const after = sortLayout(before, optionsFor(choice.by))
    const moved = movedIds(before, after)
    // Apps inside a moved folder move with it.
    const movedApps = after.pages
      .flat()
      .filter((i) => moved.has(i.id))
      .reduce((n, i) => n + appsOf([i]).length, 0)
    const made = after.pages.flat().filter((i) => i.kind === 'folder' && i.id.startsWith('folder:'))
    return {
      after,
      placeable: folderPages(before, optionsFor('color')),
      newFolders: made.length,
      moved,
      movedApps,
      // The signature leaves empty pages out, so the page count is compared too.
      unchanged:
        before.pages.length === after.pages.length &&
        layoutSignature(serialize(before)) === layoutSignature(serialize(after)),
      totalApps: appsOf([...before.dock, ...before.pages.flat()]).length,
      removedPages: Math.max(0, before.pages.length - after.pages.length),
      addedPages: Math.max(0, after.pages.length - before.pages.length),
      widgetPages: after.pages.filter((p) => p.some((i) => i.kind !== 'app' && i.kind !== 'folder'))
        .length,
      issues: validateLayout(before, after)
    }
  }, [before, categories, developers, colors, choice, pins])

  if (layout.isError) {
    return (
      <StateMessage
        error
        title="Couldn’t read the home screen"
        actions={
          <button className="btn btn-primary btn-lg" onClick={() => void layout.refetch()}>
            Try Again
          </button>
        }
      >
        Make sure your {device.deviceClass} is unlocked and connected.
      </StateMessage>
    )
  }
  const needsAppInfo =
    choice.by !== 'name' || choice.folders === 'category' || choice.folders === 'developer'
  const needsLookup =
    choice.by === 'category' || choice.folders === 'category' || choice.folders === 'developer'
  const waitingForCategories = needsAppInfo && apps.isPending
  if (!before || !preview || waitingForCategories) {
    return <LoadingState fill>Building preview…</LoadingState>
  }

  const sort = SORTS.find((o) => o.by === choice.by)!
  const readOnly = device.state === 'unsupported-os'
  const perPageAllowed = canSortPerPage({ ...choice, folders: choice.folders ?? undefined })
  const perPage = perPageAllowed && (choice.by === 'color' || choice.perPage)
  // Only a page per group can add many pages. A phone that already has more than the limit isn't blocked.
  const tooManyPages =
    perPage && preview.after.pages.length > Math.max(MAX_PAGES, before.pages.length)
  const blocked = preview.issues.length > 0
  const notes = [
    preview.widgetPages > 0 && `${plural(preview.widgetPages, 'widget page')} kept`,
    preview.removedPages > 0 && {
      icon: 'move' as const,
      text: `${plural(preview.removedPages, 'page')} removed`
    },
    preview.addedPages > 0 && {
      icon: 'move' as const,
      text: `${plural(preview.addedPages, 'page')} added`
    },
    preview.newFolders > 0 && {
      icon: 'folder' as const,
      text: `${plural(preview.newFolders, 'folder')} created`
    }
  ].filter((note) => note !== false)
  const lookup = apps.data?.lookup
  const lookupPending = needsLookup && !!lookup && lookup !== 'idle'
  const pageCount = Math.max(preview.after.pages.length, before.pages.length)
  const current = Math.min(page, Math.max(0, pageCount - 1))
  const isDefault = (Object.keys(SORT_DEFAULTS) as (keyof typeof SORT_DEFAULTS)[]).every(
    (key) => choice[key] === SORT_DEFAULTS[key]
  )
  const placeable = perPage && choice.by === 'color' && preview.placeable.folders.length > 0
  return (
    <div className={s.root} data-full-bleed>
      <ToolbarActions>
        <div data-wide>
          <SortSegmented value={choice.by} onChange={(by) => setChoice({ by })} />
          <button className="tbtn" disabled={isDefault} onClick={() => setChoice(SORT_DEFAULTS)}>
            <ResetIcon size={15} />
            Reset
          </button>
        </div>
      </ToolbarActions>

      <div className={s.bar}>
        <div className={s.options}>
          <OptionChip
            label="Widgets"
            width={220}
            value={<b>{WIDGET_MODES.find((m) => m.value === choice.widgetMode)!.short}</b>}
          >
            {(close) => (
              <ChoiceList
                label="Widgets"
                options={WIDGET_MODES}
                value={choice.widgetMode}
                onPick={(widgetMode) => {
                  setChoice({ widgetMode })
                  close()
                }}
              />
            )}
          </OptionChip>
          <OptionChip
            label="Folders"
            width={280}
            value={<b>{FOLDER_RULES.find((r) => r.value === choice.folders)!.label}</b>}
          >
            {(close) => (
              <>
                <ChoiceList
                  label="Folders"
                  options={FOLDER_RULES}
                  value={choice.folders}
                  onPick={(folders) => {
                    setChoice({ folders })
                    // With color pages the popover stays: where folders go is chosen in it too.
                    if (choice.by !== 'color') close()
                  }}
                />
                {placeable && (
                  <FolderPlaces
                    folders={preview.placeable.folders}
                    pages={preview.placeable.pages}
                    places={choice.folderPlaces}
                    order={sortColors(choice.colorGroups).colorOrder}
                    joins={sortColors(choice.colorGroups).colorJoins}
                    onChange={(folderPlaces) => setChoice({ folderPlaces })}
                  />
                )}
              </>
            )}
          </OptionChip>
          <ToggleChip label="Keep page 1" checked={pins.page1} onChange={setPage1} />
          {choice.by === 'category' && (
            <ToggleChip
              label="One category per page"
              disabled={!perPageAllowed}
              checked={perPage}
              describedBy={perPageAllowed ? undefined : 'why-per-page'}
              onChange={(on) => setChoice({ perPage: on })}
            />
          )}
          {choice.by === 'color' && (
            <>
              <span className={`vsep ${s.sep}`} />
              <OptionChip
                label="Color pages"
                short="Pages"
                width={340}
                value={<ColorClusters groups={choice.colorGroups} />}
              >
                {() => (
                  <ColorPagesEditor
                    groups={choice.colorGroups}
                    separate={perPageAllowed}
                    onChange={(colorGroups) => setChoice({ colorGroups })}
                  />
                )}
              </OptionChip>
            </>
          )}
          <label className={`sw ${s.highlight}`}>
            <input
              type="checkbox"
              checked={choice.highlightMoves}
              onChange={(e) => setChoice({ highlightMoves: e.target.checked })}
            />
            <span className={s.long}>Highlight moves</span>
            <span className={s.brief} aria-hidden="true">
              Moves
            </span>
          </label>
        </div>
      </div>

      {choice.by === 'category' && !perPageAllowed && (
        <p className={s.why} id="why-per-page">
          One category per page isn’t available with{' '}
          {choice.widgetMode === 'fill' ? 'Sort widget pages too' : 'category folders'}.
        </p>
      )}
      {(blocked || tooManyPages || lookupPending) && (
        <div className={s.banners}>
          {blocked && (
            <Banner id="why-blocked" severity="error">
              This layout can’t be applied: {preview.issues.map(describeIssue).join('; ')}.
            </Banner>
          )}
          {tooManyPages && (
            <Banner id="why-pages" severity="error">
              This makes {preview.after.pages.length} pages, and iPhone and iPad may allow only{' '}
              {MAX_PAGES}.{' '}
              {choice.by === 'color'
                ? 'Put more colors in one row, or add folders.'
                : 'Turn off One category per page, or add folders.'}
            </Banner>
          )}
          {lookupPending && (
            <Banner severity="warning">
              {lookup === 'offline'
                ? 'Can’t reach the App Store, so some apps are grouped as Unknown or left out of folders.'
                : 'Still looking up categories: the preview may change.'}
            </Banner>
          )}
        </div>
      )}

      <div className={s.stage}>
        <BeforeAfterPreview
          before={before}
          after={preview.after}
          page={current}
          numbered
          moved={choice.highlightMoves ? preview.moved : undefined}
          udid={device.udid}
          kind={device.deviceClass}
        />
      </div>

      <PageStrip
        before={before}
        after={preview.after}
        current={current}
        onSelect={setPage}
        udid={device.udid}
        kind={device.deviceClass}
      />

      <ApplyBar
        moved={preview.movedApps}
        total={preview.totalApps}
        notes={notes.map((note) => (typeof note === 'string' ? note : note.text))}
        deviceClass={device.deviceClass}
        unchanged={preview.unchanged}
        disabled={readOnly || blocked || tooManyPages || preview.unchanged}
        describedBy={
          readOnly
            ? 'read-only-reason'
            : blocked
              ? 'why-blocked'
              : tooManyPages
                ? 'why-pages'
                : undefined
        }
        onApply={() => setApplying(true)}
      />

      {applying && (
        <ApplySheet
          title={`Apply ${sort.title} to ${device.name}?`}
          lines={[{ icon: 'move', text: `${preview.movedApps} apps will move` }, ...notes]}
          doneMessage={`Done! ${device.name} is sorted ${sort.sorted}.`}
          udid={device.udid}
          run={() =>
            window.jiggle.apply.run({
              udid: device.udid,
              reason: `${sort.title} sort`,
              beforeSignature: layoutSignature(serialize(before)),
              after: preview.after,
              removedFromHomeScreen: []
            })
          }
          onRefresh={() => void qc.invalidateQueries({ queryKey: ['layout'] })}
          onClose={() => setApplying(false)}
        />
      )}
    </div>
  )
}
