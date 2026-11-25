import { describe, expect, test } from 'vitest';
import names from '../data/rivalry-names.json';
import { teams, fbsNow } from './model.ts';
import { rivalryOf } from './rivalry.ts';
import { seriesKicker, seriesAlso, seriesTitle, seriesDescription } from './seriesWords.ts';

describe('what a rivalry is called', () => {
  test('the names readers know', () => {
    expect(rivalryOf('alabama', 'auburn')?.name).toBe('Iron Bowl');
    expect(rivalryOf('auburn', 'alabama')?.name).toBe('Iron Bowl');
    expect(rivalryOf('michigan', 'ohio-state')?.name).toBe('The Game');
    expect(rivalryOf('mississippi-state', 'ole-miss')?.name).toBe('Egg Bowl');
    expect(rivalryOf('alabama', 'tennessee')?.name).toBe('Third Saturday in October');
    expect(rivalryOf('georgia', 'georgia-tech')?.name).toBe('Clean, Old-Fashioned Hate');
    expect(rivalryOf('washington', 'washington-state')?.name).toBe('Apple Cup');
    expect(rivalryOf('clemson', 'south-carolina')?.name).toBe('Palmetto Bowl');
    expect(rivalryOf('oklahoma', 'texas')).toEqual({ name: 'Red River Rivalry', aka: ['Red River Shootout', 'Red River Showdown'], trophy: 'Golden Hat' });
    // a rivalry known by its trophy has no other name
    expect(rivalryOf('minnesota', 'wisconsin')).toEqual({ trophy: "Paul Bunyan's Axe" });
    expect(rivalryOf('indiana', 'purdue')).toEqual({ trophy: 'Old Oaken Bucket' });
    expect(rivalryOf('alabama', 'florida')).toBeNull();
  });

  test('every row is two FBS teams, keyed in order, with something to say', () => {
    const fbs = new Set([...fbsNow].map((ti) => teams[ti].id));
    for (const [key, r] of Object.entries(names as Record<string, { name?: string; aka?: string[]; trophy?: string }>)) {
      const [a, b] = key.split('|');
      expect(fbs.has(a) && fbs.has(b), key).toBe(true);
      expect([a, b].sort().join('|'), key).toBe(key);
      expect(seriesKicker(r) ?? seriesAlso(r), key).toBeTruthy();
      // a name is a name: not a team's, and not said twice
      const said = [r.name, ...(r.aka ?? [])].filter(Boolean) as string[];
      expect(new Set(said.map((x) => x.toLowerCase())).size, key).toBe(said.length);
      for (const x of said) expect(teams.some((t) => t.name === x), `${key}: ${x}`).toBe(false);
    }
  });

  test('a series page says it: over the h1, in the title and the description', () => {
    const iron = rivalryOf('alabama', 'auburn'), red = rivalryOf('texas', 'oklahoma'), axe = rivalryOf('wisconsin', 'minnesota');
    expect(seriesKicker(iron)).toBe('Iron Bowl');
    expect(seriesAlso(iron)).toBe('Trophy: James E. Foy, V-ODK Sportsmanship Trophy.');
    expect(seriesAlso(red)).toBe('Also called Red River Shootout and Red River Showdown. Trophy: Golden Hat.');
    // the trophy is the kicker when there's no name, and isn't said again
    expect(seriesKicker(axe)).toBe("Paul Bunyan's Axe");
    expect(seriesAlso(axe)).toBeNull();
    // two trophies aren't a name: under the lead, not over the h1
    const fla = rivalryOf('florida', 'florida-state');
    expect(seriesKicker(fla)).toBeNull();
    expect(seriesAlso(fla)).toBe('Trophy: Makala Trophy, Florida Cup.');
    expect(seriesKicker(null)).toBeNull();
    expect(seriesAlso(null)).toBeNull();
    expect(seriesTitle('Alabama', 'Auburn', [52, 37, 1], 1893, iron)).toBe('Alabama vs Auburn (Iron Bowl) all-time record: Alabama leads Auburn 52-37-1 since 1893');
    expect(seriesTitle('Alabama', 'Florida', [28, 14, 0], 1916, null)).toBe('Alabama vs Florida all-time record: Alabama leads Florida 28-14 since 1916');
    expect(seriesDescription('Alabama leads.', 'Alabama', 'Auburn', iron)).toBe('Iron Bowl: Alabama leads. Every Alabama-Auburn game, the record at each site and the longest streaks each way.');
    expect(seriesDescription('Alabama leads.', 'Alabama', 'Florida')).toBe('Alabama leads. Every Alabama-Florida game, the record at each site and the longest streaks each way.');
  });
});
