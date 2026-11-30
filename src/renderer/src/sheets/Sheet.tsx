import { useEffect, useImperativeHandle, useRef, type ReactNode, type Ref } from 'react'
import s from './apply.module.css'

// The one modal: opened by being mounted, closed by `onClose` (Esc included).
export function Sheet({
  label,
  onClose,
  width,
  locked,
  ref,
  children
}: {
  label: string
  onClose: () => void
  width?: number // 520 unless given
  locked?: boolean // Esc does nothing: something is being written
  ref?: Ref<HTMLDialogElement> // to close it from inside
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useImperativeHandle(ref, () => dialog.current!, [])
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  return (
    <dialog
      ref={dialog}
      className={s.sheet}
      style={width ? { width } : undefined}
      aria-label={label}
      onCancel={(e) => locked && e.preventDefault()}
      onClose={onClose}
    >
      {children}
    </dialog>
  )
}
