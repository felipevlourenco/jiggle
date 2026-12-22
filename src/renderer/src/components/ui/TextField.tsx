import { useId, type InputHTMLAttributes } from 'react'
import { cx } from './cx'
import './ui.css'

// A labelled field. `error` replaces the help text and turns the field red.
export function TextField({
  label,
  help,
  error,
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string; help?: string; error?: string }) {
  const id = useId()
  const note = error ?? help
  return (
    <div className="ui-field">
      <label className="ui-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={cx('ui-input', className)}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        {...rest}
      />
      {note && (
        <p
          id={`${id}-note`}
          className={cx('ui-help', error && 'ui-help--error')}
          role={error ? 'alert' : undefined}
        >
          {note}
        </p>
      )}
    </div>
  )
}
