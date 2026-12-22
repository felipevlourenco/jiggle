import { useState, type ReactNode } from 'react'
import { CheckIcon, ErrorIcon, PhoneIcon, UndoIcon, WarnIcon } from '../components/icons'
import {
  Alert,
  Banner,
  Button,
  Checkbox,
  Chip,
  ChipMenu,
  EmptyState,
  Option,
  OptionList,
  PageRail,
  PhonePreview,
  Popover,
  PopoverHeading,
  PopoverSeparator,
  ProgressBar,
  SegmentedControl,
  Sheet,
  Skeleton,
  Switch,
  TextField,
  Toast,
  ToastButton,
  type PhoneDockItem,
  type PhoneItem,
  type RailPage
} from '../components/ui'
import { CONNECT_MOCKS } from './connectMocks'
import {
  HOME_SCENES,
  MOCK_UDID,
  SELECTED_IN_DEFAULT,
  useMockHome,
  type HomeScene
} from './homeMocks'
import { HomeScreen } from '../home/HomeScreen'
import { AppsScreen } from '../apps/AppsScreen'
import { CleanupScreen } from '../cleanup/CleanupScreen'
import { HistoryScreen } from '../history/HistoryScreen'
import { organizePreview } from '../organize/preview'
import { OrganizeScreen } from '../organize/OrganizeScreen'
import { ApplyFlowView } from '../sheets/ApplyFlow'
import { NO_PINS } from '@shared/layout/pins'
import {
  APPLY_PHASES,
  APPLY_SCENES,
  choiceFor,
  ORGANIZE_APPS,
  ORGANIZE_LAYOUT,
  ORGANIZE_SCENES,
  type ApplyScene,
  type OrganizeScene
} from './organizeMocks'
import { CLEANUP_ISSUES, CLEANUP_SCENES, type CleanupScene } from './cleanupMocks'
import { DAMAGED_ENTRIES, HISTORY_ENTRIES, HISTORY_SCENES, type HistoryScene } from './historyMocks'
import type { AppRow } from '../apps/appsView'
import {
  APPS_SCENES,
  MOCK_APPS,
  PICKED_IN_SELECTED,
  mockUninstall,
  type AppsScene
} from './appsMocks'
import { ShellView } from '../shell/GlassShell'
import { MockSheet, SHEET_SCENES, type SheetScene } from './sheetMocks'
import './dev.css'

// /dev: every shared component in every state, light and dark side by side. Sample data only; nothing here talks to
// the app. Open it with `JIGGLE_ROUTE=/dev pnpm dev`, or #/dev on the dev server's address.

const APPS: [string, string, string][] = [
  ['Mail', 'M', '#3b82f6'],
  ['Maps', 'P', '#2fa56b'],
  ['Notes', 'N', '#e0a500'],
  ['Photos', 'F', '#d6457a'],
  ['Music', 'S', '#e5484d'],
  ['Clock', 'C', '#222226'],
  ['Books', 'B', '#e87a2d'],
  ['Files', 'L', '#4c8bf5'],
  ['Weather', 'W', '#2b8fb8'],
  ['Wallet', 'V', '#2a2a2e'],
  ['Camera', 'K', '#8b8b94']
]
const app = (i: number, extra: Partial<Extract<PhoneItem, { kind: 'app' }>> = {}): PhoneItem => ({
  kind: 'app',
  name: APPS[i]![0],
  glyph: APPS[i]![1],
  bg: APPS[i]![2],
  ...extra
})
const ITEMS: PhoneItem[] = [
  { kind: 'widget', title: 'Weather', value: '7°', detail: 'Cloudy · H:9° L:4°' },
  app(0),
  app(1, { changed: true }),
  app(2, { selected: true }),
  app(3),
  { kind: 'folder', name: 'Media', minis: ['#e5484d', '#3b82f6', '#e0a500', '#2fa56b'] },
  app(6),
  app(7, { changed: true }),
  app(8)
]
const DOCK: PhoneDockItem[] = [
  { name: 'Phone', glyph: 'T', bg: '#2fa56b' },
  { name: 'Safari', glyph: 'S', bg: '#3b82f6' },
  { name: 'Messages', glyph: 'G', bg: '#2fa56b' },
  { name: 'Camera', glyph: 'K', bg: '#8b8b94' }
]
const squares = (n: number, wide = false): RailPage['squares'] => [
  ...(wide ? [{ color: '#3f86f2', wide: true }] : []),
  ...Array.from({ length: n }, (_, i) => ({ color: APPS[i % APPS.length]![2] }))
]
const PAGES: RailPage[] = [
  { id: 'p1', squares: squares(8, true) },
  { id: 'p2', squares: squares(12), changed: true },
  { id: 'p3', squares: squares(11) },
  { id: 'p4', squares: squares(5), changed: true }
]

