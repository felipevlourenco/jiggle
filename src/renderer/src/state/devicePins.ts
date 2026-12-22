import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { NO_PINS } from '@shared/layout/pins'
import type { Pins } from '@shared/types'

// A device's pins and how to save them. The same query key as PinsProvider, so both see one set.
export function useDevicePins(udid: string) {
  const qc = useQueryClient()
  const key = ['pins', udid]
  const { data } = useQuery({ queryKey: key, queryFn: () => window.jiggle.pins.get(udid) })
  const save = useMutation({
    mutationFn: (next: Pins) => window.jiggle.pins.set(udid, next),
    onMutate: (next) => qc.setQueryData(key, next)
  })
  return { pins: data ?? NO_PINS, save: (next: Pins) => save.mutate(next) }
}
