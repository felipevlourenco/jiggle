import type { SnapshotEntry, SnapshotSummary } from '@shared/types'

// Made-up backups for the History states.
export type HistoryScene = 'default' | 'empty' | 'loading' | 'damaged' | 'error'

export const HISTORY_SCENES: { scene: HistoryScene; label: string }[] = [
  { scene: 'default', label: 'Default · backup toast' },
  { scene: 'empty', label: 'Empty' },
  { scene: 'loading', label: 'Loading' },
  { scene: 'damaged', label: 'Damaged backup' },
  { scene: 'error', label: 'Can’t be read' }
]

const at = (daysAgo: number, hour: number, minute: number): string => {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  d.setHours(hour, minute, 0, 0)
  return d.toISOString()
}

const entry = (
  id: string,
  createdAt: string,
  patch: Partial<SnapshotSummary>
): SnapshotSummary => ({
  id,
  udid: 'mock',
  createdAt,
  kind: 'auto-backup',
  name: null,
  reason: null,
  osVersion: '18.1',
  appCount: 187,
  pageCount: 9,
  page1: [],
  damaged: false,
  ...patch
})

export const HISTORY_ENTRIES: SnapshotEntry[] = [
  entry('a', at(0, 9, 42), { reason: 'Before A–Z sort' }),
  entry('b', at(1, 18, 10), { reason: 'Manual backup' }),
  entry('c', at(10, 21, 3), { reason: 'Before cleaning up', appCount: 186 }),
  entry('d', at(13, 8, 55), { reason: 'Before copying a layout', appCount: 184, pageCount: 8 }),
  entry('w', at(38, 12, 0), { kind: 'saved-layout', name: 'Work', pageCount: 8 }),
  entry('e', at(50, 12, 0), { kind: 'saved-layout', name: 'Weekend', pageCount: 7 })
]

export const DAMAGED_ENTRIES: SnapshotEntry[] = [
  HISTORY_ENTRIES[0]!,
  { id: 'bad', udid: 'mock', createdAt: at(1, 18, 10), damaged: true },
  HISTORY_ENTRIES[2]!
]
