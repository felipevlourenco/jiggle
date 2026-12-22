import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { OS, osText } from '@shared/platform'
import {
  AppsIcon,
  ArrowRight,
  CheckIcon,
  CleanupIcon,
  GearIcon,
  HomeIcon,
  HistoryIcon,
  MoveIcon,
  OrganizeIcon,
  PhoneIcon
} from '../components/icons'
import type { Device, SnapshotSummary } from '@shared/types'
import { ToolbarSlotContext } from '../components/ToolbarSlot'
import { RealApps } from '../apps/RealApps'
import { RealCleanup } from '../cleanup/RealCleanup'
import { when } from '../history/format'
import { RealHistory } from '../history/RealHistory'
import { RealHome } from '../home/RealHome'
import { RealOrganize } from '../organize/RealOrganize'
import { ApplyFlow, type ApplyRequest } from '../sheets/ApplyFlow'
import { CopyLayoutFlow } from '../sheets/CopyFlow'
import { ExportFlow } from '../sheets/ExportFlow'
import { SaveLayoutFlow } from '../sheets/NameFlow'
import { Toast } from '../components/Toast'
import { ConnectScreen, type ConnectScreenProps } from '../connect/ConnectScreen'
import { connectViewOf, isUsable, type ConnectView } from '../connect/connectView'
import {
  useBackUp,
  useDeviceEvents,
  useDevices,
  useRefreshDevice,
  useSettings,
  useSidecarStatus,
  useSnapshots
} from '../state/queries'
import './shell.css'

type Item = { id: string; label: string; Icon: typeof HomeIcon; sheet?: true }

// `sheet`: opens a sheet instead of a page, so it never becomes the current page.
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Browse',
    items: [
      { id: 'home', label: 'Home Screen', Icon: HomeIcon },
      { id: 'apps', label: 'Apps', Icon: AppsIcon }
    ]
  },
  {
    title: 'Change',
    items: [
      { id: 'organize', label: 'Organize', Icon: OrganizeIcon },
      { id: 'cleanup', label: 'Cleanup', Icon: CleanupIcon },
      { id: 'copy', label: 'Copy Layout…', Icon: MoveIcon, sheet: true }
    ]
  },
  {
    title: 'Keep',
    items: [
      { id: 'history', label: 'History & Layouts', Icon: HistoryIcon },
      { id: 'export', label: 'Export…', Icon: ArrowRight, sheet: true }
    ]
  }
]

// The device card's status line, from the same view the Connect screen reads.
function cardOf({ scene, device }: ConnectView): {
  name: string
  sub: string
  status: string
  dot: 'ok' | 'warn' | 'off'
} {
  if (!device || scene === 'trust-declined' || scene === 'error')
    return {
      name: 'No device',
      sub: 'Connect an iPhone or iPad',
      status: 'Not connected',
      dot: 'off'
    }
  const via = device.connection === 'usb' ? 'USB' : 'Wi‑Fi'
  const status: Record<string, string> = {
    connecting: `${via} · Connecting…`,
    locked: `${via} · Waiting`,
    'trust-pending': `${via} · Waiting`,
    unsupported: `${via} · Read‑only`
  }
  return {
    name: device.name,
    sub: `${device.modelName} · iOS ${device.osVersion}`,
    status: status[scene] ?? `Connected over ${via}`,
    dot: scene === 'connected' ? 'ok' : 'warn'
  }
}

export interface ShellViewProps extends Omit<ConnectScreenProps, 'view'> {
  view: ConnectView
  readOnlyAccepted: boolean
  // A screen of its own for a page, given the way to go to another one. Pages without one show a placeholder.
  renderScreen?: (page: string, go: (page: string) => void) => ReactNode
  // Sheets over the current screen: the sidebar asks for one, and `overlay` draws it.
  onSheet?: (sheet: 'copy' | 'export', page: string) => void
  overlay?: (go: (page: string) => void) => ReactNode
  initialPage?: string // for /dev: open on a screen other than the Home Screen
  // The sidebar's backup card.
  lastBackup?: Pick<SnapshotSummary, 'createdAt' | 'appCount' | 'pageCount'>
  backingUp?: boolean
  onBackUp?: () => void
  // Room for the traffic lights above the device card. The /dev gallery asks for it on any OS.
  lights?: boolean
}

