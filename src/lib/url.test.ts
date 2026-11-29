import { describe, expect, test } from 'vitest';
import { P, teams, fbsNow, upcomingOf } from './model.ts';
import { DEFAULT_VIEW, parseUrl, toUrl, teamUrl, gamesUrl, gameUrl, teamFromPath, breakersUrl, boardUrl, asUrl, seriesUrl, hrefOf, landingFromPath, landingOf, frontUrl, buildUrl, frontFromPath } from './url.ts';
import type { View } from './url.ts';
import { LANDINGS } from './landing.ts';

const idx = (id: string) => teams.findIndex((t) => t.id === id);
const search = (params: Record<string, string | null>) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v != null) as [string, string][]).toString();
const roundTrip = (v: View) => { const u = toUrl(v); return parseUrl(`/cfb-streak-king/${u.path}`, search(u.params)); };

describe('url', () => {
  test('a bare URL is the front page, and /build/ the builder on its default view', () => {
    expect(parseUrl('/cfb-streak-king/', '')).toEqual({ ...DEFAULT_VIEW, front: true });
    expect(toUrl({ ...DEFAULT_VIEW, front: true })).toEqual({ path: '', params: expect.objectContaining({ c: null, dir: null, scope: null, week: null, run: null, t: null }) });
    expect(hrefOf('/cfb-streak-king/', frontUrl())).toBe('/cfb-streak-king/');
    expect(parseUrl('/cfb-streak-king/build/', '')).toEqual(DEFAULT_VIEW);
    expect(toUrl(DEFAULT_VIEW)).toEqual({ path: 'build/', params: expect.objectContaining({ c: null, dir: null, scope: null, week: null, run: null }) });
    expect(hrefOf('/cfb-streak-king/', buildUrl())).toBe('/cfb-streak-king/build/');
    // the front page says nothing of the builder, whatever definition it holds
    expect(toUrl({ ...DEFAULT_VIEW, front: true, active: [{ key: 'road' }], dir: 'L', team: idx('alabama') }).params).toMatchObject({ c: null, dir: null, t: null });
  });

  test('an old root link with a builder param opens the builder, at /build/', () => {
    for (const q of ['?c=road', '?dir=L', '?scope=active', '?t=georgia', '?team=georgia', '?as=auburn', '?run=100', '?week=1']) {
      expect(parseUrl('/cfb-streak-king/', q).front).toBe(false);
      expect(frontFromPath('/cfb-streak-king/', q)).toBe(false);
    }
    expect(hrefOf('/cfb-streak-king/', toUrl(parseUrl('/cfb-streak-king/', '?c=fullmoon&t=alabama')))).toBe('/cfb-streak-king/build/?t=alabama&c=fullmoon');
    // every other address is its own page, not the front page
    for (const p of ['/cfb-streak-king/build/', '/cfb-streak-king/team/alabama/', '/cfb-streak-king/games/', '/cfb-streak-king/breakers/', '/cfb-streak-king/longest-home-win-streaks/', '/cfb-streak-king/team/auburn/losing-streaks-by-opponent/', '/cfb-streak-king/team/alabama/vs/tennessee/']) {
      expect(frontFromPath(p)).toBe(false);
    }
    expect(frontFromPath('/cfb-streak-king/')).toBe(true);
    expect(landingFromPath('/cfb-streak-king/build/')).toBeNull();
  });

  test('views round-trip', () => {
    const views: View[] = [
      { ...DEFAULT_VIEW, active: [{ key: 'road' }, { key: 'month', param: 11 }], dir: 'L', scope: 'active', week: true },
      { ...DEFAULT_VIEW, active: [], dir: 'U', team: idx('alabama'), run: 7933 },
      { ...DEFAULT_VIEW, active: [{ key: 'road' }], dir: 'N' },
      { ...DEFAULT_VIEW, active: [{ key: 'home' }], dir: 'W10', scope: 'active' },
      { ...DEFAULT_VIEW, active: [], dir: 'L7' },
      { ...DEFAULT_VIEW, active: [{ key: 'vsteam', param: idx('auburn') }], team: idx('kansas'), run: -4000 },
      { ...DEFAULT_VIEW, page: idx('byu') },
      { ...DEFAULT_VIEW, game: { ep: 20736, home: idx('alabama'), away: idx('georgia'), neutral: false } },
      { ...DEFAULT_VIEW, game: { ep: 20473, home: idx('miami-fl'), away: idx('indiana'), neutral: true } },
      { ...DEFAULT_VIEW, games: true },
      { ...DEFAULT_VIEW, games: true, bwk: 5 },
      { ...DEFAULT_VIEW, front: true },
      { ...DEFAULT_VIEW, games: true, bwk: 5, season: 1987 },
      { ...DEFAULT_VIEW, games: true, season: 1987 },
      { ...DEFAULT_VIEW, games: true, risk: true },
    ];
    for (const v of views) expect(roundTrip(v)).toEqual(v);
  });

  test('a margin outcome is dir=W10; anything unreadable is winning', () => {
    expect(toUrl({ ...DEFAULT_VIEW, dir: 'W10' }).params.dir).toBe('W10');
    expect(parseUrl('/cfb-streak-king/', 'dir=W10').dir).toBe('W10');
    expect(parseUrl('/cfb-streak-king/', 'dir=L14').dir).toBe('L14');
    expect(parseUrl('/cfb-streak-king/', 'dir=W0').dir).toBe('W');
    expect(parseUrl('/cfb-streak-king/', 'dir=U10').dir).toBe('W');
  });

  test('the schedule’s sections have their own addresses', () => {
    expect(gamesUrl().path).toBe('games/');
    expect(gamesUrl(5).path).toBe('games/week/5/');
    expect(gamesUrl(null, true).path).toBe('games/at-risk/');
    expect(parseUrl('/cfb-streak-king/games/at-risk/', '')).toMatchObject({ games: true, risk: true, bwk: null, page: null });
    expect(parseUrl('/cfb-streak-king/games/week/5/', '')).toMatchObject({ games: true, risk: false, bwk: 5 });
  });

  test('a run only belongs to the all-time view', () => {
    expect(toUrl({ ...DEFAULT_VIEW, scope: 'active', run: 100 }).params.run).toBeNull();
  });

  test('the path names a team page; the open panel is ?t=', () => {
    expect(teamFromPath('/cfb-streak-king/team/alabama/')).toBe(idx('alabama'));
    expect(teamFromPath('/cfb-streak-king/team/not-a-team/')).toBeNull();
    expect(teamFromPath('/cfb-streak-king/team/x:tarletonstate/')).toBeNull();
    expect(parseUrl('/cfb-streak-king/team/georgia/', '')).toMatchObject({ page: idx('georgia'), team: null, game: null });
    expect(teamUrl(idx('georgia'))).toMatchObject({ path: 'team/georgia/', params: { t: null, c: null } });
    const panel = toUrl({ ...DEFAULT_VIEW, team: idx('georgia') });
    expect([panel.path, panel.params.t]).toEqual(['build/', 'georgia']);
    expect(parseUrl('/cfb-streak-king/', '?t=georgia').team).toBe(idx('georgia'));
  });

  test('old links still open the panel: ?team=, and /team/<id>/ with a definition', () => {
    expect(parseUrl('/cfb-streak-king/', '?team=georgia').team).toBe(idx('georgia'));
    expect(parseUrl('/cfb-streak-king/team/georgia/', '?c=road&dir=L')).toMatchObject({ team: idx('georgia'), page: null, dir: 'L', active: [{ key: 'road' }] });
  });

  test('the schedule is /games/, and a team page or matchup takes precedence over it', () => {
    expect(gamesUrl()).toMatchObject({ path: 'games/', params: { c: null, t: null } });
    expect(parseUrl('/cfb-streak-king/games/', '')).toMatchObject({ games: true, page: null, team: null, bwk: null });
    expect(toUrl({ ...DEFAULT_VIEW, games: true, page: idx('byu') }).path).toBe('team/byu/');
  });

  test('the streak-breakers leaderboard is /breakers/, in the board’s place', () => {
    expect(breakersUrl()).toMatchObject({ path: 'breakers/', params: { c: null, t: null } });
    expect(parseUrl('/cfb-streak-king/breakers/', '')).toMatchObject({ breakers: true, games: false, page: null, team: null });
    expect(parseUrl('/cfb-streak-king/breakers', '').breakers).toBe(true);
    expect(parseUrl('/cfb-streak-king/games/', '').breakers).toBe(false);
    expect(toUrl({ ...DEFAULT_VIEW, breakers: true, page: idx('byu') }).path).toBe('team/byu/');
    // one team's broken streaks, its own address
    expect(breakersUrl(idx('georgia')).path).toBe('breakers/georgia/');
    expect(parseUrl('/cfb-streak-king/breakers/georgia/', '')).toMatchObject({ breakers: true, breaker: idx('georgia'), page: null });
    expect(parseUrl('/cfb-streak-king/breakers/not-a-team/', '')).toMatchObject({ breakers: false, breaker: null });
    // a past season, its own address; the running season is /breakers/ itself; a year with no games isn't one
    expect(breakersUrl(null, 1995).path).toBe('breakers/1995/');
    expect(breakersUrl(idx('iowa'), 1995).path).toBe('breakers/1995/iowa/');
    expect(breakersUrl(null, P.currentSeason).path).toBe('breakers/');
    expect(parseUrl('/cfb-streak-king/breakers/1995/', '')).toMatchObject({ breakers: true, breaker: null, season: 1995, games: false });
    expect(parseUrl('/cfb-streak-king/breakers/1995/iowa/', '')).toMatchObject({ breakers: true, breaker: idx('iowa'), season: 1995 });
    expect(parseUrl(`/cfb-streak-king/breakers/${P.currentSeason}/`, '')).toMatchObject({ breakers: true, season: null });
    expect(parseUrl('/cfb-streak-king/breakers/1850/', '')).toMatchObject({ breakers: false, season: null });
    // a breaker below FBS (or one that has left it) still has an address
    const below = teams.findIndex((t, i) => !fbsNow.has(i));
    expect(parseUrl(`/cfb-streak-king/breakers/${teams[below].id}/`, '')).toMatchObject({ breakers: true, breaker: below });
    // the page's first address still opens it
    expect(parseUrl('/cfb-streak-king/stoppers/', '')).toMatchObject({ breakers: true, breaker: null });
    expect(parseUrl('/cfb-streak-king/stoppers/georgia/', '')).toMatchObject({ breakers: true, breaker: idx('georgia') });
  });

  test('a week of broken streaks is /games/week/<n>/, and round-trips', () => {
    expect(parseUrl('/cfb-streak-king/games/week/5/', '')).toMatchObject({ games: true, bwk: 5, page: null });
    expect(toUrl({ ...DEFAULT_VIEW, games: true, bwk: 5 }).path).toBe('games/week/5/');
    expect(toUrl({ ...DEFAULT_VIEW, games: true, bwk: null }).path).toBe('games/');
    expect(parseUrl('/cfb-streak-king/games/week/x/', '').bwk).toBeNull();
  });

  test('a game is /game/<date>/<away>-at-<home>/ (-vs- neutral), and the old matchup address opens the team’s game', () => {
    const key = { ep: 20736, home: idx('alabama'), away: idx('georgia'), neutral: false };
    expect(gameUrl(key).path).toBe('game/2026-10-10/georgia-at-alabama/');
    expect(parseUrl('/cfb-streak-king/game/2026-10-10/georgia-at-alabama/', '')).toMatchObject({ game: key, page: null, games: false });
    expect(parseUrl('/cfb-streak-king/game/2026-01-19/indiana-vs-miami-fl/', '').game).toMatchObject({ home: idx('miami-fl'), away: idx('indiana'), neutral: true });
    expect(parseUrl('/cfb-streak-king/game/2026-10-10/nobody-at-alabama/', '').game).toBeNull();
    // the old matchup address: the team's next game, or its game against the opponent
    const next = upcomingOf(idx('byu'))[0];
    if (next) {
      expect(parseUrl('/cfb-streak-king/team/byu/', '?vs=next')).toMatchObject({ game: { ep: next.ep }, page: null });
      expect(parseUrl('/cfb-streak-king/team/byu/', `?vs=${teams[next.oppIdx].id}`).game).toMatchObject({ ep: next.ep });
    }
    // the game page leaves the definition out
    const u = toUrl({ ...DEFAULT_VIEW, active: [{ key: 'road' }], team: idx('utah'), game: key });
    expect([u.path, search(u.params)]).toEqual(['game/2026-10-10/georgia-at-alabama/', '']);
  });

  test('junk params fall back to defaults', () => {
    expect(parseUrl('/', '?dir=X&scope=nope&run=abc&week=yes')).toEqual(DEFAULT_VIEW);
  });

  test('a broken run’s all-time link is the board under its definition, no team open', () => {
    const u = boardUrl(['fullmoon'], 'W', 'all');
    expect(u.params.t ?? null).toBeNull();
    expect(hrefOf('/cfb-streak-king/', u)).toBe('/cfb-streak-king/build/?c=fullmoon');
    expect(parseUrl('/cfb-streak-king/', '?c=fullmoon')).toMatchObject({ scope: 'all', team: null });
    expect(hrefOf('/x/', { path: 'games/', params: { a: null, b: '' } })).toBe('/x/games/');
  });

  test('a named definition is at its own path, and the path is the definition', () => {
    // the board on a landing's definition writes the landing's path, with no definition params
    const u = boardUrl(['road'], 'W', 'all');
    expect(hrefOf('/cfb-streak-king/', u)).toBe('/cfb-streak-king/longest-road-win-streaks-ever/');
    expect(hrefOf('/cfb-streak-king/', toUrl({ ...DEFAULT_VIEW, active: [{ key: 'home' }], scope: 'active' }))).toBe('/cfb-streak-king/longest-home-win-streaks/');
    expect(hrefOf('/cfb-streak-king/', toUrl({ ...DEFAULT_VIEW, active: [], dir: 'L', scope: 'active' }))).toBe('/cfb-streak-king/longest-active-losing-streaks/');
    // a panel open on one keeps the path and adds the team
    expect(hrefOf('/cfb-streak-king/', toUrl({ ...DEFAULT_VIEW, active: [{ key: 'home' }], scope: 'active', team: idx('alabama') }))).toBe('/cfb-streak-king/longest-home-win-streaks/?t=alabama');
    // the path reads back as the definition; a param on it still wins
    expect(parseUrl('/cfb-streak-king/longest-home-win-streaks/', '')).toMatchObject({ active: [{ key: 'home' }], dir: 'W', scope: 'active', page: null, games: false, breakers: false });
    expect(parseUrl('/cfb-streak-king/longest-active-losing-streaks/', '?t=alabama')).toMatchObject({ active: [], dir: 'L', scope: 'active', team: idx('alabama') });
    expect(parseUrl('/cfb-streak-king/longest-active-losing-streaks/', '?dir=W')).toMatchObject({ active: [], dir: 'W', scope: 'active' });
    // an old query-string link to a definition that has since got a page moves to the page; a margin and a chip choice included
    expect(hrefOf('/cfb-streak-king/', toUrl(parseUrl('/cfb-streak-king/', '?c=all&dir=W10&scope=active')))).toBe('/cfb-streak-king/longest-double-digit-win-streaks/');
    expect(hrefOf('/cfb-streak-king/', toUrl(parseUrl('/cfb-streak-king/', '?c=vsmascot%3Aanimal')))).toBe('/cfb-streak-king/longest-win-streaks-vs-animal-mascots-ever/');
    expect(landingFromPath('/cfb-streak-king/longest-home-win-streaks/')?.slug).toBe('longest-home-win-streaks');
    expect(landingFromPath('/cfb-streak-king/team/alabama/')).toBeNull();
    expect(landingFromPath('/cfb-streak-king/games/')).toBeNull();
    expect(landingFromPath('/cfb-streak-king/not-a-page/')).toBeNull();
    // the default definition is the builder's own address, not a landing
    expect(hrefOf('/cfb-streak-king/', toUrl(DEFAULT_VIEW))).toBe('/cfb-streak-king/build/');
    expect(landingOf(DEFAULT_VIEW)).toBeNull();
    // every landing round-trips
    for (const l of LANDINGS) {
      const v = parseUrl(`/cfb-streak-king/${l.slug}/`, '');
      expect(hrefOf('/cfb-streak-king/', toUrl(v))).toBe(`/cfb-streak-king/${l.slug}/`);
      expect(landingOf(v)?.slug).toBe(l.slug);
    }
  });

  test('regular-season losses vs top-10 teams have one address in either chip order', () => {
    const base = '/cfb-streak-king/';
    const path = `${base}longest-regular-season-losing-streaks-vs-top-10-teams-ever/`;
    for (const chips of ['top10,regularseason', 'regularseason,top10']) {
      expect(hrefOf(base, toUrl(parseUrl(`${base}build/`, `?c=${chips}&dir=L&t=georgia`)))).toBe(`${path}?t=georgia`);
    }
    expect(parseUrl(path, '')).toMatchObject({ active: [{ key: 'regularseason' }, { key: 'top10' }], dir: 'L', scope: 'all' });
  });
});

