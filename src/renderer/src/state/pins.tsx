import {
  createContext,
  useCallback,
  useContext,
  useState,
  type MouseEvent,
  type ReactNode
} from 'react'
import { NO_PINS, toggleAppPin } from '@shared/layout/pins'
import type { Pins } from '@shared/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PinIcon } from '../components/icons'
import { Menu } from '../components/Menu'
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
  }>()
  const closeMenu = useCallback(() => setMenu(undefined), [])

  const api: PinsApi = {
    pins,
    setPage1: (on) => udid && save.mutate({ ...pins, page1: on }),
    openMenu: (e, app, extra = []) => {
      if (!udid) return
      e.preventDefault()
      // A button pressed with the keyboard has no pointer: the menu opens under it.
      const under = e.clientX || e.clientY ? undefined : e.currentTarget.getBoundingClientRect()
      setMenu({ x: under?.left ?? e.clientX, y: under?.bottom ?? e.clientY, ...app, extra })
    }
  }
  return (
    <PinsContext.Provider value={api}>
      {children}
      {menu && (
        <Menu className={s.menu} at={menu} onClose={closeMenu}>
          <button role="menuitem" onClick={() => save.mutate(toggleAppPin(pins, menu.bundleId))}>
            <PinIcon size={14} />
            {pins.apps.includes(menu.bundleId) ? 'Unpin' : 'Pin'} {menu.name}
          </button>
          {menu.extra.map((item) => (
            <button key={item.label} role="menuitem" onClick={item.onSelect}>
              {item.label}
            </button>
          ))}
          <button role="menuitem" onClick={() => setRecoloring(menu)}>
            Change Color…
          </button>
        </Menu>
      )}
      {recoloring && udid && (
        <ChangeColorSheet udid={udid} app={recoloring} onClose={() => setRecoloring(undefined)} />
      )}
    </PinsContext.Provider>
  )
}