// Glass sidebar and toolbar over the window's native glass layer, one solid card for the screen (design Concept B).
// Pure: everything it shows comes in as props, so /dev can show every state without a device.
export function ShellView({
  view,
  readOnlyAccepted,
  renderScreen,
  onSheet,
  overlay,
  initialPage = 'home',
  lights = OS === 'mac',
  lastBackup,
  backingUp,
  onBackUp,
  ...connect
}: ShellViewProps) {
  const [page, setPage] = useState(initialPage)
  const [slot, setSlot] = useState<HTMLElement | null>(null) // the toolbar's right-hand end, for a screen's actions
  const usable = isUsable(view, readOnlyAccepted)
  const current = GROUPS.flatMap((g) => g.items).find((i) => i.id === page)!
  const card = cardOf(view)
  const screen = usable ? renderScreen?.(page, setPage) : undefined

  return (
    <div className={lights ? 'glass-shell gs-lights' : 'glass-shell'}>
      <aside className="gs-side" aria-label="Navigation">
        <div className="gs-side-head" /> {/* drag area; the traffic lights sit in its corner */}
        <div className="gs-dev">
          <span className="gs-dev-row">
            <span className="gs-dev-tile" data-off={card.dot === 'off' ? '' : undefined}>
              <PhoneIcon size={18} />
            </span>
            <span className="gs-dev-text">
              <span className="gs-dev-name">{card.name}</span>
              <span className="gs-dev-sub">{card.sub}</span>
            </span>
          </span>
          <span className="gs-dev-status" role="status">
            <i className={`gs-dot gs-dot--${card.dot}`} aria-hidden="true" />
            {card.status}
          </span>
        </div>
        <nav className="gs-nav" aria-label="Sections">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <h2 className="gs-h">{g.title}</h2>
              {g.items.map(({ id, label, Icon, sheet }) => (
                <button
                  key={id}
                  type="button"
                  className="gs-item"
                  disabled={!usable}
                  aria-current={usable && !sheet && id === page ? 'page' : undefined}
                  aria-haspopup={sheet ? 'dialog' : undefined}
                  onClick={
                    sheet ? () => onSheet?.(id as 'copy' | 'export', page) : () => setPage(id)
                  }
                >
                  <Icon size={18} />
                  {label}
                </button>
              ))}
            </section>
          ))}
        </nav>
        {/* No card until a phone can be read: "No backup yet" would be a guess. */}
        {usable && (
          <div className="gs-bk">
            <p className="gs-bk-title">
              {lastBackup && <CheckIcon />}
              {lastBackup ? `Backed up · ${when(lastBackup.createdAt)}` : 'No backup yet'}
            </p>
            <p className="gs-bk-text">
              {lastBackup && `${lastBackup.appCount} apps · ${lastBackup.pageCount} pages. `}
              Jiggle also backs up before every change.
            </p>
            <button
              type="button"
              className="gs-bk-btn"
              disabled={!onBackUp || backingUp}
              onClick={onBackUp}
            >
              {backingUp ? 'Backing up…' : 'Back Up Now'}
            </button>
          </div>
        )}
        <button
          type="button"
          className="gs-item"
          onClick={() => void window.jiggle.settings.open()}
        >
          <GearIcon size={18} />
          Settings…
          <span className="gs-kb">{OS === 'mac' ? '⌘,' : 'Ctrl+,'}</span>
        </button>
      </aside>
      <header className="gs-toolbar">
        <h1>{usable ? current.label : 'Jiggle'}</h1>
        {!screen && (
          <span className="gs-sub">
            {usable
              ? 'App shell only. The screens come next.'
              : `Rearrange your iPhone home screen from your ${osText().computer}`}
          </span>
        )}
        <div className="gs-slot" ref={setSlot} />
      </header>
      {screen ? (
        <ToolbarSlotContext.Provider value={slot}>
          <main className="gs-card gs-card--col" aria-label={current.label}>
            {screen}
          </main>
        </ToolbarSlotContext.Provider>
      ) : usable ? (
        <main className="gs-card" aria-label={current.label}>
          <h2>{current.label}</h2>
          <p>This screen is built next.</p>
        </main>
      ) : (
        <main className="gs-card gs-card--col" aria-label="Connect">
          <ConnectScreen view={view} {...connect} />
        </main>
      )}
      {overlay?.(setPage)}
    </div>
  )
}

