import type { FolderItem } from '@shared/types'
import e from './editor.module.css'
import { FolderOverlay } from './FolderOverlay'
import { ItemTile } from './ItemTile'
import t from './tiles.module.css'

// A folder opened to look inside. Read-only.
export function FolderPopover({
  folder,
  udid,
  found,
  onClose
}: {
  folder: FolderItem
  udid: string
  found?: string // the app a search is pointing at
  onClose: () => void
}) {
  return (
    <FolderOverlay name={folder.name} title={<strong>{folder.name}</strong>} onClose={onClose}>
      <div className={e.panelGrid}>
        {folder.pages.flat().map((app) => (
          <div key={app.id} className={t.cell} data-found={found === app.id || undefined}>
            <ItemTile item={app} udid={udid} />
          </div>
        ))}
      </div>
    </FolderOverlay>
  )
}
