// What a rivalry is called (scripts/data/build-rivalry-names.mjs): "Iron
// Bowl", its other names and its trophy, for two FBS teams. The receipts are
// in data/ref/rivalry-names.json; a series page says them (seriesWords.ts).

import names from '../data/rivalry-names.json';

export interface Rivalry {
  /** The name people use: "Iron Bowl", "The Game". */
  name?: string;
  /** Its other names: "Red River Shootout". */
  aka?: string[];
  /** What the winner takes: "Paul Bunyan's Axe". */
  trophy?: string;
}

/** The rivalry of two teams by id, in either order; null when theirs has no name and no trophy. */
export const rivalryOf = (a: string, b: string): Rivalry | null => (names as Record<string, Rivalry>)[[a, b].sort().join('|')] ?? null;
