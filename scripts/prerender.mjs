// Runs after `vite build`. Bakes the rendered app into dist/index.html, writes
// the <head> from site.config.js, and renders one page per current FBS team
// at dist/team/<id>/index.html, that team's page, with its own
// social preview (public/og/team/<id>.png when it exists).
//
// Without this the deployed page is `<div id="root"></div>` and every word on
// it exists only after React runs. Google usually renders JS in a deferred
// second pass; Bing, DuckDuckGo, social unfurlers, and the LLM crawlers
// largely don't. Prerendering makes the content plain HTML.
import { createServer } from 'vite'
import { renderToString } from 'react-dom/server'
import React from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import config from '../site.config.js'
import pkg from '../package.json' with { type: 'json' }
import { readPosts, longDate, rfc822 } from './lib/posts.mjs'
import { writeSitemap, fingerprint } from './lib/sitemap.mjs'
import { readNextLinks, readNextMany, bakeReadNext, READ_NEXT_ORIGIN } from './lib/readNext.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SLUG = pkg.name
const ORIGIN = `https://${config.domain}`
const SITE = `${ORIGIN}/${SLUG}/`
const OUT = path.join(ROOT, 'dist/index.html')

if (config.domain === 'example.com') {
  console.warn('prerender: site.config.js still says example.com; the canonical and OG URLs will be wrong until you set your domain')
}

const vite = await createServer({
  root: ROOT,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'warn',
})
const { default: App } = await vite.ssrLoadModule('/src/App.jsx')
const { P, teams, fbsNow, allTimeBoard, asBoard, todayEpochDay, builtEpochDay, windowStartOf } = await vite.ssrLoadModule('/src/lib/model.ts')
const { frontRuns, frontList, frontNext, encodeFront, decodeFront } = await vite.ssrLoadModule('/src/lib/front.ts')
const { frontClaim, nextWords, frontHeading } = await vite.ssrLoadModule('/src/components/Front.jsx')
const { AS_SLUGS, asPath, asH1, asTitle, asDescription, asLead } = await vite.ssrLoadModule('/src/lib/asTeam.ts')
const { DEFAULT_CHIPS } = await vite.ssrLoadModule('/src/lib/definition.ts')
const { seriesOf, seriesOpponents, SERIES_MIN } = await vite.ssrLoadModule('/src/lib/series.ts')
const { seriesPath, seriesH1, seriesTitle, seriesLead, seriesDescription, seriesKicker } = await vite.ssrLoadModule('/src/lib/seriesWords.ts')
const { rivalryOf } = await vite.ssrLoadModule('/src/lib/rivalry.ts')
const { claim } = await vite.ssrLoadModule('/src/lib/sentence.ts')
const { mineRaw, mineCrowns, mineBroken, encodeMined } = await vite.ssrLoadModule('/src/lib/crowns.ts')
const { encodeCrowns, decodeCrowns } = await vite.ssrLoadModule('/src/lib/crownsFile.ts')
const { SIBLINGS } = await vite.ssrLoadModule('/src/lib/siblings.ts')
const { completedWeeks, brokenClaim, everText, brokenDigest, listBroken } = await vite.ssrLoadModule('/src/lib/broken.ts')
const { listCrowns, simpleRuns, standingCount } = await vite.ssrLoadModule('/src/lib/list.ts')
const { atRiskWeek } = await vite.ssrLoadModule('/src/lib/atRisk.ts')
const { listLeaders } = await vite.ssrLoadModule('/src/lib/seasonFile.ts')
const { scheduledGames, rankText, lineText } = await vite.ssrLoadModule('/src/lib/team.ts')
const { buildDigests, encodeDigests, decodeDigests } = await vite.ssrLoadModule('/src/lib/digests.ts')
const { buildSeasons } = await vite.ssrLoadModule('/src/lib/seasons.ts')
const { encodeSeason, decodeSeason } = await vite.ssrLoadModule('/src/lib/seasonFile.ts')
const { breakersFromSeason, encodeBreakers, decodeBreakers, breakersSlice, breakRanking, breakRows, listBreaks } = await vite.ssrLoadModule('/src/lib/breakers.ts')
const { seasonWeeks, keyString, gamePath, isoDate, scoreOf, slateWeek } = await vite.ssrLoadModule('/src/lib/game.ts')
const { chipLabel } = await vite.ssrLoadModule('/src/lib/minedChips.ts')
const { dirWord, gamesWord, marginWords, siteWord, spreadText, monthDay } = await vite.ssrLoadModule('/src/lib/format.ts')
const { baseDir } = await vite.ssrLoadModule('/src/lib/outcome.ts')
const { LANDINGS, leadSentence, leadRows } = await vite.ssrLoadModule('/src/lib/landing.ts')
const { landingView } = await vite.ssrLoadModule('/src/lib/url.ts')
const { activeBoard } = await vite.ssrLoadModule('/src/lib/model.ts')
const { seasons } = await vite.ssrLoadModule('/src/lib/game.ts')
const { brokenFromRows } = await vite.ssrLoadModule('/src/components/GamesPage.jsx')
const { longDate: longIso } = await vite.ssrLoadModule('/src/lib/shareWords.ts')
const { setBaked, punSlug } = await vite.ssrLoadModule('/src/lib/readNext.ts')
const { FRONT_CARD, teamCard, seriesCard, gameCard, weekCard, breakersCard, boardCard } = await vite.ssrLoadModule('/src/lib/cardPaths.ts')

// What to read next, baked: the sport's list on every page, a team's own on its page (scripts/lib/readNext.mjs)
const readNextFbs = [...fbsNow]
const readNextNational = await readNextLinks('/cfb/links.json', SLUG)
const readNextTeams = new Map((await readNextMany(readNextFbs.map((ti) => `/cfb/teams/${punSlug(teams[ti].id)}/links.json`), SLUG)).map((links, i) => [readNextFbs[i], links]))
const READ_NEXT = bakeReadNext(readNextNational)
console.log(`read next: ${READ_NEXT.length} baked from ${READ_NEXT_ORIGIN}/cfb/links.json, ${[...readNextTeams.values()].filter((l) => l.length).length} of ${readNextFbs.length} teams' files`)

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const FEED = `${SITE}blog/feed.xml`
const SEASON = P.currentSeason
const fingerprints = new Map()
const titles = new Map()

// Keep the full title for shared links. In search results the teams, scope and
// season distinguish one page from its neighbors better than a repeated suffix.
function boardTitle(l) {
  const title = l.title.replace(/^Current longest /, 'Longest active ')
  const since = l.scope === 'all' && l.since !== 1936 ? ` since ${l.since}` : ''
  const short = title.replace(/ in college football( history)?$/, '')
  return [title + since, `${short} in FBS${since}`, short + since].find(t => t.length <= 70)
}

function matchupTitle(name, opp, rivalry) {
  if (!rivalry) return seriesH1(name, opp)
  const teams = `${name} vs ${opp}`
  // Texas Tech and TCU's rivalry has two names joined by a dash.
  const game = rivalry.split(' – ')[0]
  return [`${teams} (${game}) all-time record`, `${teams}: ${game} record`, `${teams}: ${game}`]
    .find(t => t.length <= 70) ?? seriesH1(name, opp)
}
/** "Oct 18, 2026" from an epoch day. */
const dateOf = (ep) => longIso(isoDate(ep))

const template = fs.readFileSync(OUT, 'utf8')
// Throw rather than no-op: a Vite change that renames the marker would
// otherwise quietly ship an empty page again.
if (!template.includes('<div id="root"></div>')) {
  throw new Error('prerender: could not find an empty #root in dist/index.html')
}
if (!/<title>[^<]*<\/title>/.test(template)) {
  throw new Error('prerender: could not find <title> in dist/index.html')
}

// The declared image size has to be the file's own: the worker draws its
// cards (share/og.png?...) at 1200x630; gen-og.mjs renders the committed
// og.png and og/team/<id>.png from a 1200x630 canvas at 96 dpi, so those
// files are 1600x840 (a post's image is one or the other).
const imageSize = (image) => (image.includes('/share/og.png') ? [1200, 630] : [1600, 840])

/**
 * A page's "Save image" links the card its head names (src/lib/cardPaths.ts, the same function on both sides), and
 * its footer says how to credit a number; a page that unfurls as the site's own card has neither, since that image
 * doesn't say what the page says. A page that breaks either fails the build.
 */
