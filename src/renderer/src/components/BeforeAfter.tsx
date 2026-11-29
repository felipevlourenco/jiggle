import { useState } from 'react'
import { BeforeAfterPreview, type BeforeAfterProps } from './BeforeAfterPreview'
import { PageDots } from './PageDots'
import s from './beforeAfter.module.css'

// The two previews with one pager: flipping a page flips both.
export function BeforeAfter(props: BeforeAfterProps) {
  const [page, setPage] = useState(0)
  const count = Math.max(props.before.pages.length, props.after.pages.length)
  const current = Math.min(page, Math.max(0, count - 1))

  return (
    <div className={s.root}>
      <BeforeAfterPreview {...props} page={current} />
      <div className={s.pager}>
        <button
          className={s.arrow}
          aria-label="Previous page"
          disabled={current === 0}
          onClick={() => setPage(current - 1)}
        >
          ‹
        </button>
        <PageDots count={count} current={current} onSelect={setPage} />
        <button
          className={s.arrow}
          aria-label="Next page"
          disabled={current >= count - 1}
          onClick={() => setPage(current + 1)}
        >
          ›
        </button>
      </div>
    </div>
  )
}