const noop = () => {}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="dev-sec">
      <h3>{title}</h3>
      {children}
    </section>
  )
}
const Item = ({ cap, children }: { cap: string; children: ReactNode }) => (
  <div className="dev-item">
    {children}
    <span className="dev-cap">{cap}</span>
  </div>
)

function ConnectPreview({
  scene,
  accepted,
  onAccept
}: {
  scene: string
  accepted: boolean
  onAccept: () => void
}) {
  const view = CONNECT_MOCKS.find((m) => m.scene === scene)!.view
  const [checking, setChecking] = useState(false)
  return (
    <div className="dev-win">
      <ShellView
        lights
        view={view}
        readOnlyAccepted={accepted}
        checking={checking}
        onCheckAgain={() => {
          setChecking(true)
          setTimeout(() => setChecking(false), 1200)
        }}
        onContinueReadOnly={onAccept}
        onUseWifi={noop}
        onRestartEngine={noop}
        onShowLog={noop}
      />
    </div>
  )
}

function MockHome({ scene }: { scene: HomeScene }) {
  const source = useMockHome(scene)
  const device = CONNECT_MOCKS[2]!.view.device! // Sam's iPhone
  return (
    <HomeScreen
      device={{ ...device, udid: MOCK_UDID }}
      source={source}
      readOnly={scene === 'read-only' ? { version: '16.7' } : undefined}
      initialSelected={scene === 'default' ? SELECTED_IN_DEFAULT : undefined}
      initialPage={scene === 'default' ? 2 : 0}
      onExport={noop}
      onOpenOrganize={noop}
      onChangeCategory={noop}
      onPush={noop} // the Apply states have their own picker
    />
  )
}

function HomePreview({ scene }: { scene: HomeScene }) {
  return (
    <div className="dev-win dev-win--tall">
      <ShellView
        lights
        view={{ scene: 'connected', device: CONNECT_MOCKS[2]!.view.device }}
        readOnlyAccepted
        onCheckAgain={noop}
        onContinueReadOnly={noop}
        renderScreen={(page) =>
          page === 'home' ? <MockHome key={scene} scene={scene} /> : undefined
        }
      />
    </div>
  )
}