function sameCard(url, image, appHtml) {
  const saved = /<a class="save-image[^"]*" href="([^"]+)"/.exec(appHtml)?.[1]?.replace(/&amp;/g, '&') ?? null
  const own = image === `${SITE}og.png` ? null : `/${SLUG}/${image.slice(SITE.length)}`
  const credit = appHtml.includes('<p class="credit">')
  if (saved !== own || credit !== (own != null)) {
    throw new Error(`prerender: ${url} names ${image} as its card, but its "Save image" links ${saved ?? 'nothing'} and its footer ${credit ? 'has' : 'has no'} credit line`)
  }
}

/**
 * One page: the app rendered with `initial`, and a head whose title,
 * description, canonical and image are the page's own. With `body`, a
 * static page instead (a post): that markup in the root, the site's styles,
 * and no app script, so nothing hydrates over it.
 */
function page({ initial, body, url, title, htmlTitle, description, image, imageAlt, jsonLd, embed, digests, season, breakers, front, shell = false, ogType = 'website', readNext = READ_NEXT, subject = null }) {
  // What to read next renders from the baked list, and main.jsx hydrates from the same list in the page
  setBaked(body == null ? readNext : [])
  // the shell (dist/404.html) carries no markup: the app boots from an empty root on whatever address reached it
  const appHtml = body ?? (shell ? '' : renderToString(React.createElement(App, { initial })))
  if (body == null && !shell) sameCard(url, image, appHtml)
  const suffix = ` · ${config.title}`
  htmlTitle ??= title.length > 70 && title.endsWith(suffix) ? title.slice(0, -suffix.length) : title
  if (!shell) {
    if (!htmlTitle) throw new Error(`Missing HTML title for ${url}`)
    // A new matchup with two long team names shouldn't hold up the scores.
    if (htmlTitle.length > 70) console.warn(`::warning::Check the HTML title of ${url}: ${htmlTitle}`)
    if (titles.has(htmlTitle)) console.warn(`::warning::${url} shares its title with ${titles.get(htmlTitle)}: ${htmlTitle}`)
    titles.set(htmlTitle, url)
    fingerprints.set(url, fingerprint(htmlTitle, description, appHtml))
  }
  const head = `
    <meta name="description" content="${esc(description)}" />
    <link rel="canonical" href="${url}" />
    <link rel="alternate" type="application/rss+xml" title="${esc(config.title)}: weekly posts" href="${FEED}" />

    <meta property="og:type" content="${ogType}" />
    <meta property="og:site_name" content="${esc(config.title)}" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${esc(image)}" />
    <meta property="og:image:width" content="${imageSize(image)[0]}" />
    <meta property="og:image:height" content="${imageSize(image)[1]}" />
    <meta property="og:image:alt" content="${esc(imageAlt)}" />

    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(title)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <meta name="twitter:image" content="${esc(image)}" />

    <!-- Cross-site chrome served by the index site: back bar, comments, analytics. -->
    <script src="${ORIGIN}/embed/back-bar.js" data-section="sports" data-read-next="cfb" async></script>
    <script src="${ORIGIN}/embed/giscus.js" async></script>
    <script src="${ORIGIN}/embed/analytics.js" async></script>

    <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
  </head>`
  let html = template
  // a team page names its team for the back-bar embed before the app runs (App.jsx keeps it after), so the bar's first draw is the team's
  if (subject) html = html.replace(/<html([^>]*)>/, `<html$1 data-dh-subject="${esc(subject)}">`)
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(htmlTitle)}</title>`)
  html = html.replace('</head>', head)
  // a static page keeps the styles and drops the app: main.jsx would otherwise hydrate the board over it
  if (body != null) {
    const before = html
    html = html.replace(/<script type="module"[^>]*><\/script>\s*/, '')
    if (html === before) throw new Error('prerender: could not find the app script tag to drop from a static page')
  }
  // embedded data main.jsx reads before hydrating (a team page's crowns, a games page's digests)
  const json = (id, v) => (v ? `<script type="application/json" id="${id}">${JSON.stringify(v).replace(/</g, '\\u003c')}</script>` : '')
  html = html.replace('<div id="root"></div>', `<div id="root">${appHtml}</div>${json('crowns-data', embed)}${json('digests-data', digests)}${json('season-data', season)}${json('breakers-data', breakers)}${json('front-data', front)}${body == null ? json('readnext-data', readNext.length ? readNext : null) : ''}`)
  return { html, appHtml }
}

const breadcrumb = (items) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })),
})
const webPage = (url, name, description) => ({
  '@type': 'WebPage', '@id': url, url, name, description,
  // the site a page is part of is this one, by its name: the cards and a credit say Streak King, not the domain
  isPartOf: { '@type': 'WebSite', url: SITE, name: config.title },
})
/** A ranked list for a leaderboard page: [name, url?][] in order. */
const itemList = (name, items) => ({
  '@type': 'ItemList', name, itemListOrder: 'https://schema.org/ItemListOrderAscending', numberOfItems: items.length,
  itemListElement: items.map(([item, url], i) => ({ '@type': 'ListItem', position: i + 1, name: item, ...(url ? { url } : {}) })),
})
const sportsTeam = (t) => ({ '@type': 'SportsTeam', name: t.name, sport: 'American Football', url: `${SITE}team/${t.id}/` })
/** A game as an event: its teams, its date, and the score once played. */
const sportsEvent = (key, url, played) => {
  const home = teams[key.home], away = teams[key.away]
  const ev = {
    '@type': 'SportsEvent', name: `${away.name} ${key.neutral ? 'vs' : 'at'} ${home.name}`, url, sport: 'American Football',
    startDate: isoDate(key.ep), homeTeam: sportsTeam(home), awayTeam: sportsTeam(away), competitor: [sportsTeam(home), sportsTeam(away)],
    eventStatus: 'https://schema.org/EventScheduled',
  }
  if (played) {
    const [hs, as] = scoreOf(played)
    ev.description = `Final: ${home.name} ${hs}, ${away.name} ${as}.`
  }
  return ev
}

// --- the builder (/build/): the default definition's board, its top ten as a list. The root is the front page (below, once the crowns are mined) ---
const todayEp = todayEpochDay()
// the root's title carries the head term; everywhere else config.title is the site's name
const ROOT_TITLE = `${config.title}: longest winning and losing streaks`
{
  const url = `${SITE}build/`
  const title = `Build your own college football streak · ${config.title}`
  const build = page({
    initial: {},
    url,
    title,
    description: config.description,
    // the board it shows, the default definition's, drawn by the worker with the day it's true on
    image: `${SITE}${boardCard('/build/', new URLSearchParams(), false)}`,
    imageAlt: `${config.title}: the longest all-time winning streaks against unranked opponents, on a dark leaderboard.`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        webPage(url, title, config.description),
        breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], ['Build your own streak', url]]),
        itemList('Longest all-time win streaks vs unranked opponents', allTimeBoard(DEFAULT_CHIPS, 'W', todayEp).slice(0, 10).map((r) => [`${teams[r.ti].name}: ${r.s.len} straight`, `${SITE}team/${teams[r.ti].id}/`])),
      ],
    },
  })
  fs.mkdirSync(path.join(ROOT, 'dist', 'build'), { recursive: true })
  fs.writeFileSync(path.join(ROOT, 'dist', 'build', 'index.html'), build.html)
}

// --- crowns: mined here, one file per team ---
const t0 = Date.now()
const [crownsActive, crownsAll, minedBroken] = await Promise.all([mineCrowns('active'), mineCrowns('all'), mineBroken()])
// three files per team: the active runs (a team page embeds them, a game page fetches each side's), the all-time ones (the
// All-time section's trivia pill fetches them) and the all-time simple list's runs (list.ts simpleRuns, with how many
// all-time trivia streaks there are: a team page embeds it, so crawlers read the section and "see more" is instant)
const allOf = (ti) => encodeCrowns('all', crownsAll.get(ti) ?? [])
const activeOf = (ti) => encodeCrowns('active', crownsActive.get(ti) ?? [])
const simpleCache = new Map()
const allSimpleOf = (ti) => simpleCache.get(ti) ?? simpleCache.set(ti, { ...encodeCrowns('all', simpleRuns(crownsAll.get(ti) ?? [])), trivia: standingCount(listCrowns(crownsAll.get(ti) ?? [], undefined, undefined, 'trivia')) }).get(ti)
fs.mkdirSync(path.join(ROOT, 'dist', 'crowns'), { recursive: true })
let crownBytes = 0
for (const ti of fbsNow) {
  const json = JSON.stringify(activeOf(ti))
  const jsonAll = JSON.stringify(allOf(ti))
  crownBytes += jsonAll.length
  fs.writeFileSync(path.join(ROOT, 'dist', 'crowns', `${teams[ti].id}.all.json`), jsonAll)
  crownBytes += json.length
  fs.writeFileSync(path.join(ROOT, 'dist', 'crowns', `${teams[ti].id}.json`), json)
  const jsonSimple = JSON.stringify(allSimpleOf(ti))
  crownBytes += jsonSimple.length
  fs.writeFileSync(path.join(ROOT, 'dist', 'crowns', `${teams[ti].id}.all.simple.json`), jsonSimple)
}
console.log(`mined crowns in ${Date.now() - t0}ms: ${fbsNow.size} teams, three files each under dist/crowns/, ${(crownBytes / 1e6).toFixed(2)} MB`)

// --- the raw mine, for the tests: mineRaw() reads this file instead of
// mining when STREAK_MINED names it (CI sets it for the build and the tests
// alike, so the suite reuses this build's mine). Stamped, so a file from
// another payload is ignored ---
{
  const t1 = Date.now()
  const file = path.resolve(process.env.STREAK_MINED ?? path.join(ROOT, 'data/build/mined.json'))
  const json = JSON.stringify(encodeMined(await mineRaw()))
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, json)
  console.log(`raw mine written to ${path.relative(ROOT, file)} in ${Date.now() - t1}ms: ${(json.length / 1e6).toFixed(0)} MB`)
}

// --- the schedule's digests: every completed week's broken streaks, the
// coming week's at-risk ones, the streak on the line in each game; one
// file, embedded in the games pages and fetched when the schedule opens ---
// the list rule's rows per team, for the build's pick of the streak most on the line in each game
const listedCache = new Map()
const listedActive = (ti) => listedCache.get(ti) ?? listedCache.set(ti, listCrowns(crownsActive.get(ti) ?? [])).get(ti)
const digestsFile = encodeDigests(buildDigests(todayEpochDay(), minedBroken, (ti) => crownsActive.get(ti) ?? [], listedActive))
// rendered from the decoded file, so the hydrate matches
const digests = decodeDigests(digestsFile)
fs.mkdirSync(path.join(ROOT, 'dist', 'games'), { recursive: true })
fs.writeFileSync(path.join(ROOT, 'dist', 'games', 'digests.json'), JSON.stringify(digestsFile))

// --- the season files: what each game ended (its leaders' runs) and who it
// made a leader, one file per season (seasons.ts); a games page or a game
// page embeds the slice it shows ---
const seasonRows = buildSeasons(minedBroken)
let seasonGames = 0
for (const [season, rows] of seasonRows) {
  fs.writeFileSync(path.join(ROOT, 'dist', 'games', `${season}.json`), JSON.stringify(encodeSeason(rows)))
  seasonGames += rows.games.size
}
console.log(`season files: ${seasonRows.size} seasons under dist/games/, ${seasonGames} games with rows`)
// the season's rows for just these games, as the file encodes them, and decoded for the render
const seasonSlice = (season, keys) => {
  const rows = seasonRows.get(season)
  const games = new Map()
  for (const k of keys) if (rows?.games.has(k)) games.set(k, rows.games.get(k))
  // a slice: a game the slice lacks may still have rows in the file, and the app fetches it then
  const file = encodeSeason({ season, builtAt: P.builtAt, games, complete: false })
  return { file, rows: decodeSeason(file) }
}
const currentWeeks = seasonWeeks(P.currentSeason)
const weekKeys = (wk) => (currentWeeks.find((w) => w.wk === wk)?.games ?? []).map((g) => keyString(g.key))
// --- the front page (/): each team's best streak on the line this week, the first ten (front.ts). The file keeps each team's
// best few runs, so the tuner has rows to reorder; the root embeds it and renders from the decoded file, so the hydrate matches ---
const frontFile = encodeFront([...fbsNow].map((ti) => [ti, frontRuns(ti, crownsActive.get(ti) ?? [], builtEpochDay)]))
fs.writeFileSync(path.join(ROOT, 'dist', 'front.json'), JSON.stringify(frontFile))
const frontDecoded = decodeFront(frontFile)
const frontRows = frontList(frontDecoded, builtEpochDay)
// a row's next game in words, as the page says it
const frontSub = (r) => { const w = nextWords(frontNext(r.ti, r.s, builtEpochDay)); return `since ${r.s.since} · ${w.lead}${w.words ? ` ${w.words}` : ''}${w.tail ? ` · ${w.tail}` : ''}` }
const frontOn = frontRows.filter((r) => frontNext(r.ti, r.s, builtEpochDay).kind === 'on').length
{
  const claims = frontRows.map((r) => frontClaim(r.ti, r.s))
  const description = frontRows.length
    ? `${frontHeading()}: ${claims.slice(0, 3).join('. ')}. Every college football streak you can possibly think of.`
    : config.description
  const root = page({
    initial: { front: true, frontRuns: frontDecoded },
    front: frontFile,
    url: SITE,
    title: ROOT_TITLE,
    description,
    image: `${SITE}${FRONT_CARD}`,
    imageAlt: `${frontHeading()}: the college football streaks this week's games can end, on a dark leaderboard.`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        webPage(SITE, ROOT_TITLE, description),
        breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE]]),
        itemList(`${frontHeading()}: college football streaks`, frontRows.map((r, i) => [claims[i], `${SITE}team/${teams[r.ti].id}/`])),
      ],
    },
  })
  fs.writeFileSync(OUT, root.html)
  const words = root.appHtml.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length
  console.log(`front page: ${frontRows.length} streaks, ${frontOn} on the line; prerendered ${(root.appHtml.length / 1024).toFixed(0)}KB into #root (~${words} words); dist/front.json ${(JSON.stringify(frontFile).length / 1024).toFixed(0)}KB`)
}
console.log(`digests: ${Object.keys(digests.broken).length} weeks of broken streaks, ${digests.atRisk ? `week ${digests.atRisk.wk} at risk (${digests.atRisk.rows.length} rows)` : 'nothing at risk'}, ${Object.keys(digests.onLine).length} games with a streak on the line`)