describe('url: the by-opponent board ("as [team]", asTeam.ts)', () => {
  const auburn = idx('auburn');
  test('its two named definitions are pages under the team; a column open on one is ?t=', () => {
    expect(toUrl({ ...DEFAULT_VIEW, as: auburn, active: [], dir: 'L' })).toMatchObject({ path: 'team/auburn/losing-streaks-by-opponent/', params: { as: null, c: null, dir: null, scope: null } });
    expect(toUrl({ ...DEFAULT_VIEW, as: auburn, active: [], dir: 'W' }).path).toBe('team/auburn/win-streaks-by-opponent/');
    expect(asUrl(auburn, 'L', idx('georgia-tech'))).toMatchObject({ path: 'team/auburn/losing-streaks-by-opponent/', params: { t: 'georgia-tech' } });
    expect(parseUrl('/cfb-streak-king/team/auburn/losing-streaks-by-opponent/', '')).toMatchObject({ as: auburn, active: [], dir: 'L', scope: 'all', page: null, team: null });
    expect(parseUrl('/cfb-streak-king/team/auburn/win-streaks-by-opponent/', '?t=georgia-tech')).toMatchObject({ as: auburn, dir: 'W', team: idx('georgia-tech') });
    // the page is not the team's page
    expect(teamFromPath('/cfb-streak-king/team/auburn/losing-streaks-by-opponent/')).toBeNull();
    expect(landingFromPath('/cfb-streak-king/team/auburn/losing-streaks-by-opponent/')).toBeNull();
    expect(parseUrl('/cfb-streak-king/team/not-a-team/losing-streaks-by-opponent/', '')).toMatchObject({ as: null, page: null });
  });

  test('every other state is the builder with ?as=, its conditions said outright (none = no c)', () => {
    const v: View = { ...DEFAULT_VIEW, as: auburn, active: [{ key: 'home' }], dir: 'L', scope: 'active' };
    expect(toUrl(v)).toMatchObject({ path: 'build/', params: { as: 'auburn', c: 'home', dir: 'L', scope: 'active' } });
    expect(roundTrip(v)).toEqual(v);
    const plain: View = { ...DEFAULT_VIEW, as: auburn, active: [], dir: 'L', scope: 'active' };
    expect(toUrl(plain).params.c).toBeNull();
    expect(roundTrip(plain)).toEqual(plain);
    // the default definition is said, since a by-opponent board's default is no conditions
    const unranked: View = { ...DEFAULT_VIEW, as: auburn, active: [{ key: 'unranked' }], dir: 'W' };
    expect(toUrl(unranked).params.c).toBe('unranked');
    expect(roundTrip(unranked)).toEqual(unranked);
    expect(roundTrip({ ...DEFAULT_VIEW, as: auburn, active: [], dir: 'L' })).toEqual({ ...DEFAULT_VIEW, as: auburn, active: [], dir: 'L' });
    // an opponent below FBS can be the open column
    expect(parseUrl('/cfb-streak-king/', '?as=auburn&t=' + teams.find((t) => t.name === 'Chattanooga')!.id)).toMatchObject({ as: auburn, team: teams.findIndex((t) => t.name === 'Chattanooga') });
  });
});

