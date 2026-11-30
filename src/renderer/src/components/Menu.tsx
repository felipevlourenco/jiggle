import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import s from './menu.module.css'

// A menu of buttons that behaves like the system's: the focus moves in, the arrows, Home and End move
// through it, and choosing something, Esc or Tab closes it and gives the focus back. A click elsewhere
// just closes it. Its buttons need a `menuitem` role.
export function Menu({
  className = s.menu,
  at,
  onClose,
  children
}: {
  className?: string
  at?: { x: number; y: number } // the pointer; without it, the stylesheet places the menu
  onClose: () => void
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const x = at?.x
  const y = at?.y

  useLayoutEffect(() => {
    const el = box.current!
    const active = document.activeElement as HTMLElement | null
    if (!el.contains(active)) opener.current = active
    if (x !== undefined && y !== undefined) {
      // Opens at the pointer, to the other side of it where it wouldn't fit in the window.
      Object.assign(el.style, { left: '0px', top: '0px' }) // to measure it with all the room it wants
      const { width, height } = el.getBoundingClientRect()
      const fit = (from: number, size: number, room: number): number =>
        from + size > room - 8 ? Math.max(8, from - size) : from
      el.style.left = `${fit(x, width, window.innerWidth)}px`
      el.style.top = `${fit(y, height, window.innerHeight)}px`
    }
    const first = el.querySelector<HTMLElement>('[aria-checked="true"]')
    ;(first ?? el.querySelector('button'))?.focus()
  }, [x, y])

  useEffect(() => {
    const outside = (e: MouseEvent): void => {
      const target = e.target as Node
      // The button that opens the menu also closes it, by itself.
      const toggle = opener.current?.closest('[aria-haspopup="menu"]')
      if (!box.current?.contains(target) && !toggle?.contains(target)) onClose()
    }
    window.addEventListener('mousedown', outside)
    window.addEventListener('blur', onClose)
    return () => {
      window.removeEventListener('mousedown', outside)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  const close = (): void => {
    opener.current?.focus()
    onClose()
  }
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault() // an open folder behind the menu leaves this Esc alone
      return close()
    }
    const items = [...box.current!.querySelectorAll('button')]
    const now = items.indexOf(document.activeElement as HTMLButtonElement)
    const to = {
      ArrowDown: (now + 1) % items.length,
      ArrowUp: (now - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1
    }[e.key]
    if (to === undefined) return
    e.preventDefault()
    items[to]?.focus()
  }

  return (
    <div
      ref={box}
      className={className}
      role="menu"
      onKeyDown={onKeyDown}
      // After the item's own click, and before React draws what it did: a dialog it opens then gives the
      // focus back to the same place. (Closing in the capture phase would drop the item's click.)
      onClick={(e) => {
        if ((e.target as Element).closest('button')) close()
      }}
    >
      {children}
    </div>
  )
}
