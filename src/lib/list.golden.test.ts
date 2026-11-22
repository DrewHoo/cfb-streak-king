// The list rule against the build's mine: the orderings that matter (golden
// orderings: each one a complaint the rule once earned). A knob change that
// the tuner settles is committed with its golden lines, so a turn that fixes
// one page can't silently break another. That every view nests in the rule,
// for every team and any week's data, is list.live.test.ts.

import { describe, expect, test } from 'vitest';
import type { Crown } from './types.ts';
import { teams } from './model.ts';
import { mineCrowns } from './crowns.ts';
import { listCrowns, withKnobs } from './list.ts';
import { baseDir, isMargin } from './outcome.ts';

const idx = (id: string) => teams.findIndex((t) => t.id === id);
const [active, all] = await Promise.all([mineCrowns('active'), mineCrowns('all')]);
const words = (c: { dir: string; len: number; chips: string[] }) => `${c.dir} ${c.len} ${c.chips.join('+') || 'all games'}`;
const MEDAL = withKnobs({ 'admit.rank': 3 });

describe('golden orderings', () => {
  test('Oklahoma, all-time: the plain 47-game winning streak of 1953–57 is on the list, in its top five', () => {
    const list = listCrowns(all.get(idx('oklahoma'))!).filter((c) => !c.subStreak);
    const at = list.findIndex((c) => c.dir === 'W' && c.chips.length === 0 && c.len === 47 && c.startSe === 1953);
    expect(at, list.slice(0, 8).map(words).join(' | ')).toBeGreaterThanOrEqual(0);
    expect(at).toBeLessThan(5);
  });

  test('Notre Dame, active: a conference or non-conference run reads only its 2020 ACC season, and its plain run is in the file at its true place', () => {
    const rows = active.get(idx('notre-dame'))!;
    const conf = (t: { chips: string[] }) => t.chips.includes('nonconf') || t.chips.includes('confgame');
    for (const r of rows) {
      if (conf(r) || (r.highest && conf(r.highest))) { expect(r.startSe, words(r)).toBe(2020); expect(r.endSe, words(r)).toBe(2020); }
    }
    // the team's current run under no condition: on the page as "N straight" once the admit knob reaches its place
    const plain = rows.find((r) => r.chips.length === 0 && (r.dir === 'W' || r.dir === 'L'));
    if (!plain) return; // a run too short, or placed past what the file keeps
    // under no condition, or as the same games told by their margin ("16 straight by 10+" says "16 straight" and more)
    const told = listCrowns(rows, undefined, withKnobs({ 'admit.rank': plain.rank })).find((c) => baseDir(c.dir) === plain.dir && c.len === plain.len && c.startSe === plain.startSe && c.chips.length === 0);
    expect(told, words(plain)).toBeDefined();
    if (!isMargin(told!.dir)) expect(told!.rank).toBe(plain.rank);
  });

  test('the medal rule admits more, never less; an active run admitted both ways stays (told simpler when its simpler placing now admits; all-time, a newly admitted simpler run may absorb a run a stricter outcome covers)', () => {
    for (const rows of [all.get(idx('alabama'))!, active.get(idx('georgia'))!]) {
      const one = listCrowns(rows), three = listCrowns(rows, undefined, MEDAL);
      expect(three.length).toBeGreaterThanOrEqual(one.length);
      if (rows[0]?.scope !== 'active') continue;
      // the same run: the same games under the definition with the fewest conditions, which names a run once (or under its by-10 outcome, once that admits too)
      const fewestWords = (x: Crown) => [x.chips, ...(x.other ? [x.other.chips] : [])].map((w) => w.join()).sort((a, b) => a.split(',').length - b.split(',').length || a.localeCompare(b))[0];
      const same = (x: Crown, c: Crown) => baseDir(x.dir) === baseDir(c.dir) && x.len === c.len && x.startSe === c.startSe && x.endSe === c.endSe && fewestWords(x) === fewestWords(c);
      for (const c of one) {
        const m = three.find((x) => same(x, c));
        expect(m, words(c)).toBeDefined();
        expect(m!.chips.length).toBeLessThanOrEqual(c.chips.length);
      }
    }
  });
});
