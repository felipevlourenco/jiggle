import type { ReactNode } from 'react'
import { connectMessage, connectSteps } from '@shared/errors'
import { OS, osText } from '@shared/platform'
import {
  CheckIcon,
  ErrorIcon,
  InfoIcon,
  LockIcon,
  PhoneIcon,
  ShieldIcon,
  WarnIcon
} from '../components/icons'
import { Button } from '../components/ui'
import type { ConnectScene, ConnectView } from './connectView'
import './connect.css'

type Tone = 'info' | 'warn' | 'err' | 'ok'
type Step = 'todo' | 'cur' | 'done' | 'bad'

interface Content {
  tone: Tone
  title: string
  body: string
  steps?: Step[]
  main: ReactNode // the big icon
  status: ReactNode // the small one in the badge's corner
}

const XMark = () => (
  <svg
    viewBox="0 0 16 16"
    width="12"
    height="12"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
  </svg>
)

// What each scene says. Wording from board G1, except where the app already has better: the "no device" text (it knows
// the OS) and the declined / error text (it says what happened).
function contentOf({ scene, device, noUsbService }: ConnectView, wifi: boolean): Content {
  const name = device?.name ?? 'your iPhone'
  const kind = device?.deviceClass ?? 'iPhone'
  const phone = <PhoneIcon size={44} />
  switch (scene) {
    case 'connecting':
      return {
        tone: 'info',
        title: `Connecting to ${name}…`,
        body: 'This takes a few seconds.',
        steps: ['done', 'done', 'done'],
        main: phone,
        status: <span className="cn-spin" aria-hidden="true" />
      }
    case 'locked':
      return {
        tone: 'warn',
        title: `Unlock ${name} to continue`,
        body: 'Jiggle carries on as soon as the screen is unlocked.',
        steps: ['done', 'cur', 'todo'],
        main: phone,
        status: <LockIcon size={18} />
      }
    case 'trust-pending':
      return {
        tone: 'info',
        title: `Tap Trust on your ${kind}`,
        body: `Then enter your passcode to let this ${osText(OS).computer} read the home screen.`,
        steps: ['done', 'done', 'cur'],
        main: phone,
        status: <ShieldIcon size={18} />
      }
    case 'trust-declined': {
      const m = connectMessage(device && { ...device, state: 'trust-declined' }, wifi, OS)
      return {
        tone: 'err',
        title: m.title,
        body: m.body,
        steps: ['done', 'done', 'bad'],
        main: phone,
        status: <ErrorIcon size={18} />
      }
    }
    case 'unsupported':
      return {
        tone: 'ok',
        title: `${name} is connected`,
        body: `${device?.modelName ?? kind} · iOS ${device?.osVersion} · Read‑only`,
        main: phone,
        status: <CheckIcon size={18} />
      }
    case 'error': {
      const m = connectMessage(device && { ...device, state: 'error' }, wifi, OS)
      return {
        tone: 'err',
        title: m.title,
        body: m.body,
        main: phone,
        status: <ErrorIcon size={18} />
      }
    }
    case 'engine-error':
      return {
        tone: 'err',
        title: 'Jiggle couldn’t start its device engine.',
        body: 'Restarting usually fixes this. If it keeps happening, the log helps us find out why.',
        main: <WarnIcon size={44} />,
        status: <ErrorIcon size={18} />
      }
    default: {
      // Nothing plugged in. Windows without Apple's driver gets its own text.
      const m = connectMessage(undefined, wifi, OS, noUsbService)
      return {
        tone: m.severity === 'warning' ? 'warn' : 'info',
        title: m.title,
        body: m.body,
        steps: m.steps && ['todo', 'todo', 'todo'],
        main: m.severity === 'warning' ? <WarnIcon size={44} /> : phone,
        status: <InfoIcon size={18} />
      }
    }
  }
}

const SR: Record<Step, string> = { todo: '', cur: 'Now: ', done: 'Done: ', bad: 'Failed: ' }

export interface ConnectScreenProps {
  view: ConnectView
  wifiEnabled?: boolean // Wi‑Fi devices are being looked for too
  checking?: boolean // a re-check is running
  onCheckAgain: () => void // "Check Again" and "Try Again"
  onContinueReadOnly: () => void
  // These two have nothing behind them yet in the app: a button shows only when its handler is given.
  onUseWifi?: () => void
  onRestartEngine?: () => void
  onShowLog?: () => void
}

// Connect (board G1): one centred block on the solid card. The scene decides every word; the buttons are the same few.
export function ConnectScreen({
  view,
  wifiEnabled = false,
  checking = false,
  onCheckAgain,
  onContinueReadOnly,
  onUseWifi,
  onRestartEngine,
  onShowLog
}: ConnectScreenProps) {
  const c = contentOf(view, wifiEnabled)
  const { scene } = view
  const retry: ConnectScene[] = ['none', 'trust-declined', 'error']
  const waiting: ConnectScene[] = ['connecting', 'locked', 'trust-pending']
  const steps = c.steps && connectSteps(view.device?.deviceClass)
  const wifi = onUseWifi && !wifiEnabled && (retry.includes(scene) || waiting.includes(scene))

  return (
    <div className="cn" data-scene={scene}>
      <div className={`cn-badge cn-${c.tone}`} aria-hidden="true">
        {c.main}
        <span className="cn-st">{c.status}</span>
      </div>
      <div aria-live="polite">
        <h2>{c.title}</h2>
        <p>{c.body}</p>
      </div>
      {steps && (
        <ol className="cn-steps" aria-label="Steps">
          {steps.map((label, i) => {
            const s = c.steps![i]!
            return (
              <li
                key={label}
                className={`cn-step cn-step--${s}`}
                aria-current={s === 'cur' ? 'step' : undefined}
              >
                <span className="cn-n" aria-hidden="true">
                  {s === 'done' ? <CheckIcon size={12} /> : s === 'bad' ? <XMark /> : i + 1}
                </span>
                <span className="cn-sr">{SR[s]}</span>
                {label}
              </li>
            )
          })}
        </ol>
      )}
      <div className="cn-acts">
        {retry.includes(scene) && (
          <Button variant="primary" disabled={checking} onClick={onCheckAgain}>
            {checking ? 'Checking…' : scene === 'none' ? 'Check Again' : 'Try Again'}
          </Button>
        )}
        {scene === 'unsupported' && (
          <Button variant="primary" onClick={onContinueReadOnly}>
            Continue in Read‑Only Mode
          </Button>
        )}
        {scene === 'engine-error' && onRestartEngine && (
          <Button variant="primary" onClick={onRestartEngine}>
            Restart Engine
          </Button>
        )}
        {scene === 'engine-error' && onShowLog && <Button onClick={onShowLog}>Show Log</Button>}
        {wifi && (
          <button type="button" className="cn-link" onClick={onUseWifi}>
            Use Wi‑Fi instead…
          </button>
        )}
      </div>
    </div>
  )
}
