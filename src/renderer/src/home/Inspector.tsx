import type { ReactNode } from 'react'
import { Button, Skeleton, Switch } from '../components/ui'
import { PhoneIcon, UndoIcon } from '../components/icons'
import type { Change, PageFacts } from './changes'

const MAX_ROWS = 6

export interface InspectedItem {
  kind: 'app' | 'folder'
  name: string
  sub: string // developer, or "3 apps"
  tile: ReactNode // the icon
  location: string
  category?: string
  bundleId?: string
}

export interface InspectorProps {
  loading?: boolean
  item?: InspectedItem
  multiple?: number // icons picked together
  pinned?: boolean
  onPin?: (on: boolean) => void
  onChangeCategory?: () => void
  page?: PageFacts // the page being shown
  home?: { apps: number; pages: number; widgets: number }
  changes: Change[] // pending, oldest first
  problems: string[] // why Push is off
  editing: boolean
  canUndo: boolean
  onUndo: () => void
  onDiscard: () => void
}

const Row = ({ k, children, mono }: { k: string; children: ReactNode; mono?: boolean }) => (
  <div className="hm-kv">
    <span className="k">{k}</span>
    <span className={mono ? 'v m' : 'v'}>{children}</span>
  </div>
)

// The right-hand column: the icon picked, what is waiting to be pushed, and the numbers for the page.
export function Inspector(p: InspectorProps) {
  if (p.loading) {
    return (
      <aside className="hm-insp" aria-label="Details" aria-busy="true">
        <div className="hm-who">
          <Skeleton width={56} height={56} radius={13} />
          <div className="hm-who__sk">
            <Skeleton width={110} height={14} />
            <Skeleton width={80} height={11} />
          </div>
        </div>
        <h3 className="hm-sec">Details</h3>
        {[0, 1, 2].map((i) => (
          <div key={i} className="hm-kv">
            <Skeleton width={60} height={11} />
            <Skeleton width={90} height={11} />
          </div>
        ))}
      </aside>
    )
  }
  const shown = p.changes.slice(0, MAX_ROWS)
  return (
    <aside className="hm-insp" aria-label="Details">
      {p.item ? (
        <>
          <div className="hm-who">
            <span className="hm-tile">{p.item.tile}</span>
            <div>
              <div className="hm-nm">{p.item.name}</div>
              <div className="hm-dv">{p.item.sub}</div>
            </div>
          </div>
          <h3 className="hm-sec">Details</h3>
          {p.item.category && <Row k="Category">{p.item.category}</Row>}
          <Row k="Location">{p.item.location}</Row>
          {p.item.bundleId && (
            <Row k="Bundle ID" mono>
              {p.item.bundleId}
            </Row>
          )}
          {p.item.kind === 'app' && p.onPin && (
            <>
              <div className="hm-pin">
                <span>Pin to this slot</span>
                <Switch checked={!!p.pinned} label="Pin to this slot" onChange={p.onPin} />
              </div>
              <p className="hm-hint">Pinned apps stay in place when you sort.</p>
            </>
          )}
          {p.onChangeCategory && (
            <div className="hm-acts">
              <Button className="hm-left" onClick={p.onChangeCategory}>
                Change Category…
              </Button>
            </div>
          )}
        </>
      ) : p.multiple ? (
        <div className="hm-none">
          <p>{p.multiple} icons selected. Drag one to move them all.</p>
        </div>
      ) : (
        <div className="hm-none">
          <PhoneIcon size={30} />
          <p>Select an app to see its details.</p>
        </div>
      )}

      {(p.editing || p.changes.length > 0) && (
        <>
          <h3 className="hm-sec">Pending changes · {p.changes.length}</h3>
          {p.changes.length === 0 ? (
            <p className="hm-hint">Drag an icon to move it. Nothing is written until you push.</p>
          ) : (
            <ol className="hm-chg">
              {shown.map((c, i) => (
                <li key={i}>
                  <i aria-hidden="true" />
                  <span className="hm-chg__name">{c.name}</span>
                  <span className="hm-chg__where">{c.where}</span>
                </li>
              ))}
              {p.changes.length > shown.length && (
                <li className="hm-chg__more">and {p.changes.length - shown.length} more</li>
              )}
            </ol>
          )}
          {p.changes.length > 0 && (
            <p className="hm-hint">
              Nothing is written until you choose Push to iPhone. Jiggle backs up your layout first.
            </p>
          )}
          {p.problems.length > 0 && (
            <p className="hm-problem" role="alert">
              Can’t push yet: {p.problems.join('; ')}.
            </p>
          )}
          <div className="hm-acts">
            <Button className="hm-left" disabled={!p.canUndo} onClick={p.onUndo}>
              <UndoIcon size={15} />
              Undo last change
            </Button>
            <Button className="hm-left hm-danger" disabled={!p.canUndo} onClick={p.onDiscard}>
              Discard all changes
            </Button>
          </div>
        </>
      )}

      {p.page && (
        <>
          <h3 className="hm-sec">This page</h3>
          <Row k="Apps">{p.page.apps}</Row>
          <Row k="Folders">{p.page.folders}</Row>
          <Row k="Widgets">{p.page.widgets}</Row>
        </>
      )}
      {p.home && !p.item && !p.multiple && (
        <>
          <h3 className="hm-sec">Home Screen</h3>
          <Row k="Apps">{p.home.apps}</Row>
          <Row k="Pages">{p.home.pages}</Row>
          <Row k="Widgets">{p.home.widgets}</Row>
        </>
      )}
    </aside>
  )
}
