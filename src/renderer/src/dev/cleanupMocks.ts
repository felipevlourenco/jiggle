import type { CleanupIssue } from '@shared/layout/cleanup'
import type { AppItem } from '@shared/types'

// Made-up findings for the Cleanup states.
export type CleanupScene = 'findings' | 'tidy' | 'scanning' | 'failed'

export const CLEANUP_SCENES: { scene: CleanupScene; label: string }[] = [
  { scene: 'findings', label: 'Findings' },
  { scene: 'tidy', label: 'Tidy' },
  { scene: 'scanning', label: 'Scanning' },
  { scene: 'failed', label: 'Scan failed' }
]

const notion: AppItem = {
  id: 'notion',
  kind: 'app',
  bundleId: 'notion.id',
  name: 'Notion',
  raw: {}
}

export const CLEANUP_ISSUES: CleanupIssue[] = [
  { id: 'page:5', kind: 'empty-page', page: 5 },
  {
    id: 'folder:travel',
    kind: 'one-app-folder',
    page: 1,
    folderId: 'travel',
    name: 'Travel',
    app: { ...notion, name: 'Maps' }
  },
  {
    id: 'new:notion',
    kind: 'new-app',
    page: 0,
    app: notion,
    folderId: 'work',
    folderName: 'Work'
  }
]
