import { describe, expect, test } from 'vitest';
import type { BoardRow, ChipRef, Dir, Result } from './types.ts';
import type { Chip } from './chips.ts';
import { conflicts } from './chips.ts';
import { activeRun, runsOf, matches, decided, OUTCOMES, MINED_OUTCOMES } from './streaks.ts';
import { P, teams, CHIPS, activeBoard, allTimeBoard, baseRate } from './model.ts';
import { mineRaw, nearUniversalChips, LEN_FLOOR, FIELD_FLOOR } from './crowns.ts';
import { refsOf } from './minedChips.ts';
import { PLAIN_CHIPS } from './chips.ts';

const today = Math.floor(Date.parse(P.builtAt) / 86400000);
const seq = (s: string) => [...s].map((r, i) => ({ r: r as Result, i }));

// a small seeded generator, so a failure reproduces
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}
const randomResults = (rand: () => number, n: number) => Array.from({ length: n }, () => { const x = rand(); return x < 0.47 ? 'W' : x < 0.94 ? 'L' : 'T'; }).join('');

describe('activeRun', () => {
  test('counts back from the last game', () => {
    expect(activeRun(seq('LWWW'), 'W')).toMatchObject({ dir: 'W', len: 3, ender: expect.anything() });
    expect(activeRun(seq('WWW'), 'W')).toMatchObject({ dir: 'W', len: 3, ender: null });
    expect(activeRun(seq('WLL'), 'L')!.ender!.i).toBe(0);
    expect(activeRun(seq('WLL'), 'W')).toBeNull();
    expect(activeRun([], 'W')).toBeNull();
  });

  test('a tie ends winning and losing runs', () => {
    expect(activeRun(seq('WWTW'), 'W')).toMatchObject({ len: 1 });
    expect(activeRun(seq('LLTL'), 'L')).toMatchObject({ len: 1 });
    expect(activeRun(seq('WWT'), 'W')).toBeNull();
  });

  test('a tie extends an unbeaten run; a loss ends it', () => {
    expect(activeRun(seq('LWTWT'), 'U')).toMatchObject({ dir: 'U', len: 4, ender: expect.anything() });
    expect(activeRun(seq('TWW'), 'U')).toMatchObject({ len: 3, ender: null });
    expect(activeRun(seq('WWL'), 'U')).toBeNull();
  });

  test('matches a naive count on random sequences', () => {
    const rand = rng(7);
    for (let k = 0; k < 500; k++) {
      const s = randomResults(rand, 1 + Math.floor(rand() * 40));
      for (const o of OUTCOMES) {
        const re = o === 'U' ? /[WT]+$/ : new RegExp(`${o}+$`);
        const naive = s.length - s.replace(re, '').length;
        expect(activeRun(seq(s), o)?.len ?? 0).toBe(naive);
      }
    }
  });
});

describe('covering', () => {
  const g = (r: string, cover: string | null) => ({ r: r as Result, cover: cover as 'W' | 'L' | 'P' | null });
  test('a cover counts whatever the result; a push ends the run', () => {
    expect(activeRun([g('L', 'P'), g('L', 'W'), g('W', 'W')], 'C')).toMatchObject({ len: 2, ender: expect.anything() });
    expect(activeRun([g('W', 'W'), g('W', 'P')], 'C')).toBeNull();
  });
  test('not covering counts misses whatever the result; a push ends it', () => {
    expect(activeRun([g('W', 'P'), g('W', 'L'), g('L', 'L')], 'N')).toMatchObject({ len: 2, ender: expect.anything() });
    expect(activeRun([g('L', 'L'), g('L', 'P')], 'N')).toBeNull();
    expect(decided('N', g('L', null))).toBe(false);
  });
  test('only lined games take part', () => {
    expect(decided('C', g('W', null))).toBe(false);
    expect(decided('W', g('W', null))).toBe(true);
  });
  test('every game in a covering run on the real boards has a line and covered it', () => {
    for (const def of [[], [{ key: 'road' }], [{ key: 'dog' }]] as ChipRef[][]) {
      for (const r of allTimeBoard(def, 'C', today).slice(0, 40)) {
        const run = r.qual.slice(r.s.startIdx, r.s.endIdx! + 1);
        expect(run.every((x) => x.sp != null && x.cover === 'W' && x.us - x.them + x.sp > 0)).toBe(true);
        if (r.ended) expect(r.ended.cover).not.toBe('W');
        expect(r.qual.every((x) => x.cover != null)).toBe(true);
      }
    }
  });
});

