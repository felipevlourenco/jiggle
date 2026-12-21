import { useState } from 'react'
import { OS } from '@shared/platform'
import {
  AppsIcon,
  ArrowRight,
  CheckIcon,
  CleanupIcon,
  GearIcon,
  HistoryIcon,
  HomeIcon,
  MoveIcon,
  OrganizeIcon,
  PhoneIcon
} from '../components/icons'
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

// Glass sidebar and toolbar over the window's native glass layer, one solid card for the screen (design Concept B).
// Placeholder content only: no device, no screens yet.
export function GlassShell() {
  const [page, setPage] = useState('home')
  const current = GROUPS.flatMap((g) => g.items).find((i) => i.id === page)!

  return (
    <div className="glass-shell">
      <aside className="gs-side" aria-label="Navigation">
        <div className="gs-side-head" /> {/* drag area; the traffic lights sit in its corner */}
        <div className="gs-dev">
          <span className="gs-dev-tile">
            <PhoneIcon size={18} />
          </span>
          <span className="gs-dev-text">
            <span className="gs-dev-name">No iPhone connected</span>
            <span className="gs-dev-sub">Plug one in over USB</span>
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
                  aria-current={!sheet && id === page ? 'page' : undefined}
                  aria-haspopup={sheet ? 'dialog' : undefined}
                  onClick={sheet ? undefined : () => setPage(id)}
                >
                  <Icon size={18} />
                  {label}
                </button>
              ))}
            </section>
          ))}
        </nav>
        <div className="gs-bk">
          <p className="gs-bk-title">
            <CheckIcon />
            No backup yet
          </p>
          <p className="gs-bk-text">Jiggle also backs up before every change.</p>
          <button type="button" className="gs-bk-btn" disabled>
            Back Up Now
          </button>
        </div>
        <button type="button" className="gs-item">
          <GearIcon size={18} />
          Settings…
          <span className="gs-kb">{OS === 'mac' ? '⌘,' : 'Ctrl+,'}</span>
        </button>
      </aside>
      <header className="gs-toolbar">
        <h1>{current.label}</h1>
        <span className="gs-sub">App shell only. The screens come next.</span>
      </header>
      <main className="gs-card" aria-label={current.label}>
        <h2>{current.label}</h2>
        <p>This screen is built next.</p>
      </main>
    </div>
  )
}
