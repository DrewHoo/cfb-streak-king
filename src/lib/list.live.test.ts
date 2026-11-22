// The list rule against the build's mine: every view nests in the rule, for
// every team. A live test: a refresh runs it on the morning's data, so it
// names no team and no number, and it passes with nothing to check in a week
// that broke nothing or has nothing scheduled (CLAUDE.md, "Tests"). The named
// orderings are list.golden.test.ts.

import { describe, expect, test } from 'vitest';
import type { Crown, Dir } from './types.ts';
import { P, teams, builtEpochDay } from './model.ts';
import { mineCrowns, mineBroken } from './crowns.ts';
import { LIST, listCrowns, withKnobs, admits, isSimple, simpleRuns } from './list.ts';
import type { Knobs } from './list.ts';
import { brokenWeeks, brokenDigest, listBroken } from './broken.ts';
import type { BrokenWeekRows } from './broken.ts';
import { buildSeasons } from './seasons.ts';
import { atRiskRows, atRiskWeek } from './atRisk.ts';
import { scheduledGames } from './team.ts';
import { keyOf, keyString } from './game.ts';
import { breakersFromSeason, listBreaks, breakRows, breakRanking } from './breakers.ts';
import { listLeaders } from './seasonFile.ts';
import { baseDir, isMargin } from './outcome.ts';

// the last finished week: midweek results put the running week on the list before it has much to break
const lastFinished = (weeks: Map<number, BrokenWeekRows>) => [...weeks.values()].filter((w) => w.wk !== scheduledGames()[0]?.wk).at(-1);

const [active, all, mined] = await Promise.all([mineCrowns('active'), mineCrowns('all'), mineBroken()]);
const today = builtEpochDay;
const words = (c: { dir: string; len: number; chips: string[] }) => `${c.dir} ${c.len} ${c.chips.join('+') || 'all games'}`;
const MEDAL = withKnobs({ 'admit.rank': 3 });
const KNOBS: [string, Knobs][] = [['the shipped knobs', LIST], ['the medal rule', MEDAL]];

describe('every team', () => {
  test('every team: a run is never shown with more words than a placing of the same run that admits', () => {
    for (const [scope, m] of [['active', active], ['all', all]] as const) {
      for (const [ti, rows] of m) {
        for (const c of listCrowns(rows)) {
          if (c.other && c.other.chips.length < c.chips.length) expect(admits(c.other, c.len), `${teams[ti].id} ${scope} ${words(c)}`).toBe(false);
        }
      }
    }
  }, 180_000); // 272 lists through the rule: ~19s on a laptop, past the 30s default on a CI runner

  test('every team: its current run under no condition is in the file at its true place, and told plainly once the admit knob reaches it', () => {
    // a place in the plain field is rare: the file keeps a run placed third or better, so a handful of teams
    for (const [ti, rows] of active) {
      for (const plain of rows.filter((r) => r.chips.length === 0 && (r.dir === 'W' || r.dir === 'L'))) {
        const told = listCrowns(rows, undefined, withKnobs({ 'admit.rank': plain.rank })).find((c) => baseDir(c.dir) === plain.dir && c.len === plain.len && c.startSe === plain.startSe && c.chips.length === 0);
        expect(told, `${teams[ti].id} ${words(plain)}`).toBeDefined();
        if (!isMargin(told!.dir)) expect(told!.rank).toBe(plain.rank);
      }
    }
  });
});

