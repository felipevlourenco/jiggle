import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useDndContext,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type Announcements,
  type DragStartEvent,
  type KeyboardCoordinateGetter
} from '@dnd-kit/core'
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { findItem, locate, makeFolder, moveItems, type DropTarget } from '@shared/layout/edit'
import type { FolderItem, Layout } from '@shared/types'
import { DragCell, DropZone } from './DragCell'
import { ItemTile } from './ItemTile'
import { FolderOverlay } from './FolderOverlay'
import e from './editor.module.css'
import t from './tiles.module.css'
import { EASE_OUT, reducedMotion } from '../styles/motion'

const DROP_MS = 180
const FLIP_MS = 700 // hover a page edge this long to turn the page
const MAKE_ROOM_MS = 250 // rest on an icon this long and the others make room (passing over one does nothing)

// What is being dragged, and whether it has left its open folder (which then steps aside).
const ActiveContext = createContext<{ id: string | null; leftFolder: boolean }>({
  id: null,
  leftFolder: false
})

// Prefer a page edge, then the icon under the pointer, then the page or dock itself. With a keyboard there
// is no pointer, so the nearest icon wins.
const detect: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  // Over an open folder's panel, only the panel counts: the page behind it can't be dropped on until the icon leaves.
  const isPanel = (id: unknown): boolean =>
    !!args.droppableContainers.find((c) => c.id === id)?.data.current?.['panel']
  const inPanel = hits.filter((h) => isPanel(h.id))
  if (inPanel.length) {
    const cells = inPanel.filter((h) => String(h.id).startsWith('cell:'))
    return cells.length ? cells : inPanel
  }
  const flip = hits.filter((h) => String(h.id).startsWith('flip:'))
  if (flip.length) return flip
  const cells = hits.filter((h) => String(h.id).startsWith('cell:'))
  if (cells.length) return cells
  if (hits.length) return hits
  if (args.pointerCoordinates) return []
  const own = args.droppableContainers.filter((c) => String(c.id).startsWith('cell:'))
  return closestCenter({
    ...args,
    droppableContainers: own.length ? own : args.droppableContainers
  })
}

// Arrow keys move the picked-up icon one cell at a time.
const stepByCell: KeyboardCoordinateGetter = (event, { currentCoordinates, context }) => {
  // The size of the icon's own cell as it is on screen. Not `collisionRect`: dnd-kit measures the tile inside
  // without the transforms, so on a zoomed-out phone one step would be two cells.
  const own = String(context.active?.id).replace('drag:', 'cell:')
  const rect = context.droppableRects.get(own) ?? context.collisionRect
  if (!rect) return undefined
  const { x, y } = currentCoordinates
  switch (event.code) {
    case 'ArrowRight':
      return { x: x + rect.width, y }
    case 'ArrowLeft':
      return { x: x - rect.width, y }
    case 'ArrowDown':
      return { x, y: y + rect.height }
    case 'ArrowUp':
      return { x, y: y - rect.height }
  }
  return undefined
}

// Where a drop lands: an icon's slot, a folder, the end of a page or the dock. Null: nowhere.
function resolve(layout: Layout, group: string[], overId: string): DropTarget | null {
  if (overId.startsWith('page:')) {
    const page = Number(overId.slice(5))
    return { zone: 'page', page, index: layout.pages[page]?.length ?? 0 }
  }
  if (overId === 'dock') return { zone: 'dock', index: layout.dock.length }
  if (!overId.startsWith('cell:')) return null
  const id = overId.slice(5)
  if (group.includes(id)) return null
  const at = locate(layout, id)
  if (at?.zone === 'folder') {
    // Over an app in an open folder: reorder, when everything dragged is in that same folder.
    const together = group.every((g) => {
      const from = locate(layout, g)
      return from?.zone === 'folder' && from.folderId === at.folderId
    })
    if (!together) return null
    const open = [...layout.dock, ...layout.pages.flat()].find((i) => i.id === at.folderId)
    const flat = open?.kind === 'folder' ? open.pages.flat() : []
    return { zone: 'folder', folderId: at.folderId, index: flat.findIndex((a) => a.id === id) }
  }
  if (!at) return null
  const over = findItem(layout, id)
  if (over?.kind === 'folder' && group.every((g) => findItem(layout, g)?.kind === 'app')) {
    return { zone: 'folder', folderId: id }
  }
  return at.zone === 'dock'
    ? { zone: 'dock', index: at.index }
    : { zone: 'page', page: at.page, index: at.index }
}

