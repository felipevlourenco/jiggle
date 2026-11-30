import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(join(__dirname, '../tokens.css'), 'utf8')
const [lightCss = '', darkCss = ''] = css.split('@media (prefers-color-scheme: dark)')
const hexes = (block: string): Record<string, string> =>
  Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/g)].map((m) => [m[1]!, m[2]!])
  )
const stops = (block: string): string[] =>
  /--wall:\s*linear-gradient\(([^;]+)\);/.exec(block)![1]!.match(/#[0-9a-f]{6}/g)!

// WCAG 2 contrast between two #rrggbb colours.
const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const contrast = (a: string, b: string): number => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (high! + 0.05) / (low! + 0.05)
}

describe.each([
  ['light', hexes(lightCss), stops(lightCss)],
  ['dark', { ...hexes(lightCss), ...hexes(darkCss) }, stops(darkCss)]
])('%s colours', (_, token, wall) => {
  // [what is drawn, what it is drawn on]
  const on = (inks: string[], grounds: string[]): [string, string][] =>
    inks.flatMap((ink) => grounds.map((ground): [string, string] => [ink, ground]))
  const check = (pairs: [string, string][], least: number): void => {
    const low = pairs
      .map(([ink, ground]) => ({ ink, ground, ratio: contrast(token[ink]!, token[ground]!) }))
      .filter((p) => p.ratio < least)
    expect(low).toEqual([])
  }

  it('has text at 4.5:1', () => {
    check(
      on(
        ['text', 'text-secondary', 'primary-text'],
        ['background', 'surface', 'surface-2', 'side', 'bar']
      ),
      4.5
    )
    check(on(['success-text', 'warning-text', 'error-text'], ['background', 'surface']), 4.5)
    check([['on-secondary', 'secondary']], 4.5)
  })

  it('has white at 4.5:1 on its fills and all the way down the phone wallpaper', () => {
    for (const fill of ['primary-fill', 'danger-fill', 'success-fill'])
      expect(contrast('#ffffff', token[fill]!), fill).toBeGreaterThanOrEqual(4.5)
    for (const stop of wall) expect(contrast('#ffffff', stop), stop).toBeGreaterThanOrEqual(4.5)
  })

  it('has focus rings and the edges of controls at 3:1', () => {
    check(on(['ring'], ['background', 'surface', 'surface-2', 'side', 'bar']), 3)
    check(on(['control'], ['background', 'surface', 'bar']), 3)
  })
})
