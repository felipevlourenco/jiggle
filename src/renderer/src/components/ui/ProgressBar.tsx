import { cx } from './cx'
import './ui.css'

// `value` 0 to 1; left out, it is indeterminate (something is happening, no end in sight).
export function ProgressBar({ label, value }: { label: string; value?: number }) {
  const known = value !== undefined
  const pct = known ? Math.round(Math.min(1, Math.max(0, value)) * 100) : undefined
  return (
    <div
      className={cx('ui-prog', !known && 'ui-prog--indeterminate')}
      role="progressbar"
      aria-label={label}
      aria-valuemin={known ? 0 : undefined}
      aria-valuemax={known ? 100 : undefined}
      aria-valuenow={pct}
    >
      <i style={known ? { width: `${pct}%` } : undefined} />
    </div>
  )
}
