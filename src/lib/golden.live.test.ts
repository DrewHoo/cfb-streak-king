// The active board against the payload that ships. A live test: a refresh runs
// it on the morning's data, so it names no team and no number (CLAUDE.md,
// "Tests"). The known answers, each a run that has ended, are golden.test.ts.

import { describe, expect, test } from 'vitest';
import { P, activeBoard } from './model.ts';

const today = Math.floor(Date.parse(P.builtAt) / 86400000);

describe('active board', () => {
  test('every row’s streak is the team’s trailing run of qualifying games', () => {
    for (const r of activeBoard([{ key: 'home' }], 'W', today)) {
      const tail = r.qual.slice(-r.s.len);
      expect(tail.every((x) => x.r === 'W')).toBe(true);
      if (r.s.ender) expect(r.qual[r.qual.length - r.s.len - 1].r).not.toBe('W');
    }
  });
});