describe('by a margin', () => {
  const g = (r: string, margin: number) => ({ r: r as Result, margin });
  test('a win by less than the margin ends the run like a loss does', () => {
    const games = [g('W', 3), g('W', 14), g('W', 10), g('W', 21)];
    expect(activeRun(games, 'W10')).toMatchObject({ len: 3, ender: expect.anything() });
    expect(activeRun(games, 'W10')!.ender).toBe(games[0]);
    expect(activeRun(games, 'W3')).toMatchObject({ len: 4, ender: null });
    expect(activeRun(games, 'W14')).toMatchObject({ len: 1 });
    expect(activeRun([g('W', 14), g('L', 3), g('W', 28)], 'W10')).toMatchObject({ len: 1, ender: expect.anything() });
    expect(activeRun([g('W', 14), g('W', 7)], 'W10')).toBeNull();
  });
  test('a losing margin counts losses by that much; a tie ends it', () => {
    expect(activeRun([g('L', 3), g('L', 17), g('L', 10)], 'L10')).toMatchObject({ len: 2 });
    expect(activeRun([g('L', 17), g('T', 0), g('L', 10)], 'L10')).toMatchObject({ len: 1 });
    expect(activeRun([g('W', 17), g('L', 9)], 'L10')).toBeNull();
    expect(runsOf([g('L', 17), g('L', 3), g('L', 10), g('L', 10)], 'L10')).toEqual([[0, 0], [2, 3]]);
  });
  test('every game in a margin run on the real boards was decided by at least the margin', () => {
    for (const dir of ['W10', 'L10', 'W21'] as const) {
      const rows = activeBoard([], dir, today);
      expect(rows.length).toBeGreaterThan(10);
      for (const row of rows.slice(0, 20)) {
        const run = row.qual.slice(-row.s.len);
        expect(run.every((x) => x.r === dir[0] && x.margin >= Number(dir.slice(1)))).toBe(true);
        if (row.s.ender) expect(row.s.ender.r === dir[0] && row.s.ender.margin >= Number(dir.slice(1))).toBe(false);
      }
    }
  });
  test('the board under a margin never outruns the plain one', () => {
    const plain = new Map(activeBoard([], 'W', today).map((r) => [r.ti, r.s.len]));
    for (const r of activeBoard([], 'W10', today)) expect(r.s.len).toBeLessThanOrEqual(plain.get(r.ti)!);
  });
});

describe('runsOf', () => {
  test('maximal runs, in order', () => {
    expect(runsOf(seq('WWLWTWL'), 'W')).toEqual([[0, 1], [3, 3], [5, 5]]);
    expect(runsOf(seq('WWLWTWL'), 'U')).toEqual([[0, 1], [3, 5]]);
    expect(runsOf(seq('WWLWTWL'), 'L')).toEqual([[2, 2], [6, 6]]);
  });
  test('an unbeaten run covers every winning run inside it', () => {
    const rand = rng(9);
    for (let k = 0; k < 200; k++) {
      const s = seq(randomResults(rand, 30));
      const u = runsOf(s, 'U');
      for (const [a, b] of runsOf(s, 'W')) expect(u.some(([c, d]) => c <= a && b <= d)).toBe(true);
    }
  });
});

describe('boards', () => {
  const plain = CHIPS.filter((c) => !c.param);
  const rand = rng(11);
  const sample: ChipRef[][] = Array.from({ length: 60 }, () => {
    const def: Chip[] = [];
    for (let t = 0; t < 10 && def.length < 1 + Math.floor(rand() * 3); t++) {
      const c = plain[Math.floor(rand() * plain.length)];
      if (def.some((d) => d === c || conflicts(d, c))) continue;
      def.push(c);
    }
    return def.map((c) => ({ key: c.key }));
  });

  test('all-time runs of one team never overlap and each is maximal', () => {
    for (const def of sample.slice(0, 20)) {
      for (const dir of OUTCOMES) {
        const byTeam = new Map<number, BoardRow[]>();
        for (const r of allTimeBoard(def, dir, today)) (byTeam.get(r.ti) ?? byTeam.set(r.ti, []).get(r.ti)!).push(r);
        for (const runs of byTeam.values()) {
          runs.sort((a, b) => a.s.startIdx! - b.s.startIdx!);
          for (let i = 1; i < runs.length; i++) expect(runs[i].s.startIdx).toBeGreaterThan(runs[i - 1].s.endIdx! + 1);
          for (const r of runs) {
            if (r.s.startIdx! > 0) expect(matches(dir, r.qual[r.s.startIdx! - 1])).toBe(false);
            if (r.ended) expect(matches(dir, r.ended)).toBe(false);
          }
        }
      }
    }
  });

  test('a live all-time run is the team’s active streak', () => {
    for (const def of sample.slice(0, 20)) {
      for (const dir of OUTCOMES) {
        const active = new Map(activeBoard(def, dir, today).map((r) => [r.ti, r.s.len]));
        for (const r of allTimeBoard(def, dir, today).filter((x) => x.live)) expect(active.get(r.ti)).toBe(r.s.len);
      }
    }
  });

  test('adding a chip only removes qualifying games', () => {
    for (const def of sample.filter((d) => d.length >= 2).slice(0, 20)) {
      const wide = new Map(activeBoard(def.slice(0, -1), 'W', today).map((r) => [r.ti, r.qual.length]));
      for (const r of activeBoard(def, 'W', today)) if (wide.has(r.ti)) expect(r.qual.length).toBeLessThanOrEqual(wide.get(r.ti)!);
    }
  });
});

