import type { KeyboardEvent } from 'react'

// A set of radios or tabs is one Tab stop; inside it the arrows, Home and End move.
// `choose`: moving also picks, as in a radio group or a tab strip. A list that closes on a pick says no,
// and Enter or Space picks there.
export function arrowKeys(e: KeyboardEvent<HTMLElement>, choose = true): void {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const items = [
    ...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"], [role="tab"]')
  ].filter((item) => !item.matches(':disabled'))
  const at = items.indexOf(e.target as HTMLElement)
  if (at < 0) return
  const to = {
    ArrowRight: at + 1,
    ArrowDown: at + 1,
    ArrowLeft: at - 1,
    ArrowUp: at - 1,
    Home: 0,
    End: items.length - 1
  }[e.key]
  if (to === undefined) return
  e.preventDefault()
  const next = items[(to + items.length) % items.length]!
  next.focus()
  if (choose) next.click()
}
