import { cx } from './cx'
import './ui.css'

export type RailPage = {
  id: string
  squares: { color: string; wide?: boolean }[] // what the page holds, as little blocks
  changed?: boolean // a coral dot: this page differs from what is on the phone
}

// The column of page thumbnails beside the phone preview. Each is a button; the current one has a ring.
export function PageRail({
  pages,
  current,
  onSelect
}: {
  pages: RailPage[]
  current: string
  onSelect?: (id: string) => void
}) {
  return (
    <nav className="ui-rail" aria-label="Pages">
      <div className="ui-rail__head">Pages</div>
      <div className="ui-rail__list">
        {pages.map((p, i) => (
          <button
            key={p.id}
            type="button"
            className="ui-thumb"
            aria-label={`Page ${i + 1}${p.changed ? ', changed' : ''}`}
            aria-current={p.id === current ? 'page' : undefined}
            onClick={() => onSelect?.(p.id)}
          >
            <span className={cx('ui-thumb__pg', p.id === current && 'is-on')}>
              {p.changed && <i className="ui-thumb__dot" />}
              {p.squares.map((s, j) => (
                <i
                  key={j}
                  className={cx('ui-thumb__sq', s.wide && 'is-wide')}
                  style={{ background: s.color }}
                />
              ))}
            </span>
            <span className="ui-thumb__n">{i + 1}</span>
          </button>
        ))}
      </div>
    </nav>
  )
}
