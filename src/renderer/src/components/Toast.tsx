import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { osText } from '@shared/platform'
import { ApplySheet } from '../sheets/Apply'
import { draftActions, useDraft } from '../state/draft'
import { useLayout } from '../state/queries'
import { clearUndo, signatureOf, useUndoOffer, type UndoOffer } from '../state/undo'
import { CheckIcon, ErrorIcon } from './icons'
import s from './toast.module.css'

const SHOW_MS = 3500
const SHOW_WITH_ACTION_MS = 8000
const LOOK_AGAIN_MS = 2000 // when its time was up but it was in use

// A message leaves when its time is up, but not while it is pointed at or has the keyboard, or while
// nobody can see the window.
function useExpiry(
  message: unknown,
  ms: number,
  leave: () => void,
  region: RefObject<HTMLDivElement | null>
): void {
  useEffect(() => {
    if (!message) return
    let timer = 0
    const wait = (time: number): void => {
      timer = window.setTimeout(() => {
        const inUse = region.current?.matches(':hover, :has(:focus-visible)')
        if (inUse || document.hidden) wait(LOOK_AGAIN_MS)
        else leave()
      }, time)
    }
    wait(ms)
    return () => window.clearTimeout(timer)
  }, [message, ms, leave, region])
}

interface Shown {
  message: string
  reveal?: string // a file just exported: offer to show it in its folder
}

// Messages from main ("Backed up · 187 apps"), bottom right, gone after a few seconds. A failure stays
// until dismissed. Also the two ways back that are offered for a moment: a discarded edit and an apply.
export function Toast() {
  const [shown, setShown] = useState<Shown>()
  const [failure, setFailure] = useState<string>()
  const [undoing, setUndoing] = useState<UndoOffer>() // the Undo being written to the phone
  const undo = useUndoOffer()
  const phone = useLayout(undo?.udid).data
  const discarded = useDraft().discarded
  const discardedPhone = useLayout(discarded?.udid ?? undefined).data
  useEffect(() => window.jiggle.toast.onError(setFailure), [])
  useEffect(() => window.jiggle.toast.onShow((message) => setShown({ message })), [])
  useEffect(
    () =>
      window.jiggle.export.onSaved((path) =>
        setShown({ message: `Exported to ${path.split(/[\\/]/).pop()}`, reveal: path })
      ),
    []
  )
  const region = useRef<HTMLDivElement>(null)
  const hide = useCallback(() => setShown(undefined), [])
  useExpiry(shown, shown?.reveal ? SHOW_WITH_ACTION_MS : SHOW_MS, hide, region)
  // The offer goes when the time is up, or as soon as the phone no longer shows what Jiggle wrote.
  useExpiry(undo, SHOW_WITH_ACTION_MS, clearUndo, region)
  useEffect(() => {
    if (undo?.written && phone && signatureOf(phone.layout) !== undo.written) clearUndo()
  }, [undo, phone])
  // A discarded edit can come back for as long, and while the phone still has the layout it began from.
  useExpiry(discarded, SHOW_WITH_ACTION_MS, draftActions.forget, region)
  useEffect(() => {
    if (!discarded?.draft || !discardedPhone) return
    if (signatureOf(discardedPhone.layout) !== signatureOf(discarded.draft.base))
      draftActions.forget()
  }, [discarded, discardedPhone])
  // Undo writes to the phone: the Apply sheet shows its steps, and what went wrong if it fails.
  const undoNow = (): void => {
    if (!undo) return
    setUndoing(undo)
    clearUndo()
  }
  return (
    <>
      <div ref={region} className={s.region}>
        {failure && (
          <div className={`${s.toast} ${s.failed}`} role="alert">
            <ErrorIcon size={14} />
            {failure}
            <button className={s.action} onClick={() => setFailure(undefined)}>
              Dismiss
            </button>
          </div>
        )}
        <div role="status" aria-live="polite">
          {discarded ? (
            <div className={s.toast}>
              <CheckIcon size={14} />
              Edits discarded.
              <button className={s.action} onClick={draftActions.restore}>
                Undo
              </button>
            </div>
          ) : undo ? (
            <div className={s.toast}>
              <CheckIcon size={14} />
              {undo.message}
              <button className={s.action} onClick={undoNow}>
                Undo
              </button>
            </div>
          ) : (
            shown && (
              <div className={s.toast}>
                <CheckIcon size={14} />
                {shown.message}
                {shown.reveal && (
                  <button
                    className={s.action}
                    onClick={() => void window.jiggle.export.reveal(shown.reveal!)}
                  >
                    {osText().reveal}
                  </button>
                )}
              </div>
            )
          )}
        </div>
      </div>
      {/* Outside the region, which lets clicks through to the page. */}
      {undoing && (
        <ApplySheet
          undo
          title="Undo the last change"
          lines={[]}
          doneMessage=""
          udid={undoing.udid}
          run={() => window.jiggle.apply.restore(undoing.udid, undoing.backup.id)}
          onClose={() => setUndoing(undefined)}
        />
      )}
    </>
  )
}