describe('url: a series (series.ts)', () => {
  test('/team/<id>/vs/<opp>/ is the series from that side, for two teams with a page', () => {
    const al = idx('alabama'), ut = idx('tennessee');
    expect(seriesUrl(al, ut)).toMatchObject({ path: 'team/alabama/vs/tennessee/', params: { t: null, c: null } });
    expect(parseUrl('/cfb-streak-king/team/alabama/vs/tennessee/', '')).toMatchObject({ series: al, seriesOpp: ut, page: null, game: null, as: null, team: null });
    expect(parseUrl('/cfb-streak-king/team/tennessee/vs/alabama/', '')).toMatchObject({ series: ut, seriesOpp: al });
    expect(teamFromPath('/cfb-streak-king/team/alabama/vs/tennessee/')).toBeNull();
    expect(landingFromPath('/cfb-streak-king/team/alabama/vs/tennessee/')).toBeNull();
    // two teams that haven't met often enough have no page, and the address isn't the board's either
    expect(parseUrl('/cfb-streak-king/team/alabama/vs/hawaii/', '')).toMatchObject({ series: null, seriesOpp: null, as: null });
    // the board's own params don't ride on a series
    expect(toUrl({ ...DEFAULT_VIEW, series: al, seriesOpp: ut, team: al }).params.t).toBeNull();
  });
});
