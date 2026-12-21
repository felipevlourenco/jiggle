import type { ReactNode } from 'react'
import './ui.css'

// What a screen says when there is nothing to show: a big tinted badge, a title, a sentence, up to two buttons.
export function EmptyState({
  tone = 'info',
  icon,
  title,
  actions,
  children
}: {
  tone?: 'info' | 'ok' | 'warning' | 'error'
  icon: ReactNode
  title: string
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className={`ui-empty ui-empty--${tone}`}>
      <span className="ui-empty__badge" aria-hidden="true">
        {icon}
      </span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {actions && <div className="ui-empty__actions">{actions}</div>}
    </div>
  )
}
