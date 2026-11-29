import { useRef, useState, type DragEvent } from 'react'
import {
  COLOR_FAMILIES,
  DEFAULT_COLOR_ORDER,
  defaultJoins,
  dropColor,
  moveColor,
  pageHeadOf,
  type ColorFamily,
  type DropSpot
} from '@shared/layout/color'
import { useColorMotion } from './colorOrderMotion'
import s from './colorOrder.module.css'

export const SWATCH: Record<ColorFamily, string> = {
  red: '#e5484d',
  orange: '#f5821f',
  yellow: '#f5c518',
  green: '#2fb463',
  teal: '#1fb5c4',
  blue: '#3b82f6',
  purple: '#8b5cf6',
  pink: '#ec6bb3',
  white: '#ffffff',
  grey: '#8e8e93',
  black: '#111113'
}

// The outer fifth or so of a swatch (with the gap before it) means "before" or "after" it; the middle, "onto".
const EDGE = 0.22
function spotAt(e: DragEvent<HTMLElement>): DropSpot {
  const chip = e.currentTarget.querySelector('[data-chip]')!.getBoundingClientRect()
  if (e.clientX < chip.left + chip.width * EDGE) return 'before'
  return e.clientX > chip.right - chip.width * EDGE ? 'after' : 'onto'
}

// The color families in the order the sort will use. Drag a swatch to move it, or focus one and press
// Alt + ← / →. With one color per page, dropping a swatch onto another puts them on the same page, and the
// + and − buttons choose which neighbors share one.
export function ColorOrder({
  order,
  joins,
  perPage = false,
  onChange
}: {
  order: readonly ColorFamily[]
  joins: readonly ColorFamily[] // colors sharing a page with the one before them
  perPage?: boolean
  onChange: (order: readonly ColorFamily[], joins: readonly ColorFamily[]) => void
}) {
  const [dragging, setDragging] = useState<number | null>(null)
  const [over, setOver] = useState<{ index: number; spot: DropSpot } | null>(null)
  const grab = useRef({ x: 0, y: 0 }) // where in the swatch the pointer holds it
  const { list, remember } = useColorMotion(order, joins)
  const standard = defaultJoins(DEFAULT_COLOR_ORDER)
  const isDefault =
    COLOR_FAMILIES.every((f, i) => order[i] === f) &&
    joins.length === standard.length &&
    standard.every((f) => joins.includes(f))
  const joined = (i: number): boolean => perPage && i > 0 && joins.includes(order[i]!)
  const move = (from: number, to: number): void => {
    const next = moveColor(order, joins, from, to)
    onChange(next.order, next.joins)
  }
  // What letting go here would give. The colors that would share the dragged one's page light up, and
  // between swatches a bar shows where it would go.
  const held = dragging === null ? undefined : order[dragging]
  const preview =
    perPage && dragging !== null && over && over.index !== dragging
      ? dropColor(order, joins, dragging, over.index, over.spot)
      : null
  const isMate = (family: ColorFamily): boolean =>
    !!preview &&
    family !== held &&
    pageHeadOf(family, preview.order, preview.joins) ===
      pageHeadOf(held!, preview.order, preview.joins)
  const gapAt = (i: number): DropSpot | undefined =>
    preview && over!.index === i && over!.spot !== 'onto' ? over!.spot : undefined
  const endDrag = (): void => {
    setDragging(null)
    setOver(null)
  }
  const toggle = (family: ColorFamily): void => {
    remember()
    onChange(order, joins.includes(family) ? joins.filter((f) => f !== family) : [...joins, family])
  }
  const reset = (
    <button
      className="btn btn-quiet btn-sm"
      disabled={isDefault}
      onClick={() => {
        remember()
        onChange(DEFAULT_COLOR_ORDER, standard)
      }}
    >
      Reset
    </button>
  )
  return (
    <div className={s.root}>
      <span>Color order</span>
      <ol
        ref={list}
        className={s.list}
        aria-label="Color order"
        data-links={perPage || undefined}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null)
        }}
      >
        {order.map((family, i) => (
          <li
            key={family}
            className={s.item}
            data-family={family}
            style={{ zIndex: order.length - i }} // a bridge goes under the swatch before it
            data-mate={isMate(family) || undefined}
            data-gap={gapAt(i)}
            draggable
            tabIndex={0}
            data-dragging={dragging === i || undefined}
            data-joined={joined(i) || undefined}
            aria-label={`${family}, ${i + 1} of ${order.length}${
              joined(i) ? `, same page as ${order[i - 1]}` : ''
            }`}
            onDragStart={(e) => {
              const box = e.currentTarget.getBoundingClientRect()
              grab.current = { x: e.clientX - box.left, y: e.clientY - box.top }
              e.dataTransfer.effectAllowed = 'move' // else the pointer shows a green "+", as for a copy
              setDragging(i)
            }}
            onDragEnd={endDrag}
            onDragOver={(e) => {
              if (dragging === null) return // not a color: a folder, say
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              const spot = spotAt(e)
              setOver((o) => (o?.index === i && o.spot === spot ? o : { index: i, spot }))
            }}
            onDrop={(e) => {
              e.preventDefault()
              if (dragging !== null && dragging !== i) {
                const next = perPage
                  ? dropColor(order, joins, dragging, i, spotAt(e))
                  : moveColor(order, joins, dragging, i)
                remember({
                  family: order[dragging]!,
                  x: e.clientX - grab.current.x,
                  y: e.clientY - grab.current.y
                })
                onChange(next.order, next.joins)
              }
              endDrag()
            }}
            onKeyDown={(e) => {
              const to = i + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0)
              if (!e.altKey || to === i || to < 0 || to >= order.length) return
              e.preventDefault()
              const list = e.currentTarget.parentElement
              move(i, to)
              // the same swatch, in its new place, keeps the focus
              requestAnimationFrame(() => (list?.children[to] as HTMLElement | undefined)?.focus())
            }}
          >
            {perPage && i > 0 && <span className={s.bridge} data-bridge aria-hidden />}
            {perPage && i > 0 && (
              <button
                type="button"
                className={s.link}
                aria-label={`Same page: ${order[i - 1]} and ${family}`}
                aria-pressed={joined(i)}
                title={
                  joined(i)
                    ? `Start a new page at ${family}`
                    : `Put ${family} on the same page as ${order[i - 1]}`
                }
                onClick={() => toggle(family)}
              >
                {joined(i) ? '−' : '+'}
              </button>
            )}
            <span className={s.chip} data-chip>
              <i style={{ background: SWATCH[family] }} />
              {family}
            </span>
          </li>
        ))}
      </ol>
      {perPage ? (
        // The + and − buttons leave no room beside the swatches: Reset goes with the help.
        <div className={s.foot}>
          <span className={s.hint}>
            Colors in one pill share a page. Drag a color onto another to merge them, or between
            colors to move it or take it out. + and − merge and split neighbors.
          </span>
          {reset}
        </div>
      ) : (
        reset
      )}
    </div>
  )
}