// Where an item is, as a screen reader says it: "on page 2, position 5 of 24".
function where(layout: Layout, id: string): string {
  const at = locate(layout, id)
  if (at?.zone === 'dock') return `in the dock, position ${at.index + 1} of ${layout.dock.length}`
  if (at?.zone === 'page') {
    return `on page ${at.page + 1}, position ${at.index + 1} of ${layout.pages[at.page]!.length}`
  }
  const folder = at && findItem(layout, at.folderId)
  if (folder?.kind !== 'folder') return 'off the home screen'
  const apps = folder.pages.flat()
  return `in ${folder.name}, position ${apps.findIndex((a) => a.id === id) + 1} of ${apps.length}`
}

// Drag and drop for the home screen (Edit mode): pointer and keyboard, page flipping at the edges.
export function EditorDnd({
  layout,
  zoom,
  udid,
  selected,
  onSelect,
  onChange,
  onPreview,
  onFlip,
  onDone,
  children
}: {
  layout: Layout
  zoom: number
  udid: string
  // The icons picked with ⌘-click or shift-click: dragging one of them moves all of them.
  selected: ReadonlySet<string>
  onSelect: (next: ReadonlySet<string>) => void
  onChange: (next: Layout) => void
  // The layout as it would be if the dragged item were dropped here, or null. The page shows it live.
  onPreview: (next: Layout | null) => void
  onFlip: (direction: -1 | 1) => void
  onDone: (keepFolder: boolean) => void // a drag ended: close the folder panel, unless it was a reorder inside it
  children: ReactNode
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // Space picks an icon up, so that Enter is free to open a folder. Either one drops it.
    useSensor(KeyboardSensor, {
      coordinateGetter: stepByCell,
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter', 'Tab'] }
    })
  )
  const [activeId, setActiveId] = useState<string | null>(null)
  const [width, setWidth] = useState(64)
  const [flip, setFlip] = useState<-1 | 1 | null>(null)
  const [leftFolder, setLeftFolder] = useState(false)
  const alt = useRef(false) // Option held: dropping on an app makes a folder
  const [notice, setNotice] = useState<string>()
  const preview = useRef<Layout | null>(null)
  const [previewed, setPreviewed] = useState<Layout | null>(null) // the same, to re-measure when it changes
  const room = useRef<number>(undefined)
  // What the drag was last reported over. The drop uses this: the `over` on dnd-kit's drop event can be one
  // render behind (right as the icons make room it still names the old target, and a drop would undo the move).
  const lastOver = useRef('')
  const heard = useRef<string>(undefined) // what the drop did, for the screen reader
  const setPreview = (next: Layout | null): void => {
    preview.current = next
    setPreviewed(next)
    onPreview(next)
  }
  const latest = useRef(onFlip)
  useEffect(() => {
    latest.current = onFlip
  })

  useEffect(() => {
    if (!flip) return
    const timer = window.setInterval(() => latest.current(flip), FLIP_MS)
    return () => window.clearInterval(timer)
  }, [flip])
  useEffect(() => {
    if (activeId === null) return
    const track = (ev: KeyboardEvent): void => {
      alt.current = ev.altKey
    }
    window.addEventListener('keydown', track)
    window.addEventListener('keyup', track)
    return () => {
      window.removeEventListener('keydown', track)
      window.removeEventListener('keyup', track)
    }
  }, [activeId])
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(undefined), 3000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const end = (keepFolder = false): void => {
    window.clearTimeout(room.current)
    setPreview(null)
    setActiveId(null)
    setLeftFolder(false)
    setFlip(null)
    onDone(keepFolder)
  }
  const onStart = (ev: DragStartEvent): void => {
    alt.current = (ev.activatorEvent as { altKey?: boolean }).altKey ?? false
    lastOver.current = ''
    setActiveId(String(ev.active.id).slice('drag:'.length))
    // The cell as it is on screen. dnd-kit's own size is the tile's without the transforms, which would put
    // the copy beside the pointer, and beside the place it lands, when the phone is zoomed out.
    const cell = (ev.activatorEvent.target as Element).closest('[aria-roledescription="draggable"]')
    setWidth(cell?.getBoundingClientRect().width ?? 64)
  }
  // Everything below works on what is on screen: the preview once the dragged icon has moved, else the layout.
  const shown = (): Layout => preview.current ?? layout
  // What a drag moves: the whole selection when the dragged icon is part of it, else just that icon.
  const groupOf = (id: string): string[] =>
    selected.has(id) && selected.size > 1 ? [...selected] : [id]
  const nameOf = (id: string): string => {
    const count = groupOf(id).length
    return count > 1 ? `${count} icons` : (findItem(layout, id)?.name ?? 'the icon')
  }
  const nameAt = (over: string): string => findItem(shown(), over.slice(5))?.name ?? 'the icon'
  // ⌥ on a single app dropped on another app makes a folder: the layout that drop would give, else null
  const folderFrom = (id: string, over: string): Layout | null =>
    alt.current && over.startsWith('cell:') && groupOf(id).length === 1
      ? makeFolder(shown(), id, over.slice(5))
      : null
  const onOver = (ev: DragOverEvent): void => {
    const over = ev.over ? String(ev.over.id) : ''
    lastOver.current = over
    setFlip(over === 'flip:-1' ? -1 : over === 'flip:1' ? 1 : null)
    // Resting on another icon, or on the end of a page or the dock: the others make room. A folder, or a full
    // place, moves nothing. Its own gap (it has already moved there) keeps things as they are.
    window.clearTimeout(room.current)
    const id = String(ev.active.id).slice('drag:'.length)
    const group = groupOf(id)
    // An app dragged out of its open folder: once the pointer leaves the panel, the panel steps aside.
    if (locate(layout, id)?.zone === 'folder' && !isInPanel(over)) setLeftFolder(true)
    const target = over ? resolve(shown(), group, over) : null
    if (target && target.zone !== 'folder') {
      room.current = window.setTimeout(() => {
        // Not an app a ⌥ drop would fold into: if it moved aside, the drop would only reorder.
        if (folderFrom(id, over)) return
        const next = moveItems(shown(), group, target)
        if (!next) return
        lastOver.current = `cell:${id}` // the drag is over its own gap now, even before the screen shows it
        setPreview(next)
      }, MAKE_ROOM_MS)
    }
  }
  const isInPanel = (over: string): boolean =>
    over.startsWith('panel:') ||
    (over.startsWith('cell:') && locate(layout, over.slice(5))?.zone === 'folder')
  const onEnd = (ev: DragEndEvent): void => {
    const id = String(ev.active.id).slice('drag:'.length)
    const group = groupOf(id)
    const over = lastOver.current
    const made = folderFrom(id, over)
    let next: Layout | null = null
    let full = false
    if (made) {
      next = made
    } else if (group.some((g) => over === `cell:${g}`)) {
      next = preview.current // dropped in the gap it opened
    } else {
      const target = over ? resolve(shown(), group, over) : null
      if (target) {
        next = moveItems(shown(), group, target)
        full = next === null
        if (full) setNotice('Can’t move it there: that page, dock or folder is full.')
      }
    }
    if (next) onChange(next)
    // When it is full, the notice says why.
    heard.current = full
      ? undefined
      : `Dropped ${nameOf(id)} ${next ? where(next, id) : `back ${where(layout, id)}`}.`
    if (selected.size > 0) onSelect(new Set())
    // Reordering inside the open folder leaves it open; dragging out of it, or anywhere else, closes it.
    end(locate(layout, id)?.zone === 'folder' && !leftFolder)
  }

  // What a screen reader hears: names and places, not dnd-kit's ids. dnd-kit asks after our own handlers ran.
  const idOf = (active: { id: string | number }): string => String(active.id).slice('drag:'.length)
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `Picked up ${nameOf(idOf(active))} ${where(layout, idOf(active))}.`,
    onDragOver: ({ active, over: hit }) => {
      const id = idOf(active)
      const group = groupOf(id)
      const over = hit ? String(hit.id) : ''
      if (!over) return 'Not over the phone.'
      if (over.startsWith('flip:')) {
        return `Hold to turn to the ${over === 'flip:1' ? 'next' : 'previous'} page.`
      }
      // Over its own gap: the others made room, so this is where it would go. At the start, nothing new.
      if (group.some((g) => over === `cell:${g}`)) {
        return preview.current ? `Now ${where(preview.current, id)}.` : undefined
      }
      if (folderFrom(id, over)) return `Drop to make a folder with ${nameAt(over)}.`
      const target = resolve(shown(), group, over)
      if (!target) return `Can’t drop ${nameOf(id)} here.`
      if (target.zone === 'folder' && target.index === undefined) {
        return `Drop to put ${nameOf(id)} in ${nameAt(over)}.`
      }
      if (over.startsWith('cell:')) return `Over ${nameAt(over)}.`
      return target.zone === 'dock'
        ? 'End of the dock.'
        : `End of page ${Number(over.slice(5)) + 1}.`
    },
    onDragEnd: () => heard.current,
    onDragCancel: ({ active }) => `Put ${nameOf(idOf(active))} back ${where(layout, idOf(active))}.`
  }

  const active = activeId ? findItem(layout, activeId) : null
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={detect}
      accessibility={{ announcements }}
      onDragStart={onStart}
      onDragOver={onOver}
      onDragEnd={onEnd}
      onDragCancel={() => end()}
    >
      <ActiveContext.Provider value={{ id: activeId, leftFolder }}>
        {children}
      </ActiveContext.Provider>
      <Remeasure watch={previewed} />
      <DragOverlay
        className={e.dragLayer} // while it lands, it must not take the next press
        dropAnimation={reducedMotion() ? null : { duration: DROP_MS, easing: EASE_OUT }}
      >
        {active && (
          <div
            className={e.overlay}
            style={{
              width: width / zoom,
              transform: `scale(${zoom})`,
              transformOrigin: 'top left'
            }}
          >
            <ItemTile item={active} udid={udid} />
            {groupOf(active.id).length > 1 && (
              <span className={e.count}>{groupOf(active.id).length}</span>
            )}
          </div>
        )}
      </DragOverlay>
      <p className={e.notice} role="status">
        {notice}
      </p>
    </DndContext>
  )
}

