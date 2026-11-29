import { useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import {
  DEFAULT_COLOR_GROUPS,
  moveRow,
  placeColor,
  splitColor,
  type ColorFamily,
  type ColorGroups
} from '@shared/layout/color'
import { GripIcon } from './icons'
import { SWATCH } from './swatch'
import s from './colorPages.module.css'

const namesOf = (row: readonly ColorFamily[]): string =>
  row.map((f) => f[0]!.toUpperCase() + f.slice(1)).join(', ')

// The color pages at a glance: one cluster of dots per row. For the chip that opens the editor.
export function ColorClusters({ groups }: { groups: ColorGroups }) {
  return (
    <span className={s.clusters} aria-hidden="true">
      {groups.map((row) => (
        <span key={row[0]} className={s.cluster}>
          {row.map((f) => (
            <i key={f} style={{ background: SWATCH[f] }} />
          ))}
        </span>
      ))}
    </span>
  )
}

type Held = { color: ColorFamily } | { row: number }
type Over = { row: number; color?: ColorFamily; side?: 'before' | 'after' } | { row: 'new' } | null

const SLIDE_MS = 220

// One row per page, in the order the sort fills them. Drag a color onto another row to merge them, or
// onto the dashed row for a page of its own; drag a row to reorder the pages. With the keyboard:
// Alt + ← → moves a color along its row, Alt + ↑ ↓ to the next row, Alt + Enter gives it its own row,
// and Alt + ↑ ↓ on a row's handle moves the row.
export function ColorPagesEditor({
  groups,
  separate,
  onChange
}: {
  groups: ColorGroups
  separate: boolean // each row starts on a new page; false where the sort can't do that
  onChange: (groups: ColorGroups) => void
}) {
  const [held, setHeld] = useState<Held | null>(null)
  const [over, setOver] = useState<Over>(null)
  const list = useRef<HTMLOListElement>(null)
  // What was moved with the keyboard is a new element in its new place: it takes the focus back.
  const refocus = useRef<string | null>(null)
  // Where each dot was, to slide it from there to where it is now.
  const was = useRef<Map<string, DOMRect> | null>(null)
  const dots = (): HTMLElement[] => [
    ...(list.current?.querySelectorAll<HTMLElement>('[data-color]') ?? [])
  ]
  const change = (next: ColorGroups): void => {
    was.current = new Map(dots().map((el) => [el.dataset['color']!, el.getBoundingClientRect()]))
    onChange(next)
  }
  useLayoutEffect(() => {
    if (refocus.current) {
      list.current?.querySelector<HTMLElement>(refocus.current)?.focus()
      refocus.current = null
    }
    const from = was.current
    was.current = null
    if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    for (const el of dots()) {
      const old = from.get(el.dataset['color']!)
      if (!old) continue
      const now = el.getBoundingClientRect()
      const [x, y] = [old.left - now.left, old.top - now.top]
      if (Math.abs(x) < 1 && Math.abs(y) < 1) continue
      el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], {
        duration: SLIDE_MS,
        easing: 'cubic-bezier(0.23, 1, 0.32, 1)'
      })
    }
  }, [groups])

  const endDrag = (): void => {
    setHeld(null)
    setOver(null)
  }
  const hover = (e: DragEvent, next: Over): void => {
    if (!held) return // not ours: a folder, say
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
    setOver(next)
  }
  const drop = (e: DragEvent, next: ColorGroups | null): void => {
    if (!held) return
    e.preventDefault()
    e.stopPropagation()
    if (next) change(next)
    endDrag()
  }
  // Which half of a dot the pointer is on.
  const sideOf = (e: DragEvent<HTMLElement>): 'before' | 'after' => {
    const box = e.currentTarget.getBoundingClientRect()
    return e.clientX < box.left + box.width / 2 ? 'before' : 'after'
  }

  const onDot = (
    e: DragEvent<HTMLElement>,
    row: number,
    target: ColorFamily
  ): ColorGroups | null => {
    if (!held) return null
    if ('row' in held) return held.row === row ? null : moveRow(groups, held.row, row)
    if (held.color === target) return null
    const others = groups[row]!.filter((f) => f !== held.color)
    const ahead = sideOf(e) === 'before' ? target : others[others.indexOf(target) + 1]
    return placeColor(groups, held.color, row, ahead)
  }
  const onRow = (row: number): ColorGroups | null => {
    if (!held) return null
    if ('row' in held) return held.row === row ? null : moveRow(groups, held.row, row)
    return groups[row]!.includes(held.color) ? null : placeColor(groups, held.color, row)
  }
  const onNew = (): ColorGroups | null => {
    if (!held) return null
    if ('row' in held) return moveRow(groups, held.row, groups.length - 1)
    return placeColor(groups, held.color, groups.length)
  }

  const colorKey = (e: KeyboardEvent, color: ColorFamily, row: number): void => {
    if (!e.altKey) return
    const here = groups[row]!
    const at = here.indexOf(color)
    let next: ColorGroups | undefined
    if (e.key === 'ArrowLeft' && at > 0) next = placeColor(groups, color, row, here[at - 1])
    else if (e.key === 'ArrowRight' && at < here.length - 1) {
      next = placeColor(groups, color, row, here[at + 2])
    } else if (e.key === 'ArrowUp' && row > 0) next = placeColor(groups, color, row - 1)
    else if (e.key === 'ArrowDown' && (row < groups.length - 1 || here.length > 1)) {
      next = placeColor(groups, color, row + 1)
    } else if (e.key === 'Enter' && here.length > 1) next = splitColor(groups, color)
    if (!next) return
    e.preventDefault()
    refocus.current = `[data-color="${color}"]`
    change(next)
  }
  const rowKey = (e: KeyboardEvent, row: number): void => {
    const to = row + (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0)
    if (!e.altKey || to === row || to < 0 || to >= groups.length) return
    e.preventDefault()
    refocus.current = `[data-grip="${groups[row]![0]}"]`
    change(moveRow(groups, row, to))
  }

  const isDefault = JSON.stringify(groups) === JSON.stringify(DEFAULT_COLOR_GROUPS)
  const overRow = (row: number): boolean => !!over && over.row === row

  return (
    <>
      <div className={s.head}>
        <span className={s.heading}>Color pages</span>
        <button
          type="button"
          className="btn btn-quiet btn-sm"
          disabled={isDefault}
          onClick={() => change(DEFAULT_COLOR_GROUPS)}
        >
          Reset
        </button>
      </div>
      <span className={s.help}>
        {separate
          ? 'Each row fills its own page. Drag colors to reorder or move them to another row.'
          : 'With Sort widget pages too, colors keep this order, but rows share pages.'}
      </span>
      <ol
        ref={list}
        className={s.list}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null)
        }}
      >
        {groups.map((row, i) => (
          <li
            key={row[0]}
            className={s.row}
            aria-label={`Row ${i + 1}: ${namesOf(row)}`}
            data-over={overRow(i) || undefined}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move' // else the pointer shows a green "+", as for a copy
              setHeld({ row: i })
            }}
            onDragEnd={endDrag}
            onDragOver={(e) => hover(e, { row: i })}
            onDrop={(e) => drop(e, onRow(i))}
          >
            <button
              type="button"
              className={s.grip}
              data-grip={row[0]}
              aria-label={`Move row ${i + 1}`}
              title="Drag to move this page, or press Alt + ↑ / ↓"
              onKeyDown={(e) => rowKey(e, i)}
            >
              <GripIcon size={12} />
            </button>
            <span className={s.number} aria-hidden="true">
              {i + 1}
            </span>
            <span className={s.dots}>
              {row.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={s.dot}
                  data-color={color}
                  data-held={(held && 'color' in held && held.color === color) || undefined}
                  data-gap={
                    over && over.row === i && 'color' in over && over.color === color
                      ? over.side
                      : undefined
                  }
                  aria-label={`${color}, row ${i + 1}`}
                  title={`${color}: drag to another row. Alt + arrows move it; Alt + Enter gives it its own row.`}
                  draggable
                  onDragStart={(e) => {
                    e.stopPropagation() // the color moves, not its row
                    e.dataTransfer.effectAllowed = 'move'
                    setHeld({ color })
                  }}
                  onDragEnd={endDrag}
                  onDragOver={(e) =>
                    hover(
                      e,
                      held && 'color' in held && held.color !== color
                        ? { row: i, color, side: sideOf(e) }
                        : { row: i }
                    )
                  }
                  onDrop={(e) => drop(e, onDot(e, i, color))}
                  onKeyDown={(e) => colorKey(e, color, i)}
                >
                  <i style={{ background: SWATCH[color] }} />
                </button>
              ))}
            </span>
            <span className={s.names} aria-hidden="true">
              {namesOf(row)}
            </span>
          </li>
        ))}
        <li
          className={`${s.row} ${s.newRow}`}
          data-over={over?.row === 'new' || undefined}
          onDragOver={(e) => hover(e, { row: 'new' })}
          onDrop={(e) => drop(e, onNew())}
        >
          Drop a color here for a new page
        </li>
      </ol>
    </>
  )
}
