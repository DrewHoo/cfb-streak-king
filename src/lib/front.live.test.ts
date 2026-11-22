// The front page against the payload that ships. A live test: a refresh runs it
// on the morning's data, so it names no team and no number, and it holds in a
// week with nothing scheduled (CLAUDE.md, "Tests"). The page's named cases are
// front.test.ts.

import { describe, expect, test } from 'vitest';
import { P, teams, fbsNow, builtEpochDay, gamesOf, upcomingOf, nextGame } from './model.ts';
import { mineCrowns } from './crowns.ts';
import { CTX, LIST, listCrowns } from './list.ts';
import { scheduledGames, teamStreaks } from './team.ts';
import { atRiskRows, atRiskWeek } from './atRisk.ts';
import { inSlate, seasonWeeks, slateWeek } from './game.ts';
import { FRONT, PINS, SOON, currentStreaks, frontBest, frontList, frontNext, frontPage, frontRuns, frontStreaks, frontWeek, encodeFront, decodeFront } from './front.ts';

const today = builtEpochDay;
const crowns = await mineCrowns('active');
const all = () => [...fbsNow].map((ti) => [ti, crowns.get(ti) ?? []] as [number, typeof crowns extends Map<number, infer V> ? V : never]);
const key = (s: { dir: string; len: number; chips: readonly string[]; startSe?: number }) => `${s.dir}|${s.len}|${s.startSe}|${s.chips.join('+')}`;

