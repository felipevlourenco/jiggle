import { useMemo, useState, type ReactNode } from 'react'
import { sortColors } from '@shared/layout/color'
import type { FolderRule } from '@shared/layout/folders'
import { MAX_PAGES, type SortOptions } from '@shared/layout/sort'
import type { AppInfo, Device, Layout, Pins } from '@shared/types'
import { BeforeAfterPreview } from '../components/BeforeAfterPreview'
import { ColorClusters, ColorPagesEditor } from '../components/ColorPagesEditor'
import { FolderPlaces } from '../components/FolderPlaces'
import { PageStrip } from '../components/PageStrip'
import { ToolbarActions } from '../components/ToolbarSlot'
import { PhoneIcon, ResetIcon } from '../components/icons'
import {
  Banner,
  Button,
  Chip,
  EmptyState,
  Option,
  OptionList,
  PhonePreview,
  Popover,
  SegmentedControl,
  Switch
} from '../components/ui'
import { SORT_DEFAULTS, type OrganizeChoice } from '../state/store'
import { organizePreview, type OrganizePreview } from './preview'
import './organize.css'

const SORTS: { value: SortOptions['by']; label: string }[] = [
  { value: 'name', label: 'A–Z' },
  { value: 'category', label: 'Category' },
  { value: 'color', label: 'Color' }
]

const WIDGETS: { value: SortOptions['widgetMode']; label: string; help: string }[] = [
  {
    value: 'keep-pages',
    label: 'Keep widget pages',
    help: 'Widget pages stay exactly as they are.'
  },
  {
    value: 'sort-around',
    label: 'Sort around widgets',
    help: 'Apps leave widget pages; only the widgets stay.'
  },
  { value: 'fill', label: 'Sort widget pages too', help: 'Widgets can move to make room.' }
]

const RULES: { value: FolderRule | 'off'; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'category', label: 'Category' },
  { value: 'developer', label: 'Developer' },
  { value: 'letter', label: 'First letter' }
]
const GROUPED_BY: Record<FolderRule, string> = {
  category: 'their App Store category',
  developer: 'their developer',
  letter: 'their first letter'
}

type Menu = 'widgets' | 'folders' | 'colors'

export interface OrganizeScreenProps {
  // None: no phone is connected.
  device?: Pick<Device, 'udid' | 'name' | 'deviceClass' | 'osVersion'>
  status: 'loading' | 'error' | 'ready'
  layout?: Layout // the phone's, when ready
  apps: readonly AppInfo[]
  lookup: 'idle' | 'running' | 'offline' // the App Store category lookup
  choice: OrganizeChoice
  onChoice: (patch: Partial<OrganizeChoice>) => void
  pins: Pins
  onKeepPage1: (on: boolean) => void
  readOnly?: boolean // an iOS too old to change: preview only
  onRetry: () => void
  onConnect: () => void
  onShowPinned: () => void
  // The Apply sheet in the app.
  applySheet: (preview: OrganizePreview, before: Layout, close: () => void) => ReactNode
  initial?: { open?: Menu; problem?: string } // for /dev
}

