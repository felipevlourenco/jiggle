import type { CSSProperties } from 'react'
import { arrowKeys } from '../arrowKeys'
import { cx } from './cx'
import './ui.css'

// One choice out of a few, side by side. One Tab stop; the arrows move and pick.
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  onGlass,
  disabled
}: {
  label: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  onGlass?: boolean
  disabled?: boolean
}) {
  const selected = options.findIndex((o) => o.value === value)
  return (
    <div
      className={cx('ui-seg', onGlass && 'ui-seg--glass')}
      role="radiogroup"
      aria-label={label}
      style={{ '--n': options.length, '--i': Math.max(0, selected) } as CSSProperties}
      onKeyDown={(e) => arrowKeys(e)}
    >
      <span className="ui-seg__pill" aria-hidden="true" hidden={selected < 0} />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
