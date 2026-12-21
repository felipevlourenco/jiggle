import { useState } from 'react'
import { moveItem, startDraft, commit, undo, redo } from '@shared/layout/edit'
import { NO_PINS } from '@shared/layout/pins'
import type { AppItem, Layout, LayoutItem, Pins } from '@shared/types'
import type { AppFacts, DraftApi, HomeSource } from '../home/source'
import type { Draft } from '@shared/layout/edit'

// A made-up phone for the Home Screen states in /dev. Icons have no real art here: the tiles fall back to letters.
export type HomeScene = 'default' | 'edit' | 'empty' | 'loading' | 'error' | 'read-only'

export const HOME_SCENES: { scene: HomeScene; label: string }[] = [
  { scene: 'default', label: 'App selected' },
  { scene: 'edit', label: 'Edit mode' },
  { scene: 'empty', label: 'Empty' },
  { scene: 'loading', label: 'Loading' },
  { scene: 'error', label: 'Error' },
  { scene: 'read-only', label: 'Read-only' }
]

const NAMES = [
  [
    'WhatsApp',
    'Instagram',
    'Maps',
    'Notion',
    'Slack',
    'Strava',
    'Duolingo',
    'Revolut',
    'Airbnb',
    'NS',
    'Buienradar'
  ],
  [
    'Tikkie',
    'Wise',
    'Gmail',
    'Outlook',
    'Drive',
    'Zoom',
    'Teams',
    'Trello',
    'Figma',
    'Linear',
    'GitHub'
  ],
  [
    'Calendar',
    'Notes',
    'Photos',
    'Weather',
    'Spotify',
    'Podcasts',
    'Uber',
    'Thuisbezorgd',
    'bol',
    'NOS',
    'Wallet',
    'Shazam'
  ],
  ['Chess', 'Wordle', 'Sudoku', 'Bubbles', 'Quiz', 'Puzzle']
]
const COLORS = [
  '#25b35e',
  '#c13584',
  '#3c7df0',
  '#4a154b',
  '#fc5200',
  '#58a700',
  '#1f2a44',
  '#ff5a5f',
  '#ffc917',
  '#1b76d3',
  '#9b4deb',
  '#e8352e'
]

const slug = (n: string): string => n.toLowerCase().replace(/[^a-z0-9]/g, '')
const app = (name: string): AppItem => ({
  kind: 'app',
  id: slug(name),
  bundleId: `com.example.${slug(name)}`,
  name,
  raw: {}
})
const widget: LayoutItem = { kind: 'widget', id: 'weather-widget', raw: { widgetFamily: 'medium' } }

export const MOCK_UDID = 'mock-udid'
export const MOCK_LAYOUT: Layout = {
  dock: ['Phone', 'Safari', 'Messages', 'Camera'].map(app),
  pages: [
    [widget, ...NAMES[0]!.map(app)],
    NAMES[1]!.map(app),
    NAMES[2]!.map(app),
    NAMES[3]!.map(app)
  ],
  grid: { columns: 4, rows: 6, dockMax: 4 }
}
const EMPTY: Layout = { dock: [], pages: [], grid: MOCK_LAYOUT.grid }

const FACTS = new Map<string, AppFacts>(
  [...MOCK_LAYOUT.dock, ...MOCK_LAYOUT.pages.flat()]
    .filter((i): i is AppItem => i.kind === 'app')
    .map((a, i) => [
      a.bundleId,
      { developer: `${a.name} Inc.`, category: 'Productivity', color: COLORS[i % COLORS.length]! }
    ])
)

// The Edit mode frame: three moves already made.
function editedDraft(): Draft {
  let draft = startDraft(MOCK_LAYOUT)
  const move = (id: string, page: number, index: number): void => {
    const next = moveItem(draft.present, id, { zone: 'page', page, index })
    if (next) draft = commit(draft, next)
  }
  move('slack', 0, 2)
  move('strava', 1, 0)
  move('spotify', 0, 5)
  return draft
}

export const SELECTED_IN_DEFAULT = 'spotify'

export function useMockHome(scene: HomeScene): HomeSource {
  const [draft, setDraft] = useState<Draft | null>(scene === 'edit' ? editedDraft() : null)
  const [editing, setEditing] = useState(scene === 'edit')
  const [pins, setPins] = useState<Pins>(NO_PINS)
  const api: DraftApi = {
    draft,
    editing,
    edit: (base) => {
      setDraft((d) => d ?? startDraft(base))
      setEditing(true)
    },
    done: () => setEditing(false),
    change: (next) => setDraft((d) => (d ? commit(d, next) : d)),
    undo: () => setDraft((d) => (d ? undo(d) : d)),
    redo: () => setDraft((d) => (d ? redo(d) : d)),
    discard: () => (setDraft(null), setEditing(false)),
    reset: () => (setDraft(null), setEditing(false))
  }
  const [retrying, setRetrying] = useState(false)
  return {
    status: scene === 'loading' ? 'loading' : scene === 'error' ? 'error' : 'ready',
    layout: scene === 'empty' ? EMPTY : MOCK_LAYOUT,
    apps: FACTS,
    pins,
    togglePin: (id) =>
      setPins((p) => ({
        ...p,
        apps: p.apps.includes(id) ? p.apps.filter((x) => x !== id) : [...p.apps, id]
      })),
    retry: () => {
      setRetrying(true)
      setTimeout(() => setRetrying(false), 1200)
    },
    retrying,
    draft: api
  }
}