// crowns.ts walks packed bitmasks; the boards walk game lists. They are
// independent implementations of the same semantics, so check one against the
// other: every mined run's length and place must be what the board under its
// definition shows for that team, and its pooled rate must match baseRate's
// count over the game lists.
describe('crowns agree with the boards', () => {
  test('every mined outcome names a run somewhere, the margin ones included', async () => {
    const m = await mineRaw();
    const dirs = new Set([...m.all.values()].flat().map((c) => c.dir));
    for (const d of MINED_OUTCOMES) expect(dirs, d).toContain(d);
    expect(dirs.size).toBe(MINED_OUTCOMES.length);
  }, 600000);
  for (const scope of ['active', 'all'] as const) {
    test(`${scope} runs`, async () => {
      const m = await mineRaw();
      const rand = rng(scope === 'all' ? 3 : 5);
      const picked = [];
      for (const [ti, list] of m[scope]) for (const cr of list) if (rand() < (scope === 'all' ? 0.001 : 0.003)) picked.push({ ti, cr });
      expect(picked.length).toBeGreaterThan(100);
      for (const { ti, cr } of picked) {
        const def = refsOf(cr.chips);
        expect(def.length, cr.chips.join('+')).toBe(cr.chips.length); // every mined key decodes
        const rows = scope === 'all'
          ? (() => { // an all-time board lists every run; the crown is the team's longest
            const best = new Map<number, BoardRow>();
            for (const r of allTimeBoard(def, cr.dir, today)) if (!best.has(r.ti) || r.s.len > best.get(r.ti)!.s.len) best.set(r.ti, r);
            return [...best.values()].sort((a, b) => b.s.len - a.s.len);
          })()
          : activeBoard(def, cr.dir, today);
        const label = `${teams[ti].id} ${cr.dir} ${cr.chips.join('+') || '(none)'}`;
        const row = rows.find((r) => r.ti === ti)!;
        expect(row, label).toBeDefined();
        expect(row.s.len, label).toBe(cr.len);
        expect(cr.len).toBeGreaterThanOrEqual(LEN_FLOOR);
        expect(rows.length, label).toBe(cr.field);
        expect(rows.length).toBeGreaterThanOrEqual(FIELD_FLOOR);
        expect(cr.rank, label).toBe(1 + rows.filter((r) => r.s.len > cr.len).length);
        expect(cr.tied, label).toBe(rows.filter((r) => r.s.len === cr.len).length);
        expect(cr.second, label).toBe(Math.max(0, ...rows.filter((r) => r.ti !== ti).map((r) => r.s.len)));
        if (scope === 'all') expect(cr.live, label).toBe(row.live ?? true);
        const rate = baseRate(def, cr.dir)!;
        expect(cr.n, label).toBe(rate.n);
        expect(cr.p, label).toBeCloseTo(rate.hit / rate.n, 12);
      }
    }, 600000);
  }
});

describe('near-universal chips', () => {
  test('regular season only and on a weekend each keep nearly every game', () => {
    expect([...nearUniversalChips()].map((i) => PLAIN_CHIPS[i].key)).toEqual(['regularseason', 'weekend']);
  });

  test('never names a run', async () => {
    const m = await mineRaw();
    for (const scope of ['active', 'all'] as const) {
      for (const list of m[scope].values()) for (const c of list) expect(c.chips.some((k) => k === 'regularseason' || k === 'weekend')).toBe(false);
    }
  }, 600000);
});