// --- the schedule: every scheduled game, by week ---
{
  const url = `${SITE}games/`
  const title = `This week's college football games and the streaks at stake · ${config.title}`
  const description = `Every scheduled FBS game this week, with the line and the streak most on the line in it; every past week's results and the streaks they broke.`
  const first = slateWeek() ?? currentWeeks.at(-1)?.wk
  const slice = seasonSlice(P.currentSeason, weekKeys(first))
  const { html } = page({
    initial: { games: true, digests, seasonRows: slice.rows },
    digests: digestsFile,
    season: slice.file,
    url,
    title,
    description,
    image: `${SITE}og.png`,
    imageAlt: config.ogImageAlt,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [webPage(url, title, description), breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], ['Games', url]])],
    },
  })
  fs.mkdirSync(path.join(ROOT, 'dist', 'games'), { recursive: true })
  fs.writeFileSync(path.join(ROOT, 'dist', 'games', 'index.html'), html)
}

// --- one page per completed week: its broken streaks, with its own preview ---
// GitHub Pages ignores query strings, so a shareable week lives at its own
// path, /games/week/<n>/. Its image is the share worker's, drawn from the
// rows this build writes to dist/share/weekly.json (below), so a fresh week
// has a card the moment the site deploys.
// the front page's rows for its card (the worker's og.png?front=1)
const weekly = { builtAt: P.builtAt, broken: {}, atRisk: null, front: { heading: frontHeading(), on: frontOn, rows: frontRows.map((r) => ({ count: `${r.s.len}${r.s.unsure ? '†' : ''}`, team: teams[r.ti].id, bad: baseDir(r.s.dir) === 'L' || r.s.dir === 'N', claim: frontClaim(r.ti, r.s), sub: frontSub(r) })) } }
// a broken run or an at-risk one as a card row: the count, the team, the claim, the small print
const wordsOf = (chips) => chips.map(chipLabel).join(' · ')
const PAST = { W: 'had won', L: 'had lost', C: 'had covered', N: 'had missed' }
const PRESENT = { W: 'has won', L: 'has lost', C: 'has covered', N: 'has missed' }
// a broken run's small print, as BrokenRow.jsx words it: what it was, since when, the game that ended it
const brokenSub = (b) => `${everText(b) ?? (b.tied > 1 ? 'was tied for the longest active streak' : 'was the longest active streak')} · since ${b.since} · ${enderWords(b)}`
const enderWords = (b) => {
  const g = b.ender
  const opp = teams[g.oppIdx]?.name ?? '?'
  if (b.dir === 'C' || b.dir === 'N') return `${g.cover === 'P' ? 'pushed' : g.cover === 'W' ? 'covered' : 'didn’t cover'} vs ${opp}`
  if (g.r === 'T') return `tied ${opp} ${g.us}–${g.them}`
  return g.r === 'W' ? `beat ${opp} ${g.us}–${g.them}` : `lost to ${opp} ${g.them}–${g.us}`
}
// one page per week the schedule can open on: a completed week's broken
// runs and results, a scheduled week's at-risk streaks and games
const weekUrls = []
const weekNums = new Set(scheduledGames().map((g) => g.wk))
for (const w of completedWeeks()) if (w.wk != null) weekNums.add(w.wk)
for (const n of [...weekNums].sort((a, b) => a - b)) {
  // the week's digest under the shipped knobs, as the page shows it
  const broken = digests.broken[n] ? brokenDigest(digests.broken[n]) : null
  if (broken) weekly.broken[n] = {
    wk: broken.wk, lo: broken.lo, hi: broken.hi, ofNote: broken.list.length, total: broken.list.length + broken.more.length,
    rows: broken.list.map((b) => ({
      count: `${b.len}${b.unsure ? '†' : ''}`, team: teams[b.ti].id, bad: baseDir(b.dir) === 'L' || b.dir === 'N',
      claim: `${teams[b.ti].name} ${PAST[baseDir(b.dir)]} ${b.len}${b.unsure ? '†' : ''} straight${marginWords(b.dir)}${b.chips.length ? ` ${wordsOf(b.chips)}` : ''}`,
      sub: brokenSub(b),
    })),
  }
  const url = `${SITE}games/week/${n}/`
  const title = broken
    ? `Streaks broken in Week ${n} of the ${SEASON} college football season · ${config.title}`
    : `Week ${n} ${SEASON} college football games and the streaks at stake · ${config.title}`
  const top = broken ? broken.list.slice(0, 3).map((b) => brokenClaim(b)) : []
  const total = broken ? broken.list.length + broken.more.length : 0
  const description = top.length
    ? `${top.join('. ')}.${total > top.length ? ` ${total - top.length} more streaks ended in Week ${n}.` : ''} Every Week ${n} result, and what each game broke.`
    : `Every Week ${n} college football game of ${SEASON}, with the line and the streaks each puts at risk.`
  const slice = seasonSlice(P.currentSeason, weekKeys(n))
  const { html } = page({
    initial: { games: true, bwk: n, digests, seasonRows: slice.rows },
    digests: digestsFile,
    season: slice.file,
    url,
    title,
    description,
    image: broken ? `${SITE}${weekCard('broken', n)}` : `${SITE}og.png`,
    imageAlt: broken ? `The streaks broken in Week ${n}, on a dark leaderboard.` : `${config.title}: the default board.`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        webPage(url, title, description),
        breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], ['Games', `${SITE}games/`], [`Week ${n}`, url]]),
        ...(broken ? [itemList(`Streaks broken in Week ${n}, ${SEASON}`, broken.list.slice(0, 10).map((b) => [brokenClaim(b), `${SITE}team/${teams[b.ti].id}/`]))] : []),
      ],
    },
  })
  const dir = path.join(ROOT, 'dist', 'games', 'week', String(n))
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'index.html'), html)
  weekUrls.push(url)
}
console.log(`prerendered ${weekUrls.length} week pages under dist/games/week/`)

