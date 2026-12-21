import { useEffect, useRef, type ReactNode } from 'react'
import { arrowKeys } from '../arrowKeys'
import { CheckIcon } from '../icons'
import './ui.css'

// A panel under its anchor: put it inside an element with class `ui-anchor`. It stays opaque (never glass).
// Esc and a press outside ask to close it.
export function Popover({
  open,
  onClose,
  label,
  up,
  children
}: {
  open: boolean
  onClose: () => void
  label: string
  up?: boolean // opens above its anchor, for one at the bottom of a window
  children: ReactNode
}) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const anchor = panel.current?.parentElement
    const press = (e: PointerEvent) => {
      if (!anchor?.contains(e.target as Node)) onClose()
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('pointerdown', press)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', press)
      document.removeEventListener('keydown', key)
    }
  }, [open, onClose])
  return open ? (
    <div
      ref={panel}
      className={up ? 'ui-pop ui-pop--up' : 'ui-pop'}
      role="dialog"
      aria-label={label}
    >
      {children}
    </div>
  ) : null
}

// A list of one-of-many choices. The arrows move the focus; Enter or Space picks.
export function OptionList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={(e) => arrowKeys(e, false)}>
      {children}
    </div>
  )
}

export function Option({
  checked,
  onSelect,
  children
}: {
  checked: boolean
  onSelect: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      tabIndex={checked ? 0 : -1}
      className="ui-opt"
      onClick={onSelect}
    >
      {children}
      {checked && <CheckIcon />}
    </button>
  )
}

export const PopoverHeading = ({ children }: { children: ReactNode }) => (
  <div className="ui-pop-h">{children}</div>
)
export const PopoverSeparator = () => <div className="ui-pop-sep" role="separator" />