// The app's shell, wired to the real device list and the engine's status.
export function GlassShell() {
  const [sheet, setSheet] = useState<
    { name: 'export'; page?: number } | { name: 'copy' } | { name: 'save' }
  >()
  const homePage = useRef(1) // the Home Screen's page, for Export's "Current page"
  const onHomePage = useCallback((page: number) => void (homePage.current = page), [])
  const [applying, setApplying] = useState<ApplyRequest>()
  const qc = useQueryClient()
  const { data: devices, isFetching } = useDevices()
  useDeviceEvents()
  const engine = useSidecarStatus()
  const { data: settings } = useSettings()
  useEffect(() => {
    document.documentElement.dataset.dock = settings?.showDock === false ? 'hidden' : 'shown'
  }, [settings?.showDock])
  const refresh = useRefreshDevice()
  const backUp = useBackUp()
  const [readOnly, setReadOnly] = useState<string>()

  // The active device: the first that is ready, else the first. (No switcher yet.)
  const device = devices?.find((d) => d.state === 'ready') ?? devices?.[0]
  const view = connectViewOf(device, engine, engine === 'no-usb-service')
  const usable = !!device && isUsable(view, readOnly === device.udid)
  if (sheet && !usable) setSheet(undefined) // not to pop up again when the phone comes back
  // File > Export…, Copy Layout… and Save Layout…: main checks the device before asking.
  useEffect(() => window.jiggle.export.onRequested(() => setSheet({ name: 'export' })), [])
  useEffect(() => window.jiggle.snapshots.onCopyRequested(() => setSheet({ name: 'copy' })), [])
  useEffect(() => window.jiggle.snapshots.onSaveRequested(() => setSheet({ name: 'save' })), [])
  // Device > Restore Last Backup…: main picked the backup. Ignored while an Apply sheet is already open.
  useEffect(
    () =>
      window.jiggle.menu.onRestore(({ udid, snapshotId, deviceName, label, when }) =>
        setApplying(
          (open) =>
            open ?? {
              udid,
              deviceName,
              kind:
                qc.getQueryData<Device[]>(['devices'])?.find((d) => d.udid === udid)?.deviceClass ??
                'iPhone',
              title: `Restore “${label}” to ${deviceName}?`,
              confirmLabel: 'Restore',
              summary: `Backup from ${when}`,
              done: `“${label}” is restored.`,
              moves: [],
              changedNote: `Something moved on ${deviceName} meanwhile. Refresh and try again.`,
              run: () => window.jiggle.apply.restore(udid, snapshotId)
            }
        )
      ),
    [qc]
  )
  // Edit > Find: the search box of the screen that is up, if it has one.
  useEffect(
    () =>
      window.jiggle.menu.onFind(() => {
        const box = document.querySelector<HTMLInputElement>('input[type="search"]')
        box?.focus()
        box?.select()
      }),
    []
  )
  const snapshots = useSnapshots(device?.udid).data
  // Without a device that list is every phone's, so it says nothing about "this" one.
  const lastBackup = device
    ? snapshots?.find((e): e is SnapshotSummary => !e.damaged && e.kind === 'auto-backup')
    : undefined

  return (
    <>
      <ShellView
        view={view}
        lastBackup={lastBackup}
        backingUp={backUp.isPending}
        onBackUp={device ? () => backUp.mutate(device.udid) : undefined}
        readOnlyAccepted={!!device && readOnly === device.udid}
        wifiEnabled={settings?.wifiEnabled}
        checking={isFetching || refresh.isPending}
        // With a device, ask it again; without one, ask for the list again.
        onCheckAgain={() =>
          device
            ? refresh.mutate(device.udid)
            : void qc.invalidateQueries({ queryKey: ['devices'] })
        }
        onContinueReadOnly={() => setReadOnly(device?.udid)}
        onSheet={(name, page) =>
          setSheet(
            name === 'copy'
              ? { name }
              : { name, page: page === 'home' ? homePage.current : undefined }
          )
        }
        overlay={(go) =>
          !sheet || !device ? null : sheet.name === 'export' ? (
            <ExportFlow
              device={device}
              currentPage={sheet.page}
              onClose={() => setSheet(undefined)}
            />
          ) : sheet.name === 'copy' ? (
            <CopyLayoutFlow
              device={device}
              onApply={setApplying}
              onClose={() => setSheet(undefined)}
            />
          ) : (
            <SaveLayoutFlow
              device={device}
              onView={() => go('history')}
              onClose={() => setSheet(undefined)}
            />
          )
        }
        renderScreen={(page, go) =>
          page === 'home' && device ? (
            <RealHome
              key={device.udid} // each phone starts afresh: no selection or page carried over
              device={device}
              readOnly={view.scene === 'unsupported'}
              onExport={() => setSheet({ name: 'export', page: homePage.current })}
              onPage={onHomePage}
              onOpenOrganize={() => go('organize')}
              onApply={setApplying}
            />
          ) : page === 'apps' && device ? (
            <RealApps
              key={device.udid}
              device={device}
              readOnly={view.scene === 'unsupported'}
              onExport={() => setSheet({ name: 'export' })}
            />
          ) : page === 'organize' && device ? (
            <RealOrganize
              key={device.udid}
              device={device}
              readOnly={view.scene === 'unsupported'}
              onConnect={() => go('home')}
              onShowPinned={() => go('apps')}
              onApply={setApplying}
            />
          ) : page === 'cleanup' && device ? (
            <RealCleanup
              key={device.udid}
              device={device}
              readOnly={view.scene === 'unsupported'}
              onApply={setApplying}
            />
          ) : page === 'history' && device ? (
            <RealHistory
              key={device.udid}
              device={device}
              readOnly={view.scene === 'unsupported'}
              onSave={() => setSheet({ name: 'save' })}
              onApply={setApplying}
            />
          ) : undefined
        }
      />
      {/* Here and not in the screen: a phone unplugged mid-write replaces the screen, and this must stay. */}
      {applying && (
        <ApplyFlow
          request={applying}
          onClose={() => setApplying(undefined)}
          onRefresh={() => void qc.invalidateQueries({ queryKey: ['layout'] })}
        />
      )}
      <Toast />
    </>
  )
}
