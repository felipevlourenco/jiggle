import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi, type Mock } from 'vitest'
import { CategoryService } from '../CategoryService'

const silent = { debug() {}, info() {}, warn() {}, error() {} }
const app = (bundleId: string) => ({ bundleId, name: bundleId, removable: true })

const store: Record<string, { primaryGenreName: string; artistName: string }> = {
  'com.spotify.client': { primaryGenreName: 'Music', artistName: 'Spotify' }
}
const respond = (url: string) => {
  const hit = store[new URL(url).searchParams.get('bundleId') ?? '']
  return Response.json({ resultCount: hit ? 1 : 0, results: hit ? [hit] : [] })
}

function setup(
  fetchImpl: (url: string) => Promise<Response> = async (u) => respond(u),
  root?: string,
  extra: { enabled?: () => boolean; storefront?: () => string } = {}
) {
  const dir = root ?? mkdtempSync(join(tmpdir(), 'jiggle-cat-'))
  const fetchMock = vi.fn(fetchImpl)
  const onChange = vi.fn()
  const service = new CategoryService({
    root: dir,
    storefront: () => 'nl',
    log: silent,
    onChange,
    ...extra,
    fetch: fetchMock as unknown as typeof fetch,
    sleep: async () => {}
  })
  return { dir, fetchMock, onChange, service }
}
// A run of lookups ends by saving the cache and then calling onChange. Waiting for that call, not for a
// fixed time, means the file is on disk however slow the machine is.
const saved = (onChange: Mock, times = 1) =>
  vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(times))

describe('CategoryService', () => {
  it('answers Apple apps without a lookup, and Unknown until the App Store replies', async () => {
    const { service, fetchMock, onChange } = setup()
    const first = service.resolve([app('com.apple.mail'), app('com.spotify.client')])
    expect(first.apps[0]).toMatchObject({
      category: 'Apple',
      developer: 'Apple',
      categorySource: 'apple'
    })
    expect(first.apps[1]).toMatchObject({ category: 'Unknown', developer: null })
    expect(first.lookup).toBe('running')
    await saved(onChange)
    expect(fetchMock).toHaveBeenCalledTimes(1) // only Spotify
    expect(fetchMock.mock.calls[0]![0]).toContain('country=nl')
    const second = service.resolve([app('com.spotify.client')])
    expect(second.apps[0]).toMatchObject({
      category: 'Music',
      developer: 'Spotify',
      categorySource: 'appstore'
    })
    expect(second.lookup).toBe('idle')
  })

  it('makes zero requests on the next launch for what is cached, including "not on the App Store"', async () => {
    const a = setup()
    a.service.resolve([app('com.spotify.client'), app('ghost.app')])
    await vi.waitFor(() => expect(a.onChange).toHaveBeenCalled()) // called once the cache is saved
    const b = setup(async (u) => respond(u), a.dir)
    const got = b.service.resolve([app('com.spotify.client'), app('ghost.app')])
    // a request would have started inside resolve() itself: there is nothing to wait for
    expect(b.fetchMock).not.toHaveBeenCalled()
    expect(got.apps.map((x) => x.category)).toEqual(['Music', 'Unknown'])
  })

  it('makes no request at all when lookups are switched off', async () => {
    const { service, fetchMock } = setup(undefined, undefined, { enabled: () => false })
    const result = service.resolve([app('com.spotify.client')])
    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.lookup).toBe('idle')
    expect(result.apps[0]).toMatchObject({ category: 'Unknown' })
  })

  it('stops mid-way when lookups are switched off, and follows a changed region', async () => {
    let on = true
    let region = 'nl'
    const { service, fetchMock, onChange } = setup(
      async (u) => {
        on = false // switched off after the first request
        return respond(u)
      },
      undefined,
      { enabled: () => on, storefront: () => region }
    )
    service.resolve([app('a.a'), app('b.b'), app('c.c')])
    await saved(onChange)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    on = true
    region = 'us'
    service.resolve([app('a.a')])
    await saved(onChange, 2)
    expect(fetchMock.mock.calls.at(-1)![0]).toContain('country=us') // a "nl" answer isn't reused for "us"
  })

  it('forgets everything on clear', async () => {
    const { service, dir, onChange } = setup()
    service.resolve([app('com.spotify.client')])
    await saved(onChange)
    await service.clear()
    expect(service.resolve([app('com.spotify.client')]).apps[0]!.category).toBe('Unknown')
    expect(readFileSync(join(dir, 'category-cache.json'), 'utf8')).toBe('{}')
  })

  it('looks the apps up one at a time', async () => {
    let active = 0
    let peak = 0
    const { service, onChange } = setup(async (u) => {
      peak = Math.max(peak, ++active)
      await new Promise((r) => setTimeout(r, 1))
      active--
      return respond(u)
    })
    service.resolve([app('a.a'), app('b.b'), app('c.c')])
    await saved(onChange)
    expect(peak).toBe(1)
  })

  it('retries with backoff, then reports offline without caching the failure', async () => {
    let calls = 0
    const { service, dir, onChange } = setup(async () => {
      calls++
      throw new TypeError('fetch failed')
    })
    service.resolve([app('a.a'), app('b.b')])
    await vi.waitFor(() => expect(onChange).toHaveBeenCalled()) // the lookups, then the save, are done
    expect(calls).toBe(3) // 3 attempts for a.a, then b.b is skipped: no network
    expect(service.resolve([app('a.a')]).lookup).toBe('offline')
    expect(calls).toBe(3) // not retried this session
    expect(onChange).toHaveBeenCalled()
    expect(JSON.parse(readFileSync(join(dir, 'category-cache.json'), 'utf8'))).toEqual({})
  })

  it('does not trust a cache from another storefront', async () => {
    const a = setup()
    a.service.resolve([app('com.spotify.client')])
    await saved(a.onChange)
    const b = new CategoryService({
      root: a.dir,
      storefront: () => 'us',
      log: silent,
      onChange() {},
      fetch: vi.fn(async (u: string) => respond(u)) as unknown as typeof fetch,
      sleep: async () => {}
    })
    expect(b.resolve([app('com.spotify.client')]).apps[0]!.category).toBe('Unknown')
  })
})