function MockApps({ scene }: { scene: AppsScene }) {
  const device = { ...CONNECT_MOCKS[2]!.view.device!, udid: MOCK_UDID }
  const [rows, setRows] = useState<AppRow[]>(MOCK_APPS)
  const [pinned, setPinned] = useState<ReadonlySet<string>>(new Set(['com.spotify.client']))
  const initial = {
    selected: { picked: PICKED_IN_SELECTED },
    uninstall: { picked: PICKED_IN_SELECTED, dialog: 'uninstall' as const },
    category: { picked: ['com.revolut.revolut'], changing: true },
    'empty-search': { query: 'xyz' }
  }[scene as 'selected' | 'uninstall' | 'category' | 'empty-search']
  return (
    <AppsScreen
      device={device}
      status={scene === 'loading' ? 'loading' : scene === 'error' ? 'error' : 'ready'}
      rows={scene === 'error' ? [] : rows}
      lookup={scene === 'offline' ? 'offline' : 'idle'}
      pinned={pinned}
      readOnly={scene === 'read-only'}
      initial={initial}
      onRetry={noop}
      onRetryLookup={noop}
      onExport={noop}
      onPin={(list, pin) =>
        setPinned((now) => {
          const next = new Set(now)
          for (const r of list) {
            if (pin) next.add(r.bundleId)
            else next.delete(r.bundleId)
          }
          return next
        })
      }
      onSetCategory={async (list, category) => {
        const ids = new Set(list.map((r) => r.bundleId))
        setRows((all) =>
          all.map((r) => (ids.has(r.bundleId) ? { ...r, category, categorySource: 'override' } : r))
        )
        return { ok: true }
      }}
      onResetCategory={async () => ({ ok: true })}
      uninstall={mockUninstall}
      sendSheet={(list, close) => (
        <Alert
          title={`Send ${list.length} ${list.length === 1 ? 'app' : 'apps'} to the App Library?`}
          actions={<Button onClick={close}>Close</Button>}
          onClose={close}
        >
          In the app this opens the Apply sheet.
        </Alert>
      )}
    />
  )
}

function AppsPreview({ scene }: { scene: AppsScene }) {
  return (
    <div className="dev-win dev-win--tall">
      <ShellView
        lights
        view={{ scene: 'connected', device: CONNECT_MOCKS[2]!.view.device }}
        readOnlyAccepted
        initialPage="apps"
        onCheckAgain={noop}
        onContinueReadOnly={noop}
        renderScreen={(page) =>
          page === 'apps' ? <MockApps key={scene} scene={scene} /> : undefined
        }
      />
    </div>
  )
}

function MockOrganize({ scene }: { scene: OrganizeScene }) {
  const [choice, setChoice] = useState(() => choiceFor(scene))
  const [pins, setPins] = useState(NO_PINS)
  const open = {
    'colors-popover': 'colors' as const,
    'folders-popover': 'folders' as const,
    'widgets-popover': 'widgets' as const
  }[scene as 'colors-popover']
  return (
    <OrganizeScreen
      device={
        scene === 'no-device'
          ? undefined
          : {
              ...CONNECT_MOCKS[2]!.view.device!,
              udid: MOCK_UDID,
              osVersion: scene === 'read-only' ? '16.7' : '18.1'
            }
      }
      status={scene === 'loading' ? 'loading' : scene === 'error' ? 'error' : 'ready'}
      layout={scene === 'loading' || scene === 'error' ? undefined : ORGANIZE_LAYOUT}
      apps={ORGANIZE_APPS}
      lookup="idle"
      choice={choice}
      onChoice={(patch) => setChoice((c) => ({ ...c, ...patch }))}
      pins={pins}
      onKeepPage1={(page1) => setPins((all) => ({ ...all, page1 }))}
      readOnly={scene === 'read-only'}
      initial={{
        open,
        problem:
          scene === 'cant-apply'
            ? 'two pinned apps would end up in the same slot. Unpin one, or change the sort'
            : undefined
      }}
      onRetry={noop}
      onConnect={noop}
      onShowPinned={noop}
      onApply={noop} // the Apply states have their own picker
    />
  )
}

function HistoryPreview({ scene }: { scene: HistoryScene }) {
  return (
    <div className="dev-win dev-win--tall" style={{ position: 'relative' }}>
      <ShellView
        lights
        view={{ scene: 'connected', device: CONNECT_MOCKS[2]!.view.device }}
        readOnlyAccepted
        initialPage="history"
        lastBackup={{ createdAt: new Date().toISOString(), appCount: 187, pageCount: 9 }}
        onBackUp={noop}
        onCheckAgain={noop}
        onContinueReadOnly={noop}
        renderScreen={(page) =>
          page === 'history' ? (
            <HistoryScreen
              key={scene}
              device={{ name: 'Sam’s iPhone', deviceClass: 'iPhone' }}
              status={scene === 'loading' ? 'loading' : scene === 'error' ? 'error' : 'ready'}
              entries={
                scene === 'empty' ? [] : scene === 'damaged' ? DAMAGED_ENTRIES : HISTORY_ENTRIES
              }
              kept={50}
              onBackUp={noop}
              onSave={noop}
              onImport={noop}
              onRetry={noop}
              onRestore={noop}
              onSwitch={noop}
              onRename={noop}
              onDelete={noop}
              onExport={noop}
              onCompare={noop}
              onDeleteDamaged={noop}
            />
          ) : undefined
        }
      />
      {scene === 'default' && (
        <div
          style={{ position: 'absolute', bottom: 26, left: '50%', transform: 'translateX(-50%)' }}
        >
          <Toast>Backed up Sam’s iPhone · 187 apps</Toast>
        </div>
      )}
    </div>
  )
}

