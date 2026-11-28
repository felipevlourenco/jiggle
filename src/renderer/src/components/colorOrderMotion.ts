import { useLayoutEffect, useRef } from 'react'
import { pageHeadOf, type ColorFamily } from '@shared/layout/color'

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)'
const SLIDE_MS = 220
const FUSE_MS = 300
const NUDGE_PX = 4

interface Snapshot {
  order: readonly ColorFamily[]
  joins: readonly ColorFamily[]
  at: Map<string, { x: number; y: number }> // where each color was on screen, by family
  dropped?: ColorFamily // the one just let go with the pointer
}

// Animates the color picker from how it looked to how it looks now. Where colors come to share a page, they
// squeeze together as a neck grows between them and the new pill swells once; where they part, the neck
// pinches off and they spring apart. Call remember() right before a change that should move.
export function useColorMotion(order: readonly ColorFamily[], joins: readonly ColorFamily[]) {
  const list = useRef<HTMLOListElement>(null)
  const before = useRef<Snapshot | null>(null)
  // `dropped`: a color let go with the pointer starts from there, not from where it was picked up.
  const remember = (dropped?: { family: ColorFamily; x: number; y: number }): void => {
    const at = new Map(
      [...(list.current?.children ?? [])].map((el) => {
        const { left, top } = el.getBoundingClientRect()
        return [(el as HTMLElement).dataset['family']!, { x: left, y: top }]
      })
    )
    if (dropped) at.set(dropped.family, dropped)
    before.current = { order, joins, at, dropped: dropped?.family }
  }
  useLayoutEffect(() => {
    const was = before.current
    before.current = null
    if (was && list.current) play(list.current, was, order, joins)
  }, [order, joins])
  return { list, remember }
}

function play(
  list: HTMLOListElement,
  was: Snapshot,
  order: readonly ColorFamily[],
  joins: readonly ColorFamily[]
): void {
  const items = [...list.children] as HTMLElement[]
  items.forEach((el) => el.getAnimations({ subtree: true }).forEach((a) => a.cancel()))
  // Reduced motion: nothing travels, the necks only fade in and out.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const together = (a: ColorFamily, b: ColorFamily, o = order, j = joins): boolean =>
    pageHeadOf(a, o, j) === pageHeadOf(b, o, j)
  const wereTogether = (a: ColorFamily, b: ColorFamily): boolean =>
    together(a, b, was.order, was.joins)

  if (!calm) {
    items.forEach((el) => {
      const from = was.at.get(el.dataset['family']!)
      if (!from) return
      const now = el.getBoundingClientRect()
      const [dx, dy] = [from.x - now.left, from.y - now.top]
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return
      // The dropped one lands over the others, not behind the one it was dropped on.
      const zIndex = el.dataset['family'] === was.dropped ? items.length + 1 : el.style.zIndex
      el.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)`, zIndex },
          { transform: 'none', zIndex }
        ],
        { duration: SLIDE_MS, easing: EASE_OUT }
      )
    })
  }

  if (!list.dataset['links']) return // not one color per page: which colors share one is not on show

  const neck = (el: HTMLElement, grows: boolean): void => {
    const frames = calm
      ? [
          { opacity: 0, transform: 'scaleY(1)' },
          { opacity: 1, transform: 'scaleY(1)' }
        ]
      : [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }]
    el.querySelector('[data-bridge]')?.animate(grows ? frames : frames.reverse(), {
      duration: FUSE_MS,
      easing: EASE_OUT
    })
  }
  // The gaps that changed: a neck grows between new page-mates (a merge), or pinches off (an unmerge).
  const changed = items.flatMap((el, i) => {
    if (i === 0) return []
    const joined = joins.includes(order[i]!)
    if (joined !== wereTogether(order[i - 1]!, order[i]!)) return [{ el, i, joined }]
    // A page closing up around a color that moved: its new neighbors' neck grows as they meet.
    if (joined && was.order[was.order.indexOf(order[i]!) - 1] !== order[i - 1]) neck(el, true)
    return []
  })
  const push = new Map<number, number>() // swatch index to how far it moves, there and back
  const swell = new Set<number>()
  // Merges last: a swatch next to both a merge and an unmerge shows the merge.
  changed.sort((a, b) => Number(a.joined) - Number(b.joined))
  for (const { el, i, joined } of changed) {
    neck(el, joined)
    // The two sides of the gap: toward each other to merge, apart to unmerge.
    const toward = joined ? NUDGE_PX : -NUDGE_PX
    for (let j = i - 1; j >= 0 && (j === i - 1 || joins.includes(order[j + 1]!)); j--) {
      push.set(j, toward)
      if (joined) swell.add(j)
    }
    for (let j = i; j < order.length && (j === i || joins.includes(order[j]!)); j++) {
      push.set(j, -toward)
      if (joined) swell.add(j)
    }
  }
  if (calm) return
  push.forEach((px, j) => {
    items[j]!.animate([{ translate: '0' }, { translate: `${px}px` }, { translate: '0' }], {
      duration: FUSE_MS,
      easing: EASE_IN_OUT
    })
  })
  // Once the neck is across, the new pill swells as one.
  swell.forEach((j) => {
    items[j]!.animate(
      [
        { scale: '1' },
        { scale: '1', offset: 0.3, easing: EASE_OUT },
        { scale: '1 1.12', offset: 0.65, easing: EASE_IN_OUT },
        { scale: '1' }
      ],
      { duration: FUSE_MS }
    )
  })
  // A color that left everyone it shared a page with pops free.
  items.forEach((el) => {
    const family = el.dataset['family'] as ColorFamily
    const mates = was.order.filter((f) => f !== family && wereTogether(family, f))
    if (mates.length === 0 || mates.some((f) => together(family, f))) return
    el.querySelector('[data-chip]')?.animate(
      [
        { scale: '1' },
        { scale: '0.86', offset: 0.35 },
        { scale: '1.08', offset: 0.7 },
        { scale: '1' }
      ],
      { duration: FUSE_MS, easing: EASE_IN_OUT }
    )
  })
}
