import { useEffect } from 'react'
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import { toggleAppPin, NO_PINS } from '@shared/layout/pins'
import { layoutSignature } from '@shared/layout/signature'
import { serialize } from '@shared/layout/serialize'
import type { Draft } from '@shared/layout/edit'
import type { IconColor, Layout, Pins } from '@shared/types'
import { draftActions, useDraft } from '../state/draft'
import { useApps, useLayout } from '../state/queries'

// What the Home Screen needs from outside: the phone's layout, what is known about its apps, and the draft being
// edited. The real one reads the device (useHomeSource); /dev builds one by hand, so every state can be shown.
export interface DraftApi {
  draft: Draft | null // this phone's draft, if there is one
  editing: boolean
  edit(base: Layout): void
  done(): void
  change(next: Layout): void
  undo(): void
  redo(): void
  discard(): void // throw the draft away (the toast can bring it back for a moment)
  reset(): void // throw it away for good
}

export interface AppFacts {
  developer: string | null
  category: string
  color: string // the icon's colour, as CSS
}

export interface HomeSource {
  status: 'loading' | 'error' | 'ready'
  layout?: Layout // what the phone has now
  apps: ReadonlyMap<string, AppFacts> // by bundle id
  pins: Pins
  togglePin(bundleId: string): void
  retry(): void
  retrying: boolean
  draft: DraftApi
}

export const signatureOf = (layout: Layout): string => layoutSignature(serialize(layout))

// The real source: queries for the layout, the apps and the pins, and the app-wide draft store.
export function useHomeSource(udid: string, colorOf: (c: IconColor | null) => string): HomeSource {
  const layout = useLayout(udid)
  const apps = useApps(udid)
  const qc = useQueryClient()
  const key = ['pins', udid]
  const pinsQuery = useQuery({ queryKey: key, queryFn: () => window.jiggle.pins.get(udid) })
  const pins = pinsQuery.data ?? NO_PINS
  const save = useMutation({
    mutationFn: (next: Pins) => window.jiggle.pins.set(udid, next),
    onMutate: (next) => qc.setQueryData(key, next)
  })
  const editor = useDraft()
  const mine = editor.udid === udid ? editor : null
  // A draft that belongs to another phone is no use here.
  useEffect(() => {
    if (editor.draft && editor.udid !== udid) draftActions.reset()
  }, [editor.draft, editor.udid, udid])
  return {
    status: layout.isError ? 'error' : layout.isPending ? 'loading' : 'ready',
    layout: layout.data?.layout,
    apps: new Map(
      apps.data?.apps.map((a) => [
        a.bundleId,
        { developer: a.developer, category: a.category, color: colorOf(a.iconColor) }
      ])
    ),
    pins,
    togglePin: (bundleId) => save.mutate(toggleAppPin(pins, bundleId)),
    retry: () => void layout.refetch(),
    retrying: layout.isRefetching,
    draft: {
      draft: mine?.draft ?? null,
      editing: !!mine?.draft && mine.editing,
      edit: (base) => draftActions.edit(udid, base),
      done: draftActions.done,
      change: draftActions.change,
      undo: draftActions.undo,
      redo: draftActions.redo,
      discard: draftActions.discard,
      reset: draftActions.reset
    }
  }
}