function CleanupPreview({ scene }: { scene: CleanupScene }) {
  return (
    <div className="dev-win dev-win--tall">
      <ShellView
        lights
        view={{ scene: 'connected', device: CONNECT_MOCKS[2]!.view.device }}
        readOnlyAccepted
        initialPage="cleanup"
        onCheckAgain={noop}
        onContinueReadOnly={noop}
        renderScreen={(page) =>
          page === 'cleanup' ? (
            <CleanupScreen
              key={scene}
              device={{ name: 'Sam’s iPhone', deviceClass: 'iPhone' }}
              status={scene === 'scanning' ? 'scanning' : scene === 'failed' ? 'error' : 'ready'}
              issues={scene === 'findings' ? CLEANUP_ISSUES : []}
              onScan={noop}
              onFix={noop}
            />
          ) : undefined
        }
      />
    </div>
  )
}

function MockApply({ scene }: { scene: Exclude<ApplyScene, 'closed'> }) {
  const { moves, movedApps, totalApps, notes } = organizePreview({
    layout: ORGANIZE_LAYOUT,
    apps: ORGANIZE_APPS,
    choice: choiceFor('color'),
    pins: NO_PINS
  })
  return (
    <ApplyFlowView
      inline
      udid={MOCK_UDID}
      deviceName="Sam’s iPhone"
      kind="iPhone"
      summary={[`${movedApps} of ${totalApps} apps will move`, ...notes].join(' · ')}
      done={`${movedApps} apps moved and 2 pages were added.`}
      moves={moves}
      phase={APPLY_PHASES[scene]}
      connected={scene !== 'disconnected'}
      onClose={noop}
      onApply={noop}
      onCancel={noop}
      onUndo={noop}
      onRetry={noop}
      onRefresh={noop}
    />
  )
}

function OrganizePreviewWindow({ scene, apply }: { scene: OrganizeScene; apply: ApplyScene }) {
  return (
    <div className="dev-win dev-win--tall" style={{ position: 'relative' }}>
      {scene === 'no-device' ? (
        // The shell shows Connect with no phone, so this state is drawn on its own.
        <MockOrganize key={scene} scene={scene} />
      ) : (
        <ShellView
          lights
          view={{ scene: 'connected', device: CONNECT_MOCKS[2]!.view.device }}
          readOnlyAccepted
          initialPage="organize"
          onCheckAgain={noop}
          onContinueReadOnly={noop}
          renderScreen={(page) =>
            page === 'organize' ? <MockOrganize key={scene} scene={scene} /> : undefined
          }
        />
      )}
      {apply !== 'closed' && <MockApply scene={apply} />}
    </div>
  )
}