// Icons move while dragging, and dnd-kit only measures the drop spots when the drag starts: measure them again
// whenever the preview changes, so the next hover hits the icon that is now under the pointer.
function Remeasure({ watch }: { watch: unknown }) {
  const { measureDroppableContainers, droppableContainers } = useDndContext()
  useLayoutEffect(() => {
    if (watch) measureDroppableContainers([...droppableContainers.keys()])
  }, [watch, measureDroppableContainers, droppableContainers])
  return null
}

// Strips along the phone's left and right edge: hold an icon over one to turn the page.
// Always mounted in Edit mode so their positions are known when a drag starts; they only show while dragging.
export function FlipZones() {
  const dragging = useContext(ActiveContext).id !== null
  const cls = dragging ? '' : ` ${e.flipIdle}`
  return (
    <>
      <DropZone id="flip:-1" className={`${e.flip} ${e.flipLeft}${cls}`}>
        {null}
      </DropZone>
      <DropZone id="flip:1" className={`${e.flip} ${e.flipRight}${cls}`}>
        {null}
      </DropZone>
    </>
  )
}

// An open folder: its apps, to drag out onto the page. Hidden (but mounted) while something is dragged.
export function FolderPanel({
  folder,
  udid,
  onRename,
  onClose
}: {
  folder: FolderItem
  udid: string
  onRename: (name: string) => void
  onClose: () => void
}) {
  const { id, leftFolder } = useContext(ActiveContext)
  const [renaming, setRenaming] = useState(false)
  const [refocusName, setRefocusName] = useState(false) // renamed by keyboard: back to the name
  const apps = folder.pages.flat()
  // While an app of this folder is dragged inside it, the panel stays to reorder; dragging anything else, or
  // out past the panel, uncovers the page behind it.
  const hidden = id !== null && (!apps.some((a) => a.id === id) || leftFolder)
  const finish = (name: string): void => {
    setRenaming(false)
    if (name.trim() && name.trim() !== folder.name) onRename(name)
  }
  return (
    <FolderOverlay
      name={folder.name}
      hidden={hidden}
      keepOnEsc={id !== null} // during a drag, Esc cancels the drag
      onClose={onClose}
      title={
        renaming ? (
          <input
            className={e.panelName}
            aria-label="Folder name"
            defaultValue={folder.name}
            autoFocus
            onFocus={(ev) => ev.currentTarget.select()}
            onBlur={(ev) => finish(ev.currentTarget.value)}
            onKeyDown={(ev) => {
              if (ev.key !== 'Enter' && ev.key !== 'Escape') return
              ev.preventDefault() // Esc here ends the renaming, not the folder
              setRefocusName(true)
              if (ev.key === 'Escape') ev.currentTarget.value = folder.name
              ev.currentTarget.blur()
            }}
          />
        ) : (
          <button
            className={e.panelTitle}
            title="Rename folder"
            aria-label={`Rename folder ${folder.name}`}
            autoFocus={refocusName}
            onClick={() => setRenaming(true)}
          >
            {folder.name}
          </button>
        )
      }
    >
      <DropZone id={`panel:${folder.id}`} className={e.panelGrid} panel disabled={hidden}>
        {apps.map((app) => (
          <DragCell
            key={app.id}
            id={app.id}
            panel
            dropTarget={!hidden}
            className={`${t.cell} ${t.draggable}`}
          >
            <ItemTile item={app} udid={udid} />
          </DragCell>
        ))}
      </DropZone>
    </FolderOverlay>
  )
}
