import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { ApplyResult, ApplyStep, SnapshotSummary } from '@shared/types'
import { useDevices } from '../state/queries'
import { offerUndo } from '../state/undo'

export type ApplyPhase =
  | { name: 'confirm' }
  | { name: 'running'; step: ApplyStep; undo: boolean }
  | { name: 'done'; backup: SnapshotSummary; undone: boolean }
  | {
      name: 'error'
      result: Extract<ApplyResult, { ok: false }>
      retry?: () => Promise<ApplyResult> // the undo that failed, to run again
    }

// One change to the phone, from the question to the result: what every Apply sheet runs on.
export function useApplyRun({
  udid,
  run,
  undo = false,
  onCancelled
}: {
  udid: string
  run: () => Promise<ApplyResult>
  // `run` is an undo the person already asked for: it starts at once, with nothing to confirm.
  undo?: boolean
  onCancelled?: () => void // stopped before anything was written
}) {
  const qc = useQueryClient()
  const device = useDevices().data?.find((d) => d.udid === udid)
  const started = useRef(false)
  const [phase, setPhase] = useState<ApplyPhase>(
    undo ? { name: 'running', step: 'checking', undo: true } : { name: 'confirm' }
  )
  const [cancelling, setCancelling] = useState(false)
  const phaseRef = useRef(phase)
  useEffect(() => {
    phaseRef.current = phase
  })

  useEffect(
    () =>
      window.jiggle.apply.onProgress((step) =>
        setPhase((p) => (p.name === 'running' ? { ...p, step } : p))
      ),
    []
  )

  const go = async (work: () => Promise<ApplyResult>, undo: boolean): Promise<void> => {
    if (started.current) return // a double click starts one change, not two
    started.current = true
    setCancelling(false)
    setPhase({ name: 'running', step: 'checking', undo })
    let result: ApplyResult
    try {
      result = await work()
    } catch (err) {
      result = { ok: false, code: 'write-failed', message: (err as Error).message }
    }
    started.current = false
    // The phone and the backup list may have changed, whatever the outcome.
    for (const key of ['layout', 'apps', 'snapshots'])
      void qc.invalidateQueries({ queryKey: [key] })
    if (!result.ok && result.code === 'cancelled') return onCancelled?.()
    setPhase(
      result.ok
        ? { name: 'done', backup: result.backup, undone: undo }
        : { name: 'error', result, retry: undo ? work : undefined }
    )
  }

  // After the progress listener above, so no step is missed. `go` ignores a second start.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the undo starts with the sheet
    if (undo) void go(run, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the sheet opens
  }, [])

  return {
    phase,
    device,
    connected: device?.state === 'ready', // a restore can't run without the phone
    cancelling,
    apply: () => void go(run, false),
    undoWith: (backup: SnapshotSummary) =>
      void go(() => window.jiggle.apply.restore(udid, backup.id), true),
    retry: (work: () => Promise<ApplyResult>) => void go(work, true),
    cancel: () => {
      setCancelling(true)
      void window.jiggle.apply.cancel(udid)
    },
    // Closed after a change (not after an undo): keep the way back one click away for a while.
    closed: () => {
      const p = phaseRef.current
      if (p.name === 'done' && !p.undone) void offerUndo(qc, udid, p.backup, 'Applied.')
    }
  }
}
