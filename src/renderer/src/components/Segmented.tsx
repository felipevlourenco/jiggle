import { arrowKeys } from './arrowKeys'

// One choice out of a few, side by side.
export function Segmented<T extends string>({
  label,
  options,
  value,
  disabled,
  onChange
}: {
  label: string
  options: { value: T; label: string }[]
  value: T
  disabled?: boolean
  onChange: (value: T) => void
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label} onKeyDown={(e) => arrowKeys(e)}>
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
