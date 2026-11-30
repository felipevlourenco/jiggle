import type { ReactNode } from 'react'
import s from './bottomBar.module.css'

// The bar along the bottom of a screen: on the left what will happen, on the right the buttons that do it.
// A screen where you preview or pick a change to the phone makes it from here.
export function BottomBar({
  changes = false,
  summary,
  reason,
  flush = false,
  children
}: {
  changes?: boolean // the coral dot: something on the phone is going to change
  summary: ReactNode
  reason?: ReactNode // why a button is off; give its text the id the button is described by
  flush?: boolean // the screen has padding for the bar to cancel
  children: ReactNode
}) {
  return (
    <div className={flush ? `${s.bar} ${s.flush}` : s.bar} data-bottom-bar>
      {changes && <i className={s.dot} aria-hidden="true" />}
      <div className={s.text}>
        <p className={s.summary} id="bar-summary" data-testid="summary" role="status">
          {summary}
        </p>
        {reason && <p className={s.reason}>{reason}</p>}
      </div>
      {children}
    </div>
  )
}
