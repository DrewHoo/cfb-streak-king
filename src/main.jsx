import React from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import App from './App.jsx'
import { frontFromPath, teamFromPath, gamesFromPath, weekFromPath, seasonFromPath, riskFromPath, breakersFromPath, breakerFromPath, breakersSeasonFromPath, landingFromPath, asTeamFromPath, seriesFromPath } from './lib/url.ts'
import { gameFromPath } from './lib/game.ts'
import { decodeSeason } from './lib/seasonFile.ts'
import { decodeCrowns } from './lib/crownsFile.ts'
import { decodeDigests } from './lib/digests.ts'
import { decodeBreakers } from './lib/breakers.ts'
import { decodeFront } from './lib/front.ts'
import { setBaked } from './lib/readNext.ts'
import { preloadPreview } from './components/SaveImage.jsx'
import './styles.css'

// The markup is already in the HTML: scripts/prerender.mjs bakes it in at
// build time so crawlers get the whole page without running anything.
// Hydrate onto it rather than throwing it away (createRoot would). The dev
// server has no baked markup, so fall back to a plain render there.
// /team/<id>/ and /game/<date>/<teams>/ are prerendered pages; the hydrate
// must start from the same state the prerender did, so the team or game
// comes from the path here, not from a post-mount effect
const game = gameFromPath(window.location.pathname)
const page = game ? null : teamFromPath(window.location.pathname)
// a series (/team/<id>/vs/<opp>/), prerendered from the payload and the early games the bundle carries
const series = page == null && !game ? seriesFromPath(window.location.pathname) : null
// a team page embeds that team's crowns, a games page the schedule's digests, a game page its season's rows (scripts/prerender.mjs)
const embedded = document.getElementById('crowns-data')
const digests = document.getElementById('digests-data')
const seasonRows = document.getElementById('season-data')
const breakers = document.getElementById('breakers-data')
// the front page embeds each team's best current runs (front.ts)
const frontRuns = document.getElementById('front-data')
// a team's by-opponent page (/team/<id>/losing-streaks-by-opponent/), prerendered on that board
const asPage = page == null && !game ? asTeamFromPath(window.location.pathname) : null
// a team page's embed: its active file and its all-time simple list's runs (scripts/prerender.mjs)
const crownsOf = ({ active, allSimple }) => ({ active: decodeCrowns(active).rows, allSimple: allSimple ? { rows: decodeCrowns(allSimple).rows, trivia: allSimple.trivia ?? 0 } : null, all: null })
// a running-season game's card is named for its card.json's hash (scripts/prerender.mjs), which only the head knows
const gameRev = game ? new URL(document.querySelector('meta[property="og:image"]')?.content ?? '', window.location.href).searchParams.get('rev') : null
const initial = {
  page,
  game,
  gameRev,
  games: page == null && !game && gamesFromPath(window.location.pathname),
  bwk: page == null && !game ? weekFromPath(window.location.pathname) : null,
  risk: page == null && !game && riskFromPath(window.location.pathname),
  breakers: page == null && !game && breakersFromPath(window.location.pathname),
  breaker: page == null && !game ? breakerFromPath(window.location.pathname) : null,
  // a past season's schedule or streak-breakers (not prerendered: the app boots on the 404 shell)
  season: page == null && !game ? seasonFromPath(window.location.pathname) ?? breakersSeasonFromPath(window.location.pathname) : null,
  // a named definition's board (/longest-home-win-streaks/), prerendered on that definition
  landing: page == null && !game ? landingFromPath(window.location.pathname)?.slug ?? null : null,
  as: asPage?.ti ?? null,
  series,
  asDir: asPage?.dir ?? null,
  crowns: page != null && embedded ? crownsOf(JSON.parse(embedded.textContent)) : null,
  digests: page == null && digests ? decodeDigests(JSON.parse(digests.textContent)) : null,
  seasonRows: seasonRows ? decodeSeason(JSON.parse(seasonRows.textContent)) : null,
  breaks: breakers ? decodeBreakers(JSON.parse(breakers.textContent)) : null,
  // the front page, by the path alone: an old root link with a builder param hydrates the front page, then opens the builder after mount
  front: frontFromPath(window.location.pathname),
  frontRuns: frontRuns ? decodeFront(JSON.parse(frontRuns.textContent)) : null,
}

// What to read next as the prerender baked it, so the hydrate starts from the same list
const readNext = document.getElementById('readnext-data')
if (readNext) setBaked(JSON.parse(readNext.textContent))

const root = document.getElementById('root')
const app = (
  <React.StrictMode>
    <App initial={initial} />
  </React.StrictMode>
)
if (root.firstChild) hydrateRoot(root, app)
else createRoot(root).render(app)
// the "Save image" preview's code, in idle time on a page that has the button
;(window.requestIdleCallback ?? ((f) => setTimeout(f, 2000)))(preloadPreview)
