// Tells Bing (and the other IndexNow engines: Yandex, Seznam, Naver) which
// pages to recrawl, after a deploy. Bing's index is what ChatGPT search,
// Copilot and DuckDuckGo answer from, and it crawls a new site slowly on its
// own; Cloudflare's Crawler Hints also pings IndexNow when a cached page
// changes, and this covers what a cache can't see (a page nobody has fetched).
//
//   node scripts/indexnow.mjs          this deploy's changes (in Actions)
//   node scripts/indexnow.mjs --dry    show the live deploy's changes without submitting
//   node scripts/indexnow.mjs --all    explicitly resubmit the live sitemap
//
// The key is public by design: a file whose name and content are the key,
// served from this project's path, which scopes it to /cfb-streak-king/ URLs.
// Run after the deploy, so the key file and the pages are live. It reports
// and exits 0 on any failure: a missed ping never fails a deploy.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import config from '../site.config.js'
import pkg from '../package.json' with { type: 'json' }

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SITE = `https://${config.domain}/${pkg.name}/`
const ENDPOINT = 'https://api.indexnow.org/indexnow'
const BATCH = 10000 // IndexNow's limit per request
const dryRun = process.argv.includes('--dry') || process.argv.includes('--dry-run')

const keyFile = fs.readdirSync(path.join(ROOT, 'public')).find((f) => /^[0-9a-f]{32}\.txt$/.test(f))
if (!keyFile) { console.log('indexnow: no key file under public/, skipped'); process.exit(0) }
const key = keyFile.slice(0, -4)
const keyLocation = `${SITE}${keyFile}`

// Pages can take a minute to serve a fresh deploy, so the key file gets a few tries.
async function keyIsLive() {
  for (let i = 0; i < 6; i++) {
    const res = await fetch(keyLocation, { cache: 'no-store' }).catch(() => null)
    if (res?.ok && (await res.text()).trim() === key) return true
    await new Promise((r) => setTimeout(r, 20000))
  }
  return false
}

async function candidates() {
  if (process.argv.includes('--all')) {
    const res = await fetch(`${SITE}sitemap.xml`)
    if (!res.ok) throw new Error(`sitemap returned ${res.status}`)
    return [...(await res.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1])
  }
  const run = process.env.GITHUB_RUN_ID
  if (!run && !dryRun) throw new Error('Outside Actions use --dry or --all')
  // Pages may still serve the previous deploy just after the job completes.
  for (const delay of [0, 5000, 15000, 30000]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay))
    const res = await fetch(`${SITE}indexnow.json?run=${run ?? 'latest'}&retry=${delay}`, {
      cache: 'no-store', signal: AbortSignal.timeout(15000),
    }).catch(() => null)
    if (!res?.ok) continue
    const data = await res.json()
    if (!run || data.run === run) return data.changed
  }
  throw new Error(`changes for run ${run} aren't live`)
}

async function main() {
  const urls = [...new Set((await candidates()).filter(u => new URL(u).href.startsWith(SITE)))]
  console.log(`indexnow: ${urls.length} URLs`)
  if (dryRun) { console.log(urls.join('\n')); return }
  if (!urls.length) return
  if (!(await keyIsLive())) throw new Error(`the key file isn't live at ${keyLocation}`)
  for (let i = 0; i < urls.length; i += BATCH) {
    const urlList = urls.slice(i, i + BATCH)
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: config.domain, key, keyLocation, urlList }),
    })
    // 200 accepted, 202 accepted while the key is checked; 403 key not
    // valid, 422 a URL outside the key's scope, 429 too often
    console.log(`indexnow: ${urlList.length} URLs → ${res.status} ${res.statusText} ${(await res.text()).slice(0, 200)}`)
    if (!res.ok) throw new Error(`submission returned ${res.status}`)
  }
}

main().catch((e) => console.warn(`::warning::IndexNow: ${e.message}`))
