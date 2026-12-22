import { appError } from '@shared/errors'
import type {
  AppItem,
  ApplyResult,
  ApplyStep,
  Device,
  FolderItem,
  SnapshotSummary
} from '@shared/types'
import { AppIcon } from '../components/IconTile'
import { CheckIcon, FolderIcon, MoveIcon } from '../components/icons'
import { Alert, Banner, Button, ProgressBar, Sheet } from '../components/ui'
import { useApplyRun, type ApplyPhase } from './useApplyRun'
import './applyFlow.css'

export interface ApplyMove {
  item: AppItem | FolderItem
  where: string // "Page 1 · Slot 7"
}

// What one Apply is about. Kept by whoever hosts the flow, so it outlives the screen that asked.
export interface ApplyRequest {
  udid: string
  deviceName: string
  kind: Device['deviceClass']
  summary: string // "84 of 113 apps will move · 1 page added"
  done: string // "84 apps moved and 1 page was added."
  moves: ApplyMove[]
  run: () => Promise<ApplyResult>
  title?: string // the question, when it isn't "Apply this layout to …?"
  confirmLabel?: string
  changedNote?: string // what to say when the phone changed meanwhile, if not the preview's words
  onRefresh?: () => void // what else Refresh drops, before the phone is read again
}

export interface ApplyFlowViewProps extends Omit<ApplyRequest, 'run' | 'onRefresh'> {
  phase: ApplyPhase
  connected: boolean
  cancelling?: boolean
  inline?: boolean // for /dev
  onClose: () => void
  onApply: () => void
  onCancel: () => void
  onUndo: (backup: SnapshotSummary) => void
  onRetry: (work: () => Promise<ApplyResult>) => void
  onRefresh: () => void
}

const STEPS: ApplyStep[] = ['checking', 'backing-up', 'writing', 'verifying']

