import { useEffect, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { OS, osText } from '@shared/platform'
import type { Device, Settings } from '@shared/types'
import { arrowKeys } from '../components/arrowKeys'
import { AppsIcon, GearIcon, ShieldOutline, WifiIcon } from '../components/icons'
import { LoadingState } from '../components/LoadingState'
import { StateMessage } from '../components/StateMessage'
import { Alert } from '../components/ui/Alert'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Switch } from '../components/ui/Switch'
import { TextField } from '../components/ui/TextField'
import s from './settings.module.css'

const BACKUP_CHOICES = [10, 25, 50, 100]
const REGION = /^[a-z]{2}$/
const THEMES: { value: Settings['theme']; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' }
]

type Tab = 'general' | 'categories' | 'connection' | 'privacy'
const TABS: { tab: Tab; label: string; icon: typeof GearIcon }[] = [
  { tab: 'general', label: 'General', icon: GearIcon },
  { tab: 'categories', label: 'Categories', icon: AppsIcon },
  { tab: 'connection', label: 'Connection', icon: WifiIcon },
  { tab: 'privacy', label: 'Privacy', icon: ShieldOutline }
]

type Save = (patch: Partial<Settings>) => void

// ⌘, or Ctrl+, : a separate window (board G11). Connection (Wi‑Fi through Finder's sync) is only on a Mac.
export function SettingsWindow() {
  const qc = useQueryClient()
  const { data, isError, refetch } = useQuery({
    queryKey: ['settings'],
    queryFn: () => window.jiggle.settings.get()
  })
  useEffect(
    () => window.jiggle.settings.onChanged((next) => qc.setQueryData(['settings'], next)),
    [qc]
  )
  const save = useMutation({
    mutationFn: (patch: Partial<Settings>) => window.jiggle.settings.set(patch),
    onSuccess: (next) => qc.setQueryData(['settings'], next)
  })
  const [tab, setTab] = useState<Tab>('general')
  const show = (next: Tab): void => {
    save.reset() // its error belongs to the tab it happened on
    setTab(next)
  }
  const props = data && { settings: data, save: (patch: Partial<Settings>) => save.mutate(patch) }
  return (
    <div className={s.root}>
      <header className={s.head}>
        <span className={s.title} aria-hidden="true">
          Settings
        </span>
        <div
          className={s.tabs}
          role="tablist"
          aria-label="Settings"
          onKeyDown={(e) => arrowKeys(e)}
        >
          {TABS.filter((t) => OS === 'mac' || t.tab !== 'connection').map(
            ({ tab: t, label, icon: Icon }) => (
              <button
                key={t}
                type="button"
                role="tab"
                id={`tab-${t}`}
                aria-controls="settings-panel"
                aria-selected={tab === t}
                tabIndex={tab === t ? 0 : -1}
                className={s.tab}
                onClick={() => show(t)}
              >
                <Icon size={20} />
                {label}
              </button>
            )
          )}
        </div>
      </header>
      <main id="settings-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className={s.panel}>
        {save.isError && (
          <div className={s.banner}>
            <Banner
              tone="error"
              action={
                <Button small onClick={() => save.mutate(save.variables)}>
                  Try Again
                </Button>
              }
            >
              Jiggle couldn’t save your settings. Check disk space and try again.
            </Banner>
          </div>
        )}
        {props ? (
          <>
            {tab === 'general' && <General {...props} />}
            {tab === 'categories' && <Categories {...props} />}
            {tab === 'connection' && <Connection {...props} />}
            {tab === 'privacy' && <Privacy {...props} />}
          </>
        ) : isError ? (
          <StateMessage
            error
            title="Couldn’t read your settings"
            actions={<Button onClick={() => void refetch()}>Try Again</Button>}
          >
            If trying again doesn’t help, quit Jiggle and open it again.
          </StateMessage>
        ) : (
          <LoadingState fill>Loading settings…</LoadingState>
        )}
      </main>
    </div>
  )
}

// One row of the card: its name on the left, what it offers on the right.
function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className={s.row} aria-label={name}>
      <h2 className={s.key}>{name}</h2>
      <div className={s.stack}>{children}</div>
    </section>
  )
}

function Toggle({
  label,
  checked,
  onChange
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className={s.line}>
      <Switch label={label} checked={checked} onChange={onChange} />
      <span aria-hidden="true" onClick={() => onChange(!checked)}>
        {label}
      </span>
    </div>
  )
}