// The Organize screen (board G4): choose a sort, see the phone before and after, then apply it.
export function OrganizeScreen(p: OrganizeScreenProps) {
  const { device, choice, onChoice, layout, pins } = p
  const [menu, setMenu] = useState<Menu | undefined>(p.initial?.open)
  const [page, setPage] = useState(0) // the page in the previews
  const [applying, setApplying] = useState<{ preview: OrganizePreview; before: Layout }>()
  const close = (): void => setMenu(undefined)

  const ready = p.status === 'ready' && !!layout
  const preview = useMemo(
    () => (ready ? organizePreview({ layout, apps: p.apps, choice, pins }) : undefined),
    [ready, layout, p.apps, choice, pins]
  )

  if (!device) {
    return (
      <div className="or or--empty">
        <ToolbarActions>
          <span className="gs-sub">No device</span>
        </ToolbarActions>
        <EmptyState
          icon={<PhoneIcon size={24} />}
          title="Connect a device to organize its apps"
          actions={
            <Button variant="primary" onClick={p.onConnect}>
              Connect a Device
            </Button>
          }
        >
          Plug in your iPhone or iPad, then choose how its home screen should be arranged: A–Z, by
          category or by color.
        </EmptyState>
      </div>
    )
  }

  const loading = p.status === 'loading'
  const failed = p.status === 'error'
  const off = !preview
  const issues = [...(preview?.issues ?? []), ...(p.initial?.problem ? [p.initial.problem] : [])]
  const blocked = issues.length > 0
  const tooMany = !!preview?.tooManyPages
  const needsLookup =
    choice.by === 'category' || choice.folders === 'category' || choice.folders === 'developer'
  const lookupPending = needsLookup && p.lookup !== 'idle'
  const isDefault = (Object.keys(SORT_DEFAULTS) as (keyof typeof SORT_DEFAULTS)[]).every(
    (key) => choice[key] === SORT_DEFAULTS[key]
  )
  const pageCount =
    preview && layout ? Math.max(preview.after.pages.length, layout.pages.length) : 1
  const current = Math.min(page, pageCount - 1)
  const colors = sortColors(choice.colorGroups)

  const toolbar = (
    <>
      <span className="gs-sub">{device.name}</span>
      <SegmentedControl
        label="Sort by"
        options={SORTS}
        value={choice.by}
        disabled={off}
        onGlass
        onChange={(by) => onChoice({ by })}
      />
      <div className="or-actions">
        <Button onGlass disabled={off || isDefault} onClick={() => onChoice(SORT_DEFAULTS)}>
          <ResetIcon size={15} />
          Reset
        </Button>
      </div>
    </>
  )

  const chips = (
    <div className="or-chips">
      <span className="ui-anchor">
        <Chip
          name="Widgets"
          value={WIDGETS.find((w) => w.value === choice.widgetMode)!.label}
          open={menu === 'widgets'}
          disabled={off}
          onClick={() => setMenu(menu === 'widgets' ? undefined : 'widgets')}
        />
        <Popover open={menu === 'widgets'} onClose={close} label="Widgets">
          <div className="or-pop or-pop--widgets">
            <OptionList label="Widgets">
              {WIDGETS.map((w) => (
                <Option
                  key={w.value}
                  checked={choice.widgetMode === w.value}
                  onSelect={() => {
                    onChoice({ widgetMode: w.value })
                    close()
                  }}
                >
                  <span className="or-two">
                    <span>{w.label}</span>
                    <span>{w.help}</span>
                  </span>
                </Option>
              ))}
            </OptionList>
          </div>
        </Popover>
      </span>

      <span className="ui-anchor">
        <Chip
          name="Folders"
          value={RULES.find((r) => r.value === (choice.folders ?? 'off'))!.label}
          open={menu === 'folders'}
          disabled={off}
          onClick={() => setMenu(menu === 'folders' ? undefined : 'folders')}
        />
        <Popover open={menu === 'folders'} onClose={close} label="Folders">
          <div className="or-pop or-pop--folders">
            <b className="or-pop-title">Folders</b>
            <SegmentedControl
              label="Group apps into folders by"
              options={RULES}
              value={choice.folders ?? 'off'}
              onChange={(rule) => onChoice({ folders: rule === 'off' ? null : rule })}
            />
            {choice.by === 'category' && (
              <div className="or-row">
                <span>Folder pages</span>
                <SegmentedControl
                  label="Folder pages"
                  options={[
                    { value: 'before', label: 'Before apps' },
                    { value: 'after', label: 'After apps' }
                  ]}
                  value={choice.foldersLast ? 'after' : 'before'}
                  onChange={(v) => onChoice({ foldersLast: v === 'after' })}
                />
              </div>
            )}
            <p className="or-help">
              {choice.folders
                ? `Apps are grouped into folders by ${GROUPED_BY[choice.folders]}.`
                : 'No new folders are made. The folders you have stay.'}
            </p>
            {preview?.placeable && preview.placeable.folders.length > 0 && (
              <FolderPlaces
                folders={preview.placeable.folders}
                pages={preview.placeable.pages}
                places={choice.folderPlaces}
                order={colors.colorOrder}
                joins={colors.colorJoins}
                onChange={(folderPlaces) => onChoice({ folderPlaces })}
              />
            )}
          </div>
        </Popover>
      </span>

      <Chip
        name="Keep page 1"
        pressed={pins.page1}
        disabled={off}
        onClick={() => p.onKeepPage1(!pins.page1)}
      />
      {choice.by === 'category' && (
        <Chip
          name="One category per page"
          pressed={!!preview?.perPage}
          disabled={off || !preview.perPageAllowed}
          aria-describedby={preview && !preview.perPageAllowed ? 'why-per-page' : undefined}
          onClick={() => onChoice({ perPage: !choice.perPage })}
        />
      )}
      {choice.by === 'color' && (
        <span className="ui-anchor">
          <Chip
            name="Color pages"
            value={<ColorClusters groups={choice.colorGroups} />}
            open={menu === 'colors'}
            disabled={off}
            onClick={() => setMenu(menu === 'colors' ? undefined : 'colors')}
          />
          <Popover open={menu === 'colors'} onClose={close} label="Color pages">
            <div className="or-pop or-pop--colors">
              <ColorPagesEditor
                groups={choice.colorGroups}
                separate={preview?.perPageAllowed ?? true}
                onChange={(colorGroups) => onChoice({ colorGroups })}
              />
            </div>
          </Popover>
        </span>
      )}
      <span className="or-highlight">
        Highlight moves
        <Switch
          label="Highlight moves"
          checked={choice.highlightMoves}
          disabled={off}
          onChange={(highlightMoves) => onChoice({ highlightMoves })}
        />
      </span>
    </div>
  )

  return (
    <div className="or" aria-busy={loading || undefined}>
      <ToolbarActions>{toolbar}</ToolbarActions>

      {(failed || blocked || tooMany || p.readOnly || lookupPending) && (
        <div className="or-banners">
          {failed && (
            <Banner
              tone="error"
              action={
                <Button small onClick={p.onRetry}>
                  Try Again
                </Button>
              }
            >
              Couldn’t read the home screen. Make sure your {device.deviceClass} is unlocked and
              connected.
            </Banner>
          )}
          {p.readOnly && (
            <Banner tone="warning">
              <span id="why-read-only">
                {device.deviceClass === 'iPad' ? 'iPadOS' : 'iOS'} {device.osVersion} isn’t
                supported for changes. You can preview your layout, but Apply is turned off.
              </span>
            </Banner>
          )}
          {blocked && (
            <Banner
              tone="error"
              action={
                pins.apps.length > 0 ? (
                  <Button small onClick={p.onShowPinned}>
                    Show Pinned Apps
                  </Button>
                ) : undefined
              }
            >
              <span id="why-blocked">This layout can’t be applied: {issues.join('; ')}.</span>
            </Banner>
          )}
          {tooMany && (
            <Banner tone="error">
              <span id="why-pages">
                This makes {preview.after.pages.length} pages, and iPhone and iPad may allow only{' '}
                {MAX_PAGES}.{' '}
                {choice.by === 'color'
                  ? 'Put more colors in one row, or add folders.'
                  : 'Turn off One category per page, or add folders.'}
              </span>
            </Banner>
          )}
          {lookupPending && (
            <Banner tone="warning">
              {p.lookup === 'offline'
                ? 'Can’t reach the App Store, so some apps are grouped as Unknown or left out of folders.'
                : 'Still looking up categories: the preview may change.'}
            </Banner>
          )}
        </div>
      )}

      {chips}
      {choice.by === 'category' && preview && !preview.perPageAllowed && (
        <p className="or-why" id="why-per-page">
          One category per page isn’t available with{' '}
          {choice.widgetMode === 'fill' ? 'Sort widget pages too' : 'category folders'}.
        </p>
      )}

      <div className="or-stage">
        {preview && layout ? (
          <BeforeAfterPreview
            before={layout}
            after={preview.after}
            page={current}
            numbered
            moved={choice.highlightMoves ? preview.moved : undefined}
            udid={device.udid}
            kind={device.deviceClass}
          />
        ) : (
          <div className="or-loading">
            {['Before', loading ? 'After · building preview…' : 'After'].map((label) => (
              <figure key={label} aria-label={label}>
                <figcaption>{label}</figcaption>
                <PhonePreview items={[]} pages={1} scale={0.6} loading label={label} />
              </figure>
            ))}
          </div>
        )}
      </div>

      {preview && layout && (
        <PageStrip
          before={layout}
          after={preview.after}
          current={current}
          onSelect={setPage}
          udid={device.udid}
          kind={device.deviceClass}
        />
      )}

      <div className="or-foot">
        <p className="or-summary" role="status">
          {preview ? (
            preview.unchanged ? (
              <>
                <b>Already sorted</b> · nothing will change
              </>
            ) : (
              <>
                <b>
                  {preview.movedApps} of {preview.totalApps} apps will move
                </b>
                {preview.notes.map((n) => ` · ${n}`).join('')}
              </>
            )
          ) : loading ? (
            'Calculating your layout…'
          ) : (
            ''
          )}
        </p>
        <Button
          variant="primary"
          disabled={!preview || p.readOnly || blocked || tooMany || preview.unchanged}
          aria-describedby={
            p.readOnly
              ? 'why-read-only'
              : blocked
                ? 'why-blocked'
                : tooMany
                  ? 'why-pages'
                  : undefined
          }
          onClick={() => preview && layout && setApplying({ preview, before: layout })}
        >
          Apply to {device.deviceClass}
        </Button>
      </div>

      {applying && p.applySheet(applying.preview, applying.before, () => setApplying(undefined))}
    </div>
  )
}
