import { expect, test } from 'vitest';
import { P, fbsNow, gamesOf } from './model.ts';
import { keyOf, keyString, seasonWeeks } from './game.ts';

test('every completed game still has a week to publish its page from', () => {
  const published = new Set(seasonWeeks(P.currentSeason).flatMap((w) =>
    w.games.filter((g) => g.played).map((g) => keyString(g.key))));
  for (const ti of fbsNow) {
    for (const g of gamesOf(ti)) {
      if (g.se === P.currentSeason) expect(published).toContain(keyString(keyOf(ti, g)));
    }
  }
});