// --- the week's at-risk streaks, at their own address, with their own preview ---
{
  const risk = digests.atRisk ? { ...digests.atRisk, ...atRiskWeek(digests.atRisk) } : null
  if (risk) {
    const { wk } = risk
    const url = `${SITE}games/at-risk/`
    const title = `College football streaks at stake in Week ${wk} (${SEASON}) · ${config.title}`
    const rows = risk.list.map((r) => ({
      count: `${r.s.len}${r.s.unsure ? '†' : ''}`, team: teams[r.ti].id, bad: baseDir(r.s.dir) === 'L' || r.s.dir === 'N',
      claim: `${teams[r.ti].name} ${PRESENT[baseDir(r.s.dir)]} ${r.s.len}${r.s.unsure ? '†' : ''} straight${marginWords(r.s.dir)}${r.s.chips.length ? ` ${wordsOf(r.s.chips)}` : ''}`,
      sub: `${Math.round(100 * r.p)}% to end · ${monthDay(r.row.ep)} ${siteWord(r.row)} ${teams[r.row.oppIdx]?.name ?? '?'} ${spreadText(r.row.sp)}`,
    }))
    weekly.atRisk = { wk, lo: risk.lo, hi: risk.hi, rows, total: risk.list.length + risk.more.length }
    const top = rows.slice(0, 3).map((r) => `${r.claim}, ${r.sub.split(' · ')[0]}`)
    const description = `${top.join('. ')}. Every longest active streak Week ${wk}'s college football games can end, ranked by the odds from the line.`
    const slice = seasonSlice(P.currentSeason, weekKeys(wk))
    const { html } = page({
      initial: { games: true, risk: true, digests, seasonRows: slice.rows },
      digests: digestsFile,
      season: slice.file,
      url,
      title,
      description,
      image: `${SITE}${weekCard('risk', wk)}`,
      imageAlt: `Week ${wk}'s streaks most at risk, on a dark leaderboard.`,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          webPage(url, title, description),
          breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], ['Games', `${SITE}games/`], ['At risk', url]]),
          itemList(`Streaks at stake in Week ${wk}, ${SEASON}`, rows.slice(0, 10).map((r) => [r.claim, `${SITE}team/${r.team}/`])),
        ],
      },
    })
    const dir = path.join(ROOT, 'dist', 'games', 'at-risk')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'index.html'), html)
    weekUrls.push(url)
    console.log(`prerendered the at-risk page: week ${wk}, ${rows.length} rows`)
  }
}

