import type { ComponentProps } from 'react'
import { SearchIcon } from './icons'
import s from './searchField.module.css'

// The toolbar's search box. `children` sit inside it, after the text (a count of matches).
export function SearchField({
  label,
  children,
  ...input
}: ComponentProps<'input'> & { label: string }) {
  return (
    <label className={s.search}>
      <SearchIcon size={14} />
      <input type="search" placeholder={label} aria-label={label} {...input} />
      {children}
    </label>
  )
}
