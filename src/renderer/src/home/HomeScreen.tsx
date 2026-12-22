import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyEvent,
  type MouseEvent,
  type ReactNode,
  type WheelEvent
} from 'react'
import { compact, findItem, locate, renameFolder } from '@shared/layout/edit'
import { gridFor, pageCapacity } from '@shared/layout/grid'
import { findApps, type AppMatch } from '@shared/layout/search'
import { summarize } from '@shared/layout/summarize'
import { describeIssue, validateLayout } from '@shared/layout/validate'
import { isMod, osText } from '@shared/platform'
import type { Device, FolderItem, Layout, LayoutItem } from '@shared/types'
import { Dock } from '../components/Dock'
import { EditorDnd, FlipZones, FolderPanel } from '../components/Editor'
import { FolderPopover } from '../components/FolderPopover'
import { AppIcon } from '../components/IconTile'
import { PageGrid } from '../components/PageGrid'
import { frameSize, PhoneFrame } from '../components/PhoneFrame'
import { ToolbarActions } from '../components/ToolbarSlot'
import { FolderIcon, PencilIcon, UndoIcon } from '../components/icons'
import p from '../components/phone.module.css'
import t from '../components/tiles.module.css'
import { Banner, Button, PageRail, SearchField } from '../components/ui'
import { changedPages, pageFacts, pendingChanges, placeText, railPages } from './changes'
import { Inspector, type InspectedItem } from './Inspector'
import { signatureOf, type HomeSource } from './source'
import './home.css'

const MIN_ZOOM = 0.3
const MAX_ZOOM = 1.2
const SWIPE_DISTANCE = 60 // trackpad pixels before a swipe turns the page
const SWIPE_PAUSE_MS = 120 // a swipe ends when the wheel events stop (inertia included)

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))

export interface PushRequest {
  changes: number
  before: Layout // what the phone had when the draft was started
  after: Layout
}

export interface HomeScreenProps {
  device: Pick<Device, 'udid' | 'name' | 'deviceClass'>
  source: HomeSource
  readOnly?: { version: string } // iOS too old to change: Edit is off
  onExport: () => void
  onOpenOrganize: () => void
  // These two open sheets outside this screen: unplugging the phone replaces the screen, not the sheet.
  onPush?: (push: PushRequest) => void
  onChangeCategory?: (bundleId: string) => void
  initialSelected?: string // the icon the inspector starts on (/dev)
  initialPage?: number
  onPage?: (page: number) => void // the page on screen, 1-based: Export offers it
}