// --- one page per game of the running season: what it ended and who it made
// a leader, or what it puts on the line; with its own head. Older games
// have no file: GitHub Pages answers their addresses with the app shell
// (dist/404.html, below) as a 404, and the share worker lets that through ---
const gameUrls = []
{
  // The old /team/<id>/?vs= links open a scheduled meeting, else that team's next game (url.ts).
  weekly.matchups = {}
  for (const g of scheduledGames()) {
    const k = keyString(g)
    for (const { ti, row } of g.sides) {
      const byOpp = weekly.matchups[teams[ti].id] ??= {}
      byOpp.next ??= k
      if (fbsNow.has(row.oppIdx)) byOpp[teams[row.oppIdx].id] ??= k
    }
  }
  const side = (ti) => ({ name: teams[ti].name, espn: teams[ti].espn ?? null })
  const numberOf = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`
  let n = 0
  for (const week of currentWeeks) {
    for (const item of week.games) {
      const key = item.key
      const ks = keyString(key)
      const slice = seasonSlice(P.currentSeason, [ks])
      const raw = slice.rows.games.get(ks) ?? { ended: [], leaders: [] }
      // the game's rows as the page lists them (the list rule, shipped knobs)
      const ended = listBroken(raw.ended).filter((r) => !r.subStreak)
      const leaders = listLeaders(raw.leaders).filter((r) => !r.subStreak)
      const away = teams[key.away].name, home = teams[key.home].name
      const at = key.neutral ? 'vs' : 'at'
      const url = `${SITE}${gamePath(key)}`
      const when = dateOf(key.ep)
      const matchup = `${away} ${at} ${home}`
      const card = {
        away: side(key.away), home: side(key.home), neutral: key.neutral,
        when, rivalry: rivalryOf(teams[key.away].id, teams[key.home].id)?.name ?? null,
        score: null, line: null, label: '', claim: null, detail: null,
      }
      let title, description, imageAlt
      if (item.played) {
        card.score = scoreOf(item.played)
        const [hs, as] = card.score
        const winner = hs > as ? `${home} ${hs}, ${away} ${as}` : as > hs ? `${away} ${as}, ${home} ${hs}` : `${away} ${as}, ${home} ${hs} (tie)`
        title = `${winner} (${when}) · ${config.title}`
        const claims = [
          ...ended.slice(0, 3).map(brokenClaim),
          ...leaders.slice(0, 2).map((l) => `${teams[l.ti].name} took the lead with ${l.len}${l.unsure ? '†' : ''} straight ${gamesWord(l.dir, l.len)}${l.chips.length ? ` ${wordsOf(l.chips)}` : ''}`),
        ]
        card.label = `${numberOf(ended.length, 'streak')} broken${leaders.length ? ` · ${numberOf(leaders.length, 'new leader')}` : ''}`
        card.claim = claims[0] ?? null
        card.detail = ended.length > 1 ? `+${numberOf(ended.length - 1, 'more broken streak')}` : !ended.length && leaders.length > 1 ? `+${numberOf(leaders.length - 1, 'more new leader')}` : null
        description = claims.length
          ? `${claims.join('. ')}. Every streak this college football game ended, and every field it handed a new leader.`
          : `${matchup}, ${when}: no streak that led its field ended in this college football game.`
        imageAlt = `Final: ${winner}. ${card.label}.`
      } else {
        const g = item.scheduled
        title = `${matchup}, ${when}: streaks on the line · ${config.title}`
        const top = digests.onLine[g.i]
        const line = lineText(g)
        card.line = line && `${line} · line as of ${monthDay(builtEpochDay)}`
        card.label = `${numberOf(top?.n ?? 0, 'streak')} on the line`
        card.claim = top ? frontClaim(top.ti, top.s) : null
        card.detail = top ? `Since ${top.s.since}${top.n > 1 ? ` · +${top.n - 1} more on the line` : ''}` : null
        description = `${card.claim ? `${card.claim}. ` : ''}Every streak on the line for ${matchup}, ${when}.`
        imageAlt = `${matchup}, ${when}: ${card.label}.`
      }
      // Give unfurlers a fresh image URL when the line, streak or final changes.
      const cardJson = JSON.stringify(card)
      const rev = createHash('sha256').update(cardJson).digest('hex').slice(0, 12)
      const { html } = page({
        initial: { game: key, gameRev: rev, seasonRows: slice.rows },
        season: slice.file,
        url,
        title,
        htmlTitle: title.split(' · ')[0].length > 70 ? `${matchup}, ${when}` : undefined,
        description,
        image: `${SITE}${gameCard(ks, rev)}`,
        imageAlt: `${imageAlt}${card.claim ? ` ${card.claim}.` : ''}`,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [webPage(url, title, description), breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], ['Games', `${SITE}games/`], [`${away} ${at} ${home}`, url]]), sportsEvent(key, url, item.played)],
        },
      })
      const dir = path.join(ROOT, 'dist', gamePath(key))
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, 'index.html'), html)
      fs.writeFileSync(path.join(dir, 'card.json'), cardJson)
      gameUrls.push(url)
      n++
    }
  }
  console.log(`prerendered ${n} game pages under dist/game/`)
}

// --- the app shell for an address with no file (an older game's page, a
// past season's streak-breakers): GitHub Pages serves 404.html for it and the
// app boots on the address; the share worker turns a past season's
// streak-breakers into a 200 with the page's own head, and leaves an older
// game's 404 as it is ---
{
  const { html } = page({
    shell: true,
    initial: {},
    url: SITE,
    title: config.title,
    description: config.description,
    image: `${SITE}og.png`,
    imageAlt: config.ogImageAlt,
    jsonLd: { '@context': 'https://schema.org', '@graph': [webPage(SITE, config.title, config.description)] },
  })
  fs.writeFileSync(path.join(ROOT, 'dist', '404.html'), html)
}

// --- share metadata for the Cloudflare worker (workers/share): the words a
// definition URL needs that the chip catalog alone can't supply ---
{
  const meta = {
    site: config.title,
    teams: Object.fromEntries(teams.filter((t) => t.major).map((t) => [t.id, t.name])),
    // a game address can name a never-major opponent; the worker words it from here
    others: Object.fromEntries(teams.filter((t) => !t.major).map((t) => [t.id, t.name])),
    mascots: P.mascots ?? [],
    colors: P.colors ?? [],
  }
  fs.mkdirSync(path.join(ROOT, 'dist', 'share'), { recursive: true })
  fs.writeFileSync(path.join(ROOT, 'dist', 'share', 'meta.json'), JSON.stringify(meta))
  // the cards' rows (broken, at-risk, the breakers) go to dist/share/weekly.json once the breakers' are in (below)
  // the worker's og.png route runs the site's own model; publish the payload it reads
  fs.copyFileSync(path.join(ROOT, 'src', 'data', 'payload.json'), path.join(ROOT, 'dist', 'share', 'payload.json'))
  console.log(`share meta: ${Object.keys(meta.teams).length} teams, ${meta.mascots.length} mascot kinds; payload copied for the og worker`)
}

// --- the streak-breakers: the running season's breaks by the team that made them, one file and one page ---
// the same rows the schedule and the game pages read, so a game's count holds every break credited here
const breakers = breakersFromSeason(seasonRows.get(P.currentSeason), P.currentSeason)
const breakersFile = encodeBreakers(breakers)
const breakerUrls = []
fs.mkdirSync(path.join(ROOT, 'dist', 'breakers'), { recursive: true })
fs.writeFileSync(path.join(ROOT, 'dist', 'breakers', `${P.currentSeason}.json`), JSON.stringify(breakersFile))
{
  const ranking = breakRanking(breakers)
  const url = `${SITE}breakers/`
  const title = `Top Streak-Breakers ${P.currentSeason} · ${config.title}`
  const top = ranking.slice(0, 3).map((s, i) => `${i + 1}. ${teams[s.ti].name} (${s.n})`).join(', ')
  const description = ranking.length
    ? `The college football teams that broke the biggest streaks in ${P.currentSeason}, by Streak King Rank: ${top}. Every all-time longest and longest active streak a team ended by beating its owner.`
    : `The college football teams that break the biggest streaks: every all-time longest and longest active streak a team ended by beating its owner.`
  const { html } = page({
    initial: { breakers: true, breaks: decodeBreakers(breakersFile) },
    breakers: breakersFile,
    url, title, description,
    image: `${SITE}${breakersCard(P.currentSeason, true, null)}`, imageAlt: `The ${P.currentSeason} streak-breakers, on a dark leaderboard.`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        webPage(url, title, description),
        breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], ['Streak-breakers', url]]),
        itemList(`Top Streak-Breakers ${P.currentSeason}`, ranking.slice(0, 10).map((s) => [`${teams[s.ti].name}: ${s.n} streak${s.n === 1 ? '' : 's'} broken`, `${SITE}breakers/${teams[s.ti].id}/`])),
      ],
    },
  })
  fs.writeFileSync(path.join(ROOT, 'dist', 'breakers', 'index.html'), html)
  // the cards' rows: the leaderboard's top, and each breaker's own top breaks (the worker's og.png?breakers= and ?breaker=)
  weekly.breakers = {
    season: P.currentSeason, teams: ranking.length,
    rows: ranking.slice(0, 7).map((s, i) => ({
      count: String(s.n), team: teams[s.ti].id, bad: false,
      claim: `${i + 1}. ${teams[s.ti].name}`,
      sub: `${s.by.alltime} all-time · ${s.by.leading} longest active`,
      // whose streaks, a chip each, the most first
      vs: s.victims.slice(0, 4).map(([v, n]) => [teams[v].id, n]),
    })),
  }
  weekly.breaker = {}
  // one page per breaker: its broken streaks, at /breakers/<id>/, with its own card
  for (const s of ranking) {
    const t = teams[s.ti]
    const rows = breakRows(listBreaks(breakers.teams.get(s.ti) ?? [])).filter((b) => !b.subStreak)
    weekly.breaker[t.id] = {
      season: P.currentSeason, name: t.name, n: s.n, rank: breakers.ranks.get(s.ti) ?? 0,
      rows: rows.slice(0, 7).map((b) => ({ count: `${b.len}${b.unsure ? '†' : ''}`, team: teams[b.ti].id, bad: false, claim: brokenClaim(b), sub: brokenSub(b) })),
    }
    const url = `${SITE}breakers/${t.id}/`
    const title = `Streaks ${t.name} broke in ${P.currentSeason} · ${config.title}`
    const top = rows.slice(0, 3).map((b) => brokenClaim(b))
    const description = `${t.name} ended ${s.n} all-time longest or longest active streak${s.n === 1 ? '' : 's'} by winning this season, Streak King Rank #${breakers.ranks.get(s.ti)}: ${top.join('. ')}.`
    // rendered from the decoded file the page embeds (rounded scores and odds), so the hydrate matches
    const sliceFile = encodeBreakers(breakersSlice(breakers, s.ti))
    const { html } = page({
      initial: { breakers: true, breaker: s.ti, breaks: decodeBreakers(sliceFile) },
      breakers: sliceFile,
      url, title, description,
      image: `${SITE}${breakersCard(P.currentSeason, true, t.id)}`, imageAlt: `The streaks ${t.name} broke in ${P.currentSeason}, on a dark leaderboard.`,
      jsonLd: { '@context': 'https://schema.org', '@graph': [webPage(url, title, description), breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], ['Streak-breakers', `${SITE}breakers/`], [t.name, url]])] },
    })
    const dir = path.join(ROOT, 'dist', 'breakers', t.id)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'index.html'), html)
    breakerUrls.push(url)
  }
  fs.writeFileSync(path.join(ROOT, 'dist', 'share', 'weekly.json'), JSON.stringify(weekly))
  console.log(`breakers: ${ranking.length} teams broke a streak in ${P.currentSeason}, ${ranking.reduce((a, s) => a + s.n, 0)} breaks; the page, ${breakerUrls.length} team pages and the file under dist/breakers/`)
}

