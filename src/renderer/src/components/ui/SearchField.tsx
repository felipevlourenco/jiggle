import type { ComponentProps } from 'react'
import { SearchIcon } from '../icons'
import './ui.css'

// The toolbar's search box, a tint on the glass like its buttons. `hint` (a shortcut, "⌘F") shows while it is empty.
export function SearchField({
  label,
  hint,
  children,
  ...input
}: ComponentProps<'input'> & { label: string; hint?: string }) {
  return (
    <label className="ui-search">
      <SearchIcon size={14} />
      <input type="search" placeholder={label} aria-label={label} {...input} />
      {children}
      {hint && !input.value && (
        <kbd className="ui-search__hint" aria-hidden="true">
          {hint}
        </kbd>
      )}
    </label>
  )
}
