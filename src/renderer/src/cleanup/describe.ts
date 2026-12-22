import type { CleanupIssue } from '@shared/layout/cleanup'

// A finding in words: what it is, and what fixing it does.
export function describeFix(i: CleanupIssue): [title: string, fix: string] {
  if (i.kind === 'empty-page') return [`Page ${i.page + 1} is empty`, 'Remove the page']
  if (i.kind === 'new-app')
    return [`New app: ${i.app.name}`, `Move into the folder “${i.folderName}”`]
  return [
    `Folder “${i.name}” has only 1 app (${i.app.name})`,
    'Move the app out and remove the folder'
  ]
}
