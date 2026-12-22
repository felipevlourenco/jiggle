import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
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
const LEAVE_MS = 150 // as long as a leaving toast takes in toast.module.css

interface Message {
  text: string
  action?: { label: string; run: () => void }
}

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
  action?: Message['action']
}

// A screen's own words for what just happened, with its own way on. It takes the place of main's message.
export const announce = (shown: Shown): void =>
  void window.dispatchEvent(new CustomEvent('jiggle:toast', { detail: shown }))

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
  useEffect(() => {
    const show = (e: Event): void => setShown((e as CustomEvent<Shown>).detail)
    window.addEventListener('jiggle:toast', show)
    return () => window.removeEventListener('jiggle:toast', show)
  }, [])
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
  useExpiry(shown, shown?.reveal || shown?.action ? SHOW_WITH_ACTION_MS : SHOW_MS, hide, region)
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
  // One message at a time: a discarded edit first, then the offer to undo an apply, then the rest.
  // Undo writes to the phone: the Apply sheet shows its steps, and what went wrong if it fails.
  const message = useMemo<Message | undefined>(() => {
    if (discarded)
      return { text: 'Edits discarded.', action: { label: 'Undo', run: draftActions.restore } }
    if (undo) {
      const run = (): void => {
        setUndoing(undo)
        clearUndo()
      }
      return { text: undo.message, action: { label: 'Undo', run } }
    }
    if (!shown) return undefined
    const { message: text, reveal, action } = shown
    if (!reveal) return { text, action }
    const run = (): void => void window.jiggle.export.reveal(reveal)
    return { text, action: { label: osText().reveal, run } }
  }, [discarded, undo, shown])
  // The last message stays while it leaves.
  const [last, setLast] = useState(message)
  if (message && message !== last) setLast(message)
  useEffect(() => {
    if (message || !last) return
    const timer = window.setTimeout(() => setLast(undefined), LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [message, last])
  const toast = message ?? last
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
          {toast && (
            <div
              className={s.toast}
              data-leaving={!message || undefined}
              inert={!message}
              aria-hidden={!message || undefined}
            >
              <CheckIcon size={14} />
              {toast.text}
              {toast.action && (
                <button className={s.action} onClick={toast.action.run}>
                  {toast.action.label}
                </button>
              )}
            </div>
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
