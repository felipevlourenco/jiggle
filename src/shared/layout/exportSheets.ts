import type { AppItem, Layout } from '../types'

// One drawing of an export: a home screen page, or one page of a folder.
export type ExportSheet =
  { page: number } | { folder: string; part: number; parts: number; apps: AppItem[] }

// The pages asked for (1-based), in order, then with `folders` every page of the folders on them (and in the
// dock, when the dock is drawn). Main counts these to name the files, the export page draws them.
export function exportSheets(
  layout: Layout,
  pages: number[],
  { folders = false, dock = true }: { folders?: boolean; dock?: boolean } = {}
): ExportSheet[] {
  const sheets: ExportSheet[] = pages.map((page) => ({ page }))
  if (!folders) return sheets
  const items = [...(dock ? layout.dock : []), ...pages.flatMap((p) => layout.pages[p - 1] ?? [])]
  for (const item of items) {
    if (item.kind !== 'folder') continue
    item.pages.forEach((apps, i) =>
      sheets.push({ folder: item.name, part: i + 1, parts: item.pages.length, apps })
    )
  }
  return sheets
}
