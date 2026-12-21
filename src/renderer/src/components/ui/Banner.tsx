import type { ReactNode } from 'react'
import { CheckIcon, ErrorIcon, InfoIcon, WarnIcon } from '../icons'
import './ui.css'

const ICONS = { info: InfoIcon, warning: WarnIcon, error: ErrorIcon, success: CheckIcon }

// A message that stays in the page. An error is announced at once, the rest politely.
export function Banner({
  tone,
  title,
  action,
  children
}: {
  tone: keyof typeof ICONS
  title?: string
  action?: ReactNode
  children: ReactNode
}) {
  const Icon = ICONS[tone]
  return (
    <div className={`ui-banner ui-banner--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon size={18} />
      <div className="ui-banner__text">
        {title && <strong className="ui-banner__title">{title} </strong>}
        {children}
      </div>
      {action}
    </div>
  )
}
