import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { applyCleanup, type CleanupIssue } from '@shared/layout/cleanup'
import { serialize } from '@shared/layout/serialize'
import { layoutSignature } from '@shared/layout/signature'
import type { Device } from '@shared/types'
import { Banner } from '../components/Banner'
import { CheckIcon } from '../components/icons'
import { LayoutThumb } from '../components/LayoutThumb'
import { ApplySheet, type ApplyLine } from '../sheets/Apply'
import { useCleanup } from '../state/queries'
import s from './cleanup.module.css'
import { LoadingState } from '../components/LoadingState'
import { StateMessage } from '../components/StateMessage'
import { BottomBar } from '../components/BottomBar'

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

const title = (i: CleanupIssue): string => {
  if (i.kind === 'empty-page') return `Page ${i.page + 1} is empty`
  if (i.kind === 'new-app') return `New app: ${i.app.name}`
  return `Folder “${i.name}” has only 1 app (${i.app.name})`
}
const fix = (i: CleanupIssue): string => {
  if (i.kind === 'empty-page') return 'Remove page'
  if (i.kind === 'new-app') return `Move into the folder “${i.folderName}”`
  return 'Move the app out and remove the folder'
}

const fixes = (n: number): string => `${n} fix${n === 1 ? '' : 'es'}`
// The thing on the page that an issue is about. An empty page has none.
const spot = (i: CleanupIssue): string | undefined => {
  if (i.kind === 'new-app') return i.app.id
  return i.kind === 'one-app-folder' ? i.folderId : undefined
}

// What the Apply sheet says will happen. `pagesGone` counts the pages the moves empty, too.
function summary(chosen: CleanupIssue[], pagesGone: number): ApplyLine[] {
  const count = (kind: CleanupIssue['kind']): number => chosen.filter((i) => i.kind === kind).length
  const filed = count('new-app')
  const unwrapped = count('one-app-folder')
  return [
    ...(filed
      ? [{ icon: 'folder' as const, text: `Move ${plural(filed, 'new app')} into folders` }]
      : []),
    ...(unwrapped
      ? [
          {
            icon: 'move' as const,
            text: `Move ${plural(unwrapped, 'app')} out of one-app folders`
          }
        ]
      : []),
    ...(pagesGone
      ? [{ icon: 'move' as const, text: `Remove ${plural(pagesGone, 'empty page')}` }]
      : [])
  ]
}

// S7: empty pages, one-app folders and new apps with a folder waiting, each with a checkbox. What is ticked
// is applied from the bar at the bottom, through the Apply sheet.
export function Cleanup({ device }: { device: Device }) {
  const { layout, issues, checking } = useCleanup(device.udid)
  const qc = useQueryClient()
  const before = layout.data?.layout
  // What was unticked, so an issue that shows up later starts ticked.
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const [applying, setApplying] = useState<{ chosen: CleanupIssue[]; beforeSig: string } | null>(
    null
  )
  const chosen = issues.filter((i) => !off.has(i.id))
  const readOnly = device.state === 'unsupported-os'

  let body: ReactNode
  if (layout.isError) {
    body = (
      <Banner severity="error" title="Couldn’t scan the layout.">
        <button className="btn" onClick={() => void layout.refetch()}>
          Try Again
        </button>
      </Banner>
    )
  } else if (!before || (checking && issues.length === 0)) {
    body = <LoadingState fill>Scanning your layout…</LoadingState>
  } else if (issues.length === 0) {
    body = (
      <StateMessage
        title="Your home screen is tidy."
        icon={
          <span className={s.check} aria-hidden="true">
            <CheckIcon size={28} />
          </span>
        }
      >
        No empty pages, no one-app folders and no new apps to file.
      </StateMessage>
    )
  } else {
    const all = chosen.length === issues.length
    body = (
      <>
        <div className={s.head}>
          <h2 className="headline">{plural(issues.length, 'thing')} to tidy up</h2>
          <label className={s.all}>
            <input
              type="checkbox"
              checked={all}
              ref={(box) => {
                if (box) box.indeterminate = !all && chosen.length > 0
              }}
              onChange={() => setOff(new Set(all ? issues.map((i) => i.id) : []))}
            />
            Select all
          </label>
        </div>
        <ul className={s.list}>
          {issues.map((i) => (
            <li key={i.id}>
              {/* The whole row ticks the box. */}
              <label className={`${s.card} card`}>
                <input
                  type="checkbox"
                  aria-label={title(i)}
                  checked={!off.has(i.id)}
                  onChange={(e) => {
                    const next = new Set(off)
                    if (e.target.checked) next.delete(i.id)
                    else next.add(i.id)
                    setOff(next)
                  }}
                />
                <LayoutThumb
                  udid={device.udid}
                  items={before.pages[i.page] ?? []}
                  grid={before.grid}
                  kind={device.deviceClass}
                  scale={0.55}
                  spot={spot(i)}
                />
                <span className={s.text}>
                  <strong>{title(i)}</strong>
                  <span className="meta">{fix(i)}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </>
    )
  }

  const why = readOnly
    ? 'Changes are turned off for this iOS version.'
    : chosen.length === 0
      ? 'Tick at least one to apply.'
      : undefined
  return (
    <div className={s.root}>
      <div className={s.scroll}>{body}</div>
      {before && !layout.isError && issues.length > 0 && (
        <BottomBar
          flush
          changes={chosen.length > 0 && !readOnly}
          summary={
            <b>
              {chosen.length} of {fixes(issues.length)} selected
            </b>
          }
          reason={why && <span id="why-apply">{why}</span>}
        >
          <button
            className="btn btn-primary btn-lg"
            disabled={!!why}
            aria-describedby={why ? 'why-apply' : undefined}
            onClick={() => setApplying({ chosen, beforeSig: layoutSignature(serialize(before)) })}
          >
            Apply to {device.deviceClass}
          </button>
        </BottomBar>
      )}
      {applying && before && (
        <ApplySheet
          title={`Apply ${fixes(applying.chosen.length)} to ${device.name}?`}
          lines={summary(
            applying.chosen,
            before.pages.length - applyCleanup(before, applying.chosen).pages.length
          )}
          doneMessage={`Done! ${device.name} is tidy.`}
          udid={device.udid}
          run={() =>
            window.jiggle.apply.run({
              udid: device.udid,
              reason: 'cleaning up',
              beforeSignature: applying.beforeSig,
              after: applyCleanup(before, applying.chosen),
              removedFromHomeScreen: []
            })
          }
          onRefresh={() => void qc.invalidateQueries({ queryKey: ['layout'] })}
          onClose={() => setApplying(null)}
        />
      )}
    </div>
  )
}
