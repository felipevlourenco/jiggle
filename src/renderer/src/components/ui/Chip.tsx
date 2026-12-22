import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { CheckIcon, ChevronDown } from '../icons'
import { cx } from './cx'
import { Option, OptionList, Popover } from './Popover'
import './ui.css'

// A filter or option on a bar: "Sort  A–Z ⌄". `open` while its popover is shown; `selected` when it is narrowing
// something.
export function Chip({
  name,
  value,
  open,
  selected,
  pressed,
  className,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'value'> & {
  name: string
  value?: ReactNode
  open?: boolean
  selected?: boolean
  pressed?: boolean // given: an on/off chip, not one that opens a list
}) {
  const toggle = pressed !== undefined
  return (
    <button
      type="button"
      className={cx('ui-chip', (selected || pressed) && 'is-on', className)}
      aria-haspopup={toggle ? undefined : 'dialog'}
      aria-expanded={toggle ? undefined : (open ?? false)}
      aria-pressed={pressed}
      {...rest}
    >
      {pressed && <CheckIcon size={13} />}
      <span className={toggle ? undefined : 'k'}>{name}</span>
      {value}
      {!toggle && <ChevronDown size={12} />}
    </button>
  )
}

// A chip that opens a popover of choices, and closes it on a pick.
export function ChipMenu<T extends string>({
  name,
  options,
  value,
  onChange,
  disabled
}: {
  name: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <span className="ui-anchor">
      <Chip
        name={name}
        value={options.find((o) => o.value === value)?.label}
        open={open}
        disabled={disabled}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      />
      <Popover open={open} onClose={() => setOpen(false)} label={name}>
        <OptionList label={name}>
          {options.map((o) => (
            <Option
              key={o.value}
              checked={o.value === value}
              onSelect={() => {
                onChange(o.value)
                setOpen(false)
              }}
            >
              {o.label}
            </Option>
          ))}
        </OptionList>
      </Popover>
    </span>
  )
}
