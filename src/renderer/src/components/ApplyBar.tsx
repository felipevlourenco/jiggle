import { BottomBar } from './BottomBar'

// What the sort will do, and the button that does it.
export function ApplyBar({
  moved,
  total,
  notes,
  deviceClass,
  unchanged,
  disabled,
  describedBy,
  onApply
}: {
  moved: number
  total: number
  notes: string[] // "1 page added", "2 folders created"…
  deviceClass: string
  unchanged: boolean // the sort would leave the phone as it is
  disabled: boolean
  describedBy?: string // the banner that says why it is off
  onApply: () => void
}) {
  return (
    <BottomBar
      changes={!unchanged}
      summary={
        unchanged ? (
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
        )
      }
    >
      <button
        className="btn btn-primary btn-lg"
        disabled={disabled}
        aria-describedby={describedBy ?? (unchanged ? 'bar-summary' : undefined)}
        onClick={onApply}
      >
        Apply to {deviceClass}
      </button>
    </BottomBar>
  )
}