describe('category overrides', () => {
  it('win over the App Store and over Apple, keep the developer, and are marked as overrides', async () => {
    const { service, onChange } = setup()
    service.resolve([app('com.spotify.client')])
    await saved(onChange)
    await service.setOverride('com.spotify.client', 'Spotify', ' Finance ')
    await service.setOverride('com.apple.mobilemail', 'Mail', 'Work')
    const { apps } = service.resolve([app('com.spotify.client'), app('com.apple.mobilemail')])
    expect(apps[0]).toMatchObject({
      category: 'Finance',
      categorySource: 'override',
      developer: 'Spotify'
    })
    expect(apps[1]).toMatchObject({
      category: 'Work',
      categorySource: 'override',
      developer: 'Apple'
    })
  })

  it('are still there after a relaunch, listed by name, and reset brings the App Store category back', async () => {
    const first = setup()
    first.service.resolve([app('com.spotify.client')])
    await saved(first.onChange)
    await first.service.setOverride('com.spotify.client', 'Spotify', 'Finance')
    expect(first.onChange).toHaveBeenCalledTimes(2) // the override too

    const again = setup(undefined, first.dir).service
    expect(again.getOverrides()).toEqual([
      { bundleId: 'com.spotify.client', name: 'Spotify', category: 'Finance' }
    ])
    await again.resetOverride('com.spotify.client')
    expect(again.resolve([app('com.spotify.client')]).apps[0]).toMatchObject({
      category: 'Music',
      categorySource: 'appstore'
    })
    expect(setup(undefined, first.dir).service.getOverrides()).toEqual([])
  })

  it('refuses an empty or very long category and keeps what was there', async () => {
    const { service } = setup()
    await expect(service.setOverride('a.b', 'AB', '   ')).rejects.toThrow('Type a category.')
    await expect(service.setOverride('a.b', 'AB', 'x'.repeat(61))).rejects.toThrow('60 characters')
    expect(service.getOverrides()).toEqual([])
  })

  it('an unreadable overrides file means none, not a crash', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jiggle-cat-'))
    writeFileSync(join(dir, 'overrides.json'), '{ nope')
    expect(setup(undefined, dir).service.getOverrides()).toEqual([])
  })
})
