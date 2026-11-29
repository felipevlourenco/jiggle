import type { SortOptions } from '@shared/layout/sort'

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
    <div className="seg" role="radiogroup" aria-label="Sort by">
      {SORTS.map(({ by, title }) => (
        <button key={by} role="radio" aria-checked={value === by} onClick={() => onChange(by)}>
          {title}
        </button>
      ))}
    </div>
  )
}
