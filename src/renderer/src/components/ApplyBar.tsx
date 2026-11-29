import s from './applyBar.module.css'

// What the sort will do, and the button that does it.
export function ApplyBar({
  moved,
  total,
  notes,
  deviceClass,
  unchanged,
  disabled,
  onApply
}: {
  moved: number
  total: number
  notes: string[] // "1 page added", "2 folders created"…
  deviceClass: string
  unchanged: boolean // the sort would leave the phone as it is
  disabled: boolean
  onApply: () => void
}) {
  return (
    <div className={s.bar}>
      {!unchanged && <i className={s.dot} aria-hidden="true" />}
      <p className={s.summary} data-testid="summary">
        {unchanged ? (
          <>
            <b>Already sorted</b> · nothing will change
          </>
        ) : (
          <>
            <b>
              {moved} of {total} apps will move
            </b>
            {notes.map((note) => ` · ${note}`).join('')}
          </>
        )}
      </p>
      <button className="btn btn-primary btn-lg" disabled={disabled} onClick={onApply}>
        Apply to {deviceClass}
      </button>
    </div>
  )
}
