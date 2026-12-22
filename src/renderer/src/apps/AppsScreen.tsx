import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { formatBytes, selectionSummary } from '@shared/format'
import type { Device } from '@shared/types'
import { ToolbarActions } from '../components/ToolbarSlot'
import { Thumb } from '../components/Thumb'
import { CloseIcon, ExportIcon, PinIcon, SearchIcon } from '../components/icons'
import {
  Banner,
  Button,
  Checkbox,
  Chip,
  EmptyState,
  Option,
  OptionList,
  Popover,
  SearchField,
  SegmentedControl,
  Skeleton
} from '../components/ui'
import { CategoryPopover, type Outcome } from './CategoryPopover'
import { UninstallFlow, type UninstallApi } from './UninstallFlow'
import {
  canLeave,
  categoriesOf,
  DEFAULT_SORT,
  filterRows,
  SCOPES,
  showLocation,
  sortRows,
  type AppRow,
  type Scope,
  type Sort,
  type SortKey
} from './appsView'
import './apps.css'

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'category', label: 'Category' },
  { key: 'developer', label: 'Developer' },
  { key: 'location', label: 'Location' },
  { key: 'bundleId', label: 'Bundle ID' },
  { key: 'size', label: 'Size' }
]

export interface AppsScreenProps {
  device: Pick<Device, 'udid' | 'name' | 'deviceClass'>
  status: 'loading' | 'error' | 'ready'
  rows: AppRow[]
  lookup: 'idle' | 'running' | 'offline' // the App Store category lookup
  pinned: ReadonlySet<string>
  readOnly?: boolean // an iOS too old to change: the bar's buttons are off
  onRetry: () => void
  onRetryLookup: () => void
  onExport: () => void
  onPin: (rows: AppRow[], pin: boolean) => void
  onSetCategory: (rows: AppRow[], category: string) => Promise<Outcome>
  onResetCategory: (rows: AppRow[]) => Promise<Outcome>
  uninstall: UninstallApi
  // The Apply sheet in the app. `close` clears the selection.
  sendSheet: (rows: AppRow[], close: () => void) => ReactNode
  initial?: {
    query?: string
    picked?: string[]
    scope?: Scope
    dialog?: 'uninstall'
    changing?: boolean
  } // for /dev
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

// The Apps screen (board G3): search, filters, a sortable table and, once apps are picked, a floating bar.
export function AppsScreen(p: AppsScreenProps) {
  const { device, rows, readOnly } = p
  const loading = p.status === 'loading'
  const failed = p.status === 'error'
  const [query, setQuery] = useState(p.initial?.query ?? '')
  const [scope, setScope] = useState<Scope>(p.initial?.scope ?? 'all')
  const [category, setCategory] = useState<string | null>(null)
  const [catMenu, setCatMenu] = useState(false)
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT)
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set(p.initial?.picked))
  const [dialog, setDialog] = useState<'uninstall' | 'send' | undefined>(p.initial?.dialog)
  const [changing, setChanging] = useState(p.initial?.changing ?? false)
  const searchBox = useRef<HTMLInputElement>(null)

  const shown = useMemo(
    () => sortRows(filterRows(rows, { scope, category, query }), sort),
    [rows, scope, category, query, sort]
  )
  const categories = useMemo(() => categoriesOf(rows), [rows])
  // A category that no app has any more (after an uninstall) is not a filter any longer.
  const filterCategory = category !== null && categories.includes(category) ? category : null

  // ⌘F: the Find menu does it in the app; this is for a browser.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        searchBox.current?.focus()
        searchBox.current?.select()
      } else if (
        e.key === 'Escape' &&
        !dialog &&
        !changing &&
        !(e.target as Element).closest('input')
      ) {
        setPicked(new Set())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialog, changing])

  // ----- selection: like in Finder. A click picks this row alone, ⌘ adds or removes it, shift picks a range -----
  const anchor = useRef<string | null>(null)
  const toggle = (id: string): void => {
    anchor.current = id
    setPicked((now) => {
      const next = new Set(now)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }
  const pickTo = (id: string): void => {
    const ids = shown.map((r) => r.bundleId)
    const to = ids.indexOf(id)
    const from = ids.indexOf(anchor.current ?? '')
    const range = from < 0 ? [id] : ids.slice(Math.min(from, to), Math.max(from, to) + 1)
    if (from < 0) anchor.current = id
    setPicked((now) => new Set([...now, ...range]))
  }
  const clickRow = (id: string, e: MouseEvent<HTMLTableRowElement>): void => {
    if ((e.target as Element).closest('button, input, label')) return // they do their own thing
    if (e.shiftKey) pickTo(id)
    else if (e.metaKey || e.ctrlKey) toggle(id)
    else {
      anchor.current = id
      setPicked(new Set([id]))
    }
  }
  const shownPicked = shown.filter((r) => picked.has(r.bundleId)).length
  const allShown = shown.length > 0 && shownPicked === shown.length
  // The header's box: everything in the list, or nothing in it. What a filter hides is left alone.
  const toggleShown = (): void =>
    setPicked((now) => {
      const next = new Set(now)
      for (const r of shown) {
        if (allShown) next.delete(r.bundleId)
        else next.add(r.bundleId)
      }
      return next
    })

  // Every picked app the phone still has, even when a filter hides it: the bar acts on these.
  const chosen = rows.filter((r) => picked.has(r.bundleId))
  const hidden = chosen.filter((r) => !shown.includes(r)).length
  const allPinned = chosen.length > 0 && chosen.every((r) => p.pinned.has(r.bundleId))
  const whyKept = chosen.every((r) => r.removable)
    ? undefined
    : 'Built-in apps can’t be uninstalled.'
  // Apps in the dock or the App Library stay where they are; the rest of a mixed pick can still be sent.
  const movable = chosen.filter(canLeave)
  const whyStuck =
    movable.length === 0
      ? 'Apps in the dock or the App Library can’t be sent there.'
      : movable.length < chosen.length
        ? `Sends ${movable.length} of ${chosen.length}: apps in the dock or the App Library stay.`
        : undefined
  const why = readOnly
    ? 'Changes are turned off for this iOS version.'
    : [whyKept, whyStuck].filter(Boolean).join(' ')

  const done = (): void => {
    setDialog(undefined)
    setPicked(new Set())
  }

  const filtering = scope !== 'all' || filterCategory !== null || query.trim() !== ''
  const clearFilters = (): void => {
    setQuery('')
    setScope('all')
    setCategory(null)
  }
  const count =
    loading || failed
      ? ''
      : shown.length === rows.length
        ? plural(rows.length, 'app')
        : `${shown.length} of ${rows.length} apps`

  const toolbar = (
    <>
      <span className="gs-sub">
        {loading || failed ? device.name : `${plural(rows.length, 'app')} on ${device.name}`}
      </span>
      <div className="ap-actions">
        <SearchField
          ref={searchBox}
          label="Search apps"
          hint="⌘F"
          value={query}
          disabled={loading || failed}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button onGlass icon aria-label="Export" disabled={loading || failed} onClick={p.onExport}>
          <ExportIcon size={16} />
        </Button>
      </div>
    </>
  )

  return (
    <div className="ap" aria-busy={loading || undefined}>
      <ToolbarActions>{toolbar}</ToolbarActions>
      {failed && (
        <div className="ap-banner">
          <Banner
            tone="error"
            action={
              <Button small onClick={p.onRetry}>
                Try Again
              </Button>
            }
          >
            Couldn’t read the app list. Make sure your {device.deviceClass} is unlocked and
            connected.
          </Banner>
        </div>
      )}
      {!failed && p.lookup === 'offline' && (
        <div className="ap-banner">
          <Banner
            tone="warning"
            action={
              <Button small onClick={p.onRetryLookup}>
                Try Again
              </Button>
            }
          >
            Categories couldn’t be loaded. You’re offline — Jiggle will try again later.
          </Banner>
        </div>
      )}
      {!failed && p.lookup === 'running' && (
        <div className="ap-banner">
          <Banner tone="info">Looking up categories…</Banner>
        </div>
      )}

      <div className="ap-filters">
        <SegmentedControl
          label="Show"
          value={scope}
          onChange={setScope}
          options={SCOPES}
          disabled={loading || failed}
        />
        <span className="ui-anchor">
          <Chip
            name={filterCategory ? 'Category' : 'All categories'}
            value={filterCategory ?? undefined}
            open={catMenu}
            selected={filterCategory !== null}
            disabled={loading || failed}
            onClick={() => setCatMenu(!catMenu)}
          />
          <Popover open={catMenu} onClose={() => setCatMenu(false)} label="Category">
            <div className="ap-cats">
              <OptionList label="Category">
                {[null, ...categories].map((c) => (
                  <Option
                    key={c ?? 'all'}
                    checked={c === filterCategory}
                    onSelect={() => {
                      setCategory(c)
                      setCatMenu(false)
                    }}
                  >
                    {c ?? 'All categories'}
                  </Option>
                ))}
              </OptionList>
            </div>
          </Popover>
        </span>
        <span className="ap-count" role="status">
          {count}
        </span>
      </div>

      <div className="ap-scroll" data-picking={chosen.length > 0 || undefined}>
        <table className="ap-table">
          <caption className="ap-sr">Apps on {device.name}</caption>
          <thead>
            <tr>
              {COLUMNS.map(({ key, label }) => (
                <th
                  key={key}
                  data-col={key}
                  aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none'}
                >
                  {key === 'name' && (
                    <Checkbox
                      checked={allShown}
                      indeterminate={shownPicked > 0 && !allShown}
                      disabled={loading || failed || shown.length === 0}
                      onChange={toggleShown}
                    >
                      <span className="ap-sr">Select all</span>
                    </Checkbox>
                  )}
                  <button
                    type="button"
                    className="ap-sort"
                    disabled={loading || failed}
                    onClick={() => setSort({ key, desc: sort.key === key && !sort.desc })}
                  >
                    {label}
                    {sort.key === key && <span aria-hidden="true">{sort.desc ? '↓' : '↑'}</span>}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading || failed
              ? Array.from({ length: 11 }, (_, i) => (
                  <tr key={i} className="ap-skel" aria-hidden="true">
                    <td>
                      <span className="ap-name">
                        <Skeleton width={28} height={28} radius={7} />
                        <Skeleton width={100} height={11} />
                      </span>
                    </td>
                    <td>
                      <Skeleton width={80} height={10} />
                    </td>
                    <td>
                      <Skeleton width={110} height={10} />
                    </td>
                    <td>
                      <Skeleton width={100} height={10} />
                    </td>
                    <td>
                      <Skeleton width={150} height={10} />
                    </td>
                    <td>
                      <Skeleton width={44} height={10} />
                    </td>
                  </tr>
                ))
              : shown.map((r) => {
                  const on = picked.has(r.bundleId)
                  return (
                    <tr
                      key={r.bundleId}
                      data-id={r.bundleId}
                      aria-selected={on}
                      onClick={(e) => clickRow(r.bundleId, e)}
                    >
                      <td>
                        <span className="ap-name">
                          <Checkbox
                            checked={on}
                            onChange={(e) =>
                              (e.nativeEvent as globalThis.MouseEvent).shiftKey
                                ? pickTo(r.bundleId)
                                : toggle(r.bundleId)
                            }
                          >
                            <span className="ap-sr">Select {r.name}</span>
                          </Checkbox>
                          <Thumb udid={device.udid} app={r} />
                          <span className="ap-ellip">{r.name}</span>
                          {p.pinned.has(r.bundleId) && (
                            <span className="ap-pin" data-testid="pin-badge" title="Pinned">
                              <PinIcon size={12} />
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="ap-cat">
                        {r.category}
                        {r.categorySource === 'override' && (
                          <i className="ap-dot" data-testid="override-dot" title="Changed by you" />
                        )}
                      </td>
                      <td className={r.developer ? undefined : 'ap-dim'}>
                        {r.developer ?? 'Unknown'}
                      </td>
                      <td>{showLocation(r.location)}</td>
                      <td className="ap-mono">{r.bundleId}</td>
                      <td className={r.size == null ? 'ap-num ap-dim' : 'ap-num'}>
                        {r.size == null ? '–' : formatBytes(r.size)}
                      </td>
                    </tr>
                  )
                })}
          </tbody>
        </table>
        {!loading && !failed && shown.length === 0 && (
          <EmptyState
            icon={<SearchIcon size={22} />}
            title={
              query.trim()
                ? `No apps match ‘${query.trim()}’`
                : filtering
                  ? 'No apps here'
                  : 'No apps to show'
            }
            actions={
              filtering ? (
                <Button onClick={clearFilters}>
                  {query.trim() ? 'Clear Search' : 'Show All Apps'}
                </Button>
              ) : undefined
            }
          >
            {filtering
              ? 'Check the spelling, or search by developer or bundle ID.'
              : `Your ${device.deviceClass} has no apps Jiggle can read.`}
          </EmptyState>
        )}
      </div>

      {chosen.length > 0 && (
        <div className="ap-bar" role="toolbar" aria-label="Selected apps" data-bottom-bar>
          <b>
            {chosen.some((r) => r.size != null)
              ? selectionSummary(chosen.map((r) => r.size))
              : `${chosen.length} selected`}
            {hidden > 0 && ` · ${hidden} hidden`}
          </b>
          <Button small disabled={readOnly} onClick={() => p.onPin(chosen, !allPinned)}>
            <PinIcon size={14} />
            {allPinned ? 'Unpin' : 'Pin'}
          </Button>
          <Button
            small
            disabled={readOnly || movable.length === 0}
            onClick={() => setDialog('send')}
          >
            Send to App Library
          </Button>
          <span className="ui-anchor">
            <Button
              small
              disabled={readOnly}
              aria-haspopup="dialog"
              aria-expanded={changing}
              onClick={() => setChanging(!changing)}
            >
              Change Category…
            </Button>
            {changing && (
              <CategoryPopover
                rows={chosen}
                known={categories}
                onSet={(c) => p.onSetCategory(chosen, c)}
                onReset={() => p.onResetCategory(chosen)}
                onClose={() => setChanging(false)}
              />
            )}
          </span>
          <Button
            small
            className="ap-danger"
            disabled={readOnly || !!whyKept}
            onClick={() => setDialog('uninstall')}
          >
            Uninstall…
          </Button>
          <Button small icon aria-label="Clear selection" onClick={() => setPicked(new Set())}>
            <CloseIcon size={14} />
          </Button>
          {why && <span className="ap-why">{why}</span>}
        </div>
      )}

      {dialog === 'uninstall' && (
        <UninstallFlow
          deviceName={device.name}
          deviceClass={device.deviceClass}
          apps={chosen}
          api={p.uninstall}
          onClose={(changed) => (changed ? done() : setDialog(undefined))}
        />
      )}
      {dialog === 'send' && p.sendSheet(movable, done)}
    </div>
  )
}
