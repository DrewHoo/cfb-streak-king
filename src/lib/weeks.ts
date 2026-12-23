// The season's weeks, as the schedule counts them: cfbfastR's week runs
// Tuesday through Monday, so the Labor Day Monday game ends week 1. The
// scheduled games carry wk, and one offset turns a date into a week number;
// the completed weeks are the ones holding a recorded current-season game.

import { P } from './model.ts';
import { TUE, weekIdx, weekOffset } from './weekNumber.ts';

export { TUE, weekIdx };
export const weekStart = (w: number) => w * 7 + TUE;

/** One completed week of the running season: its grid index, its schedule number, and its games' span. */
export interface CompletedWeek { w: number; wk: number; lo: number; hi: number }

let weekList: CompletedWeek[] | null = null;
/** Every completed week of the running season, in order. Empty before any result. */
export function completedWeeks(): CompletedWeek[] {
  if (weekList) return weekList;
  const offset = weekOffset(P);
  const { se, ep } = P.games;
  const out: CompletedWeek[] = [];
  for (let i = se.length - 1; i >= 0 && se[i] === P.currentSeason; i--) {
    const w = weekIdx(ep[i]);
    const cur = out[0];
    if (cur && cur.w === w) cur.lo = Math.min(cur.lo, ep[i]);
    else out.unshift({ w, wk: w + offset, lo: ep[i], hi: ep[i] });
  }
  return (weekList = out);
}