// --- one page per current FBS team ---
const board = allTimeBoard(DEFAULT_CHIPS, 'W', todayEp)
const urls = [SITE, `${SITE}build/`, `${SITE}games/`, `${SITE}breakers/`, ...breakerUrls, ...weekUrls, ...gameUrls]
let teamPages = 0
for (const ti of [...fbsNow].sort((a, b) => teams[a].name.localeCompare(teams[b].name))) {
  const t = teams[ti]
  const row = board.find((r) => r.ti === ti)
  const url = `${SITE}team/${t.id}/`
  // the title is the fact people type ("alabama win streak"), with the all-time half said outright
  const since = windowStartOf(ti)
  const title = `${t.name} win streaks and losing streaks: active and all-time, since ${since} · ${config.title}`
  const tail = `${t.name}'s record, next game, and every streak it leads in college football, active or all-time, under any definition, since ${since}.`
  const description = row ? `${claim(row, DEFAULT_CHIPS, 'W')} ${tail}` : tail
  const hasImage = fs.existsSync(path.join(ROOT, 'public', 'og', 'team', `${t.id}.png`))
  const { html } = page({
    // rendered from the same decoded file the page embeds, so the hydrate matches
    initial: { page: ti, crowns: { active: decodeCrowns(activeOf(ti)).rows, allSimple: { rows: decodeCrowns(allSimpleOf(ti)).rows, trivia: allSimpleOf(ti).trivia }, all: null }, breaks: decodeBreakers(encodeBreakers(breakersSlice(breakers, ti))) },
    embed: { active: activeOf(ti), allSimple: allSimpleOf(ti) },
    breakers: encodeBreakers(breakersSlice(breakers, ti)),
    readNext: bakeReadNext(readNextTeams.get(ti), readNextNational),
    subject: `team:${punSlug(t.id)}`,
    htmlTitle: `${t.name} football: winning and losing streaks since ${since}`,
    url,
    title,
    description,
    image: hasImage ? `${SITE}${teamCard(t.id)}` : `${SITE}og.png`,
    imageAlt: hasImage ? `${t.name}'s longest streaks, on a dark leaderboard.` : config.ogImageAlt,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [webPage(url, title, description), breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], [t.name, url]]), sportsTeam(t)],
    },
  })
  const dir = path.join(ROOT, 'dist', 'team', t.id)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'index.html'), html)
  urls.push(url)
  teamPages++
}
console.log(`prerendered ${teamPages} team pages under dist/team/`)

// --- two pages per team, its streaks by opponent (asTeam.ts): who has
// beaten it the most times in a row (its all-time losing streaks against
// each opponent) and which teams it has beaten the most times in a row; the
// board as that team, with the question as the h1 and the answer in a
// sentence. The card is the worker's board card for the team ---
const llmsAs = [] // each team's two pages and their lead sentences, for llms.txt below
{
  let n = 0
  for (const ti of [...fbsNow].sort((a, b) => teams[a].name.localeCompare(teams[b].name))) {
    const t = teams[ti]
    const since = windowStartOf(ti)
    const pages = {}
    for (const dir of Object.keys(AS_SLUGS)) {
      const rows = asBoard(ti, [], dir, 'all', todayEp)
      const url = `${SITE}${asPath(t.id, dir)}`
      const lead = asLead(t.name, dir, leadRows(rows.map((r) => ({ ...r, ti: r.vs })), (x) => teams[x].name), since)
      const h1 = asH1(t.name, dir)
      const title = `${asTitle(t.name, dir, since)} · ${config.title}`
      const description = `${lead ? `${lead} ` : ''}${asDescription(t.name, dir, since)}`
      // the top opponents, once each (an all-time board has a row per run)
      const top = []
      for (const r of rows) { if (top.length < 10 && !top.some((x) => x.vs === r.vs)) top.push(r) }
      const { html } = page({
        initial: { as: ti, asDir: dir },
        htmlTitle: h1,
        url, title, description,
        // the head escapes the image's & (it wrote &amp;amp; here until 2026-11-30, so the losing page's card was the winning one's)
        image: `${SITE}${boardCard(`/${asPath(t.id, dir)}`, new URLSearchParams(), false)}`,
        imageAlt: `${h1} ${t.name}'s streaks by opponent, on a dark leaderboard.`,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            webPage(url, title, description),
            breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], [t.name, `${SITE}team/${t.id}/`], [h1, url]]),
            itemList(h1, top.map((r) => [`${teams[r.vs].name}: ${r.s.len}${r.s.unsure ? '†' : ''} straight`, fbsNow.has(r.vs) ? `${SITE}team/${teams[r.vs].id}/` : null])),
          ],
        },
      })
      const dir_ = path.join(ROOT, 'dist', asPath(t.id, dir))
      fs.mkdirSync(dir_, { recursive: true })
      fs.writeFileSync(path.join(dir_, 'index.html'), html)
      urls.push(url)
      pages[dir] = { url, lead, h1 }
      n++
    }
    llmsAs.push({ name: t.name, ...pages })
  }
  console.log(`prerendered ${n} by-opponent pages under dist/team/<id>/`)
}

// --- a page per series (series.ts), from each side: two FBS teams that have
// met SERIES_MIN times, "Alabama vs Tennessee all-time record", the record
// from the first meeting jhowell.net has. The card is the worker's series card ---
const llmsSeries = [] // each series once, from the side that leads it, for llms.txt below
{
  let n = 0
  for (const ti of [...fbsNow].sort((a, b) => teams[a].name.localeCompare(teams[b].name))) {
    for (const { oi } of seriesOpponents(ti)) {
      const s = seriesOf(ti, oi)
      const t = teams[ti], o = teams[oi]
      const url = `${SITE}${seriesPath(t.id, o.id)}`
      const lead = seriesLead(t.name, o.name, s.rec, s.games.length, s.since, s.now, s.games[s.games.length - 1])
      const h1 = seriesH1(t.name, o.name)
      // what the rivalry is called, "Iron Bowl": in the title, the description and the llms.txt line
      const rivalry = rivalryOf(t.id, o.id), kicker = seriesKicker(rivalry)
      const title = `${seriesTitle(t.name, o.name, s.rec, s.since, rivalry)} · ${config.title}`
      const description = seriesDescription(lead, t.name, o.name, rivalry)
      const { html } = page({
        initial: { series: { ti, oi } },
        htmlTitle: matchupTitle(t.name, o.name, kicker),
        url, title, description,
        image: `${SITE}${seriesCard(t.id, o.id)}`,
        imageAlt: `${h1}: ${t.name} and ${o.name}'s record, and their last ten games, on a dark board.`,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            webPage(url, title, description),
            breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], [t.name, `${SITE}team/${t.id}/`], [h1, url]]),
          ],
        },
      })
      const dir_ = path.join(ROOT, 'dist', seriesPath(t.id, o.id))
      fs.mkdirSync(dir_, { recursive: true })
      fs.writeFileSync(path.join(dir_, 'index.html'), html)
      urls.push(url)
      if (s.rec[0] > s.rec[1] || (s.rec[0] === s.rec[1] && t.name < o.name)) llmsSeries.push({ h1: kicker ? `${h1} (${kicker})` : h1, url, lead })
      n++
    }
  }
  console.log(`prerendered ${n} series pages under dist/team/<id>/vs/`)
}

// --- the named definition pages (landing.ts): the board on each, at its
// own path, titled the way people search for it; its card is the worker's
// board card for the definition ---
const llmsBoards = [] // each page's h1, address and lead sentence, for llms.txt below
{
  let n = 0
  for (const l of LANDINGS) {
    const v = landingView(l)
    const board = v.scope === 'all' ? allTimeBoard(v.active, v.dir, todayEp) : activeBoard(v.active, v.dir, todayEp)
    const rows = board.slice(0, 10)
    const url = `${SITE}${l.slug}/`
    const title = `${l.title} (${l.scope === 'all' ? `since ${l.since}` : SEASON}) · ${config.title}`
    const lead = leadSentence(l, leadRows(board, (ti) => teams[ti].name))
    const description = `${lead ? `${lead} ` : ''}${l.description}`
    const { html } = page({
      initial: { landing: l.slug },
      htmlTitle: boardTitle(l),
      url, title, description,
      image: `${SITE}${boardCard(`/${l.slug}/`, new URLSearchParams(), false)}`,
      imageAlt: `${l.h1}, on a dark leaderboard.`,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          webPage(url, title, description),
          breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], [l.h1, url]]),
          itemList(l.h1, rows.map((r) => [`${teams[r.ti].name}: ${r.s.len}${r.s.unsure ? '†' : ''} straight`, `${SITE}team/${teams[r.ti].id}/`])),
        ],
      },
    })
    const dir = path.join(ROOT, 'dist', l.slug)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'index.html'), html)
    urls.push(url)
    llmsBoards.push({ l, url, lead })
    n++
  }
  console.log(`prerendered ${n} named definition pages`)
}

