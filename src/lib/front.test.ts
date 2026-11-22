// The front page's named cases: a team and a number, each true of the week or
// the games it names and of no other. A push runs these; a refresh doesn't.
// The page's rule, for any week's data, is front.live.test.ts.

import { describe, expect, test } from 'vitest';
import { P, teams, fbsNow, builtEpochDay } from './model.ts';
import { mineCrowns } from './crowns.ts';
import { listCrowns } from './list.ts';
import { teamStreaks } from './team.ts';
import { slateWeek } from './game.ts';
import { FRONT, frontBest } from './front.ts';

const idx = (id: string) => teams.findIndex((t) => t.id === id);
const today = builtEpochDay;
const crowns = await mineCrowns('active');
const all = () => [...fbsNow].map((ti) => [ti, crowns.get(ti) ?? []] as [number, typeof crowns extends Map<number, infer V> ? V : never]);

describe('the front page, by name', () => {
  // Drew, 2026-11-21
  test('week 12 of 2026: Nebraska’s 31 straight losses to ranked opponents lead the page, pinned, with Ohio State in Lincoln', () => {
    // the pin's week, and no payload after it: the rule that it leads then and never again is the live test's
    if (P.currentSeason !== 2026 || slateWeek() !== 12) return;
    const best = frontBest(all(), today);
    expect([teams[best[0].ti].id, best[0].pinned, best[0].s.dir, best[0].s.chips, best[0].s.len]).toEqual(['nebraska', true, 'L', ['ranked'], 31]);
    expect(teams[best[0].s.next!.oppIdx].id).toBe('ohio-state');
  });

  test('a run whose last game was before last season stays on its team’s list: Boise State’s over unranked WAC opponents, last played in 2011', () => {
    const boise = idx('boise-state');
    const raw = teamStreaks(boise, today, listCrowns(crowns.get(boise) ?? [])).filter((s) => !s.subStreak);
    expect(raw.some((s) => s.endSe! < P.currentSeason - FRONT.seasons)).toBe(true);
  });
});
