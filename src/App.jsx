import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { P, teams, fbsNow, firstSeason, activeBoard, allTimeBoard, asBoard, edgeFor as edgeForDefinition, todayEpochDay, builtEpochDay } from './lib/model.ts';
import { definitionPhrase } from './lib/sentence.ts';
import { encodeChips, decodeChips, withChip, swapChip, withoutChip, withParam } from './lib/definition.ts';
import { parseUrl, toUrl, teamUrl, gamesUrl, gameUrl, breakersUrl, seriesUrl, landingView, landingOf, hrefOf } from './lib/url.ts';
import { frontPage } from './lib/front.ts';
import { CTX } from './lib/list.ts';
import { seriesH1 } from './lib/seriesWords.ts';
import { landingBySlug, leadSentence, leadRows } from './lib/landing.ts';
import { asPageDir, asH1, asLead, asDescription } from './lib/asTeam.ts';
import { viewReducer, initialView, isOpen, columnOf } from './lib/view.ts';
import { findGame, keyOf, keyString, seasonWeeks } from './lib/game.ts';
import { refsOf } from './lib/minedChips.ts';
import { dirWord, dayOf, rowKey } from './lib/format.ts';
import { isTrivia } from './lib/trivia.ts';
import { track } from './lib/analytics.ts';
import { writeUrl, absoluteUrl } from './urlState.js';
import { useIsMobile } from './hooks/useIsMobile.js';
import { useDigests } from './hooks/useDigests.ts';
import { useSeason } from './hooks/useSeason.ts';
import { useBreakers } from './hooks/useBreakers.ts';
import { useFront } from './hooks/useFront.ts';
import { FrontPage, frontClaim, frontHeading } from './components/Front.jsx';
import { BreakersPage, BreakerPage } from './components/BreakersPage.jsx';
import { useStarred } from './hooks/useStarred.ts';
import { useShare } from './hooks/useShare.ts';
import { Dateline } from './components/Dateline.jsx';
import { Sentence } from './components/Sentence.jsx';
import { BaseRate } from './components/BaseRate.jsx';
import { GtaMethod } from './components/GtaMethod.jsx';
import { Grid } from './components/Grid.jsx';
import { TeamPanel } from './components/TeamPanel.jsx';
import { TeamPage } from './components/TeamPage.jsx';
import { GamesPage, defaultWeek } from './components/GamesPage.jsx';
import { GamePage } from './components/GamePage.jsx';
import { SeriesPage } from './components/SeriesPage.jsx';
import { Starred } from './components/Starred.jsx';
import { Landings } from './components/Landings.jsx';
import { Notes, KOFI_URL } from './components/Notes.jsx';
import { Tuner } from './components/Tuner.jsx';
import { TuneContext, readTuneOn, readOverrides, writeOverrides, knobsOf } from './tune.ts';
import { setSubject } from './lib/readNext.ts';
import { FRONT_CARD, SITE_ADDRESS, CREDIT_NAME, teamCard, seriesCard, gameCard, weekCard, breakersCard, boardCard, cardFileName } from './lib/cardPaths.ts';
import { SaveImage } from './components/SaveImage.jsx';

const BASE = import.meta.env.BASE_URL;

