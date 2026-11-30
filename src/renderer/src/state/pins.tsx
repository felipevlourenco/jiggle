import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyEvent,
  type MouseEvent,
  type ReactNode
} from 'react'
import { NO_PINS, toggleAppPin } from '@shared/layout/pins'
import type { Pins } from '@shared/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PinIcon } from '../components/icons'
import { ChangeColorSheet } from '../sheets/ChangeColor'
import s from './pins.module.css'

interface PinsApi {
  pins: Pins
  setPage1(on: boolean): void
  // Right-click handler: opens the Pin / Unpin menu for this app.
  // `extra`: more menu items for this screen (Apps adds "Change Category…").
  openMenu(
    e: MouseEvent,
    app: { bundleId: string; name: string },
    extra?: { label: string; onSelect: () => void }[]
  ): void
}
const PinsContext = createContext<PinsApi>({ pins: NO_PINS, setPage1() {}, openMenu() {} })
export const usePins = (): PinsApi => useContext(PinsContext)

// A device's pins, plus the right-click menu every app tile and row shares (and its Change Color… sheet).
export function PinsProvider({
  udid,
  children
}: {
  udid: string | undefined
  children: ReactNode
}) {
  const qc = useQueryClient()
  const key = ['pins', udid]
  const { data } = useQuery({
    queryKey: key,
    queryFn: () => window.jiggle.pins.get(udid!),
    enabled: !!udid
  })
  const pins = data ?? NO_PINS
  const save = useMutation({
    mutationFn: (next: Pins) => window.jiggle.pins.set(udid!, next),
    onMutate: (next) => qc.setQueryData(key, next)
  })
  const [recoloring, setRecoloring] = useState<{ bundleId: string; name: string }>()
  const [menu, setMenu] = useState<{
    x: number
    y: number
    bundleId: string
    name: string
    extra: { label: string; onSelect: () => void }[]
    opener: HTMLElement | null // gets the focus back
  }>()
  const menuBox = useRef<HTMLDivElement>(null)
  // Opens at the pointer, to the other side of it where it wouldn't fit in the window.
  useLayoutEffect(() => {
    const el = menuBox.current
    if (!el || !menu) return
    const { width, height } = el.getBoundingClientRect()
    const fit = (at: number, size: number, room: number): number =>
      at + size > room - 8 ? Math.max(8, at - size) : at
    el.style.left = `${fit(menu.x, width, window.innerWidth)}px`
    el.style.top = `${fit(menu.y, height, window.innerHeight)}px`
    el.querySelector('button')?.focus()
  }, [menu])
  const closeMenu = (): void => {
    menu?.opener?.focus()
    setMenu(undefined)
  }
  const onMenuKey = (e: ReactKeyEvent): void => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      return closeMenu()
    }
    const items = [...menuBox.current!.querySelectorAll('button')]
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    const to = {
      ArrowDown: (at + 1) % items.length,
      ArrowUp: (at - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1
    }[e.key]
    if (to === undefined) return
    e.preventDefault()
    items[to]?.focus()
  }
  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(undefined)
    window.addEventListener('click', close)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('blur', close)
    }
  }, [menu])

  const api: PinsApi = {
    pins,
    setPage1: (on) => udid && save.mutate({ ...pins, page1: on }),
    openMenu: (e, app, extra = []) => {
      if (!udid) return
      e.preventDefault()
      // A button pressed with the keyboard has no pointer: the menu opens under it.
      const under = e.clientX || e.clientY ? undefined : e.currentTarget.getBoundingClientRect()
      const active = document.activeElement as HTMLElement | null
      setMenu({
        x: under?.left ?? e.clientX,
        y: under?.bottom ?? e.clientY,
        ...app,
        extra,
        opener: menuBox.current?.contains(active) ? (menu?.opener ?? null) : active
      })
    }
  }
  return (
    <PinsContext.Provider value={api}>
      {children}
      {menu && (
        <div
          ref={menuBox}
          className={s.menu}
          style={{ left: menu.x, top: menu.y }}
          role="menu"
          onKeyDown={onMenuKey}
        >
          <button
            role="menuitem"
            onClick={() => {
              closeMenu()
              save.mutate(toggleAppPin(pins, menu.bundleId))
            }}
          >
            <PinIcon size={14} />
            {pins.apps.includes(menu.bundleId) ? 'Unpin' : 'Pin'} {menu.name}
          </button>
          {menu.extra.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              onClick={() => {
                closeMenu() // first, so a sheet gives the focus back to the same place
                item.onSelect()
              }}
            >
              {item.label}
            </button>
          ))}
          <button
            role="menuitem"
            onClick={() => {
              closeMenu()
              setRecoloring(menu)
            }}
          >
            Change Color…
          </button>
        </div>
      )}
      {recoloring && udid && (
        <ChangeColorSheet udid={udid} app={recoloring} onClose={() => setRecoloring(undefined)} />
      )}
    </PinsContext.Provider>
  )
}
