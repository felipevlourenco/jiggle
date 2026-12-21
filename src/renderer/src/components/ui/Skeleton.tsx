import type { CSSProperties } from 'react'
import './ui.css'

// A grey block where text or a picture will be. Hidden from assistive tech: say "Loading…" once, elsewhere.
export function Skeleton({
  width = '100%',
  height = 12,
  radius,
  style
}: {
  width?: number | string
  height?: number | string
  radius?: number
  style?: CSSProperties
}) {
  return (
    <span
      className="ui-sk"
      aria-hidden="true"
      style={{ width, height, borderRadius: radius, ...style }}
    />
  )
}
