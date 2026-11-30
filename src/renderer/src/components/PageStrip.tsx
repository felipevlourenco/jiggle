import type { CSSProperties, KeyboardEvent } from 'react'
import { placeItems } from '@shared/layout/place'
import type { Layout, LayoutItem } from '@shared/types'
import { AppIcon } from './IconTile'
import type { FrameKind } from './PhoneFrame'
import s from './pageStrip.module.css'

const idsOf = (page: LayoutItem[] | undefined): string => page?.map((i) => i.id).join('\n') ?? ''

// Every page as it will be, small. Picking one shows it in the previews. A coral dot marks a page that
// changes; NEW, a page the phone doesn't have yet. Pages the sort removes follow, faded, as they were.
export function PageStrip({
  before,
  after,
  current,
  onSelect,
  udid,
  kind = 'iPhone'
}: {
  before: Layout
  after: Layout
  current: number
  onSelect: (page: number) => void
  udid: string
  kind?: FrameKind
}) {
  const count = Math.max(before.pages.length, after.pages.length)
  const step = (e: KeyboardEvent<HTMLButtonElement>): void => {
    const last = count - 1
    const to =
      e.key === 'ArrowRight'
        ? Math.min(last, current + 1)
        : e.key === 'ArrowLeft'
          ? Math.max(0, current - 1)
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : null
    if (to === null) return
    e.preventDefault()
    ;(e.currentTarget.parentElement?.children[to] as HTMLElement | undefined)?.focus()
    onSelect(to)
  }
  return (
    <div
      className={kind === 'iPad' ? `${s.strip} ${s.wide}` : s.strip}
      role="tablist"
      aria-label="Pages after sorting"
    >
      {Array.from({ length: count }, (_, i) => {
        const removed = i >= after.pages.length
        const page = (removed ? before : after).pages[i]!
        const added = i >= before.pages.length
        const changed = !removed && (added || idsOf(page) !== idsOf(before.pages[i]))
        return (
          <button
            key={i}
            type="button"
            className={removed ? `${s.page} ${s.removed}` : s.page}
            role="tab"
            aria-selected={i === current}
            aria-label={`Page ${i + 1}${removed ? ', removed' : added ? ', new' : changed ? ', changes' : ''}`}
            tabIndex={i === current ? 0 : -1}
            onClick={() => onSelect(i)}
            onKeyDown={step}
          >
            {added && (
              <span className={s.added} data-added>
                NEW
              </span>
            )}
            {changed && <span className={s.changed} data-changed />}
            <span
              className={s.mini}
              style={{ '--columns': after.grid.columns } as CSSProperties}
              aria-hidden="true"
            >
              {placeItems(page, after.grid).map(({ item, col, row, w, h }) => (
                <span
                  key={item.id}
                  className={item.kind === 'app' ? s.cell : `${s.cell} ${s.glass}`}
                  style={{
                    gridColumn: `${col + 1} / span ${w}`,
                    gridRow: `${row + 1} / span ${h}`
                  }}
                >
                  {item.kind === 'app' && <AppIcon udid={udid} app={item} />}
                </span>
              ))}
            </span>
            {i + 1}
          </button>
        )
      })}
    </div>
  )
}
