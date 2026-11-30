import { useEffect, useRef } from 'react'

// What both folder views share: the focus moves in, Esc closes, and the focus goes back to what opened it.
export function useFolderOverlay(onClose: () => void, escOff = false) {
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
    const onKey = (e: KeyboardEvent): void => {
      // Esc belongs to whatever is on top: a field being edited, a menu or a dialog.
      if (e.key !== 'Escape' || e.defaultPrevented || escOff) return
      if (document.querySelector('dialog[open]')) return
      e.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, escOff])
  return closeButton
}