// --- every past season's schedule, one page per week (/games/<season>/week/<n>/)
// and one for the season (/games/<season>/, its first week): the week's
// results and the streaks they broke, from the season file ---
{
  let n = 0
  const PAST_SEASONS = seasons().filter((se) => se !== SEASON)
  for (const se of PAST_SEASONS) {
    const weeks = seasonWeeks(se)
    if (!weeks.length) continue
    for (const [i, w] of weeks.entries()) {
      const slice = seasonSlice(se, w.games.map((g) => keyString(g.key)))
      const broken = brokenFromRows(slice.rows, w)
      const top = broken ? broken.list.slice(0, 3).map((b) => brokenClaim(b)) : []
      const total = broken ? broken.list.length + broken.more.length : 0
      // the season's own address is its first week, rendered as the app opens it (no week in the path)
      for (const root of i === 0 ? [false, true] : [false]) {
        const url = root ? `${SITE}games/${se}/` : `${SITE}games/${se}/week/${w.wk}/`
        const title = root
          ? `${se} college football season: every week's games and the streaks they broke · ${config.title}`
          : `Week ${w.wk}, ${se} college football: the games and the streaks they broke · ${config.title}`
        const description = top.length
          ? `${top.join('. ')}.${total > top.length ? ` ${total - top.length} more streaks ended in Week ${w.wk} of ${se}.` : ''} Every Week ${w.wk} game with a current FBS team, and what each one broke.`
          : `Every Week ${w.wk} game of the ${se} college football season with a current FBS team, and the streaks each one ended.`
        const { html } = page({
          initial: { games: true, bwk: root ? null : w.wk, season: se, seasonRows: slice.rows },
          htmlTitle: root ? `${se} college football season: scores and streaks broken` : `Week ${w.wk}, ${se} college football: scores and streaks broken`,
          season: slice.file,
          url, title, description,
          image: `${SITE}og.png`,
          imageAlt: config.ogImageAlt,
          jsonLd: {
            '@context': 'https://schema.org',
            '@graph': [
              webPage(url, title, description),
              breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], ['Games', `${SITE}games/`], [String(se), `${SITE}games/${se}/`], ...(root ? [] : [[`Week ${w.wk}`, url]])]),
              ...(broken?.list.length ? [itemList(`Streaks broken in Week ${w.wk}, ${se}`, broken.list.slice(0, 10).map((b) => [brokenClaim(b), `${SITE}team/${teams[b.ti].id}/`]))] : []),
            ],
          },
        })
        const dir = root ? path.join(ROOT, 'dist', 'games', String(se)) : path.join(ROOT, 'dist', 'games', String(se), 'week', String(w.wk))
        fs.mkdirSync(dir, { recursive: true })
        fs.writeFileSync(path.join(dir, 'index.html'), html)
        urls.push(url)
        n++
      }
    }
  }
  console.log(`prerendered ${n} past-season week pages (${PAST_SEASONS.length} seasons)`)
}

