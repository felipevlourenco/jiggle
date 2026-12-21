import type { CSSProperties } from 'react'
import { cx } from './cx'
import './ui.css'

export type PhoneItem =
  | {
      kind: 'app'
      name: string
      glyph: string
      bg: string
      fg?: string
      changed?: boolean
      selected?: boolean
    }
  | { kind: 'folder'; name: string; minis: string[] } // up to nine colours
  | { kind: 'widget'; title: string; value: string; detail: string }

export type PhoneDockItem = { name: string; glyph: string; bg: string; fg?: string }

// A drawn iPhone home screen. Everything scales with `scale` (1 = 280 × 584). `loading`: grey blocks in the
// icons' places. Data in, picture out: nothing here reads a device.
export function PhonePreview({
  items,
  dock = [],
  pages,
  page = 0,
  scale = 1,
  loading,
  label = 'Home screen preview'
}: {
  items: PhoneItem[]
  dock?: PhoneDockItem[]
  pages: number
  page?: number
  scale?: number
  loading?: boolean
  label?: string
}) {
  return (
    <div
      className={cx('ui-phone', loading && 'ui-phone--loading')}
      style={{ '--u': `${scale}px` } as CSSProperties}
      role="group"
      aria-label={label}
      aria-busy={loading || undefined}
    >
      <div className="ui-phone__screen">
        <span className="ui-phone__island" />
        <span className="ui-phone__time">9:41</span>
        <div className="ui-phone__grid">
          {loading
            ? Array.from({ length: 12 }, (_, i) => (
                <div key={i} className="ui-phone__cell">
                  <span className="ui-phone__icon ui-phone__icon--sk" />
                  <span className="ui-phone__skb" />
                </div>
              ))
            : items.map((item, i) =>
                item.kind === 'widget' ? (
                  <div key={i} className="ui-phone__widget">
                    <div className="w1">{item.title}</div>
                    <div className="w2">{item.value}</div>
                    <div className="w3">{item.detail}</div>
                  </div>
                ) : item.kind === 'folder' ? (
                  <div key={i} className="ui-phone__cell">
                    <div className="ui-phone__folder">
                      {item.minis.map((c, j) => (
                        <i key={j} style={{ background: c }} />
                      ))}
                    </div>
                    <div className="ui-phone__label">{item.name}</div>
                  </div>
                ) : (
                  <div key={i} className="ui-phone__cell">
                    <div
                      className={cx(
                        'ui-phone__icon',
                        item.changed && 'is-changed',
                        item.selected && 'is-selected'
                      )}
                      style={{ background: item.bg, color: item.fg ?? '#fff' }}
                    >
                      {item.glyph}
                    </div>
                    <div className="ui-phone__label">{item.name}</div>
                  </div>
                )
              )}
        </div>
        <div className="ui-phone__dots" aria-hidden="true">
          {Array.from({ length: pages }, (_, i) => (
            <i key={i} className={i === page ? 'on' : undefined} />
          ))}
        </div>
        <div className="ui-phone__dock">
          {dock.map((d) =>
            loading ? (
              <span key={d.name} className="ui-phone__icon ui-phone__icon--sk" />
            ) : (
              <div
                key={d.name}
                className="ui-phone__icon"
                style={{ background: d.bg, color: d.fg ?? '#fff' }}
                title={d.name}
              >
                {d.glyph}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  )
}
