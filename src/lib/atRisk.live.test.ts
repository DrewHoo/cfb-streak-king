// The week's at-risk list against the payload that ships. A live test: a
// refresh runs it on the morning's data, so it names no team and no number,
// and it passes with nothing to check in a week with no lined game (CLAUDE.md,
// "Tests"). The chance arithmetic is atRisk.test.ts.

import { describe, expect, test } from 'vitest';
import { P } from './model.ts';
import { mineCrowns } from './crowns.ts';
import { scheduledGames, nextQualifying } from './team.ts';
import { atRiskRows, atRiskWeek, AT_RISK_CAP } from './atRisk.ts';
import { LIST } from './list.ts';

const today = Math.floor(Date.parse(P.builtAt) / 86400000);

describe('atRiskWeek', () => {
  const games = scheduledGames();
  const wk = games[0]?.wk;
  const week = games.filter((g) => g.wk === wk);
  test('ranks every lined streak on the line by score × chance, once each, a team once in the list, with the cap', async () => {
    if (!week.length) return;
    const crowns = await mineCrowns('active');
    const crownsOf = (ti: number) => crowns.get(ti) ?? [];
    const { list, more } = atRiskWeek(atRiskRows(week, today, crownsOf));
    const all = [...list, ...more];
    expect(list.length).toBeLessThanOrEqual(AT_RISK_CAP);
    expect(new Set(list.map((r) => r.ti)).size).toBe(list.length);
    for (let i = 1; i < list.length; i++) expect(list[i - 1].stake).toBeGreaterThanOrEqual(list[i].stake);
    for (let i = 1; i < more.length; i++) expect(more[i - 1].stake).toBeGreaterThanOrEqual(more[i].stake);
    const listed = new Set(list.map((r) => r.ti));
    for (const r of more) expect(list.length === AT_RISK_CAP || listed.has(r.ti)).toBe(true);
    for (const r of all) {
      expect(r.stake).toBeCloseTo(r.s.score * r.p, 9);
      expect(r.s.rank).toBeLessThanOrEqual(LIST.admit.rank); // only what the list rule admits
      expect(r.row.sp).not.toBeNull();
      expect(r.game.sides.some((x) => x.ti === r.ti && x.row === r.row)).toBe(true);
      // the streak really is on the line in that game, under the words the row shows: a run reads two ways
      // (San Diego State's four wins at home as an underdog are its four as an underdog at night), and the
      // game has to be the next one the shown words admit (2026-11-16: the digest read the other wording)
      expect(nextQualifying(r.ti, r.s.chips)?.i, `${r.ti} ${r.s.dir}|${r.s.len}|${r.s.chips.join('+')}`).toBe(r.row.i);
    }
    const keys = all.map((r) => `${r.ti}|${r.s.dir}|${r.s.len}|${r.s.since}|${r.s.endSe}|${r.s.chips.join('+')}`); // a run once: the same games under the same words
    expect(new Set(keys).size).toBe(keys.length);
  }, 600000);
});
