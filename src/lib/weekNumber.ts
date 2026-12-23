import { FLAG } from './schema.ts';
import type { Payload } from './types.ts';

// 1970-01-06 was a Tuesday. A schedule week runs Tuesday through Monday.
export const TUE = 5;
export const weekIdx = (ep: number) => Math.floor((ep - TUE) / 7);

/** Add this to a date's grid week to get its week of the running season. */
export function weekOffset({ upcoming: u, currentSeason }: Payload): number {
  // A rescheduled game may keep its original week, so use the most common offset.
  const counts = new Map<number, number>();
  for (let i = 0; i < (u?.ep.length ?? 0); i++) {
    if (u.fl[i] & FLAG.post) continue;
    const k = u.wk[i] - weekIdx(u.ep[i]);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  // The feed starts over at 1 for bowls. Once the regular schedule runs out,
  // Sept 1 is always in the week ending on Labor Day, the season's Week 1.
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
    ?? 1 - weekIdx(Date.UTC(currentSeason, 8, 1) / 86400000);
}