describe('the front page', () => {
  const rows = frontList(all(), today);

  test('every row is on the line in the team’s next game; a run no game tests this week isn’t, however long', () => {
    for (const r of frontBest(all(), today)) {
      const n = frontNext(r.ti, r.s, today);
      expect(n.kind).toBe('on');
      expect(n.kind === 'on' && n.game).toBe(upcomingOf(r.ti)[0]);
      // the heading's week, or a game left over from a week before it, whatever today's date reaches
      expect(inSlate(r.s.next!.wk)).toBe(true);
    }
    for (const r of frontBest(all(), today + 7)) expect(inSlate(r.s.next!.wk)).toBe(true);
    // with the knob off, the page is every team's best current run. The one that leads it (after a pinned row, its
    // week) is on the page only in a week its team's next game is one: Alabama's straight at home against unranked
    // opponents sat out week 11 of 2026, at Oklahoma, and was back for week 12, Chattanooga at home
    const off = frontList(all(), today, CTX, LIST, { ...FRONT, onLine: false }).find((r) => !r.pinned);
    if (!off) return;
    expect(key(off.s)).toBe(key(currentStreaks(off.ti, crowns.get(off.ti) ?? [], today)[0]));
    const tested = frontNext(off.ti, off.s, today).kind === 'on' && off.s.next != null && inSlate(off.s.next.wk);
    expect(frontBest(all(), today).some((r) => r.ti === off.ti && key(r.s) === key(off.s))).toBe(tested);
  });

  // Drew, 2026-11-15: Ole Miss at Oklahoma, moved to the Sunday after week 11, made the page "Week 11" with one game
  test('the week is the first one still mostly to play; a game left over from a week before it counts with it', () => {
    const open = seasonWeeks(P.currentSeason).filter((w) => w.games.some((g) => g.scheduled));
    const unplayed = (w: (typeof open)[number]) => w.games.filter((g) => g.scheduled).length;
    expect(frontWeek()).toBe(slateWeek());
    if (!open.length) return expect(slateWeek()).toBeNull();
    const at = open.findIndex((w) => w.wk === slateWeek());
    expect(at).toBeGreaterThanOrEqual(0);
    if (at < open.length - 1) expect(unplayed(open[at]) * 2).toBeGreaterThanOrEqual(open[at].games.length);
    for (const w of open.slice(0, at)) {
      expect(unplayed(w) * 2).toBeLessThan(w.games.length);
      for (const g of w.games) if (g.scheduled) expect(inSlate(g.scheduled.wk)).toBe(true);
    }
    for (const w of open.slice(at + 1)) expect(inSlate(w.wk)).toBe(false);
  });

  test('one row per team, the first ten by default, best first after the week’s pinned rows', () => {
    const best = frontBest(all(), today);
    expect(rows.length).toBe(Math.min(FRONT.top, best.length));
    expect(new Set(best.map((r) => r.ti)).size).toBe(best.length);
    const pins = best.filter((r) => r.pinned).length;
    expect(best.slice(0, pins).every((r) => r.pinned)).toBe(true);
    for (let i = pins + 1; i < best.length; i++) expect(best[i - 1].s.score).toBeGreaterThanOrEqual(best[i].s.score);
    expect(best.slice(0, rows.length)).toEqual(rows);
  });

  // Drew, 2026-11-21
  test('a pinned run leads the page in its week and no other, under its own words and at its file’s length and place', () => {
    const best = frontBest(all(), today);
    const live = PINS.filter((p) => p.season === P.currentSeason && p.week === slateWeek());
    // a pin's week has passed once the payload's week moves on, and the page is the list rule's alone again
    expect(best.filter((r) => r.pinned).length).toBeLessThanOrEqual(live.length);
    for (const r of best.filter((x) => x.pinned)) {
      const pin = live.find((p) => p.team === teams[r.ti].id)!;
      expect([r.s.dir, r.s.chips]).toEqual([pin.dir, pin.chips]);
      // the run as the team's file holds it under those words: the same length, place and field
      const mined = (crowns.get(r.ti) ?? []).find((c) => c.dir === pin.dir && c.chips.join('+') === pin.chips.join('+'))!;
      expect([r.s.len, r.s.rank, r.s.tied, r.s.field]).toEqual([mined.len, mined.rank, mined.tied, mined.field]);
    }
  });

  test('nothing is cut: the rows past the first ten page behind "see more", in the same order', () => {
    const { list, more } = frontPage(all(), today);
    expect(list).toEqual(rows);
    expect([...list, ...more]).toEqual(frontBest(all(), today));
  });

  test('every row is its team page’s Active row, in the same words and place', () => {
    // a pinned row is the one row the list rule didn't admit (the pin's own test, above)
    for (const { ti, s } of rows.filter((r) => !r.pinned)) {
      const page = teamStreaks(ti, today, listCrowns(crowns.get(ti) ?? []));
      const same = page.find((x) => key(x) === key(s));
      expect(same, `${teams[ti].name} ${key(s)}`).toBeDefined();
      expect([same!.rank, same!.tied, same!.field]).toEqual([s.rank, s.tied, s.field]);
      expect(same!.subStreak).toBe(false);
    }
  });

  test('a run whose last game was before last season is never on it', () => {
    for (const { s } of frontBest(all(), today)) expect(s.endSe!).toBeGreaterThanOrEqual(P.currentSeason - FRONT.seasons);
    for (const [ti, list] of all()) for (const s of currentStreaks(ti, list, today)) expect(s.endSe!).toBeGreaterThanOrEqual(P.currentSeason - FRONT.seasons);
  });

  test('the file the build writes lists the same page', () => {
    const file = encodeFront(all().map(([ti, list]) => [ti, frontRuns(ti, list, today)]));
    const back = decodeFront(JSON.parse(JSON.stringify(file)));
    const again = frontList(back, today);
    expect(again.map((r) => [r.ti, key(r.s)])).toEqual(rows.map((r) => [r.ti, key(r.s)]));
    // each team keeps its best few rows, in the same order its page lists them
    for (const ti of rows.map((r) => r.ti)) {
      expect(frontStreaks(ti, back.get(ti) ?? [], today).map(key)).toEqual(frontStreaks(ti, crowns.get(ti) ?? [], today).slice(0, FRONT.keep).map(key));
    }
  });

  test('a row on the line this week is a row of the week’s at-risk digest', () => {
    const week = scheduledGames().filter((g) => inSlate(g.wk));
    const risk = atRiskWeek(atRiskRows(week, today, (ti) => crowns.get(ti) ?? []), CTX, LIST);
    const atRisk = new Set([...risk.list, ...risk.more, ...risk.subStreaks].map((r) => `${r.ti}|${key(r.s)}`));
    for (const r of frontBest(all(), today).filter((x) => !x.pinned)) {
      const n = frontNext(r.ti, r.s, today);
      if (n.kind === 'on' && n.game.sp != null && inSlate(n.game.wk)) expect(atRisk.has(`${r.ti}|${key(r.s)}`), `${teams[r.ti].name} ${key(r.s)}`).toBe(true);
    }
  });

  test('what each row says about the next game agrees with the schedule', () => {
    for (const { ti, s } of frontBest(all(), today)) {
      const n = frontNext(ti, s, today);
      const up = upcomingOf(ti)[0];
      if (n.kind === 'on' || n.kind === 'maybe') {
        expect(n.game.ep - today).toBeLessThanOrEqual(SOON);
        // only the team's next game is on the line
        expect(n.game).toBe(up);
      }
      if (n.kind === 'later') expect(n.then).toBe(s.next ?? s.maybe);
      if (n.kind === 'none') expect(s.next ?? s.maybe).toBeNull();
      if (n.kind !== 'none' && n.kind !== 'unknown' && n.game) expect(upcomingOf(ti)).toContain(n.game);
      // a team with nothing scheduled has nothing that counts
      if (!up) expect(n.kind).toBe('none');
    }
  });
});

