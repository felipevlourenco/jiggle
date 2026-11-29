import { useCallback, useState } from 'react'
import type { FolderItem, Layout } from '@shared/types'
import { Dock } from './Dock'
import { FolderPopover } from './FolderPopover'
import { ArrowRight } from './icons'
import { PageGrid } from './PageGrid'
import { frameSize, PhoneFrame, type FrameKind } from './PhoneFrame'
import s from './beforeAfter.module.css'

const GAP = 32
const ARROW_GAP = 96 // an arrow between the phones, and the space either side of it
const CAPTION = 24 // the Before / After label above each frame
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))

export interface BeforeAfterProps {
  before: Layout
  after: Layout
  moved?: ReadonlySet<string> // item ids that get a coral dot on After
  udid: string
  kind?: FrameKind
  // For a copy between devices the left side is another device: its own frame, icons and caption.
  beforeKind?: FrameKind
  beforeUdid?: string
  beforeLabel?: string
}

// One page of two layouts, side by side, as big as the space allows. The sides can have different
// page counts; a side that has run out of pages shows an empty one.
export function BeforeAfterPreview({
  before,
  after,
  page,
  numbered = false,
  moved,
  udid,
  kind = 'iPhone',
  beforeKind = kind,
  beforeUdid = udid,
  beforeLabel = 'Before'
}: BeforeAfterProps & {
  page: number
  // Organize's look: the captions say which page this is, and an arrow leads from one to the other.
  numbered?: boolean
}) {
  const [open, setOpen] = useState<{ label: string; page: number; folder: FolderItem } | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  // Fit both phones into the stage.
  const stageRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    const observer = new ResizeObserver(() =>
      setSize({ width: el.clientWidth, height: el.clientHeight })
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const left = frameSize(beforeKind)
  const right = frameSize(kind)
  const zoom = size.height
    ? clamp(
        Math.min(
          (size.height - CAPTION) / Math.max(left.height, right.height),
          (size.width - (numbered ? ARROW_GAP : GAP)) / (left.width + right.width)
        ),
        0.15,
        1
      )
    : 0.5

  const side = (
    isAfter: boolean,
    name: string,
    layout: Layout,
    frameKind: FrameKind,
    icons: string
  ) => {
    const label = numbered ? `${name} · page ${page + 1}` : name
    // After has fewer pages than Before on the same device: this page is dropped.
    const removed = isAfter && beforeUdid === udid && !layout.pages[page]
    return (
      <figure className={s.side} aria-label={label}>
        <figcaption>{label}</figcaption>
        <PhoneFrame zoom={zoom} kind={frameKind}>
          <PageGrid
            key={page}
            items={layout.pages[page] ?? []}
            grid={layout.grid}
            udid={icons}
            marked={isAfter ? moved : undefined}
            onFolder={(folder) => setOpen({ label: name, page, folder })}
          />
          <Dock items={layout.dock} udid={icons} />
          {removed && <span className={s.removed}>Page removed</span>}
          {open?.label === name && open.page === page && (
            <FolderPopover folder={open.folder} udid={icons} onClose={() => setOpen(null)} />
          )}
        </PhoneFrame>
      </figure>
    )
  }

  return (
    <div className={numbered ? `${s.stage} ${s.numbered}` : s.stage} ref={stageRef}>
      {side(false, beforeLabel, before, beforeKind, beforeUdid)}
      {numbered && (
        <span className={s.between}>
          <ArrowRight size={24} />
        </span>
      )}
      {side(true, 'After', after, kind, udid)}
    </div>
  )
}
