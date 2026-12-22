import { useState, type ReactNode } from 'react'
import type { CleanupIssue } from '@shared/layout/cleanup'
import type { Device } from '@shared/types'
import { ToolbarActions } from '../components/ToolbarSlot'
import { CheckIcon, WarnIcon } from '../components/icons'
import { Banner, Button, Checkbox, EmptyState, ProgressBar } from '../components/ui'
import '../components/list.css'
import { describeFix } from './describe'

export interface CleanupScreenProps {
  device: Pick<Device, 'name' | 'deviceClass'>
  status: 'scanning' | 'error' | 'ready'
  issues: CleanupIssue[]
  readOnly?: string // why nothing can be written to the phone
  onScan: () => void
  onFix: (chosen: CleanupIssue[]) => void
}

// Cleanup (board G7): what could be tidied, each with a checkbox, and one button that fixes what is ticked.
export function CleanupScreen(p: CleanupScreenProps) {
  // What was unticked, so a finding that shows up later starts ticked.
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const chosen = p.issues.filter((i) => !off.has(i.id))
  const why = p.readOnly ?? (chosen.length === 0 ? 'Tick at least one.' : undefined)

  let body: ReactNode
  if (p.status === 'scanning') {
    body = (
      <EmptyState icon={<CheckIcon size={40} />} title="Scanning your layout…">
        Looking for empty pages, one-app folders and new apps.
        <span className="ls-scan" style={{ display: 'block', marginInline: 'auto' }}>
          <ProgressBar label="Scanning" />
        </span>
      </EmptyState>
    )
  } else if (p.status === 'error') {
    body = (
      <EmptyState
        tone="error"
        icon={<WarnIcon size={40} />}
        title="Couldn’t scan the layout"
        actions={
          <Button variant="primary" onClick={p.onScan}>
            Try Again
          </Button>
        }
      >
        Make sure your {p.device.deviceClass} is unlocked and connected, then try again.
      </EmptyState>
    )
  } else if (p.issues.length === 0) {
    body = (
      <EmptyState
        tone="ok"
        icon={<CheckIcon size={40} />}
        title="Your home screen is tidy"
        actions={<Button onClick={p.onScan}>Scan Again</Button>}
      >
        No empty pages, one-app folders or new apps to file. Check again after you install more
        apps.
      </EmptyState>
    )
  } else {
    const all = chosen.length === p.issues.length
    body = (
      <>
        <div className="ls-scroll">
          {p.readOnly && (
            <div className="ls-banner">
              <Banner tone="warning">
                <span id="why-readonly">{p.readOnly}</span>
              </Banner>
            </div>
          )}
          <div className="ls-head">
            <h2>
              {p.issues.length} {p.issues.length === 1 ? 'thing' : 'things'} to tidy up
            </h2>
            <p>Choose what to fix. Jiggle backs up your layout first.</p>
          </div>
          <ul aria-label="Findings">
            {p.issues.map((i) => {
              const [title, fix] = describeFix(i)
              return (
                <li className="ls-li" key={i.id}>
                  {/* The whole row ticks the box. */}
                  <span className="ls-check">
                    <Checkbox
                      checked={!off.has(i.id)}
                      onChange={(e) => {
                        const next = new Set(off)
                        if (e.target.checked) next.delete(i.id)
                        else next.add(i.id)
                        setOff(next)
                      }}
                    >
                      <span className="ls-text">
                        <span className="ls-t1">{title}</span>
                        <span className="ls-t2">{fix}</span>
                      </span>
                    </Checkbox>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
        <div className="ls-bar" data-bottom-bar>
          <b role="status">
            {chosen.length} of {p.issues.length} selected
          </b>
          <Button small onClick={() => setOff(new Set(all ? p.issues.map((i) => i.id) : []))}>
            {all ? 'Select None' : 'Select All'}
          </Button>
          <span className="ls-grow" id="why-fix">
            {why === p.readOnly ? '' : why}
          </span>
          <Button
            variant="primary"
            disabled={!!why}
            aria-describedby={p.readOnly ? 'why-readonly' : why ? 'why-fix' : undefined}
            onClick={() => p.onFix(chosen)}
          >
            Fix Selected
          </Button>
        </div>
      </>
    )
  }

  return (
    <div className="ls">
      <ToolbarActions>
        <span className="gs-sub">{p.device.name}</span>
      </ToolbarActions>
      {body}
    </div>
  )
}