// --- the weekly posts (content/posts/*.md): static pages with the site's
// styles and no app, an index, and the feed ---
const posts = readPosts(path.join(ROOT, 'content', 'posts'))
{
  const chevron = '<svg viewBox="0 0 8 12" width="7" height="11" aria-hidden="true"><path d="M7 1 2 6l5 5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>'
  const bar = `<div class="tpg-bar"><a class="crumb" href="${SITE}">${chevron} Streak King</a><a class="crumb" href="${SITE}blog/">All posts</a></div>`
  const foot = `<footer><a href="${ORIGIN}/">drewhoover.com</a> · <a href="${SITE}">Streak King</a> · <a href="${SITE}games/">this week's games</a> · <a href="${FEED}">RSS</a></footer>`
  const person = { '@type': 'Person', name: 'Drew Hoover', url: `${ORIGIN}/` }
  for (const [i, p] of posts.entries()) {
    const url = `${SITE}blog/${p.slug}/`
    const newer = posts[i - 1], older = posts[i + 1]
    const nav = newer || older
      ? `<nav class="post-nav">${older ? `<a href="${SITE}blog/${older.slug}/">← ${esc(older.title)}</a>` : '<span></span>'}${newer ? `<a href="${SITE}blog/${newer.slug}/">${esc(newer.title)} →</a>` : ''}</nav>`
      : ''
    const body = `<main class="post">${bar}<article><h1 class="post-h1">${esc(p.title)}</h1><p class="post-meta">${longDate(p.date)} · Drew Hoover</p><div class="post-body">${p.html}</div></article>${nav}${foot}</main>`
    const image = p.image ? (p.image.startsWith('http') ? p.image : `${ORIGIN}${p.image}`) : `${SITE}og.png`
    const { html } = page({
      body, url, title: `${p.title} · ${config.title}`, htmlTitle: p.htmlTitle, description: p.description, image, imageAlt: config.ogImageAlt, ogType: 'article',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'BlogPosting', '@id': url, url, headline: p.title, description: p.description, datePublished: p.date, dateModified: p.date,
            author: person, publisher: person, image, mainEntityOfPage: url, isPartOf: { '@type': 'Blog', '@id': `${SITE}blog/`, name: `${config.title}: weekly posts` },
          },
          breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], ['Posts', `${SITE}blog/`], [p.title, url]]),
        ],
      },
    })
    const dir = path.join(ROOT, 'dist', 'blog', p.slug)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'index.html'), html)
    urls.push(url)
  }
  // the index
  {
    const url = `${SITE}blog/`
    const title = `Weekly posts: the streaks at stake, and the ones that broke · ${config.title}`
    const description = `Every week in season: the college football streaks the coming games put on the line, and the ones the results broke. ${posts.length ? `${posts.length} post${posts.length === 1 ? '' : 's'}, the latest ${longDate(posts[0].date)}.` : 'The first post lands with the season.'}`
    const list = posts.length
      ? `<ul class="post-list">${posts.map((p) => `<li><a href="${SITE}blog/${p.slug}/">${esc(p.title)}</a><p class="post-meta">${longDate(p.date)}</p><p>${esc(p.description)}</p></li>`).join('')}</ul>`
      : `<p class="empty">No posts yet.</p>`
    const body = `<main class="post">${bar}<h1 class="post-h1">Weekly posts</h1><p class="post-meta">the streaks at stake, and the ones that broke · <a href="${FEED}">RSS</a></p><p class="tpg-note">Thursdays, the streaks the coming week's games put on the line (<a href="${SITE}games/at-risk/">the full list</a>); Sundays, the ones the results broke (<a href="${SITE}games/">by week</a>).</p>${list}${foot}</main>`
    const { html } = page({
      body, url, title, description, image: `${SITE}og.png`, imageAlt: config.ogImageAlt,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'Blog', '@id': url, url, name: `${config.title}: weekly posts`, description, author: person, blogPost: posts.map((p) => ({ '@type': 'BlogPosting', headline: p.title, url: `${SITE}blog/${p.slug}/`, datePublished: p.date })) },
          breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], ['Posts', url]]),
        ],
      },
    })
    fs.mkdirSync(path.join(ROOT, 'dist', 'blog'), { recursive: true })
    fs.writeFileSync(path.join(ROOT, 'dist', 'blog', 'index.html'), html)
    urls.push(url)
  }
  // the feed
  const cdata = (s) => `<![CDATA[${String(s).replace(/\]\]>/g, ']]]]><![CDATA[>')}]]>`
  const items = posts.map((p) => `    <item>
      <title>${cdata(p.title)}</title>
      <link>${SITE}blog/${p.slug}/</link>
      <guid isPermaLink="true">${SITE}blog/${p.slug}/</guid>
      <pubDate>${rfc822(p.date)}</pubDate>
      <description>${cdata(p.description)}</description>
      <content:encoded>${cdata(p.html)}</content:encoded>
    </item>`).join('\n')
  fs.writeFileSync(path.join(ROOT, 'dist', 'blog', 'feed.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${esc(config.title)}: weekly posts</title>
    <link>${SITE}blog/</link>
    <atom:link href="${FEED}" rel="self" type="application/rss+xml" />
    <description>The college football streaks at stake each week, and the ones the results broke.</description>
    <language>en-us</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>
`)
  console.log(`posts: ${posts.length} under dist/blog/, the index and feed.xml`)
}

// --- the data page (/data/): every file the build writes, documented and
// licensed, with Dataset JSON-LD, so a researcher or a writer can take the
// rows and credit the site. A static page, like a post. ---
{
  const url = `${SITE}data/`
  const title = `College football streak data, 1936–${SEASON}: every file, free with credit · ${config.title}`
  const description = `The data behind ${config.title} as JSON: every game since 1936 with its closing line, every FBS team's longest streaks under hundreds of definitions, each week's broken and at-risk streaks, and the season's streak-breakers. CC BY 4.0.`
  const allSeasons = seasons()
  const first = Math.min(...allSeasons), last = Math.max(...allSeasons)
  const teamIds = [...fbsNow].map((ti) => teams[ti].id).sort()
  const ex = teamIds.includes('alabama') ? 'alabama' : teamIds[0]
  const files = [
    ['share/payload.json', `Every game in the window, ${first}–${last}: date, teams, site, score, closing line, AP ranks, conference, coach, kickoff, and the flags the chips read. One file. The field layout and sentinels are <code>src/lib/schema.ts</code>; <code>createModel.ts</code> decodes it.`, [`${SITE}share/payload.json`]],
    [`games/&lt;season&gt;.json`, `For each game of a season, the streaks it ended (with the run's length, its definition, how long the longest ever under that definition is) and the definitions under which a team became the sole leader because of it. One file per season, ${first}–${last}; the running season from definitions of up to four conditions, older seasons up to two. Format: <code>src/lib/seasonFile.ts</code>.`, [`${SITE}games/${SEASON}.json`, `${SITE}games/${SEASON - 1}.json`]],
    ['front.json', 'The front page\'s rows: each current FBS team\'s best few active streaks under the list rule, whose last game was this season or last. Format: <code>src/lib/front.ts</code>.', [`${SITE}front.json`]],
    ['games/digests.json', 'The running season: every completed week\'s broken streaks, the coming week\'s streaks at risk with the line and the chance the game ends each, and the streak most on the line in every scheduled game. Format: <code>src/lib/digests.ts</code>.', [`${SITE}games/digests.json`]],
    ['crowns/&lt;team&gt;.json, crowns/&lt;team&gt;.all.json', `Every streak a team leads: its longest active runs (<code>.json</code>) and its longest ever (<code>.all.json</code>) under every definition of up to four conditions, each with its rank, the size of the field and the longest other run. One pair per current FBS team (${teamIds.length}). Format: <code>src/lib/crownsFile.ts</code>.`, [`${SITE}crowns/${ex}.json`, `${SITE}crowns/${ex}.all.json`]],
    [`breakers/${SEASON}.json`, 'The season\'s streak-breakers: every streak a team ended by beating its owner, whose it was, and the ranking they make. Format: <code>src/lib/breakers.ts</code>.', [`${SITE}breakers/${SEASON}.json`]],
    ['share/weekly.json', 'The rows the share cards draw: this week\'s broken and at-risk streaks and the breakers, with totals.', [`${SITE}share/weekly.json`]],
    ['game/&lt;date&gt;/&lt;matchup&gt;/card.json', 'The teams, score or line, and featured streak on a running-season game’s share image.', gameUrls.slice(0, 1).map((u) => `${u}card.json`)],
  ]
  const chevron = '<svg viewBox="0 0 8 12" width="7" height="11" aria-hidden="true"><path d="M7 1 2 6l5 5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>'
  const bar = `<div class="tpg-bar"><a class="crumb" href="${SITE}">${chevron} Streak King</a></div>`
  const foot = `<footer><a href="${ORIGIN}/">drewhoover.com</a> · <a href="${SITE}">Streak King</a> · <a href="${SITE}games/">this week's games</a> · <a href="${SITE}blog/">weekly posts</a></footer>`
  const repo = `https://github.com/DrewHoo/${SLUG}`
  const body = `<main class="post">${bar}<article><h1 class="post-h1">The data</h1><p class="post-meta">${first}–${last} · rebuilt weekly in season · <a href="${repo}">source</a></p><div class="post-body">
<p>Everything the site shows is computed at build time from one payload and written to static JSON files. They are free to use under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>: take the rows, and credit <em>${config.title} (${config.domain})</em> with a link. The game results themselves come from the sources named in the site's notes (Warren Repole's files, James Howell's scores, cfbfastR, College Poll Archive and CollegeFootballData), whose own terms cover them; the 78 corrections to Repole's files are published separately as <a href="https://github.com/DrewHoo/repole-errata">repole-errata</a>, CC0.</p>
<h2>How to cite a streak</h2>
<p>Every streak, team, game and week has a permalink: name the site and link to it. A credit line reads: <em>Indiana has won 22 straight (per Streak King, ${SITE}longest-active-win-streaks/)</em>.</p>
<h2>The files</h2>
<dl class="data-files">${files.map(([name, what, urls]) => `<dt><code>${name}</code></dt><dd>${what} ${urls.map((u) => `<a href="${u}">${u.slice(SITE.length)}</a>`).join(' · ')}</dd>`).join('')}</dl>
<h2>What a streak is here</h2>
<p>A streak under a definition counts only the games that fit it: "road wins in a row" skips home games rather than ending at them. A run leads its field when it is the longest active one, or the longest ever, under its definition (ties included). The method notes on the board say the rest: which games count, how the window starts, and the floors each condition's data has.</p>
<p>Questions, corrections, or a use worth a mention: <a href="${repo}/issues">open an issue</a>.</p>
</div></article>${foot}</main>`
  const person = { '@type': 'Person', name: 'Drew Hoover', url: `${ORIGIN}/` }
  const { html } = page({
    body, url, title, description, image: `${SITE}og.png`, imageAlt: config.ogImageAlt,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Dataset', '@id': url, url, name: `${config.title}: college football streak data, ${first}–${last}`, description,
          license: 'https://creativecommons.org/licenses/by/4.0/', isAccessibleForFree: true, creator: person, publisher: person,
          temporalCoverage: `${first}/${last}`, dateModified: String(P.builtAt).slice(0, 10),
          keywords: ['college football', 'FBS', 'winning streaks', 'losing streaks', 'against the spread', 'game results', 'closing lines'],
          distribution: files.flatMap(([, , urls]) => urls.map((u) => ({ '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: u }))),
        },
        breadcrumb([[config.domain, `${ORIGIN}/`], [config.title, SITE], ['Data', url]]),
      ],
    },
  })
  fs.mkdirSync(path.join(ROOT, 'dist', 'data'), { recursive: true })
  fs.writeFileSync(path.join(ROOT, 'dist', 'data', 'index.html'), html)
  urls.push(url)
  console.log(`data page: ${files.length} file families under dist/data/`)
}

await writeSitemap(SITE, path.join(ROOT, 'dist'), new Map(urls.map(url => [url, fingerprints.get(url)])))
// llms.txt (llmstxt.org): the site in plain markdown for a language model
// that reads it, the way a person reads the board: what it is, then one
// line per definition page with its leader, then the rest. Said the way the
// pages say it, nothing more.
{
  const line = ({ l, url, lead }) => `- [${l.h1}](${url})${lead ? `: ${lead}` : ''}`
  const active = llmsBoards.filter((b) => b.l.scope === 'active')
  const allTime = llmsBoards.filter((b) => b.l.scope === 'all')
  const txt = `# ${config.title}

> ${config.description}

A streak under a definition counts only the games that fit it: "road wins in a row" skips home games rather than ending at them. Every FBS team is ranked by its longest run under the definition, active (still going) or all-time, from every game since 1936 (closing lines since 1978). The builder at ${SITE}build/ takes any definition of up to four conditions (home or road, vs ranked or unranked opponents, as the favorite or the underdog, in conference, after a loss, by a margin, and hundreds more); the pages below are the definitions people search for. It updates weekly in season, and the data is published under CC BY 4.0. Credit as "per Streak King" with the page's link.

## ${frontHeading()}

The front page, ${SITE}: the streaks this week's games put on the line that stand out from the rest, each team's best.

${frontRows.map((r) => `- [${frontClaim(r.ti, r.s)}](${SITE}team/${teams[r.ti].id}/): ${frontSub(r)}`).join('\n')}

## Active streaks (${SEASON})

${active.map(line).join('\n')}

## All-time streaks (since 1936)

${allTime.map(line).join('\n')}

## Streaks by opponent (every FBS team)

Two pages per team: who has beaten it the most times in a row (every opponent's longest winning streak over it), and which teams it has beaten the most times in a row. Said as the pages say it.

${llmsAs.map((t) => `- ${t.name}: [${t.L.h1}](${t.L.url})${t.L.lead ? ` ${t.L.lead}` : ''} [${t.W.h1}](${t.W.url})${t.W.lead ? ` ${t.W.lead}` : ''}`).join('\n')}

## Series (every pair of FBS teams that has met ${SERIES_MIN} times or more)

Each series has a page from each side at ${SITE}team/<team>/vs/<opponent>/, with every game; one line each here, from the side that leads. The record is the scores as played, from the first meeting the ledger has (jhowell.net's team pages before 1936).

${llmsSeries.map((x) => `- [${x.h1}](${x.url}): ${x.lead}`).join('\n')}

## This season

- [This week's games](${SITE}games/): the week's FBS games, each with the streaks it puts on the line; a played week lists the streaks its results broke.
- [Streaks at risk this week](${SITE}games/at-risk/): every longest active streak this week's games put on the line, with the chance, from the betting line, that the game ends it.
- [Top Streak-Breakers](${SITE}breakers/): every team ranked by the streaks it ended this season by beating their owner.

## Data

- [The data](${SITE}data/): the JSON files behind the site, documented: every game since 1936 (closing lines since 1978), every team's longest streaks under hundreds of definitions, each week's broken and at-risk streaks. CC BY 4.0.

## What to read next

${SIBLINGS.map((s) => `- [${s.name}](${s.url})${s.links ? ':' : ' —'} ${s.words}.${s.links ? ' ' + s.links.map((l) => `[${l.name}](${l.url})`).join(' | ') : ''}`).join('\n')}

## Optional

- [Team pages](${SITE}team/alabama/): one per FBS team at ${SITE}team/<team>/, with its record, next game and every streak it leads.
- [Past seasons](${SITE}games/2025/): every week of every season since 1936 at ${SITE}games/<season>/week/<n>/, with the streaks each week's results broke.
`
  fs.writeFileSync(path.join(ROOT, 'dist', 'llms.txt'), txt)
  console.log(`llms.txt: ${llmsBoards.length} definition pages, ${llmsAs.length} teams' by-opponent pages, ${llmsSeries.length} series`)
}
await vite.close()
