import type { SortOptions } from '@shared/layout/sort'
import { Segmented } from './Segmented'

export const SORTS: { by: SortOptions['by']; title: string; sorted: string }[] = [
  { by: 'name', title: 'A–Z', sorted: 'A–Z' },
  { by: 'category', title: 'Category', sorted: 'by category' },
  { by: 'color', title: 'Color', sorted: 'by color' }
]

export function SortSegmented({
  value,
  onChange
}: {
  value: SortOptions['by']
  onChange: (by: SortOptions['by']) => void
}) {
  return (
    <Segmented
      label="Sort by"
      options={SORTS.map(({ by, title }) => ({ value: by, label: title }))}
      value={value}
      onChange={onChange}
    />
  )
}
