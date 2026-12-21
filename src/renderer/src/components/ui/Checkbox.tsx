import { useEffect, useRef, type InputHTMLAttributes, type ReactNode } from 'react'
import './ui.css'

// A real checkbox, drawn by hand. `indeterminate`: some of a group are ticked.
export function Checkbox({
  children,
  indeterminate,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  children: ReactNode
  indeterminate?: boolean
}) {
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (box.current) box.current.indeterminate = !!indeterminate
  }, [indeterminate])
  return (
    <label className="ui-check">
      <input ref={box} type="checkbox" {...rest} />
      {children}
    </label>
  )
}
