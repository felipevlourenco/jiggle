import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import { arrowKeys } from './arrowKeys'
import { CheckIcon, ChevronDown } from './icons'
import s from './optionChip.module.css'

// A chip in an options bar that opens a popover. It is the browser's own popover, which brings Esc,
// closing on a click outside, Tab going from the chip into it, and the focus going back to the chip.
export function OptionChip({
  label,
  value,
  width,
  short,
  children
}: {
  label: string
  value: ReactNode
  short?: string // shown for the label in a narrow bar; the label is still what is read out
  width: number
  children: (close: () => void) => ReactNode
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const anchor = `--chip-${id.replace(/[^a-z0-9]/gi, '')}`
  return (
    <>
      <button
        type="button"
        className={s.chip}
        popoverTarget={id}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-short={short ? true : undefined}
        style={{ anchorName: anchor } as CSSProperties}
      >
        <span className={s.key}>{label}</span>
        {short && (
          <span className={s.short} aria-hidden="true">
            {short}
          </span>
        )}{' '}
        {value}
        <ChevronDown size={9} />
      </button>
      <div
        id={id}
        popover="auto"
        role="dialog"
        aria-label={label}
        className={s.popover}
        style={{ positionAnchor: anchor, width } as CSSProperties}
        onToggle={(e) => setOpen(e.newState === 'open')}
      >
        {children(() => document.getElementById(id)?.hidePopover())}
      </div>
    </>
  )
}

// A chip that is a checkbox.
export function ToggleChip({
  label,
  checked,
  disabled,
  describedBy,
  onChange
}: {
  label: string
  checked: boolean
  disabled?: boolean
  describedBy?: string // the text that says why it is off
  onChange: (checked: boolean) => void
}) {
  return (
    <label className={s.chip}>
      <input
        type="checkbox"
        className={s.check}
        checked={checked}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  )
}

// One choice out of a few, as a list in a popover.
export function ChoiceList<T>({
  label,
  options,
  value,
  onPick
}: {
  label: string
  options: { value: T; label: string }[]
  value: T
  onPick: (value: T) => void
}) {
  return (
    <div
      className={s.choices}
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => arrowKeys(e, false)}
    >
      {options.map((o) => (
        <button
          key={o.label}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          onClick={() => onPick(o.value)}
        >
          <span className={s.tick}>{o.value === value && <CheckIcon size={12} />}</span>
          {o.label}
        </button>
      ))}
    </div>
  )
}
