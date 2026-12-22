import { useEffect, useId, useRef, type ReactNode } from 'react'
import { cx } from './cx'
import './ui.css'

// A modal panel over a scrim, opened by being mounted and closed by `onClose` (Esc included). Opaque, never glass.
// `inline`: drawn in place with its own scrim, not modal: for a gallery or a screenshot.
export function Sheet({
  title,
  subtitle,
  actions,
  width = 520,
  locked,
  inline,
  icon,
  center,
  focusTitle,
  onClose,
  children
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
  width?: number // 440 to 760
  locked?: boolean // Esc does nothing: something is being written
  inline?: boolean
  icon?: ReactNode // a tile beside the title, or above it with `center`
  center?: boolean
  focusTitle?: boolean // for a step of a flow: the new title takes the focus, which also reads it out
  onClose?: () => void
  children?: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    if (!inline) dialog.current?.showModal()
  }, [inline])
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (focusTitle && !inline) heading.current?.focus()
  }, [focusTitle, inline, title])
  const titles = (
    <>
      <h2 id={id} ref={heading} tabIndex={focusTitle ? -1 : undefined}>
        {title}
      </h2>
      {subtitle && <p className="ui-sheet__sub">{subtitle}</p>}
    </>
  )
  const body = (
    <>
      {icon ? (
        <div className={cx('ui-sheet__head', center && 'ui-sheet__head--center')}>
          {icon}
          <div>{titles}</div>
        </div>
      ) : (
        titles
      )}
      {children}
      {actions && <div className="ui-sheet__foot">{actions}</div>}
    </>
  )
  if (inline)
    return (
      <div className="ui-scrim">
        <div className="ui-sheet" role="dialog" aria-labelledby={id} style={{ width }}>
          {body}
        </div>
      </div>
    )
  return (
    <dialog
      ref={dialog}
      className="ui-sheet"
      aria-labelledby={id}
      style={{ width }}
      onCancel={(e) => locked && e.preventDefault()}
      onClose={onClose}
    >
      {body}
    </dialog>
  )
}