test('a later game is never on the line while an earlier one is unrecorded, whatever the date', () => {
  const ti = [...fbsNow].find((t) => upcomingOf(t).length >= 2);
  if (ti == null) return; // bowl season and after: nobody has two games ahead
  const [first, second] = upcomingOf(ti);
  const s = { chips: [], next: second, how: 'sure' as const, maybe: null };
  // days after the first game, with the second a few days out: still not on the line
  const n = frontNext(ti, s, second.ep - 2);
  expect(n.kind).toBe('later');
  expect(n.kind === 'later' && n.game).toBe(first);
});

describe('nextGame: conditions settled before kickoff', () => {
  const lined = [...fbsNow].filter((ti) => upcomingOf(ti)[0]?.sp != null);

  test('after a loss, a win or a bye reads the team’s last result for its next game only', () => {
    for (const ti of [...fbsNow].filter((t) => upcomingOf(t).length >= 2).slice(0, 40)) {
      const last = gamesOf(ti).at(-1)!;
      const up = upcomingOf(ti)[0];
      const prev = last.se >= up.se - 1 ? last.r : null;
      const n = nextGame(ti, [{ key: 'afterloss' }]);
      if (prev === 'L') expect(n).toEqual({ next: up, how: 'sure' });
      // after a win, the next game doesn't count, and the one after it can't be told yet
      else expect(n).toBeNull();
      const bye = nextGame(ti, [{ key: 'afterbye' }]);
      if (up.ep - last.ep >= 13) expect(bye?.next).toBe(up); else expect(bye).toBeNull();
    }
  });

  test('a betting condition reads the line as of the build, and says the game is only likely', () => {
    for (const ti of lined) {
      const up = upcomingOf(ti)[0];
      const fav = nextGame(ti, [{ key: 'fav' }]);
      if (up.sp! < 0) expect(fav).toEqual({ next: up, how: 'likely' });
      // not the favorite this week: a later lined game where it is, or nothing (no line yet)
      else if (fav) expect([fav.how, fav.next.sp! < 0, fav.next.ep > up.ep]).toEqual(['likely', true, true]);
    }
  });

  test('a condition settled during the game leaves the game open, and the at-risk list leaves it out', () => {
    const ti = [...fbsNow].find((t) => upcomingOf(t).length);
    if (ti == null) return; // nothing scheduled
    const up = upcomingOf(ti)[0];
    expect(nextGame(ti, [{ key: 'onescore' }])).toEqual({ next: up, how: 'open' });
    const s = teamStreaks(ti, today, [{ ...(crowns.get(ti) ?? [])[0], chips: ['onescore'], scope: 'active', dir: 'W' }])[0];
    expect(s.next).toBeNull();
    expect(s.maybe).toBe(up);
    expect(s.how).toBe('open');
  });
});
