import type { ReactNode } from 'react'

// Waiting on the phone or the network: a spinner beside what is being waited for.
// `fill`: it is all the screen has to show, so it sits in the middle.
export function LoadingState({ fill = false, children }: { fill?: boolean; children: ReactNode }) {
  return (
    <p className={fill ? 'loading loading-fill' : 'loading'} role="status">
      <span className="spin" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}