function Components({
  scene,
  home,
  apps,
  organize,
  apply,
  history,
  tidy,
  over
}: {
  scene: string
  home: HomeScene
  apps: AppsScene
  organize: OrganizeScene
  apply: ApplyScene
  history: HistoryScene
  tidy: CleanupScene
  over: SheetScene
}) {
  const [seg, setSeg] = useState('az')
  const [glassSeg, setGlassSeg] = useState('home')
  const [sort, setSort] = useState('az')
  const [on, setOn] = useState(true)
  const [ticked, setTicked] = useState(true)
  const [page, setPage] = useState('p2')
  const [sheet, setSheet] = useState(false)
  const [alert, setAlert] = useState(false)
  const [text, setText] = useState('')
  const [accepted, setAccepted] = useState(false)
  const sorts = [
    { value: 'az', label: 'A–Z' },
    { value: 'color', label: 'Color' },
    { value: 'category', label: 'Category' }
  ]

  return (
    <>
      {over !== 'closed' && (
        <Section title={`Sheets · ${SHEET_SCENES.find((m) => m.scene === over)!.label}`}>
          <div className="dev-win dev-win--tall" style={{ position: 'relative' }}>
            <ShellView
              lights
              view={{ scene: 'connected', device: CONNECT_MOCKS[2]!.view.device }}
              readOnlyAccepted
              onCheckAgain={noop}
              onContinueReadOnly={noop}
            />
            <MockSheet key={over} scene={over} />
          </div>
        </Section>
      )}

      <Section title={`History · ${HISTORY_SCENES.find((m) => m.scene === history)!.label}`}>
        <HistoryPreview scene={history} />
      </Section>

      <Section title={`Cleanup · ${CLEANUP_SCENES.find((m) => m.scene === tidy)!.label}`}>
        <CleanupPreview scene={tidy} />
      </Section>

      <Section title={`Organize · ${ORGANIZE_SCENES.find((m) => m.scene === organize)!.label}`}>
        <OrganizePreviewWindow scene={organize} apply={apply} />
      </Section>

      <Section title={`Apps · ${APPS_SCENES.find((m) => m.scene === apps)!.label}`}>
        <AppsPreview scene={apps} />
      </Section>

      <Section title={`Home Screen · ${HOME_SCENES.find((m) => m.scene === home)!.label}`}>
        <HomePreview scene={home} />
      </Section>

      <Section title={`Connect · ${CONNECT_MOCKS.find((m) => m.scene === scene)!.label}`}>
        <ConnectPreview scene={scene} accepted={accepted} onAccept={() => setAccepted(true)} />
      </Section>

      <Section title="Capsule button">
        <div className="dev-row">
          <Item cap="default">
            <Button>Cancel</Button>
          </Item>
          <Item cap="primary">
            <Button variant="primary">Push to iPhone</Button>
          </Item>
          <Item cap="destructive">
            <Button variant="destructive">Uninstall</Button>
          </Item>
          <Item cap="disabled">
            <Button disabled>Cancel</Button>
          </Item>
          <Item cap="primary, disabled">
            <Button variant="primary" disabled>
              Push to iPhone
            </Button>
          </Item>
          <Item cap="icon">
            <Button icon aria-label="Undo">
              <UndoIcon />
            </Button>
          </Item>
        </div>
        <div className="dev-glass">
          <Button onGlass icon aria-label="Undo">
            <UndoIcon />
          </Button>
          <Button onGlass>Done</Button>
          <Button onGlass disabled>
            Disabled
          </Button>
          <Button onGlass variant="primary">
            Push to iPhone
          </Button>
          <span className="dev-cap">on glass</span>
        </div>
      </Section>

      <Section title="Segmented control">
        <div className="dev-row">
          <Item cap="on a card">
            <SegmentedControl label="Sort" options={sorts} value={seg} onChange={setSeg} />
          </Item>
          <Item cap="disabled">
            <SegmentedControl
              label="Sort, off"
              options={sorts}
              value="az"
              onChange={noop}
              disabled
            />
          </Item>
        </div>
        <div className="dev-glass">
          <SegmentedControl
            onGlass
            label="Section"
            value={glassSeg}
            onChange={setGlassSeg}
            options={[
              { value: 'home', label: 'Home Screen' },
              { value: 'apps', label: 'Apps' },
              { value: 'organize', label: 'Organize' }
            ]}
          />
          <span className="dev-cap">on glass</span>
        </div>
      </Section>

      <Section title="Chip with popover">
        <div className="dev-row">
          <Item cap="default">
            <Chip name="Sort" value="A–Z" />
          </Item>
          <Item cap="selected">
            <Chip name="Category" value="Music" selected />
          </Item>
          <Item cap="open">
            <Chip name="Sort" value="A–Z" open />
          </Item>
          <Item cap="disabled">
            <Chip name="Sort" value="A–Z" disabled />
          </Item>
          <Item cap="live: click it, or Esc / click outside to close">
            <ChipMenu name="Sort" options={sorts} value={sort} onChange={setSort} />
          </Item>
        </div>
      </Section>

      <Section title="Popover">
        <div className="dev-pop-space">
          <span className="ui-anchor">
            <Chip name="Category" value="Music" open />
            <Popover open onClose={noop} label="Category">
              <PopoverHeading>Category</PopoverHeading>
              <OptionList label="Category">
                <Option checked={false} onSelect={noop}>
                  All
                </Option>
                <Option checked onSelect={noop}>
                  Music
                </Option>
                <Option checked={false} onSelect={noop}>
                  Games
                </Option>
              </OptionList>
              <PopoverSeparator />
              <Button style={{ width: '100%' }}>Reset</Button>
            </Popover>
          </span>
        </div>
      </Section>

      <Section title="Switch">
        <div className="dev-row">
          <Item cap="on">
            <Switch checked label="Back up on connect, on" onChange={noop} />
          </Item>
          <Item cap="off">
            <Switch checked={false} label="Back up on connect, off" onChange={noop} />
          </Item>
          <Item cap="disabled, on">
            <Switch checked disabled label="Disabled, on" onChange={noop} />
          </Item>
          <Item cap="disabled, off">
            <Switch checked={false} disabled label="Disabled, off" onChange={noop} />
          </Item>
          <Item cap="live">
            <span className="dev-switch-row">
              <Switch checked={on} label="Wi‑Fi" onChange={setOn} />
              {on ? 'On' : 'Off'}
            </span>
          </Item>
        </div>
      </Section>

      <Section title="Checkbox">
        <div className="dev-row">
          <Checkbox defaultChecked={false}>Unchecked</Checkbox>
          <Checkbox defaultChecked>Checked</Checkbox>
          <Checkbox indeterminate>Some</Checkbox>
          <Checkbox disabled>Disabled</Checkbox>
          <Checkbox disabled defaultChecked>
            Disabled, checked
          </Checkbox>
          <Checkbox checked={ticked} onChange={(e) => setTicked(e.target.checked)}>
            Live
          </Checkbox>
        </div>
      </Section>

      <Section title="Text field">
        <div className="dev-row">
          <div style={{ width: 240 }}>
            <TextField
              label="Name"
              placeholder="My layout"
              help="Shown in History."
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <div style={{ width: 240 }}>
            <TextField label="Name" className="is-focus" defaultValue="Tidy" help="Focused" />
          </div>
          <div style={{ width: 240 }}>
            <TextField label="Name" defaultValue="Tidy" error="A layout with this name exists." />
          </div>
          <div style={{ width: 240 }}>
            <TextField label="Name" defaultValue="Tidy" disabled help="Disabled" />
          </div>
        </div>
      </Section>

      <Section title="Banner">
        <div className="dev-col">
          <Banner tone="info" title="Backing up first.">
            Jiggle saves a copy of your layout before every change.
          </Banner>
          <Banner tone="warning" title="Read-only." action={<Button small>Learn more</Button>}>
            This iOS can be read but not changed.
          </Banner>
          <Banner tone="error" title="Couldn’t reach the phone.">
            Unlock it and try again.
          </Banner>
          <Banner tone="success">Layout pushed. Your phone is up to date.</Banner>
        </div>
      </Section>

      <Section title="Sheet with scrim">
        <div className="dev-row">
          <div className="dev-frame" style={{ flex: '1 1 100%' }}>
            <div style={{ padding: 20, display: 'grid', gap: 10 }}>
              <Skeleton width="40%" height={16} />
              <Skeleton />
              <Skeleton width="80%" />
            </div>
            <Sheet
              inline
              width={440}
              title="Export"
              subtitle="Choose what to save."
              actions={
                <>
                  <Button>Cancel</Button>
                  <Button variant="primary">Export</Button>
                </>
              }
            >
              <div style={{ margin: '16px 0 0' }}>
                <ProgressBar label="Preparing" value={0.4} />
              </div>
            </Sheet>
          </div>
          <Item cap="the real one: modal, Esc closes">
            <Button onClick={() => setSheet(true)}>Open sheet</Button>
          </Item>
        </div>
        {sheet && (
          <Sheet
            title="Export"
            subtitle="Choose what to save."
            onClose={() => setSheet(false)}
            actions={
              <>
                <Button onClick={() => setSheet(false)}>Cancel</Button>
                <Button variant="primary" onClick={() => setSheet(false)}>
                  Export
                </Button>
              </>
            }
          />
        )}
      </Section>

      <Section title="Alert">
        <div className="dev-row">
          <div className="dev-frame" style={{ flex: '1 1 100%', height: 260 }}>
            <Alert
              inline
              tone="error"
              title="Restore this backup?"
              actions={
                <>
                  <Button>Cancel</Button>
                  <Button variant="destructive">Restore</Button>
                </>
              }
            >
              Your current layout is saved first.
            </Alert>
          </div>
          <Item cap="the real one">
            <Button onClick={() => setAlert(true)}>Open alert</Button>
          </Item>
        </div>
        {alert && (
          <Alert
            tone="warning"
            title="Discard changes?"
            onClose={() => setAlert(false)}
            actions={
              <>
                <Button onClick={() => setAlert(false)}>Keep</Button>
                <Button variant="destructive" onClick={() => setAlert(false)}>
                  Discard
                </Button>
              </>
            }
          >
            Three moves are not on the phone yet.
          </Alert>
        )}
      </Section>

      <Section title="Toast">
        <div
          className="dev-frame dev-frame--toast"
          style={{ height: 'auto', flexWrap: 'wrap', gap: 12, padding: 16 }}
        >
          <Toast action={<ToastButton>Undo</ToastButton>}>Layout pushed</Toast>
          <Toast tone="error" action={<ToastButton>Try again</ToastButton>}>
            Couldn’t write to the phone
          </Toast>
          <Toast tone="info">Backed up 09:42</Toast>
        </div>
      </Section>

      <Section title="Progress bar">
        <div className="dev-col" style={{ maxWidth: 360 }}>
          <Item cap="0%">
            <div style={{ width: '100%' }}>
              <ProgressBar label="Starting" value={0} />
            </div>
          </Item>
          <Item cap="40%">
            <div style={{ width: '100%' }}>
              <ProgressBar label="Writing" value={0.4} />
            </div>
          </Item>
          <Item cap="100%">
            <div style={{ width: '100%' }}>
              <ProgressBar label="Done" value={1} />
            </div>
          </Item>
          <Item cap="indeterminate">
            <div style={{ width: '100%' }}>
              <ProgressBar label="Reading the phone" />
            </div>
          </Item>
        </div>
      </Section>

      <Section title="Skeleton">
        <div className="dev-card" style={{ display: 'grid', gap: 12, maxWidth: 360 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Skeleton width={36} height={36} radius={10} />
            <div style={{ flex: 1, display: 'grid', gap: 6 }}>
              <Skeleton width="55%" height={13} />
              <Skeleton width="35%" height={11} />
            </div>
          </div>
          <Skeleton height={13} />
          <Skeleton width="85%" height={13} />
        </div>
      </Section>

      <Section title="Empty-state block">
        <div className="dev-row">
          {(
            [
              [
                'info',
                <PhoneIcon key="i" size={40} />,
                'Connect your iPhone',
                'Plug it in over USB and unlock it.'
              ],
              [
                'ok',
                <CheckIcon key="o" size={40} />,
                'Your home screen is tidy',
                'Nothing to clean up.'
              ],
              [
                'warning',
                <WarnIcon key="w" size={40} />,
                'Read-only',
                'This iOS can be read but not changed.'
              ],
              [
                'error',
                <ErrorIcon key="e" size={40} />,
                'Couldn’t read the phone',
                'Unlock it and try again.'
              ]
            ] as const
          ).map(([tone, icon, title, text]) => (
            <div key={tone} className="dev-card" style={{ flex: '1 1 240px' }}>
              <EmptyState
                tone={tone}
                icon={icon}
                title={title}
                actions={
                  <>
                    <Button variant="primary">Try again</Button>
                    <Button>Help</Button>
                  </>
                }
              >
                {text}
              </EmptyState>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Phone preview and page rail">
        <div className="dev-bench">
          <PageRail pages={PAGES} current={page} onSelect={setPage} />
          <div className="dev-canvas">
            <PhonePreview
              items={ITEMS}
              dock={DOCK}
              pages={PAGES.length}
              page={PAGES.findIndex((p) => p.id === page)}
              scale={0.72}
            />
            <PhonePreview items={[]} dock={DOCK} pages={4} scale={0.5} loading />
          </div>
        </div>
      </Section>
    </>
  )
}

export default function DevGallery() {
  const [mode, setMode] = useState<'both' | 'light' | 'dark'>('both')
  const [scene, setScene] = useState<string>(CONNECT_MOCKS[0]!.scene)
  const [home, setHome] = useState<HomeScene>('default')
  const [apps, setApps] = useState<AppsScene>('default')
  const [organize, setOrganize] = useState<OrganizeScene>('color')
  const [apply, setApply] = useState<ApplyScene>('closed')
  const [history, setHistory] = useState<HistoryScene>('default')
  const [tidy, setTidy] = useState<CleanupScene>('findings')
  const [over, setOver] = useState<SheetScene>('closed')
  const themes = mode === 'both' ? (['light', 'dark'] as const) : ([mode] as const)
  return (
    <div className="dev">
      <div className="dev-top">
        <h1>Shared components</h1>
        <SegmentedControl
          label="Theme"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'both', label: 'Both' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' }
          ]}
        />
        <ChipMenu
          name="Sheet state"
          value={over}
          onChange={setOver}
          options={SHEET_SCENES.map((m) => ({ value: m.scene, label: m.label }))}
        />
        <ChipMenu
          name="History state"
          value={history}
          onChange={setHistory}
          options={HISTORY_SCENES.map((m) => ({ value: m.scene, label: m.label }))}
        />
        <ChipMenu
          name="Cleanup state"
          value={tidy}
          onChange={setTidy}
          options={CLEANUP_SCENES.map((m) => ({ value: m.scene, label: m.label }))}
        />
        <ChipMenu
          name="Apply state"
          value={apply}
          onChange={setApply}
          options={APPLY_SCENES.map((m) => ({ value: m.scene, label: m.label }))}
        />
        <ChipMenu
          name="Organize state"
          value={organize}
          onChange={setOrganize}
          options={ORGANIZE_SCENES.map((m) => ({ value: m.scene, label: m.label }))}
        />
        <ChipMenu
          name="Apps state"
          value={apps}
          onChange={setApps}
          options={APPS_SCENES.map((m) => ({ value: m.scene, label: m.label }))}
        />
        <ChipMenu
          name="Home state"
          value={home}
          onChange={setHome}
          options={HOME_SCENES.map((m) => ({ value: m.scene, label: m.label }))}
        />
        <ChipMenu
          name="Connect state"
          value={scene}
          onChange={setScene}
          options={CONNECT_MOCKS.map((m) => ({ value: m.scene, label: m.label }))}
        />
      </div>
      <div className="dev-cols">
        {themes.map((t) => (
          <div key={t} className="dev-panel" data-theme={t}>
            <h2>{t === 'light' ? 'Light' : 'Dark'}</h2>
            <Components
              scene={scene}
              home={home}
              apps={apps}
              organize={organize}
              apply={apply}
              history={history}
              tidy={tidy}
              over={over}
            />
          </div>
        ))}
      </div>
    </div>
  )
}