describe('simple and trivia (specs/trivia.spec.md)', () => {
  const season = buildSeasons(mined).get(P.currentSeason);
  const weeks = brokenWeeks(mined);
  const games = scheduledGames();
  const week = games.filter((g) => g.wk === games[0]?.wk);

  test('no simple list carries a row past the rule: a team page, a game page, the digests, the breakers', () => {
    const past = (c: { chips: string[]; dir: Dir }) => !isSimple(c);
    for (const m of [active, all]) for (const [ti, rows] of m) for (const c of listCrowns(rows)) expect(past(c), `${teams[ti].id} ${words(c)}`).toBe(false);
    if (season) {
      for (const [k, g] of season.games) {
        for (const b of listBroken(g.ended)) expect(past(b), `${k} ${words(b)}`).toBe(false);
        for (const l of listLeaders(g.leaders)) expect(past(l), `${k} ${words(l)}`).toBe(false);
      }
      const breakers = breakersFromSeason(season);
      for (const [, rows] of breakers.teams) for (const b of listBreaks(rows)) expect(past(b), words(b)).toBe(false);
    }
    for (const w of weeks.values()) {
      const d = brokenDigest(w);
      for (const b of [...d.list, ...d.more, ...d.subStreaks]) expect(past(b), words(b)).toBe(false);
    }
    if (week.length) {
      const r = atRiskWeek(atRiskRows(week, today, (ti) => active.get(ti) ?? []));
      for (const x of [...r.list, ...r.more, ...r.subStreaks]) expect(past(x.s), words(x.s)).toBe(false);
    }
  }, 180_000);

  test('a trivia row is never shown with fewer conditions than makes it trivia, and the two parts cover every standing row', () => {
    for (const m of [active, all]) {
      for (const [ti, rows] of m) {
        const trivia = listCrowns(rows, undefined, LIST, 'trivia');
        for (const c of trivia) expect(isSimple(c), `${teams[ti].id} ${words(c)}`).toBe(false);
        // every standing row of the whole list is on one of the two
        const simple = listCrowns(rows);
        const key = (c: Crown) => `${c.dir}|${c.chips.join()}|${c.len}|${c.startSe}`;
        const parts = new Set([...simple, ...trivia].map(key));
        for (const c of listCrowns(rows, undefined, LIST, 'any')) if (!c.subStreak) expect(parts.has(key(c)), `${teams[ti].id} ${words(c)}`).toBe(true);
      }
    }
  }, 180_000);

  test('every team: the all-time simple runs a team page embeds list exactly the whole file\'s simple list', () => {
    const shown = (c: Crown) => `${words(c)}|${c.startSe}|${c.rank}|${c.score.toFixed(9)}|${c.subStreak}`;
    for (const m of [all, active]) {
      for (const [ti, rows] of m) {
        expect(listCrowns(simpleRuns(rows)).map(shown), teams[ti].id).toEqual(listCrowns(rows).map(shown));
      }
    }
  }, 180_000);

  test('trivia is off the breakers board: a trivia break earns nothing and counts nowhere', () => {
    if (!season) return;
    const breakers = breakersFromSeason(season);
    // the file still carries the trivia breaks, for a team page's folded line
    for (const s of breakRanking(breakers)) {
      const rows = breakRows(listBreaks(breakers.teams.get(s.ti)!)).filter((b) => !b.subStreak);
      expect(s.n).toBe(rows.length);
    }
  });

  test('a game\'s rows nest in its week\'s digest, part by part: every simple row is in the simple digest, every trivia row in its trivia line', () => {
    const last = lastFinished(weeks);
    if (!last || !season) return;
    const d = brokenDigest(last);
    const id = (b: { ti: number; dir: string; len: number; run: number; chips: string[] }) => `${b.ti}|${b.dir}|${b.len}|${b.run}|${b.chips.join()}`;
    const simple = new Set([...d.list, ...d.more, ...d.subStreaks].map(id));
    const trivia = new Set(d.trivia.map(id));
    const keys = new Set(last.rows.map((b) => keyString(keyOf(b.ti, b.ender))));
    for (const k of keys) {
      const g = season.games.get(k);
      if (!g) continue;
      for (const b of listBroken(g.ended)) expect(simple.has(id(b)), `${k} ${words(b)}`).toBe(true);
      for (const b of listBroken(g.ended, undefined, LIST, 'trivia')) expect(trivia.has(id(b)), `${k} ${words(b)}`).toBe(true);
    }
  });
});

describe('every view nests in the rule', () => {
  const games = scheduledGames();
  const wk = games[0]?.wk;
  const week = games.filter((g) => g.wk === wk);
  const season = buildSeasons(mined).get(P.currentSeason);
  const weeks = brokenWeeks(mined);

  test.each(KNOBS)('at risk, under %s: each row is on its team’s list with the same words, place and score', (_n, w) => {
    if (!week.length) return;
    const lists = new Map<number, Crown[]>();
    const listOf = (ti: number) => lists.get(ti) ?? lists.set(ti, listCrowns(active.get(ti) ?? [], undefined, w)).get(ti)!;
    const { list, more, subStreaks } = atRiskWeek(atRiskRows(week, today, (ti) => active.get(ti) ?? []), undefined, w);
    for (const r of [...list, ...more, ...subStreaks]) {
      const own = listOf(r.ti).find((c) => c.dir === r.s.dir && c.len === r.s.len && c.startSe === r.s.startSe && c.chips.join() === r.s.chips.join());
      expect(own, `${teams[r.ti].id} ${words(r.s)}`).toBeDefined();
      expect(own!.rank).toBe(r.s.rank);
      expect(own!.score).toBeCloseTo(r.s.score, 9);
    }
  });

  test.each(KNOBS)('a week’s broken digest, under %s: each row is on its game’s page with the same words, score and flag', (_n, w) => {
    const last = lastFinished(weeks);
    if (!last || !season) return;
    const d = brokenDigest(last, undefined, w);
    const listed = new Map<string, ReturnType<typeof listBroken>>();
    for (const b of [...d.list, ...d.more, ...d.subStreaks]) {
      const k = keyString(keyOf(b.ti, b.ender));
      const rows = listed.get(k) ?? listed.set(k, listBroken(season.games.get(k)!.ended, undefined, w)).get(k)!;
      const same = rows.find((x) => x.ti === b.ti && x.dir === b.dir && x.len === b.len && x.run === b.run && x.chips.join() === b.chips.join());
      expect(same, `${teams[b.ti].id} ${words(b)}`).toBeDefined();
      expect(same!.score).toBeCloseTo(b.score, 9);
      expect(same!.subStreak).toBe(b.subStreak);
    }
  });

  test.each(KNOBS)('the breakers, under %s: a game’s standing breaks by its winner are exactly what the winner is credited for it', (_n, w) => {
    if (!season) return;
    const breakers = breakersFromSeason(season);
    const credits = new Map<string, number>(); // breaker|game -> count
    for (const [breaker, rows] of breakers.teams) {
      for (const b of breakRows(listBreaks(rows, undefined, w))) {
        if (b.subStreak) continue;
        const k = `${breaker}|${b.ender.i}`;
        credits.set(k, (credits.get(k) ?? 0) + 1);
      }
    }
    for (const [, g] of season.games) {
      const byWinner = new Map<string, number>();
      for (const b of listBroken(g.ended, undefined, w)) {
        if (b.subStreak || b.dir === 'C' || b.dir === 'N' || baseDir(b.dir) !== 'W' || b.ender.r !== 'L') continue;
        const k = `${b.ender.oppIdx}|${b.ender.i}`;
        byWinner.set(k, (byWinner.get(k) ?? 0) + 1);
      }
      for (const [k, n] of byWinner) expect(credits.get(k), k).toBe(n);
    }
  });
});
