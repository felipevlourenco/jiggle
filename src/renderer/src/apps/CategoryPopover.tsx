import { useState } from 'react'
import { APP_STORE_CATEGORIES } from '@shared/categories'
import {
  Button,
  Option,
  OptionList,
  Popover,
  PopoverHeading,
  PopoverSeparator
} from '../components/ui'
import type { AppRow } from './appsView'

export type Outcome = { ok: true } | { ok: false; message: string }

// Change the category of the picked apps: a choice applies at once and Done closes. What the person chose is kept on
// this Mac and wins over the App Store's.
export function CategoryPopover({
  rows,
  known,
  onSet,
  onReset,
  onClose
}: {
  rows: AppRow[]
  known: string[] // categories the apps have now, offered next to the App Store's
  onSet: (category: string) => Promise<Outcome>
  onReset: () => Promise<Outcome>
  onClose: () => void
}) {
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const options = [
    ...new Set([...APP_STORE_CATEGORIES, ...known.filter((k) => k !== 'Unknown')])
  ].sort((a, b) => a.localeCompare(b))
  const same = rows.every((r) => r.category === rows[0]!.category)
  const overridden = rows.some((r) => r.categorySource === 'override')
  const run = async (work: () => Promise<Outcome>): Promise<void> => {
    setBusy(true)
    const result = await work().catch((err: Error) => ({
      ok: false as const,
      message: err.message
    }))
    setBusy(false)
    setError(result.ok ? undefined : result.message)
  }
  const title = rows.length === 1 ? rows[0]!.name : `${rows.length} apps`
  return (
    <Popover open label={`Category for ${title}`} onClose={onClose} up>
      <PopoverHeading>Category for {title}</PopoverHeading>
      <div className="ap-cats">
        <OptionList label="Category">
          {options.map((c) => (
            <Option
              key={c}
              checked={same && rows[0]!.category === c}
              onSelect={() => !busy && void run(() => onSet(c))}
            >
              {c}
            </Option>
          ))}
        </OptionList>
      </div>
      <PopoverSeparator />
      {rows.length === 1 && (
        <p className="ap-note">
          {overridden ? 'Changed by you' : `App Store category: ${rows[0]!.category}`}
        </p>
      )}
      {error && (
        <p className="ap-note ap-note--err" role="alert">
          {error}
        </p>
      )}
      <div className="ap-pop-foot">
        {overridden && (
          <Button small disabled={busy} onClick={() => void run(onReset)}>
            Reset to App Store category
          </Button>
        )}
        <Button small variant="primary" onClick={onClose}>
          Done
        </Button>
      </div>
    </Popover>
  )
}
