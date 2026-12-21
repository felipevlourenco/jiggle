import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { CheckIcon, ErrorIcon, InfoIcon } from '../icons'
import './ui.css'

const ICONS = { success: CheckIcon, error: ErrorIcon, info: InfoIcon }

// A dark pill that says what just happened, with one optional action ("Undo"). Place it yourself, bottom centre.
export function Toast({
  tone = 'success',
  action,
  children
}: {
  tone?: keyof typeof ICONS
  action?: ReactNode
  children: ReactNode
}) {
  const Icon = ICONS[tone]
  return (
    <div className={`ui-toast ui-toast--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon size={18} />
      {children}
      {action}
    </div>
  )
}

export const ToastButton = (props: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" className="ui-toast__btn" {...props} />
)
