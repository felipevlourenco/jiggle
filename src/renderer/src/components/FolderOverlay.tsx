import { useEffect, useRef, type ReactNode } from 'react'
import e from './editor.module.css'

// An open folder over the phone screen it sits on. The focus moves in, Esc or a click outside closes it,
// and the focus goes back to what opened it.
export function FolderOverlay({
  name,
  title,
  hidden = false,
  keepOnEsc = false,
  onClose,
  children
}: {
  name: string
  title: ReactNode // the head's left side: the name, or a way to change it
  hidden?: boolean // out of sight but still there, while something is dragged past it
  keepOnEsc?: boolean // Esc means something else just now: it cancels a drag
  onClose: () => void
  children: ReactNode
}) {
  const closeButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    // A search opens folders as you type: the search box keeps the focus.
    if (!opener?.matches('input, textarea')) closeButton.current?.focus()
    return () => {
      if (document.activeElement === document.body && opener?.isConnected) opener.focus()
    }
  }, [])
  useEffect(() => {
    const onKey = (ev: KeyboardEvent): void => {
      // Esc belongs to whatever is on top: a field being edited, a menu or a dialog.
      if (ev.key !== 'Escape' || ev.defaultPrevented || keepOnEsc) return
      if (document.querySelector('dialog[open]')) return
      ev.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, keepOnEsc])

  return (
    <div
      className={e.panelBackdrop}
      style={hidden ? { visibility: 'hidden' } : undefined}
      onClick={onClose}
    >
      <div
        className={e.panel}
        role="dialog"
        aria-label={`Folder ${name}`}
        onClick={(ev) => ev.stopPropagation()}
      >
        <div className={e.panelHead}>
          {title}
          <button
            ref={closeButton}
            className={e.panelClose}
            aria-label="Close folder"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