// Home Screen (board G2): page rail | phone preview | inspector, in the solid card. Actions go to the toolbar.
export function HomeScreen({
  device,
  source,
  readOnly,
  onExport,
  onOpenOrganize,
  onPush,
  onChangeCategory,
  initialSelected,
  initialPage = 0,
  onPage
}: HomeScreenProps) {
  const { draft: editor } = source
  const [page, setPage] = useState(initialPage)
  const [chosenZoom, setChosenZoom] = useState<number>()
  const [stage, setStage] = useState({ width: 0, height: 0 })
  const [preview, setPreview] = useState<Layout | null>(null) // see EditorDnd
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set()) // ⌘-click / shift-click in Edit mode
  const [selectedId, setSelectedId] = useState<string | undefined>(initialSelected) // the icon the inspector shows
  const anchor = useRef<string | null>(null) // where a shift-click range starts
  const [openFolder, setOpenFolder] = useState<string | null>(null)

  const mine = editor.draft
  const editing = !!mine && editor.editing
  const phone = source.layout
  const shown = mine?.present ?? phone
  const ready = source.status === 'ready' && !!shown
  const empty = ready && shown.pages.length === 0 && shown.dock.length === 0

  const pageCount = shown?.pages.length ?? 0
  const current = clamp(page, 0, Math.max(0, pageCount - 1))
  useEffect(() => onPage?.(current + 1), [current, onPage])
  const goTo = useCallback(
    (to: number) => setPage(clamp(to, 0, Math.max(0, pageCount - 1))),
    [pageCount]
  )

  // Fit the phone into the window until the user picks a zoom of their own.
  const stageRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    const observer = new ResizeObserver(() =>
      setStage({ width: el.clientWidth, height: el.clientHeight })
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const frame = frameSize(device.deviceClass)
  const fit = stage.height
    ? clamp(
        // The stage has 16 of padding on every side.
        Math.min((stage.height - 40) / frame.height, (stage.width - 40) / frame.width),
        MIN_ZOOM,
        1
      )
    : 0.7
  const zoom = chosenZoom ?? fit

  // A draft for a layout the phone no longer has (it changed, or a push went through).
  const baseSignature = mine ? signatureOf(mine.base) : null
  const phoneSignature = phone ? signatureOf(phone) : null
  useEffect(() => {
    if (baseSignature && phoneSignature && baseSignature !== phoneSignature) editor.reset()
  }, [baseSignature, phoneSignature, editor])

  // The picked icons that are still on the phone (an undo can remove one) and only while editing.
  const selected = useMemo<ReadonlySet<string>>(() => {
    if (!editing || !shown) return new Set()
    const there = new Set([...shown.dock, ...shown.pages.flat()].map((i) => i.id))
    return new Set([...picked].filter((id) => there.has(id)))
  }, [editing, shown, picked])
  const clearPicked = (): void => {
    setPicked(new Set())
    anchor.current = null
  }
  // A click on an icon in Edit mode: ⌘ toggles it, shift picks everything from the last one, a plain click drops
  // the picks, or shows the icon (and opens a folder).
  const pick = (item: LayoutItem, ev: MouseEvent): void => {
    if (ev.metaKey || ev.ctrlKey) {
      const next = new Set(selected)
      if (!next.delete(item.id)) next.add(item.id)
      setPicked(next)
      anchor.current = item.id
    } else if (ev.shiftKey && anchor.current && shown) {
      const list = [shown.dock, ...shown.pages].find((l) => l.some((i) => i.id === item.id)) ?? []
      const [a, b] = [anchor.current, item.id].map((id) => list.findIndex((i) => i.id === id))
      const range =
        a === undefined || a < 0 ? [item] : list.slice(Math.min(a, b!), Math.max(a, b!) + 1)
      setPicked(
        new Set([
          ...selected,
          ...range.filter((i) => i.kind === 'app' || i.kind === 'folder').map((i) => i.id)
        ])
      )
    } else {
      if (selected.size > 0) clearPicked()
      setSelectedId(item.id)
      if (item.kind === 'folder' && selected.size === 0) setOpenFolder(item.id)
    }
  }
  // Esc drops the picks.
  useEffect(() => {
    if (selected.size === 0) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') clearPicked()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected])

  // Search: the page with the match turns up, and a folder that holds it opens.
  const searchBox = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [hit, setHit] = useState(0) // which match of the search is shown
  const matches = useMemo(() => (shown ? findApps(shown, query) : []), [shown, query])
  const found = matches[hit]?.id
  const jumpTo = (match: AppMatch | undefined): void => {
    if (!match) return setOpenFolder(null)
    if (match.page !== null) setPage(match.page)
    setOpenFolder(match.folderId)
  }
  const search = (text: string): void => {
    setQuery(text)
    setHit(0)
    jumpTo(shown ? findApps(shown, text)[0] : undefined)
  }
  const onSearchKey = (e: ReactKeyEvent<HTMLInputElement>): void => {
    if (e.key === 'Escape') return search('')
    if (e.key !== 'Enter' || matches.length === 0) return
    const next = (hit + (e.shiftKey ? -1 : 1) + matches.length) % matches.length
    setHit(next)
    jumpTo(matches[next])
  }
  // ⌘F
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!isMod(e) || e.key.toLowerCase() !== 'f') return
      e.preventDefault()
      searchBox.current?.focus()
      searchBox.current?.select()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ⌘Z / ⇧⌘Z
  useEffect(() => {
    if (!mine) return
    const onKey = (e: KeyboardEvent): void => {
      if (!isMod(e) || e.key.toLowerCase() !== 'z') return
      if ((e.target as HTMLElement).closest('input, textarea')) return
      e.preventDefault()
      if (e.shiftKey) editor.redo()
      else editor.undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mine, editor])

  // ⌘← / ⌘→
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!isMod(e) || (e.target as HTMLElement).closest('input, textarea')) return
      if (e.key === 'ArrowLeft') goTo(current - 1)
      else if (e.key === 'ArrowRight') goTo(current + 1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [current, goTo])

  // Two-finger trackpad swipe: one page per swipe, re-armed once the wheel events stop.
  const swipe = useRef({ distance: 0, armed: true, timer: 0 })
  const onWheel = (e: WheelEvent): void => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
    const st = swipe.current
    window.clearTimeout(st.timer)
    st.timer = window.setTimeout(() => ((st.armed = true), (st.distance = 0)), SWIPE_PAUSE_MS)
    if (!st.armed) return
    st.distance += e.deltaX
    if (Math.abs(st.distance) < SWIPE_DISTANCE) return
    goTo(current + Math.sign(st.distance))
    st.armed = false
    st.distance = 0
  }

  // ----- what the toolbar and the inspector say -----
  const summary = shown ? summarize(shown) : undefined
  const changes = useMemo(() => (mine ? pendingChanges(mine.past, mine.present) : []), [mine])
  const net = !!mine && !!phone && signatureOf(compact(mine.present)) !== signatureOf(phone)
  const pushable = net && changes.length > 0
  const issues = mine ? validateLayout(mine.base, compact(mine.present)).map(describeIssue) : []
  const canEdit = ready && !empty && !readOnly

  const inspected = selected.size === 1 ? [...selected][0] : selectedId
  const thing = shown && inspected ? findItem(shown, inspected) : null
  const item: InspectedItem | undefined = (() => {
    if (!thing || !shown) return undefined
    const at = locate(shown, thing.id)
    const where = at ? placeText(shown, at) : 'Not on the home screen'
    if (thing.kind === 'folder')
      return {
        kind: 'folder',
        name: thing.name,
        sub: plural(thing.pages.flat().length, 'app'),
        tile: <FolderIcon size={28} />,
        location: where
      }
    const facts = source.apps.get(thing.bundleId)
    return {
      kind: 'app',
      name: thing.name,
      sub: facts?.developer ?? '',
      tile: <AppIcon udid={device.udid} app={thing} />,
      location: where,
      category: facts?.category,
      bundleId: thing.bundleId
    }
  })()

  const sub = ready
    ? empty
      ? `${device.name} · 0 apps on the Home Screen`
      : `${device.name} · ${plural(summary!.apps, 'app')} · ${plural(summary!.pages, 'page')} · ${plural(summary!.widgets, 'widget')}`
    : device.name

  const toolbar = (
    <>
      <span className="gs-sub">{sub}</span>
      <div className="hm-actions">
        <SearchField
          ref={searchBox}
          label="Find an app"
          hint="⌘F"
          value={query}
          disabled={!ready || empty}
          onChange={(e) => search(e.target.value)}
          onKeyDown={onSearchKey}
        >
          {query && (
            <span className="hm-hits" aria-live="polite">
              {matches.length ? `${hit + 1} of ${matches.length}` : 'No match'}
            </span>
          )}
        </SearchField>
        {mine && (
          <Button
            onGlass
            icon
            aria-label="Undo"
            disabled={mine.past.length === 0}
            onClick={editor.undo}
          >
            <UndoIcon size={16} />
          </Button>
        )}
        <Button
          onGlass
          className="hm-toggle"
          aria-pressed={editing}
          disabled={!canEdit}
          aria-describedby={readOnly ? 'hm-readonly' : undefined}
          onClick={() => {
            if (editing) {
              editor.done()
              clearPicked()
            } else if (phone) editor.edit(phone)
          }}
        >
          <PencilIcon size={15} />
          {editing ? 'Done' : 'Edit'}
        </Button>
        <Button onGlass icon aria-label="Export" disabled={!ready} onClick={onExport}>
          <svg
            viewBox="0 0 16 16"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M8 10V2.5M5 5l3-3 3 3M5.5 7H4.5A1.5 1.5 0 003 8.5v4A1.5 1.5 0 004.5 14h7a1.5 1.5 0 001.5-1.5v-4A1.5 1.5 0 0011.5 7h-1" />
          </svg>
        </Button>
        {pushable && (
          <Button
            onGlass
            variant="primary"
            disabled={issues.length > 0}
            onClick={() =>
              onPush?.({
                changes: changes.length,
                before: mine!.base,
                after: compact(mine!.present)
              })
            }
          >
            Push to {device.deviceClass}
            <span className="hm-count">{changes.length}</span>
          </Button>
        )}
      </div>
    </>
  )

  // ----- the three states that are not the screen -----
  const skeletonPhone = (dim?: boolean): ReactNode => {
    const grid = gridFor(device.deviceClass)
    return (
      <div className={dim ? 'hm-dim' : undefined}>
        <PhoneFrame zoom={zoom} kind={device.deviceClass}>
          <div
            className={p.grid}
            style={{ gridTemplateColumns: `repeat(${grid.columns}, 1fr)` }}
            aria-hidden="true"
          >
            {Array.from({ length: pageCapacity(grid) }, (_, i) => (
              <div key={i} className={t.cell}>
                <div className={t.skeleton} />
              </div>
            ))}
          </div>
        </PhoneFrame>
      </div>
    )
  }
  const placeholderRail = (
    <PageRail
      pages={Array.from({ length: 5 }, (_, i) => ({
        id: `s${i}`,
        squares: Array.from({ length: 8 }, () => ({ color: 'var(--hair)' }))
      }))}
      current=""
    />
  )

  if (source.status !== 'ready' || !shown) {
    const failed = source.status === 'error'
    return (
      <div className="hm">
        <ToolbarActions>{toolbar}</ToolbarActions>
        {failed && (
          <div className="hm-banner">
            <Banner
              tone="error"
              action={
                <Button small disabled={source.retrying} onClick={source.retry}>
                  {source.retrying ? 'Trying…' : 'Try Again'}
                </Button>
              }
            >
              Couldn’t read the home screen. Make sure your {device.deviceClass} is unlocked and
              connected.
            </Banner>
          </div>
        )}
        <div className="hm-body">
          {placeholderRail}
          <div className="hm-can">
            <div className="hm-stage" ref={stageRef}>
              {skeletonPhone(failed)}
            </div>
            {!failed && (
              <p className="hm-cap" role="status">
                <span className="hm-spin" aria-hidden="true" />
                Reading your home screen…
              </p>
            )}
          </div>
          <Inspector
            loading
            changes={[]}
            problems={[]}
            editing={false}
            canUndo={false}
            onUndo={() => {}}
            onDiscard={() => {}}
          />
        </div>
      </div>
    )
  }

  if (empty) {
    return (
      <div className="hm">
        <ToolbarActions>{toolbar}</ToolbarActions>
        <div className="hm-body">
          <nav className="ui-rail" aria-label="Pages">
            <div className="ui-rail__head">Pages</div>
            <p className="hm-norail">No pages yet</p>
          </nav>
          <div className="hm-can">
            <div className="hm-stage hm-stage--empty" ref={stageRef}>
              <div className="hm-emptyphone">
                <PhoneFrame zoom={Math.min(zoom, 0.42)} kind={device.deviceClass}>
                  <div className={p.grid} aria-hidden="true" />
                </PhoneFrame>
              </div>
              <div className="hm-empty">
                <h2>This home screen is empty</h2>
                <p>
                  Every app on {device.name} currently lives in the App Library. Sort them back onto
                  the Home Screen with Organize.
                </p>
                <Button variant="primary" onClick={onOpenOrganize}>
                  Open Organize
                </Button>
              </div>
            </div>
          </div>
          <Inspector
            home={summary}
            changes={[]}
            problems={[]}
            editing={false}
            canUndo={false}
            onUndo={() => {}}
            onDiscard={() => {}}
          />
        </div>
      </div>
    )
  }

  // ----- the screen -----
  const view = preview ?? shown // while dragging: the layout with the dragged icon in its new place
  const folder = openFolder
    ? ([...view.dock, ...view.pages.flat()].find(
        (i) => i.id === openFolder && i.kind === 'folder'
      ) as FolderItem | undefined)
    : undefined
  const facts = pageFacts(shown.pages[current])
  const color = (bundleId: string): string => source.apps.get(bundleId)?.color ?? 'var(--hair)'
  const openFolderItem = (f: FolderItem): void => {
    setSelectedId(f.id)
    setOpenFolder(f.id)
  }
  const inspect = {
    id: selectedId,
    onSelect: (i: LayoutItem) => setSelectedId(i.id)
  }

  return (
    <div className="hm">
      <ToolbarActions>{toolbar}</ToolbarActions>
      {readOnly && (
        <div className="hm-banner">
          <span id="hm-readonly">
            <Banner tone="warning" title="Read-only.">
              This iOS ({readOnly.version}) can be read but not changed, so Edit is off.
            </Banner>
          </span>
        </div>
      )}
      <div className="hm-body">
        <PageRail
          pages={railPages(shown, color, phone ? changedPages(phone, shown) : [])}
          current={`p${current}`}
          onSelect={(id) => goTo(Number(id.slice(1)))}
        />
        <EditorDnd
          layout={shown}
          zoom={zoom}
          udid={device.udid}
          selected={selected}
          onSelect={(next) => setPicked(next)}
          onChange={editor.change}
          onPreview={setPreview}
          onFlip={(dir) => goTo(current + dir)}
          onDone={(keep) => keep || setOpenFolder(null)}
        >
          <div className="hm-can" onWheel={onWheel}>
            <div className="hm-stage" ref={stageRef}>
              <PhoneFrame zoom={zoom} kind={device.deviceClass}>
                <PageGrid
                  key={current}
                  items={view.pages[current] ?? []}
                  grid={shown.grid}
                  udid={device.udid}
                  edit={editing ? { page: current, selected, onPick: pick } : undefined}
                  inspect={inspect}
                  onFolder={openFolderItem}
                  found={found}
                />
                <Dock
                  items={view.dock}
                  udid={device.udid}
                  edit={editing ? { selected, onPick: pick } : undefined}
                  inspect={inspect}
                  onFolder={openFolderItem}
                  found={found}
                />
                {editing && <FlipZones />}
                {editing && folder && (
                  <FolderPanel
                    folder={folder}
                    udid={device.udid}
                    onRename={(name) => {
                      const next = renameFolder(shown, folder.id, name)
                      if (next) editor.change(next)
                    }}
                    onClose={() => setOpenFolder(null)}
                  />
                )}
                {!editing && folder && (
                  <FolderPopover
                    folder={folder}
                    udid={device.udid}
                    found={found}
                    onClose={() => setOpenFolder(null)}
                  />
                )}
              </PhoneFrame>
            </div>
            <p className="hm-cap" data-bottom-controls>
              <b>
                Page {current + 1} of {pageCount}
              </b>
              {' · '}
              {editing
                ? 'Editing · drag icons to rearrange'
                : `${plural(facts.apps, 'app')} · ${plural(facts.folders, 'folder')}`}
              {editing && (
                <span className="hm-cap__hint">
                  Hold {osText().alt} and drop an app on another to make a folder
                </span>
              )}
            </p>
            <div className="hm-zoom" role="group" aria-label="Zoom">
              <button
                type="button"
                aria-label="Zoom out"
                disabled={zoom <= MIN_ZOOM}
                onClick={() => setChosenZoom(clamp(zoom - 0.1, MIN_ZOOM, MAX_ZOOM))}
              >
                −
              </button>
              <button
                type="button"
                className="hm-zoom__pct"
                aria-label={
                  chosenZoom === undefined ? `Zoom ${Math.round(zoom * 100)}%` : 'Fit to window'
                }
                title={chosenZoom === undefined ? undefined : 'Fit to window'}
                onClick={() => setChosenZoom(undefined)}
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                disabled={zoom >= MAX_ZOOM}
                onClick={() => setChosenZoom(clamp(zoom + 0.1, MIN_ZOOM, MAX_ZOOM))}
              >
                +
              </button>
            </div>
          </div>
        </EditorDnd>
        <Inspector
          item={item}
          multiple={selected.size > 1 ? selected.size : undefined}
          pinned={item?.bundleId ? source.pins.apps.includes(item.bundleId) : undefined}
          onPin={item?.bundleId ? () => source.togglePin(item.bundleId!) : undefined}
          onChangeCategory={
            item?.bundleId && onChangeCategory ? () => onChangeCategory(item.bundleId!) : undefined
          }
          page={shown.pages.length ? facts : undefined}
          home={summary}
          changes={changes}
          problems={issues}
          editing={editing}
          canUndo={!!mine && mine.past.length > 0}
          onUndo={editor.undo}
          onDiscard={editor.discard}
        />
      </div>
    </div>
  )
}
