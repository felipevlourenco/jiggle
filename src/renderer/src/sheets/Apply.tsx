import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useDevices } from '../state/queries'
import { offerUndo } from '../state/undo'
import { appError } from '@shared/errors'
import type { ApplyResult, ApplyStep, SnapshotSummary } from '@shared/types'
import {
  CheckIcon,
  ErrorIcon,
  FolderIcon,
  MoveIcon,
  ShieldIcon,
  WarnIcon
} from '../components/icons'
import s from './apply.module.css'
import { Sheet } from './Sheet'

const steps = (kind: string): { step: ApplyStep; label: string }[] => [
  { step: 'checking', label: 'Checking layout' },
  { step: 'backing-up', label: 'Backing up' },
  { step: 'writing', label: `Writing to ${kind}` },
  { step: 'verifying', label: 'Verifying' }
]

// A new step of a sheet takes the focus to its heading, which also reads it out.
export const focusHeading = (heading: HTMLElement | null): void => heading?.focus()

// A line of what will happen, with its icon. Plain text is a note, which has none.
export type ApplyLine = string | { icon: 'move' | 'folder'; text: string }
const LINE_ICONS = { move: MoveIcon, folder: FolderIcon }

interface Props {
  title: string // "Apply A–Z to Sam's iPhone?"
  lines: ApplyLine[] // "142 apps will move"
  confirmLabel?: string
  doneMessage: string // "Done! Sam's iPhone is sorted A–Z."
  udid: string
  run: () => Promise<ApplyResult>
  onClose: () => void
  // "Your iPhone's layout changed": the screen re-reads the phone.
  onRefresh?: () => void
  // `run` is an undo the person already asked for: it starts at once, with nothing to confirm.
  undo?: boolean
}

type Phase =
  | { name: 'confirm' }
  | { name: 'running'; step: ApplyStep; undo: boolean }
  | { name: 'done'; backup: SnapshotSummary; undone: boolean }
  | {
      name: 'error'
      result: Extract<ApplyResult, { ok: false }>
      retry?: () => Promise<ApplyResult> // the undo that failed, to run again
    }

