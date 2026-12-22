import type { KeyboardEvent, MouseEvent } from 'react'
import { placeItems } from '@shared/layout/place'
import type { FolderItem, Grid, LayoutItem } from '@shared/types'
import { DragCell, DropZone } from './DragCell'
import { ItemTile } from './ItemTile'
import s from './phone.module.css'
import t from './tiles.module.css'

// A folder that opens: what makes its cell work as a button.
export const folderButton = (folder: FolderItem, onFolder: (folder: FolderItem) => void) => ({
  role: 'button',
  tabIndex: 0,
  'aria-label': `Open folder ${folder.name}`,
  onClick: () => onFolder(folder),
  onKeyDown: (ev: KeyboardEvent) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return
    ev.preventDefault() // Space would scroll
    onFolder(folder)
  }
})

// One home screen page: every item at the spot the phone would put it.
// `edit`: Edit mode. Apps and folders can be dragged; the page's empty space takes a drop at its end.
export function PageGrid({
  items,
  grid,
  udid,
  marked,
  found,
  labels = true,
  edit,
  inspect,
  onFolder
}: {
  items: LayoutItem[]
  grid: Grid
  udid: string
  marked?: ReadonlySet<string> // item ids that get a coral dot (moved by a sort)
  found?: string // the item a search is pointing at: a ring around it
  labels?: boolean // names under the icons; an export can leave them out
  edit?: {
    page: number
    selected: ReadonlySet<string>
    onPick: (item: LayoutItem, ev: MouseEvent) => void // a click on an app or folder
  }
  // Outside Edit mode: a click on an app picks it for the inspector, and `id` is the one picked.
  inspect?: { id: string | undefined; onSelect: (item: LayoutItem) => void }
  onFolder?: (folder: FolderItem) => void // opens a folder: a click, or in Edit mode Enter
}) {
  const props = {
    className: edit ? `${s.grid} ${t.jiggle}` : s.grid,
    style: { gridTemplateColumns: `repeat(${grid.columns}, 1fr)` },
    'data-testid': 'page'
  }
  const cells = placeItems(items, grid).map(({ item, col, row, w, h }) => {
    const common = {
      className: `${t.cell} ${item.kind === 'widget' ? t.cellWide : ''}`,
      style: { gridColumn: `${col + 1} / span ${w}`, gridRow: `${row + 1} / span ${h}` },
      'data-moved': marked?.has(item.id) || undefined,
      'data-found': found === item.id || undefined
    }
    if (!edit) {
      const picked = inspect?.id === item.id || undefined
      if (item.kind === 'folder' && onFolder) {
        return (
          <div
            key={item.id}
            {...common}
            {...folderButton(item, onFolder)}
            data-selected={picked}
            className={`${common.className} ${t.opens}`}
          >
            <ItemTile item={item} udid={udid} label={labels} />
          </div>
        )
      }
      if (inspect && item.kind === 'app') {
        return (
          <div
            key={item.id}
            {...common}
            role="button"
            tabIndex={0}
            aria-label={item.name}
            aria-pressed={!!picked}
            data-selected={picked}
            onClick={() => inspect.onSelect(item)}
            onKeyDown={(ev) => {
              if (ev.key !== 'Enter' && ev.key !== ' ') return
              ev.preventDefault()
              inspect.onSelect(item)
            }}
          >
            <ItemTile item={item} udid={udid} label={labels} />
          </div>
        )
      }
      return (
        <div key={item.id} {...common}>
          <ItemTile item={item} udid={udid} label={labels} />
        </div>
      )
    }
    const movable = item.kind === 'app' || item.kind === 'folder'
    return (
      <DragCell
        key={item.id}
        id={item.id}
        draggable={movable}
        {...common}
        className={`${common.className} ${movable ? t.draggable : ''}`}
        selected={edit.selected.has(item.id)}
        onClick={movable ? (ev) => edit.onPick(item, ev) : undefined}
        onOpen={item.kind === 'folder' && onFolder ? () => onFolder(item) : undefined}
      >
        <ItemTile item={item} udid={udid} label={labels} />
      </DragCell>
    )
  })
  return edit ? (
    <DropZone id={`page:${edit.page}`} {...props}>
      {cells}
    </DropZone>
  ) : (
    <div {...props}>{cells}</div>
  )
}