// `initial` seeds state the prerender and the hydrate must agree on (the
// data keys are not the view's: `crowns`, `seasonRows`, `digests`, `breaks`): a
// per-team page (/team/<id>/) starts on that team's page with its crowns
// ({ active, all }) already loaded; a game page (/game/<date>/<teams>/) on
// that game with its season's rows; /games/ starts on the schedule, and
// /games/week/<n>/ on that week; a landing page (/<slug>/, `landing`) on
// that named definition's board; a by-opponent page (`as`, `asDir`) on that
// team's all-time board by opponent; a series page (`series`: { ti, oi }) on
// that series; the front page (`front`) on its rows (`frontRuns`, each team's
// best current runs, front.ts).
export default function App({ initial } = {}) {
  const [view, dispatch] = useReducer(viewReducer, initial, (i) => {
    const l = i?.landing ? landingBySlug.get(i.landing) : null;
    const def = l ? landingView(l) : i?.as != null ? { as: i.as, dir: i.asDir ?? 'L', scope: 'all', active: [] } : i?.series ? { series: i.series.ti, seriesOpp: i.series.oi } : { front: !!i?.front };
    return initialView(i?.page ?? null, !!i?.games, i?.bwk ?? null, !!i?.risk, i?.game ?? null, i?.season ?? null, !!i?.breakers, i?.breaker ?? null, def);
  });
  const { active, dir, scope, week, team, as, run, limit, page, game, games, bwk, season, risk, breakers, breaker, series, seriesOpp, front } = view;
  const [todayEp, setTodayEp] = useState(builtEpochDay);
  const [addOpen, setAddOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  // the schedule's digests: embedded on a games page, loaded when the schedule opens from the board
  const digests = useDigests(games, initial);
  // the open game, and its season's rows (what each game ended, who it made a
  // leader); the schedule's selected season likewise. A page's embedded slice
  // serves until a page needs a game it lacks (another week's, after a click)
  const found = useMemo(() => (game ? findGame(game) : null), [game]);
  const gameSeason = found ? (found.played ? found.played.sides[0].row.se : P.currentSeason) : games ? season ?? P.currentSeason : null;
  const need = useMemo(() => {
    if (game) return [keyString(game)];
    if (!games) return [];
    const se = season ?? P.currentSeason;
    const weeks = seasonWeeks(se);
    const wk = bwk ?? defaultWeek(se, weeks);
    return (weeks.find((w) => w.wk === wk)?.games ?? []).map((g) => keyString(g.key));
  }, [game, games, season, bwk]);
  const seasonRows = useSeason(gameSeason, need, initial);
  // the season's streak-breakers: all of them on the leaderboard, a team page's own rows on it
  const breaks = useBreakers(breaker != null ? [breaker] : breakers ? 'all' : page != null ? [page] : [], initial, page == null && breakers ? season ?? P.currentSeason : P.currentSeason);
  // a team page opened from the breakers leaderboard scrolls to its breaks
  const [teamFocus, setTeamFocus] = useState(null);
  const star = useStarred(active, dir);
  const { copied, share } = useShare();
  const isMobile = useIsMobile();
  // the tuner (tune.ts): on at ?tune=1, its knob overrides remembered; every list reads the knobs from the context
  const [tune, setTune] = useState({ on: false, over: {}, picked: [] });
  const tuneCtx = useMemo(() => ({
    on: tune.on, over: tune.over, knobs: knobsOf(tune.over), picked: tune.picked,
    set: (path, value) => setTune((t) => { const over = { ...t.over, [path]: value }; writeOverrides(over); return { ...t, over }; }),
    reset: () => setTune((t) => { writeOverrides({}); return { ...t, over: {} }; }),
    pick: (row) => setTune((t) => ({ ...t, picked: t.picked.includes(row) ? t.picked.filter((r) => r !== row) : [...t.picked.slice(-1), row] })),
  }), [tune]);

  // URL -> state, after mount only: the prerender has no window. Back and
  // Forward load the entry's URL the same way, at the scroll it was left at.
  useEffect(() => {
    const load = () => parseUrl(window.location.pathname, window.location.search);
    const v = load();
    dispatch({ type: 'load', view: v });
    setTodayEp(todayEpochDay());
    setHydrated(true);
    if (readTuneOn(window.location.search)) setTune({ on: true, over: readOverrides(), picked: [] });
    try { window.history.scrollRestoration = 'manual'; } catch {}
    const onPop = (e) => {
      dispatch({ type: 'load', view: load() });
      const y = e.state?.y ?? 0;
      requestAnimationFrame(() => window.scrollTo(0, y));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // What to read next is about the team the reader is looking at (the back-bar
  // embed reads it off <html>): the page's team, the by-opponent board's, a
  // series' first, the open row's, the breaker's, a game's FBS side (home first), or the
  // opponent a `vs [team]` chip names. FBS teams only: PUN keeps a list for those.
  const vsChip = active.find((c) => c.key === 'vsteam')?.param;
  const subject = [page, as, series, team, breaker, game?.home, game?.away, vsChip].find((ti) => typeof ti === 'number' && fbsNow.has(ti)) ?? null;
  useEffect(() => { setSubject(subject != null ? teams[subject].id : null); }, [subject]);

  // state -> URL. A change of definition replaces the entry. Opening a
  // streak, or moving to a team page, a game page or back to the board,
  // pushes one, remembering the URL underneath so closing can be a step
  // back. (The analytics embed counts each as a pageview.)
  const last = useRef(null);
  useEffect(() => {
    if (!hydrated) return;
    const was = last.current;
    last.current = view;
    const { path, params } = toUrl(view);
    const moved = !!was && (was.page !== page || was.game !== game || was.games !== games || was.bwk !== bwk || was.season !== season || was.risk !== risk || was.breakers !== breakers || was.breaker !== breaker || was.series !== series || was.seriesOpp !== seriesOpp || was.front !== front);
    const opened = !!was && (page == null && game == null && team != null && was.team == null);
    const pushed = writeUrl(BASE, path, params, moved || opened ? { under: window.location.href } : null);
    // a move between the schedule's own sections keeps its place (the at-risk section scrolls itself into view)
    if (pushed && moved && !(was.games && games)) window.scrollTo(0, 0);
    if (page == null && game == null && !games && series == null && !front) track('definition', { chips: encodeChips(active) || 'overall', dir, scope, ...(as != null ? { as: teams[as].id } : {}) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, dir, scope, week, team, as, run, page, game, games, bwk, season, risk, breakers, breaker, series, seriesOpp, front, hydrated]);

  // Closing a panel: step back when that lands exactly on what's
  // underneath, so Back and the close button agree; otherwise close in place.
  function close(action) {
    const after = absoluteUrl(BASE, toUrl(viewReducer(view, action)));
    if (window.history.state?.under === after) window.history.back();
    else dispatch(action);
  }

  // the front page's rows: each team's best current streak, cut where the scores drop (front.ts)
  const frontRuns = useFront(front, initial);
  const frontRowsAll = useMemo(() => (frontRuns ? frontPage(frontRuns, todayEp, CTX, tuneCtx.knobs) : null), [frontRuns, todayEp, tuneCtx.knobs]);
  const frontRows = frontRowsAll?.list ?? null;
  const frontTracked = useRef(false);
  useEffect(() => {
    if (!front || !frontRows || frontTracked.current) return;
    frontTracked.current = true;
    track('front', { rows: frontRows.length, more: frontRowsAll.more.length });
  }, [front, frontRows]);

  // the board: every team's run under the definition, or, as one team, its run against each opponent
  const rows = useMemo(
    () => (as != null ? asBoard(as, active, dir, scope, todayEp) : scope === 'all' ? allTimeBoard(active, dir, todayEp) : activeBoard(active, dir, todayEp)),
    [as, active, dir, scope, todayEp],
  );
  const weekCount = useMemo(() => rows.filter((r) => r.onTheLine).length, [rows]);
  const shown = week ? rows.filter((r) => r.onTheLine) : rows;
  const edgeFor = useMemo(() => edgeForDefinition(active, dir), [active, dir]);
  // active: a team has one row. all-time: the open run, else the team's longest
  const teamRow = team != null
    ? rows.find((r) => columnOf(r) === team && (scope !== 'all' || run == null || r.s.start.ep === run)) ?? rows.find((r) => columnOf(r) === team) ?? null
    : null;
  const nextUp = rows.find((r) => r.onTheLine)?.next;
  const weekDay = nextUp ? dayOf(nextUp.ep) : 'Saturday';
  // the named definition the board is on, when it has a page of its own: its h1 and line
  const landing = useMemo(() => (as == null ? landingOf({ active, dir, scope }) : null), [as, active, dir, scope]);
  // the by-opponent board on one of its two pages (asTeam.ts): the question as the h1, the answer as the line
  const asPage = as != null ? asPageDir(active.length, dir, scope) : null;
  const asLine = asPage != null ? `${asLead(teams[as].name, asPage, leadRows(rows.map((r) => ({ ...r, ti: r.vs })), (ti) => teams[ti].name), firstSeason)} ${asDescription(teams[as].name, asPage, firstSeason)}` : null;

  const define = (chips, d) => dispatch({ type: 'define', active: chips, dir: d });
  const on = {
    scope: (s) => dispatch({ type: 'scope', scope: s }),
    dir: (d) => dispatch({ type: 'dir', dir: d }),
    add: (key) => define(withChip(active, key)),
    swap: (oldKey, newKey) => define(swapChip(active, oldKey, newKey)),
    remove: (key) => define(withoutChip(active, key)),
    setParam: (key, param) => define(withParam(active, key, param)),
    week: () => { dispatch({ type: 'week', on: true }); track('week filter', { on: true }); },
    unweek: () => { dispatch({ type: 'week', on: false }); track('week filter', { on: false }); },
    // the by-opponent board of a team, and back to the board of every team
    as: (ti) => { dispatch({ type: 'as', team: ti }); track('as team', { team: teams[ti].id, from: 'sentence' }); },
    unas: () => dispatch({ type: 'as', team: null }),
  };
  // a team page's streaks by opponent: that team's by-opponent board in every
  // game (the rows' definition, and the page asUrl names), with the row's column open
  function openAs(ti, d, row, from) {
    dispatch({ type: 'as', team: ti, dir: d, scope: 'all', active: [], vs: row?.vs ?? null, run: row?.s.start?.ep ?? null });
    track('as team', { team: teams[ti].id, dir: d, from });
  }
  function pickRow(row) {
    if (isOpen(view, row)) { close({ type: 'close' }); return; }
    track('team open', { team: teams[row.ti].id, scope, len: row.s.len, ...(row.vs != null ? { vs: teams[row.vs].id } : {}) });
    dispatch({ type: 'pick', row });
  }
  function openTeam(ti, from) {
    track('team page', { team: teams[ti].id, from });
    setTeamFocus(from === 'breakers' ? 'breaks' : null);
    dispatch({ type: 'page', team: ti });
  }
  // the streak-breakers, the running season unless one is named (a past season's own address)
  function openBreakers(from, se = null) {
    track('breakers', { from, ...(se != null ? { season: se } : {}) });
    dispatch({ type: 'breakers', season: se === P.currentSeason ? null : se });
  }
  // one team's broken streaks, their own address
  function openBreaker(ti, from, se = null) {
    track('breakers', { from, team: teams[ti].id, ...(se != null ? { season: se } : {}) });
    dispatch({ type: 'breakers', team: ti, season: se === P.currentSeason ? null : se });
  }
  const breakSeason = page == null && breakers ? season ?? P.currentSeason : P.currentSeason;
  const seasonWord = (se) => (se === P.currentSeason ? 'this season' : `in ${se}`);
  function shareBreaker(ti) {
    track('share', { breakers: true, team: teams[ti].id, season: breakSeason });
    share(`The streaks ${teams[ti].name} broke ${seasonWord(breakSeason)}`, absoluteUrl(BASE, breakersUrl(ti, breakSeason)));
  }
  function shareBreakers() {
    track('share', { breakers: true, season: breakSeason });
    share(`Top Streak-Breakers: the college football teams that broke the most streaks ${seasonWord(breakSeason)}`, absoluteUrl(BASE, breakersUrl(null, breakSeason)));
  }
  // a series, from one team's side
  function openSeries(ti, oi, from) {
    track('series', { team: teams[ti].id, opp: teams[oi].id, from });
    dispatch({ type: 'series', team: ti, opp: oi });
  }
  function shareSeries(ti, oi) {
    track('share', { series: true, team: teams[ti].id, opp: teams[oi].id });
    share(seriesH1(teams[ti].name, teams[oi].name), absoluteUrl(BASE, seriesUrl(ti, oi)));
  }
  // a game's page, from a row that describes it from one team's side
  function openGame(ti, g, from) {
    track('game', { team: teams[ti].id, opp: teams[g.oppIdx]?.id, from });
    dispatch({ type: 'game', key: keyOf(ti, g) });
  }
  function openGameKey(key, from) {
    track('game', { team: teams[key.home].id, opp: teams[key.away].id, from });
    dispatch({ type: 'game', key });
  }
  // one streak — a crown, a row of a team's list, or a broken run: its board,
  // with that team open. A mined key decodes to its chip and choice; a
  // broken run names its all-time row.
  function openStreak(s, ti, from) {
    const chips = refsOf(s.chips);
    dispatch({ type: 'streak', chips, dir: s.dir, scope: s.scope ?? 'active', team: ti, run: s.run ?? null });
    track('lead apply', { chips: s.chips.join(',') || 'overall', dir: s.dir, scope: s.scope ?? 'active', len: s.len, from });
  }
  // a broken run's "now the all-time longest": its definition's all-time board, no team open
  function openAllTime(b, from) {
    openStreak({ ...b, scope: 'all', run: null }, null, from);
  }
  function applyStarred(f) {
    define(decodeChips(f.c), f.dir);
    track('apply saved streak', { chips: f.c || 'overall', dir: f.dir });
  }
  // a named definition's board, from the list under the grid (its link is the page's address, so a crawler follows it)
  function openLanding(l) {
    const v = landingView(l);
    dispatch({ type: 'streak', chips: v.active, dir: v.dir, scope: v.scope, team: null });
    track('lead apply', { chips: l.c, dir: l.dir, scope: l.scope, from: 'landing' });
  }
  // the board in words, and its state for an event. No "trivia" off the page (Drew, 2026-11-21), so only a share's own text says it
  const boardWords = (trivia = false) => `Longest ${scope === 'all' ? 'all-time' : 'active'} ${dirWord(dir)} ${trivia && isTrivia({ chips: active.map((a) => a.key), dir }) ? 'trivia ' : ''}streaks in ${definitionPhrase(active, dir)}${as != null ? ` as ${teams[as].name}` : ''}`;
  const boardProps = () => ({ chips: encodeChips(active) || 'overall', dir, ...(as != null ? { as: teams[as].id } : {}) });
  function shareView(sentence) {
    track('share', { ...boardProps(), team: team != null ? teams[team].id : null });
    share(sentence || boardWords(true), window.location.href);
  }
  function shareTeam(ti) {
    track('share', { team: teams[ti].id, page: true });
    share(`${teams[ti].name}’s streaks, record and next game`, absoluteUrl(BASE, teamUrl(ti)));
  }
  function openBuild(from) {
    track('build', { from });
    dispatch({ type: 'build' });
  }
  function shareFront() {
    track('share', { front: true });
    share(frontRows?.[0] ? `${frontHeading()}: ${frontClaim(frontRows[0].ti, frontRows[0].s)}, and the other college football streaks this week's games can end` : `${frontHeading()}: the college football streaks this week's games can end`, absoluteUrl(BASE, toUrl({ ...view, front: true })));
  }
  function openGames(from) {
    track('games', from ? { from } : undefined);
    dispatch({ type: 'games' });
  }
  function shareGames() {
    track('share', { games: true });
    share(`This week's college football games, with every streak on the line`, absoluteUrl(BASE, gamesUrl()));
  }
  // a schedule section's own address: the URL moves to it, and the share sheet (or the clipboard) gets it
  function linkSection(kind, wk) {
    if (kind === 'risk') dispatch({ type: 'risk' }); else dispatch({ type: 'bweek', wk });
    track('share', { games: true, section: kind, wk });
    share(kind === 'risk' ? `Week ${wk}'s college football streaks most at risk` : `The college football streaks broken in Week ${wk}`, absoluteUrl(BASE, gamesUrl(kind === 'risk' ? null : wk, kind === 'risk')));
  }
  function shareGame(key) {
    track('share', { game: true, team: teams[key.home].id, opp: teams[key.away].id });
    const played = !!found?.played;
    share(`${teams[key.away].name} ${key.neutral ? 'vs' : 'at'} ${teams[key.home].name}: ${played ? 'the streaks it ended' : 'every streak on the line'}`, absoluteUrl(BASE, gameUrl(key)));
  }
  // the icon bar on every page (NavIcons in Dateline.jsx)
  const nav = { team: openTeam, games: openGames, breakers: (from) => openBreakers(from) };

  // The page's card: what its "Save image" hands over and its og:image names, with the share event's props for the
  // count. Null where the page unfurls as the site's own card, since an image has to say what the page says: the
  // schedule with no week, a scheduled week, a past season's week, a game before this season (the prerender writes
  // none of those a card). scripts/prerender.mjs fails a page whose button and og:image disagree.
  // the page's address under the site's base, with no team open ("build/?c=road"), and as the screen has it ("build/?c=road&t=utep")
  const pageAddress = hrefOf('', toUrl({ ...view, team: null, run: null }));
  const openAddress = hrefOf('', toUrl(view));
  const boardCardAt = (address, open) => {
    const [path, query = ''] = address.split('?');
    return boardCard(`/${path}`, new URLSearchParams(query), open);
  };
  const pageCard = (() => {
    if (page != null) return fbsNow.has(page) ? { href: teamCard(teams[page].id), alt: `${teams[page].name}'s longest streaks, on a dark leaderboard.`, props: { team: teams[page].id, page: true } } : null;
    if (series != null) return seriesOpp == null ? null : { href: seriesCard(teams[series].id, teams[seriesOpp].id), alt: `${seriesH1(teams[series].name, teams[seriesOpp].name)}: each team's wins and the last ten meetings.`, props: { series: true, team: teams[series].id, opp: teams[seriesOpp].id } };
    if (game != null) {
      // the prerender writes each of the running season's games, with its card; an older game is the app's shell
      if (gameSeason !== P.currentSeason || !(found?.played || found?.scheduled)) return null;
      const rev = initial?.game && keyString(initial.game) === keyString(game) ? initial.gameRev ?? null : null;
      return { href: gameCard(keyString(game), rev), alt: `${teams[game.away].name} ${game.neutral ? 'vs' : 'at'} ${teams[game.home].name}: ${found.played ? 'the streaks it ended' : 'every streak on the line'}.`, props: { game: true, team: teams[game.home].id, opp: teams[game.away].id } };
    }
    if (breakers) {
      const ti = breaker;
      // a team's card has its broken streaks to draw, and one that broke none has no card
      if (ti != null && !breaks?.ranks.has(ti)) return null;
      return { href: breakersCard(breakSeason, breakSeason === P.currentSeason, ti != null ? teams[ti].id : null), alt: ti != null ? `The streaks ${teams[ti].name} broke in ${breakSeason}, on a dark leaderboard.` : `The ${breakSeason} streak-breakers, on a dark leaderboard.`, props: { breakers: true, season: breakSeason, ...(ti != null ? { team: teams[ti].id } : {}) } };
    }
    if (games) {
      if (risk) return digests?.atRisk ? { href: weekCard('risk', digests.atRisk.wk), alt: `Week ${digests.atRisk.wk}'s streaks most at risk, on a dark leaderboard.`, props: { games: true, section: 'risk', wk: digests.atRisk.wk } } : null;
      return season == null && bwk != null && digests?.broken?.[bwk] ? { href: weekCard('broken', bwk), alt: `The streaks broken in Week ${bwk}, on a dark leaderboard.`, props: { games: true, section: 'broken', wk: bwk } } : null;
    }
    if (front) return { href: FRONT_CARD, alt: `${frontHeading()}: the college football streaks this week's games can end, on a dark leaderboard.`, props: { front: true } };
    return { href: boardCardAt(pageAddress, false), alt: `${boardWords()}, on a dark leaderboard.`, props: boardProps() };
  })();
  // a board's lead, the front page's and a series' are centered, so their button is in the icon row; the other pages'
  // leads are left-aligned and it sits at their right (Drew, 2026-11-30)
  const inRow = page == null && game == null && !games && !breakers;
  const pageSave = pageCard && (
    <SaveImage inRow={inRow} href={`${BASE}${pageCard.href}`} file={cardFileName(pageAddress)} alt={pageCard.alt} from="page" props={pageCard.props} isMobile={isMobile} />
  );
  // the open team's: the board's card with its row lit, which the page's own button isn't
  const panelSave = team != null && teamRow && (
    <SaveImage
      href={`${BASE}${boardCardAt(openAddress, true)}`} file={cardFileName(openAddress)}
      alt={`${boardWords()}, ${teams[columnOf(teamRow)].name}'s row lit, on a dark leaderboard.`} from="panel" props={{ ...boardProps(), team: teams[team].id }} isMobile={isMobile}
    />
  );
  // the footer's line on crediting a number, with the page's own address, on every page that hands over its card
  const creditAddress = `${SITE_ADDRESS}/${pageAddress}`.replace(/\/(?=\?|$)/, '');

  // on a by-opponent board the open column is an opponent's; the streak, and the panel, are the board's team's
  const panel = team != null && (
    <TeamPanel
      ti={as ?? team} vs={as != null ? team : undefined} row={teamRow} rank={teamRow ? rows.indexOf(teamRow) + 1 : 0} field={rows.length}
      active={active} dir={dir} scope={scope} edge={edgeFor(as ?? team)}
      onShare={shareView} onClose={() => close({ type: 'close' })} save={panelSave}
      onTeam={(ti) => openTeam(ti, 'panel')} onGame={(ti, g) => openGame(ti, g, 'panel')}
    />
  );

  const landingList = (
    <Landings current={front ? null : landing} todayEp={todayEp} hrefOf={(l) => hrefOf(BASE, toUrl({ ...view, ...landingView(l), as: null, team: null, run: null, week: false, front: false }))} onOpen={openLanding} />
  );
  const frontOn = {
    streak: (s, ti) => openStreak(s, ti, 'front'),
    game: (ti, g) => openGame(ti, g, 'front'),
    build: () => openBuild('front'),
    more: (shown) => track('show more', { from: 'front', shown }),
  };

  return (
    <TuneContext.Provider value={tuneCtx}>
    <main>
      <Tuner />
      {page != null ? (
        <TeamPage
          ti={page} todayEp={todayEp} initial={initial} breakers={breaks} focus={teamFocus} isMobile={isMobile} copied={copied} save={pageSave}
          on={{
            board: () => dispatch({ type: 'board' }),
            team: (ti) => openTeam(ti, 'picker'),
            breakers: () => openBreakers('team page'),
            breaker: (ti) => openBreaker(ti, 'team page'),
            game: (ti, g) => openGame(ti, g, 'team page'),
            streak: (s, ti) => openStreak(s, ti, 'team page'),
            allTime: (b) => openAllTime(b, 'team page all-time'),
            as: (ti, d, row) => openAs(ti, d, row, 'team page'),
            series: (ti, oi) => openSeries(ti, oi, 'team page'),
            share: shareTeam,
          }}
          nav={nav}
        />
      ) : series != null ? (
        <SeriesPage
          ti={series} oi={seriesOpp} todayEp={todayEp} isMobile={isMobile} copied={copied} save={pageSave}
          on={{
            board: () => dispatch({ type: 'board' }),
            team: (ti) => openTeam(ti, 'series'),
            game: (ti, g) => openGame(ti, g, 'series'),
            series: (ti, oi) => openSeries(ti, oi, 'series'),
            as: (ti, d) => openAs(ti, d, null, 'series'),
            share: shareSeries,
          }}
          nav={nav}
        />
      ) : game != null ? (
        <GamePage
          found={found} season={seasonRows} todayEp={todayEp} isMobile={isMobile} copied={copied} save={pageSave}
          on={{
            board: () => dispatch({ type: 'board' }),
            team: (ti) => openTeam(ti, 'game'),
            streak: (s, ti) => openStreak(s, ti, 'game'),
            week: (se, wk) => { dispatch({ type: 'bweek', wk, season: se === P.currentSeason ? null : se }); track('games', { from: 'game' }); },
            share: shareGame,
          }}
          nav={nav}
        />
      ) : breaker != null ? (
        <BreakerPage
          ti={breaker} season={breakSeason} breakers={breaks} copied={copied} nav={nav} isMobile={isMobile} save={pageSave}
          on={{ breakers: () => openBreakers('breaker', breakSeason), year: (se) => openBreaker(breaker, 'breaker year', se), team: (ti) => openTeam(ti, 'breaker'), streak: (s, ti) => openStreak(s, ti, 'breaker'), allTime: (b) => openAllTime(b, 'breaker all-time'), share: shareBreaker }}
        />
      ) : breakers ? (
        <BreakersPage
          season={breakSeason} breakers={breaks} copied={copied} nav={nav} isMobile={isMobile} save={pageSave}
          on={{ board: () => dispatch({ type: 'board' }), breaker: (ti) => openBreaker(ti, 'breakers', breakSeason), year: (se) => openBreakers('breakers year', se), share: shareBreakers }}
        />
      ) : games ? (
        <GamesPage
          digests={digests} seasonRows={seasonRows} season={season ?? P.currentSeason} bwk={bwk} risk={risk} copied={copied} nav={nav} isMobile={isMobile} save={pageSave}
          on={{
            board: () => dispatch({ type: 'board' }),
            game: (key) => openGameKey(key, 'games'),
            streak: (b) => openStreak(b, b.ti, 'broken'),
            allTime: (b) => openAllTime(b, 'broken all-time'),
            week: (wk) => { dispatch({ type: 'bweek', wk, season }); track('broken week', { wk, season }); },
            year: (se) => { dispatch({ type: 'bweek', wk: null, season: se === P.currentSeason ? null : se }); track('games year', { season: se }); },
            link: linkSection,
            share: shareGames,
          }}
        />
      ) : front ? (
        <FrontPage rows={frontRows} more={frontRowsAll?.more ?? null} todayEp={todayEp} on={frontOn} nav={nav} onShare={shareFront} copied={copied} isMobile={isMobile} landings={landingList} save={pageSave} />
      ) : (
        <>
          {/* the star saves a definition, which a by-opponent board isn't */}
          <Dateline nav={nav} star={as != null ? null : star} onShare={() => shareView()} copied={copied} isMobile={isMobile} save={pageSave} />
          <h1 className={landing || asPage ? 'landing-h1' : undefined}>{landing ? landing.h1 : asPage ? asH1(teams[as].name, asPage) : 'Streak King'}</h1>
          {landing && <p className="landing-line">{leadSentence(landing, leadRows(rows, (ti) => teams[ti].name))} {landing.description}</p>}
          {asLine && <p className="landing-line">{asLine}</p>}

          <Sentence
            active={active} dir={dir} scope={scope} week={week} weekCount={weekCount} weekDay={weekDay} as={as}
            isMobile={isMobile} addOpen={addOpen} setAddOpen={setAddOpen} on={on}
          />
          <BaseRate active={active} dir={dir} as={as} />
          {as == null && active.some((a) => a.key === 'gta') && <GtaMethod />}

          <Grid
            rows={shown} curTeam={team} openKey={teamRow ? rowKey(teamRow) : null} onPick={pickRow} onGame={(ti, g) => openGame(ti, g, 'column')} onClose={() => close({ type: 'close' })} edgeFor={edgeFor} isMobile={isMobile}
            limit={limit} setLimit={(l) => dispatch({ type: 'limit', limit: l })} week={week} scope={scope} dir={dir} as={as} panel={panel}
          />

          <Starred starred={star.starred} todayEp={todayEp} onApply={applyStarred} onRemove={star.remove} />
          {landingList}
        </>
      )}

      <Notes />

      <footer>
        {pageCard && <p className="credit">Using a number from this page? Credit it as “Source: {CREDIT_NAME}, {creditAddress}”.</p>}
        <a href="https://drewhoover.com/">drewhoover.com</a> · <a href={`${BASE}blog/`}>weekly posts</a> · data rebuilt weekly in season ·{' '}
        <a href="https://github.com/DrewHoo/cfb-streak-king">source & receipts</a> ·{' '}
        <a href={KOFI_URL} onClick={() => track('kofi', { from: 'footer' })}>buy me a coffee</a>
      </footer>
    </main>
    </TuneContext.Provider>
  );
}