// S5: confirm, then progress, then the result. One sheet for every change to the phone.
export function ApplySheet({
  title,
  lines,
  confirmLabel = 'Apply',
  doneMessage,
  udid,
  run,
  onClose,
  onRefresh,
  undo = false
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const started = useRef(false)
  const qc = useQueryClient()
  const device = useDevices().data?.find((d) => d.udid === udid)
  const kind = device?.deviceClass ?? 'iPhone'
  const connected = device?.state === 'ready' // a restore can't run without the phone
  const stepList = steps(kind)
  const [phase, setPhase] = useState<Phase>(
    undo ? { name: 'running', step: 'checking', undo: true } : { name: 'confirm' }
  )
  const running = phase.name === 'running'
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
    setPhase(
      result.ok
        ? { name: 'done', backup: result.backup, undone: undo }
        : { name: 'error', result, retry: undo ? work : undefined }
    )
  }
  const undoWith = (backup: SnapshotSummary): Promise<void> =>
    go(() => window.jiggle.apply.restore(udid, backup.id), true)

  // After the progress listener above, so no step is missed. `go` ignores a second start.
  useEffect(() => {
    if (undo) void go(run, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the sheet opens
  }, [])

  const current = phase.name === 'running' ? stepList.findIndex((x) => x.step === phase.step) : -1

  return (
    <Sheet
      ref={dialog}
      label={title}
      locked={running} // Esc must not close a sheet that is writing to the phone
      onClose={() => {
        // Closed after a change (not after an undo): keep the way back one click away for a while.
        const p = phaseRef.current
        if (p.name === 'done' && !p.undone) void offerUndo(qc, udid, p.backup, 'Applied.')
        onClose()
      }}
    >
      {/* Always there, so a screen reader hears each step as it starts. */}
      <p className={s.announce} role="status">
        {phase.name === 'running' ? stepList[current]?.label : ''}
      </p>
      {phase.name === 'confirm' && (
        <>
          <div className={s.head}>
            <h2>{title}</h2>
          </div>
          <div className={s.body}>
            <ul className={s.lines}>
              {lines.map((line) => {
                if (typeof line === 'string')
                  return (
                    <li key={line} className={s.note}>
                      {line}
                    </li>
                  )
                const Icon = LINE_ICONS[line.icon]
                return (
                  <li key={line.text}>
                    <Icon />
                    {line.text}
                  </li>
                )
              })}
            </ul>
            <p className="assure">
              <ShieldIcon />
              <span>
                Your current layout will be backed up first. You can restore it anytime from
                History.
              </span>
            </p>
          </div>
          <div className={s.footer}>
            <button className="btn" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button className="btn btn-primary" onClick={() => void go(run, false)}>
              {confirmLabel}
            </button>
          </div>
        </>
      )}

      {phase.name === 'running' && (
        <>
          <div className={s.head}>
            <h2 ref={focusHeading} tabIndex={-1}>
              {phase.undo ? 'Restoring your backup…' : 'Applying…'}
            </h2>
            <span className="meta">Keep your {kind} connected and unlocked.</span>
          </div>
          <div className={s.body}>
            <progress
              className={s.bar}
              max={stepList.length}
              value={current + 1}
              aria-label="Progress"
            />
            <ol className={s.steps}>
              {stepList.map(({ step, label }, i) => (
                <li
                  key={step}
                  className={i === current ? s.now : i < current ? s.past : undefined}
                  aria-current={i === current ? 'step' : undefined}
                >
                  <span className={s.mark} aria-hidden="true">
                    {i < current ? (
                      <span className={s.ok}>
                        <CheckIcon size={11} />
                      </span>
                    ) : i === current ? (
                      <span className="spin" />
                    ) : (
                      <span className={s.todo} />
                    )}
                  </span>
                  {label}
                </li>
              ))}
            </ol>
          </div>
          <div className={s.footer}>
            <span className="meta">This can’t be cancelled.</span>
          </div>
        </>
      )}

      {phase.name === 'done' && (
        <>
          <div className={s.done}>
            <span className={s.check} aria-hidden="true">
              <CheckIcon size={28} />
            </span>
            <h2 ref={focusHeading} tabIndex={-1}>
              {phase.undone ? `Restored. Your ${kind} is back as it was.` : doneMessage}
            </h2>
          </div>
          <div className={`${s.footer} ${s.center}`}>
            {!phase.undone && (
              <button className="btn" onClick={() => void undoWith(phase.backup)}>
                Undo (Restore Backup)
              </button>
            )}
            <button className="btn btn-primary" onClick={() => dialog.current?.close()}>
              Close
            </button>
          </div>
        </>
      )}

      {phase.name === 'error' && (
        <>
          <div className={s.problem}>
            <span
              className={s.problemIcon}
              style={phase.result.code === 'layout-changed' ? undefined : { color: 'var(--error)' }}
            >
              {phase.result.code === 'layout-changed' ? (
                <WarnIcon size={32} />
              ) : (
                <ErrorIcon size={32} />
              )}
            </span>
            <div className={s.problemText}>
              <h2 ref={focusHeading} tabIndex={-1}>
                {appError(phase.result.code).title}
              </h2>
              <p role="alert">{phase.result.message}</p>
            </div>
          </div>
          <div className={s.footer}>
            {!connected && (phase.retry || phase.result.backup) && (
              <span className="meta">Reconnect and unlock your {kind} to restore.</span>
            )}
            <button className="btn" onClick={() => dialog.current?.close()}>
              Close
            </button>
            {phase.result.code === 'layout-changed' && onRefresh && (
              <button
                className="btn btn-primary"
                onClick={() => {
                  onRefresh()
                  dialog.current?.close()
                }}
              >
                Refresh Preview
              </button>
            )}
            {phase.retry && (
              <button
                className="btn btn-primary"
                disabled={!connected}
                onClick={() => void go(phase.retry!, true)}
              >
                Try Again
              </button>
            )}
            {/* After a failed undo, this backup is the state being undone: only Try Again is offered. */}
            {!phase.retry && phase.result.backup && (
              <button
                className="btn btn-primary"
                disabled={!connected}
                onClick={() => void undoWith(phase.result.backup!)}
              >
                Restore Backup
              </button>
            )}
          </div>
        </>
      )}
    </Sheet>
  )
}