function General({ settings, save }: { settings: Settings; save: Save }) {
  const choices = BACKUP_CHOICES.includes(settings.backupRetention)
    ? BACKUP_CHOICES
    : [...BACKUP_CHOICES, settings.backupRetention].sort((a, b) => a - b)
  return (
    <>
      <Row name="Backups">
        {/* Not a switch: a change to the phone is never written without a backup. */}
        <span>Jiggle backs up before every change.</span>
        <label className={s.line}>
          Keep
          <select
            className={s.select}
            aria-label="Automatic backups to keep"
            value={settings.backupRetention}
            onChange={(e) => save({ backupRetention: Number(e.target.value) })}
          >
            {choices.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          automatic backups for each device
        </label>
        <Toggle
          label="Back up when a device connects"
          checked={settings.backupOnConnect}
          onChange={(backupOnConnect) => save({ backupOnConnect })}
        />
        <p className={s.help}>Only if its layout changed since the last backup.</p>
      </Row>
      <Row name="Appearance">
        <SegmentedControl
          label="Appearance"
          options={THEMES}
          value={settings.theme}
          onChange={(theme) => save({ theme })}
        />
      </Row>
      <Row name="Preview">
        <Toggle
          label="Show the dock"
          checked={settings.showDock}
          onChange={(showDock) => save({ showDock })}
        />
        <Toggle
          label="Highlight moves"
          checked={settings.highlightMoves}
          onChange={(highlightMoves) => save({ highlightMoves })}
        />
      </Row>
      <Row name="Updates">
        <Toggle
          label="Check for updates at launch"
          checked={settings.updateCheckEnabled}
          onChange={(updateCheckEnabled) => save({ updateCheckEnabled })}
        />
        <p className={s.help}>Asks GitHub for a newer version. Nothing about you is sent.</p>
      </Row>
    </>
  )
}

function Region({ settings, save }: { settings: Settings; save: Save }) {
  const [region, setRegion] = useState(settings.storefront)
  const [rejected, setRejected] = useState(false) // what was left in the field is no region
  const valid = REGION.test(region.toLowerCase())
  return (
    <TextField
      label="App Store region"
      className={s.region}
      value={region}
      maxLength={2}
      help="Two letters, like nl or us."
      error={
        rejected
          ? `Enter two letters, like nl or us. Jiggle still uses “${settings.storefront}”.`
          : undefined
      }
      onChange={(e) => {
        setRegion(e.target.value)
        if (REGION.test(e.target.value.toLowerCase())) setRejected(false)
      }}
      // What was typed stays, with the rule beside it: putting the old value back would look like a bug.
      onBlur={() => (valid ? save({ storefront: region.toLowerCase() }) : setRejected(true))}
    />
  )
}

function Categories({ settings, save }: { settings: Settings; save: Save }) {
  return (
    <>
      <Row name="Categories">
        <Toggle
          label="Use App Store categories"
          checked={settings.categoryLookupEnabled}
          onChange={(categoryLookupEnabled) => save({ categoryLookupEnabled })}
        />
        <p className={s.help}>Jiggle looks apps up once and remembers them.</p>
        <Region settings={settings} save={save} />
      </Row>
      <Row name="Your changes">
        <Changes />
      </Row>
    </>
  )
}

// The categories and colors the person changed, each with a way back to Jiggle's own answer.
function Changes() {
  const qc = useQueryClient()
  const categoryList = useQuery({
    queryKey: ['overrides'],
    queryFn: () => window.jiggle.apps.overrides()
  })
  const colorList = useQuery({
    queryKey: ['color-overrides'],
    queryFn: () => window.jiggle.apps.colorOverrides()
  })
  const categories = categoryList.data
  const colors = colorList.data
  const [resetFailed, setResetFailed] = useState(false)
  const [asking, setAsking] = useState(false)
  useEffect(
    () =>
      window.jiggle.apps.onChanged(() => {
        void qc.invalidateQueries({ queryKey: ['overrides'] })
        void qc.invalidateQueries({ queryKey: ['color-overrides'] })
      }),
    [qc]
  )
  if (categoryList.isError || colorList.isError) {
    return (
      <p className={`${s.help} ${s.bad}`} role="alert">
        Couldn’t read your changes. Close this window and open it again.
      </p>
    )
  }
  if (!categories || !colors) return <LoadingState>Loading your changes…</LoadingState>
  const changes = [
    ...categories.map((o) => ({
      key: `category:${o.bundleId}`,
      name: o.name,
      to: o.category,
      label: `Reset ${o.name}`,
      reset: () => window.jiggle.apps.resetCategory(o.bundleId)
    })),
    ...colors.map((o) => ({
      key: `color:${o.bundleId}`,
      name: o.name,
      to: `${o.color} color`,
      label: `Reset color of ${o.name}`,
      reset: () => window.jiggle.apps.setColor(o.bundleId, o.name, null)
    }))
  ]
  if (changes.length === 0) {
    return (
      <div className={s.blank}>
        <span>No changes yet.</span>
        <span>Change an app’s category or color from the Apps list and it shows up here.</span>
      </div>
    )
  }
  const reset = async (some: typeof changes): Promise<void> => {
    setResetFailed(false)
    try {
      // One at a time: each rewrites the same file.
      for (const change of some) await change.reset()
    } catch {
      setResetFailed(true)
    }
  }
  return (
    <>
      {resetFailed && (
        <p className={`${s.help} ${s.bad}`} role="alert">
          Couldn’t reset that. Try again.
        </p>
      )}
      <ul className={s.well}>
        {changes.map((c) => (
          <li key={c.key}>
            <strong>{c.name}</strong>
            <span className={s.sub}>{c.to}</span>
            <Button small aria-label={c.label} onClick={() => void reset([c])}>
              Reset
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="destructive" small onClick={() => setAsking(true)}>
        Reset All Changes
      </Button>
      {asking && (
        <Alert
          tone="warning"
          title="Reset all your changes?"
          onClose={() => setAsking(false)}
          actions={
            <>
              <Button autoFocus onClick={() => setAsking(false)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  setAsking(false)
                  void reset(changes)
                }}
              >
                Reset All
              </Button>
            </>
          }
        >
          Jiggle goes back to its own category and color for {changes.length}{' '}
          {changes.length === 1 ? 'change' : 'changes'}. This can’t be undone.
        </Alert>
      )}
    </>
  )
}

// Wi‑Fi: Jiggle can find a phone through the Mac's own Wi‑Fi sync once Finder has been told to show it.
function Connection({ settings, save }: { settings: Settings; save: Save }) {
  const [looking, setLooking] = useState(false)
  // The engine takes a moment to look after the switch is turned on.
  useEffect(() => {
    if (!looking) return
    const timer = window.setTimeout(() => setLooking(false), 2500)
    return () => window.clearTimeout(timer)
  }, [looking])
  return (
    <>
      <Row name="Wi‑Fi">
        <Toggle
          label="Find devices on the same network"
          checked={settings.wifiEnabled}
          onChange={(wifiEnabled) => {
            setLooking(wifiEnabled)
            save({ wifiEnabled })
          }}
        />
        <p className={s.help}>
          Set each device up once with a cable: select it in Finder, turn on “Show this iPhone when
          on Wi‑Fi”, then click Apply.
        </p>
      </Row>
      {settings.wifiEnabled && (
        <Row name="Devices">
          <Devices looking={looking} onSearch={() => setLooking(true)} />
        </Row>
      )}
    </>
  )
}

const reach = (d: Device): string =>
  `${d.state.startsWith('trust-') ? 'Not trusted yet' : 'Paired'} · ${d.connection === 'wifi' ? 'Wi‑Fi' : 'USB'}`

function Devices({ looking, onSearch }: { looking: boolean; onSearch: () => void }) {
  const qc = useQueryClient()
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ['wifi-devices'],
    queryFn: () => window.jiggle.device.list()
  })
  useEffect(
    () =>
      window.jiggle.device.onChanged(
        () => void qc.invalidateQueries({ queryKey: ['wifi-devices'] })
      ),
    [qc]
  )
  const search = (): void => {
    onSearch()
    void refetch()
  }
  if (isError)
    return (
      <div className={s.blank} role="alert">
        <strong>Couldn’t look for devices</strong>
        <Button small onClick={search}>
          Search Again
        </Button>
      </div>
    )
  // Still looking while the only devices found are on a cable.
  if (!data || ((looking || isFetching) && !data.some((d) => d.connection === 'wifi')))
    return (
      <div className={s.line} role="status">
        <span className="spin" aria-hidden="true" /> Looking for devices…
      </div>
    )
  if (data.length === 0)
    return (
      <div className={s.blank} role="status">
        <strong>No devices found</strong>
        <span>
          Make sure the device is on the same Wi‑Fi and has been paired with a cable once.
        </span>
        <Button small onClick={search}>
          Search Again
        </Button>
      </div>
    )
  return (
    <ul className={s.well} aria-label="Devices found">
      {data.map((d) => (
        <li key={d.udid}>
          <span className={s.device}>
            <strong>{d.name}</strong>
            <span className={s.help}>{reach(d)}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

function Privacy({ settings, save }: { settings: Settings; save: Save }) {
  const clear = useMutation({ mutationFn: () => window.jiggle.settings.clearCache() })
  const [asking, setAsking] = useState(false)
  return (
    <>
      <Row name="Lookups">
        <Toggle
          label="Look up app categories online"
          checked={settings.categoryLookupEnabled}
          onChange={(categoryLookupEnabled) => save({ categoryLookupEnabled })}
        />
        <p className={s.help}>
          Only app bundle IDs are sent. No names, no photos, no layout. Everything else stays on
          this {osText().computer}.
        </p>
      </Row>
      <Row name="Diagnostics">
        <span>Jiggle sends no crash reports and no usage data.</span>
      </Row>
      <Row name="Stored data">
        <Button disabled={clear.isPending} onClick={() => setAsking(true)}>
          Clear Cached Data…
        </Button>
        <p className={clear.isError ? `${s.help} ${s.bad}` : s.help} role="status">
          {clear.isError
            ? 'Couldn’t clear the cache. Try again.'
            : clear.isSuccess
              ? 'Cleared.'
              : 'Removes cached categories and icons. Backups are kept.'}
        </p>
      </Row>
      {asking && (
        <Alert
          title="Clear cached data?"
          onClose={() => setAsking(false)}
          actions={
            <>
              <Button onClick={() => setAsking(false)}>Cancel</Button>
              <Button
                variant="primary"
                autoFocus
                onClick={() => {
                  setAsking(false)
                  clear.mutate()
                }}
              >
                Clear
              </Button>
            </>
          }
        >
          Categories and icons are fetched again when needed. Your backups, layouts and changes are
          kept.
        </Alert>
      )}
    </>
  )
}
