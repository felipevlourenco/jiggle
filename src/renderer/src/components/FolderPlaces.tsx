import { useLayoutEffect, useRef, useState } from 'react'
import { pageHeadOf, type ColorFamily } from '@shared/layout/color'
import type { FolderPlace } from '@shared/layout/sort'
import type { FolderItem } from '@shared/types'
import { SWATCH } from './swatch'
import s from './folderPlaces.module.css'

type Places = Readonly<Record<string, FolderPlace>>
type Slot = FolderPlace | 'first'

// Where each folder goes with color pages: its own pages first or last, or on a color's page.
// Drag a folder onto a place, or focus it and press Alt + ↑ / ↓ (or ← / →).
export function FolderPlaces({
  folders,
  pages,
  places,
  order,
  joins,
  onChange
}: {
  folders: FolderItem[]
  pages: ColorFamily[] // the color pages the loose apps fill, each by its first color
  places: Places
  order: readonly ColorFamily[]
  joins: readonly ColorFamily[]
  onChange: (places: Places) => void
}) {
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<Slot | null>(null)
  const list = useRef<HTMLDivElement>(null)
  // A folder moved with the keyboard is a new button in its new place: it takes the focus back before
  // the next key can arrive.
  const refocus = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (refocus.current === null) return
    const buttons = [...(list.current?.querySelectorAll<HTMLElement>('[data-folder]') ?? [])]
    buttons.find((el) => el.dataset['folder'] === refocus.current)?.focus()
    refocus.current = null
  }, [places])
  // Folders with the same name go together: they are one tag here.
  const names = [...new Set(folders.map((f) => f.name))]
  const head = (family: ColorFamily): ColorFamily => pageHeadOf(family, order, joins)
  const slotOf = (name: string): Slot => {
    const place = Object.hasOwn(places, name) ? places[name]! : 'first'
    return place === 'first' || place === 'last' ? place : head(place)
  }
  // A color page with a folder on it is offered even when no loose app has that color.
  const used = new Set([...pages, ...names.map(slotOf)])
  const slots: Slot[] = ['first', ...order.filter((family) => used.has(family)), 'last']
  const colorsOn = (slot: ColorFamily): ColorFamily[] => order.filter((f) => head(f) === slot)
  const titleOf = (slot: Slot): string =>
    slot === 'first' ? 'First' : slot === 'last' ? 'Last' : `${colorsOn(slot).join(', ')} page`

  const send = (name: string, slot: Slot): void => {
    const next = { ...places }
    if (slot === 'first') delete next[name]
    else Object.defineProperty(next, name, { value: slot, enumerable: true, configurable: true })
    onChange(next)
  }
  const endDrag = (): void => {
    setDragging(null)
    setOver(null)
  }

  return (
    <div className={s.root}>
      <span>Folder pages</span>
      <div className={s.slots} ref={list}>
        {slots.map((slot) => (
          <div
            key={slot}
            className={s.slot}
            role="group"
            aria-label={titleOf(slot)}
            data-over={over === slot || undefined}
            onDragOver={(e) => {
              if (dragging === null) return // something else is being dragged
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              setOver(slot)
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null)
            }}
            onDrop={(e) => {
              if (dragging === null) return
              e.preventDefault()
              send(dragging, slot)
              endDrag()
            }}
          >
            <span className={s.title} title={titleOf(slot)}>
              {slot === 'first' || slot === 'last'
                ? titleOf(slot)
                : colorsOn(slot).map((f) => <i key={f} style={{ background: SWATCH[f] }} />)}
            </span>
            {names
              .filter((name) => slotOf(name) === slot)
              .map((name) => {
                const count = folders.filter((f) => f.name === name).length
                return (
                  <button
                    key={name}
                    type="button"
                    className={s.folder}
                    data-folder={name}
                    draggable
                    title="Drag to another place, or press Alt + ↑ / ↓"
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move'
                      setDragging(name)
                    }}
                    onDragEnd={endDrag}
                    onKeyDown={(e) => {
                      const step = ['ArrowRight', 'ArrowDown'].includes(e.key)
                        ? 1
                        : ['ArrowLeft', 'ArrowUp'].includes(e.key)
                          ? -1
                          : 0
                      const next = slots[slots.indexOf(slot) + step]
                      if (!e.altKey || !step || !next) return
                      e.preventDefault()
                      refocus.current = name
                      send(name, next)
                    }}
                  >
                    {name || 'Unnamed folder'}
                    {count > 1 && ` ×${count}`}
                  </button>
                )
              })}
          </div>
        ))}
      </div>
    </div>
  )
}
