import type { ReactNode } from 'react'
import { ErrorIcon, InfoIcon, WarnIcon } from './icons'
import s from './banner.module.css'

const ICONS = { info: InfoIcon, warning: WarnIcon, error: ErrorIcon }

// An inline notice at the top of a screen. `error` interrupts (role="alert"); the rest are polite.
export function Banner({
  id,
  severity = 'info',
  title,
  wide = false,
  children
}: {
  id?: string // for the buttons it explains
  severity?: 'info' | 'warning' | 'error'
  title?: string
  wide?: boolean // across the window, under the toolbar; else a box inside the screen
  children: ReactNode
}) {
  const Icon = ICONS[severity]
  return (
    <div
      id={id}
      className={`${s.banner} ${s[severity]}${wide ? ` ${s.wide}` : ''}`}
      role={severity === 'error' ? 'alert' : 'status'}
    >
      <span className={s.icon}>
        <Icon />
      </span>
      <span className={s.text}>
        {title && <strong>{title}</strong>} {children}
      </span>
    </div>
  )
}
