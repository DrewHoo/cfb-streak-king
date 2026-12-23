import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test, vi } from 'vitest'
import { fingerprint, writeSitemap } from './sitemap.mjs'

test('a new dateline, line date or reading list leaves the game unchanged', () => {
  const game = (day, spread) => fingerprint('Game', 'Two teams', `
    <span class="dateline-upd"> · updated <!-- -->2026-12-${day}</span>
    <b>Home ${spread}</b><small>line as of 12/${day}</small>
    <h2>What to read next</h2><p>Story ${day}</p>`)
  expect(game(21, -7)).toBe(game(22, -7))
  expect(game(21, -7)).not.toBe(game(22, -3))
})

test('only new, changed and removed URLs need a recrawl', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'streak-king-'))
  const site = 'https://drewhoover.com/cfb-streak-king/'
  const data = () => JSON.parse(fs.readFileSync(path.join(dir, 'indexnow.json')))
  const pages = new Map([[site, 'same'], [site + 'games/', 'first'], [site + 'old/', 'gone']])
  vi.stubEnv('GITHUB_RUN_ID', '123')
  const live = vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', live)
  try {
    await writeSitemap(site, dir, pages)
    const first = data()
    expect(first.changed).toEqual([])
    first.pages[site].lastmod = '2025-01-01'
    live.mockImplementation(async () => Response.json(first))
    await writeSitemap(site, dir, pages)
    expect(data().changed).toEqual([])
    pages.delete(site + 'old/')
    pages.set(site + 'games/', 'second')
    pages.set(site + 'new/', 'added')
    await writeSitemap(site, dir, pages)
    expect(data().changed).toEqual([site + 'games/', site + 'new/', site + 'old/'])
    expect(data().pages[site].lastmod).toBe('2025-01-01')
    expect(fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8')).not.toContain(site + 'old/')
  } finally {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    fs.rmSync(dir, { recursive: true })
  }
})
