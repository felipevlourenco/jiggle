import { useId, useMemo, useState, type ReactNode } from 'react'
import { copyLayout } from '@shared/layout/reflow'
import { serialize } from '@shared/layout/serialize'
import { layoutSignature } from '@shared/layout/signature'
import { describeIssue, validateLayout } from '@shared/layout/validate'
import type { Device } from '@shared/types'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Sheet } from '../components/ui/Sheet'
import { CheckIcon, MoveIcon, PhoneIcon } from '../components/icons'
import { useDevices, useLayout } from '../state/queries'
import type { ApplyRequest } from './ApplyFlow'
import './applyFlow.css'
import './flows.css'

export interface CopyTarget {
  udid: string
  name: string
  model: string
  detail: string // "iPad Air · iPadOS 18.1 · USB"
}

export type CopyState =
  | { name: 'loading' }
  | { name: 'error' }
  | { name: 'no-shared' }
  // `total`: the apps here; `shared` of them are on the target too. `added`: apps only the target has.
  | { name: 'ready'; shared: number; total: number; added: number; issues: string[] }

export interface CopyLayoutViewProps {
  sourceName: string
  targets: CopyTarget[]
  picked?: string
  waiting?: string // a second device that is plugged in but can't be written to yet
  state: CopyState
  inline?: boolean // for /dev
  onPick: (udid: string) => void
  onCopy: () => void
  onClose: () => void
}

const apps = (n: number): string => `${n} ${n === 1 ? 'app' : 'apps'}`

// Copy Layout (board G9): arrange another device like this one.
export function CopyLayoutView(p: CopyLayoutViewProps) {
  const group = useId()
  const target = p.targets.find((t) => t.udid === p.picked) ?? p.targets[0]
  const { state } = p
  const canCopy = !!target && state.name === 'ready' && state.issues.length === 0

  let status: ReactNode
  if (state.name === 'loading')
    status = (
      <>
        <p className="sf-busy" role="status">
          Matching apps…
        </p>
        <ProgressBar label="Matching apps" />
      </>
    )
  else if (state.name === 'error')
    status = (
      <Banner tone="error">
        Couldn’t read the layout. Make sure both devices are connected and unlocked.
      </Banner>
    )
  else if (state.name === 'no-shared')
    status = (
      <Banner tone="error">
        These devices share no apps, so there is nothing to copy. Install the same apps on the{' '}
        {target?.model} first.
      </Banner>
    )
  else
    status = (
      <>
        <Banner tone="info">
          <b>
            {state.shared} of {apps(state.total)}
          </b>{' '}
          {state.shared === 1 ? 'is' : 'are'} installed on the {target?.model}.
          {state.total > state.shared &&
            ` The other ${state.total - state.shared} ${state.total - state.shared === 1 ? 'is' : 'are'} skipped.`}
          {state.added > 0 &&
            ` ${apps(state.added)} only on the ${target?.model} ${state.added === 1 ? 'goes' : 'go'} at the end.`}{' '}
          Widgets aren’t copied.
        </Banner>
        {state.issues.length > 0 && (
          <Banner tone="error">This layout can’t be applied: {state.issues.join('; ')}.</Banner>
        )}
      </>
    )

  return (
    <Sheet
      title="Copy Layout"
      subtitle={`Arrange another device like ${p.sourceName}.`}
      icon={
        <span className="af-tile">
          <MoveIcon size={22} />
        </span>
      }
      width={540}
      inline={p.inline}
      onClose={p.onClose}
      actions={
        <>
          <Button onClick={p.onClose}>Cancel</Button>
          <Button variant="primary" disabled={!canCopy} onClick={p.onCopy}>
            Copy Layout
          </Button>
        </>
      }
    >
      {target ? (
        <>
          <fieldset className="sf-devices">
            <legend className="sf-label">Copy to</legend>
            {p.targets.map((t) => (
              <label key={t.udid} className="sf-device">
                <input
                  type="radio"
                  name={group}
                  checked={t.udid === target.udid}
                  onChange={() => p.onPick(t.udid)}
                />
                <span className="sf-tile">
                  <PhoneIcon size={18} />
                </span>
                <span className="sf-device-text">
                  <b>{t.name}</b>
                  <span className="sf-note">{t.detail}</span>
                </span>
                {t.udid === target.udid && <CheckIcon />}
              </label>
            ))}
          </fieldset>
          {status}
        </>
      ) : (
        <div className="sf-empty">
          <span className="af-tile">
            <PhoneIcon size={22} />
          </span>
          <h3>{p.waiting ? `${p.waiting} isn’t ready` : 'Connect a second device'}</h3>
          <p>
            {p.waiting
              ? 'Unlock it and trust this computer. A device on an unsupported iOS can only be read.'
              : 'Plug in an iPhone or iPad. It will show up here so you can copy this layout to it.'}
          </p>
        </div>
      )}
    </Sheet>
  )
}

// The sheet on real devices. Copying hands over to the Apply flow, which backs up the target first.
export function CopyLayoutFlow({
  device,
  onApply,
  onClose
}: {
  device: Device
  onApply: (request: ApplyRequest) => void
  onClose: () => void
}) {
  const others = (useDevices().data ?? []).filter((d) => d.udid !== device.udid)
  const ready = others.filter((d) => d.state === 'ready')
  const [picked, setPicked] = useState<string>()
  const target = ready.find((d) => d.udid === picked) ?? ready[0]
  const source = useLayout(device.udid)
  const theirs = useLayout(target?.udid)
  const from = source.data?.layout
  const to = theirs.data?.layout

  // Widget pages on the target stay as they are.
  const copy = useMemo(() => {
    if (!from || !to) return undefined
    const result = copyLayout(from, to, { widgetMode: 'keep-pages' })
    return { ...result, issues: validateLayout(to, result.layout).map(describeIssue) }
  }, [from, to])

  const state: CopyState =
    source.isError || theirs.isError
      ? { name: 'error' }
      : !copy
        ? { name: 'loading' }
        : copy.shared === 0
          ? { name: 'no-shared' }
          : {
              name: 'ready',
              shared: copy.shared,
              total: copy.shared + copy.sourceOnly,
              added: copy.targetOnly,
              issues: copy.issues
            }

  const start = (): void => {
    if (!target || !to || !copy) return
    onClose()
    onApply({
      udid: target.udid,
      deviceName: target.name,
      kind: target.deviceClass,
      title: `Copy ${device.name}’s layout to ${target.name}?`,
      confirmLabel: 'Copy Layout',
      summary: `${apps(copy.shared)} on both take the order of ${device.name}.`,
      done: `${target.name} now follows ${device.name}.`,
      moves: [],
      changedNote: `Something moved on ${target.name} meanwhile. Refresh and try again.`,
      run: () =>
        window.jiggle.apply.run({
          udid: target.udid,
          reason: 'copying a layout',
          beforeSignature: layoutSignature(serialize(to)),
          after: copy.layout,
          removedFromHomeScreen: []
        })
    })
  }

  return (
    <CopyLayoutView
      sourceName={device.name}
      targets={ready.map((d) => ({
        udid: d.udid,
        name: d.name,
        model: d.modelName,
        detail: `${d.modelName} · ${d.deviceClass === 'iPad' ? 'iPadOS' : 'iOS'} ${d.osVersion} · ${d.connection === 'usb' ? 'USB' : 'Wi‑Fi'}`
      }))}
      picked={target?.udid}
      waiting={ready.length === 0 ? others[0]?.name : undefined}
      state={state}
      onPick={setPicked}
      onCopy={start}
      onClose={onClose}
    />
  )
}
