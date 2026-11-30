import type { ReactNode } from 'react'

// All a screen has to say when there is nothing to show, or something went wrong: what it is, why,
// and what to do about it. `error` is read out at once.
export function StateMessage({
  title,
  icon,
  error = false,
  actions,
  children
}: {
  title: string
  icon?: ReactNode
  error?: boolean
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="state-message" role={error ? 'alert' : undefined}>
      {icon}
      <h2>{title}</h2>
      <p>{children}</p>
      {actions}
    </div>
  )
}
