import type { AppRow } from '../apps/appsView'
import type { UninstallApi } from '../apps/UninstallFlow'

// A made-up phone's apps for the Apps states in /dev. Icons have no art here: the rows fall back to letters.
export type AppsScene =
  | 'default'
  | 'selected'
  | 'uninstall'
  | 'category'
  | 'empty-search'
  | 'loading'
  | 'offline'
  | 'error'
  | 'read-only'

export const APPS_SCENES: { scene: AppsScene; label: string }[] = [
  { scene: 'default', label: 'Default' },
  { scene: 'selected', label: 'Multi-selection' },
  { scene: 'uninstall', label: 'Uninstall alert' },
  { scene: 'category', label: 'Change category' },
  { scene: 'empty-search', label: 'Empty search' },
  { scene: 'loading', label: 'Loading' },
  { scene: 'offline', label: 'Offline' },
  { scene: 'error', label: 'Error' },
  { scene: 'read-only', label: 'Read-only' }
]

const row = (
  bundleId: string,
  name: string,
  category: string,
  developer: string | null,
  location: string,
  size: number | null,
  extra: Partial<AppRow> = {}
): AppRow => ({
  bundleId,
  name,
  category,
  developer,
  location,
  size,
  removable: true,
  iconColor: null,
  categorySource: 'appstore',
  ...extra
})
const MB = 1_000_000

export const MOCK_APPS: AppRow[] = [
  row('com.airbnb.app', 'Airbnb', 'Travel', 'Airbnb, Inc.', 'Page 1', 212 * MB),
  row('com.apple.calculator', 'Calculator', 'Utilities', 'Apple', "Folder 'Utilities'", null, {
    removable: false,
    categorySource: 'apple'
  }),
  row('com.apple.mobilecal', 'Calendar', 'Productivity', 'Apple', 'Page 3', null, {
    removable: false,
    categorySource: 'apple'
  }),
  row('com.duolingo.DuolingoMobile', 'Duolingo', 'Education', 'Duolingo', 'App Library', 164 * MB),
  row('com.google.Maps', 'Google Maps', 'Navigation', 'Google LLC', 'Page 1', 301 * MB),
  row('com.burbn.instagram', 'Instagram', 'Photo & Video', 'Instagram, Inc.', 'Page 1', 288 * MB),
  row('notion.id', 'Notion', 'Productivity', 'Notion Labs, Inc.', 'Page 1', 143 * MB),
  row('nl.ns.reisplanner', 'NS', 'Travel', 'Nederlandse Spoorwegen', 'Page 1', 98 * MB),
  row(
    'com.revolut.revolut',
    'Revolut',
    'Finance',
    'Revolut Ltd',
    "Folder 'Money' · Page 2",
    256 * MB
  ),
  row('com.tinyspeck.chatlyio', 'Slack', 'Business', 'Slack Technologies', 'Page 1', 207 * MB),
  row('com.spotify.client', 'Spotify', 'Music', 'Spotify AB', 'Page 3', 189 * MB),
  row('com.strava.stravaride', 'Strava', 'Health & Fitness', 'Strava, Inc.', 'Page 4', 175 * MB),
  row('com.apple.weather', 'Weather', 'Weather', 'Apple', 'Page 3', null, {
    removable: false,
    categorySource: 'apple'
  }),
  row('net.whatsapp.WhatsApp', 'WhatsApp', 'Social Networking', 'WhatsApp Inc.', 'Page 1', 240 * MB)
]

export const PICKED_IN_SELECTED = [
  'com.strava.stravaride',
  'com.duolingo.DuolingoMobile',
  'com.airbnb.app'
]

// A made-up uninstall: it takes a moment and says so, so the progress sheet can be seen.
export const mockUninstall: UninstallApi = {
  run: (ids) =>
    new Promise((resolve) => setTimeout(() => resolve({ ok: true, removed: ids.length }), 1800)),
  onProgress: () => () => {}
}
