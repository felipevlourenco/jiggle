import { useEffect, useId, useRef, type ReactNode } from 'react'
import { ErrorIcon, InfoIcon, WarnIcon } from '../icons'
import './ui.css'

const ICONS = { info: InfoIcon, warning: WarnIcon, error: ErrorIcon }

// A short question or failure that needs an answer. Centred, 340 wide, its buttons side by side.
// Mounted = open; `inline` draws it in place over its own scrim.
export function Alert({
  tone = 'info',
  title,
  actions,
  inline,
  onClose,
  children
}: {
  tone?: keyof typeof ICONS
  title: string
  actions: ReactNode
  inline?: boolean
  onClose?: () => void
  children?: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    if (!inline) dialog.current?.showModal()
  }, [inline])
  const Icon = ICONS[tone]
  const body = (
    <>
      <span className={`ui-alert__icon ui-alert__icon--${tone}`}>
        <Icon size={24} />
      </span>
      <h2 id={id}>{title}</h2>
      {children && <p>{children}</p>}
      <div className="ui-alert__actions">{actions}</div>
    </>
  )
  if (inline)
    return (
      <div className="ui-scrim">
        <div className="ui-alert" role="alertdialog" aria-labelledby={id}>
          {body}
        </div>
      </div>
    )
  return (
    <dialog
      ref={dialog}
      className="ui-alert"
      role="alertdialog"
      aria-labelledby={id}
      onClose={onClose}
    >
      {body}
    </dialog>
  )
}
