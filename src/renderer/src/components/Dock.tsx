import type { KeyboardEvent, MouseEvent } from 'react'
import type { FolderItem, LayoutItem } from '@shared/types'
import { DragCell, DropZone } from './DragCell'
import { ItemTile } from './ItemTile'
import { folderButton } from './PageGrid'
import s from './phone.module.css'
import t from './tiles.module.css'

// The dock shows icons without labels, like iOS. `edit`: Edit mode, so its icons can be dragged.
export function Dock({
  items,
  udid,
  edit,
  found,
  inspect,
  onFolder
}: {
  items: LayoutItem[]
  udid: string
  edit?: {
    selected: ReadonlySet<string>
    onPick: (item: LayoutItem, ev: MouseEvent) => void
  }
  found?: string // the item a search is pointing at
  inspect?: { id: string | undefined; onSelect: (item: LayoutItem) => void } // see PageGrid
  onFolder?: (folder: FolderItem) => void
}) {
  if (!edit) {
    return (
      <div className={s.dock} data-testid="dock" data-dock-view>
        {items.map((item) => (
          <div
            key={item.id}
            data-found={found === item.id || undefined}
            data-selected={inspect?.id === item.id || undefined}
            {...(item.kind === 'folder' && onFolder
              ? { ...folderButton(item, onFolder), className: t.opens }
              : inspect && item.kind === 'app'
                ? {
                    className: t.found,
                    role: 'button',
                    tabIndex: 0,
                    'aria-label': item.name,
                    'aria-pressed': inspect.id === item.id,
                    onClick: () => inspect.onSelect(item),
                    onKeyDown: (ev: KeyboardEvent) => {
                      if (ev.key !== 'Enter' && ev.key !== ' ') return
                      ev.preventDefault()
                      inspect.onSelect(item)
                    }
                  }
                : { className: t.found })}
          >
            <ItemTile item={item} udid={udid} label={false} />
          </div>
        ))}
      </div>
    )
  }
  return (
    <DropZone id="dock" className={`${s.dock} ${t.jiggle}`} data-testid="dock">
      {items.map((item) => (
        <DragCell
          key={item.id}
          id={item.id}
          draggable={item.kind === 'app' || item.kind === 'folder'}
          className={t.draggable}
          selected={edit.selected.has(item.id)}
          onClick={
            item.kind === 'app' || item.kind === 'folder'
              ? (ev) => edit.onPick(item, ev)
              : undefined
          }
          onOpen={item.kind === 'folder' && onFolder ? () => onFolder(item) : undefined}
          data-found={found === item.id || undefined}
        >
          <ItemTile item={item} udid={udid} label={false} />
        </DragCell>
      ))}
    </DropZone>
  )
}