// The Apply flow over Organize (board G5): confirm, progress, then success or what went wrong.
export function ApplyFlowView(p: ApplyFlowViewProps) {
  const { phase, kind, deviceName, inline } = p

  if (phase.name === 'confirm')
    return (
      <Sheet
        inline={inline}
        onClose={p.onClose}
        title={p.title ?? `Apply this layout to ${deviceName}?`}
        subtitle={p.summary}
        icon={
          <span className="af-tile">
            <MoveIcon size={22} />
          </span>
        }
        actions={
          <>
            <Button onClick={p.onClose}>Cancel</Button>
            <Button variant="primary" onClick={p.onApply}>
              {p.confirmLabel ?? `Apply to ${kind}`}
            </Button>
          </>
        }
      >
        {p.moves.length > 0 && (
          // Focusable, so the keyboard can scroll a long list.
          <ul className="af-moves" aria-label="What moves" tabIndex={0}>
            {p.moves.map(({ item, where }) => (
              <li key={item.id}>
                <span className="af-icon">
                  {item.kind === 'app' ? (
                    <AppIcon udid={p.udid} app={item} />
                  ) : (
                    <FolderIcon size={18} />
                  )}
                </span>
                <span className="af-name">{item.name}</span>
                <span className="af-where">{where}</span>
              </li>
            ))}
          </ul>
        )}
        <Banner tone="info">
          Jiggle backs up your current layout first, so you can undo this.
        </Banner>
      </Sheet>
    )

  if (phase.name === 'running') {
    const labels: Record<ApplyStep, string> = {
      checking: 'Checking the device',
      'backing-up': 'Backing up the current layout',
      writing: 'Writing the new layout',
      verifying: 'Verifying the result'
    }
    const current = STEPS.indexOf(phase.step)
    const canCancel = current < STEPS.indexOf('writing')
    return (
      <Sheet
        inline={inline}
        locked // Esc must not close a sheet that is writing to the phone
        focusTitle
        title={phase.undo ? 'Restoring your backup…' : 'Applying your layout…'}
        subtitle={`Keep the cable connected and your ${kind} unlocked.`}
        icon={
          <span className="af-tile">
            <span className="spin" />
          </span>
        }
        actions={
          <>
            <Button disabled={!canCancel || p.cancelling} onClick={p.onCancel}>
              {p.cancelling && canCancel ? 'Cancelling…' : 'Cancel'}
            </Button>
            <span className="af-note">
              {canCancel ? '' : 'Cancel isn’t available while writing.'}
            </span>
          </>
        }
      >
        {/* Always there, so a screen reader hears each step as it starts. */}
        <p className="af-announce" role="status">
          {labels[phase.step]}
        </p>
        <ProgressBar label="Progress" value={(current + 0.5) / STEPS.length} />
        <ol className="af-steps">
          {STEPS.map((step, i) => (
            <li
              key={step}
              data-state={i < current ? 'done' : i === current ? 'now' : 'next'}
              aria-current={i === current ? 'step' : undefined}
            >
              <span className="af-mark" aria-hidden="true">
                {i < current ? (
                  <CheckIcon size={11} />
                ) : i === current ? (
                  <span className="spin" />
                ) : (
                  i + 1
                )}
              </span>
              {labels[step]}
            </li>
          ))}
        </ol>
      </Sheet>
    )
  }

  if (phase.name === 'done')
    return (
      <Sheet
        inline={inline}
        onClose={p.onClose}
        focusTitle
        center
        width={500}
        title={
          phase.undone
            ? `Restored. Your ${kind} is back as it was.`
            : `Your layout is on ${deviceName}`
        }
        subtitle={
          phase.undone ? undefined : `${p.done} The old layout is saved in History & Layouts.`
        }
        icon={
          <span className="af-ok">
            <CheckIcon size={28} />
          </span>
        }
        actions={
          <>
            {!phase.undone && (
              <Button onClick={() => p.onUndo(phase.backup)}>Undo (Restore Backup)</Button>
            )}
            <Button variant="primary" onClick={p.onClose}>
              Close
            </Button>
          </>
        }
      />
    )

  const { result, retry } = phase
  if (result.code === 'layout-changed')
    return (
      <Alert
        inline={inline}
        tone="warning"
        onClose={p.onClose}
        title={`The layout on your ${kind} changed`}
        actions={
          <>
            <Button onClick={p.onClose}>Cancel</Button>
            <Button variant="primary" onClick={p.onRefresh}>
              {p.changedNote ? 'Refresh' : 'Refresh Preview'}
            </Button>
          </>
        }
      >
        {p.changedNote ??
          `Something moved on ${deviceName} while you were previewing. Refresh the preview so Jiggle doesn’t overwrite those changes.`}
      </Alert>
    )

  const unplugged = result.code === 'interrupted'
  // After a failed undo, its backup is the state being undone: only Try Again is offered.
  const backup = retry ? undefined : result.backup
  return (
    <Alert
      inline={inline}
      tone="error"
      onClose={p.onClose}
      title={unplugged ? `${deviceName} was disconnected` : appError(result.code, { kind }).title}
      actions={
        <>
          <Button onClick={p.onClose}>Close</Button>
          {retry && (
            <Button variant="primary" disabled={!p.connected} onClick={() => p.onRetry(retry)}>
              Try Again
            </Button>
          )}
          {backup && (
            <Button variant="destructive" disabled={!p.connected} onClick={() => p.onUndo(backup)}>
              Restore Backup
            </Button>
          )}
        </>
      }
    >
      {unplugged
        ? `Jiggle stopped while writing. Your ${kind} may show a half-finished layout. Reconnect it and restore the backup made a moment ago.`
        : result.message}
      {!unplugged && !p.connected && (retry || backup) && ` Reconnect and unlock your ${kind}.`}
    </Alert>
  )
}

export function ApplyFlow({
  request,
  onClose,
  onRefresh
}: {
  request: ApplyRequest
  onClose: () => void
  onRefresh: () => void
}) {
  const { run, onRefresh: discard, ...about } = request
  const flow = useApplyRun({ udid: request.udid, run, onCancelled: onClose })
  const close = (): void => {
    flow.closed()
    onClose()
  }
  return (
    <ApplyFlowView
      {...about}
      phase={flow.phase}
      connected={flow.connected}
      cancelling={flow.cancelling}
      onClose={close}
      onApply={flow.apply}
      onCancel={flow.cancel}
      onUndo={flow.undoWith}
      onRetry={flow.retry}
      onRefresh={() => {
        discard?.()
        onRefresh()
        close()
      }}
    />
  )
}
